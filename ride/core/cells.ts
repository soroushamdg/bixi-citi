/**
 * Draws a packed tile (ride/core/pack.ts): only the squares in the picture and not behind houses, nearest first, and of
 * those only the parts large enough to matter. One draw for the nearest square, one multi-draw for all others. In a shadow
 * pass: what the light sees, down to the size its map can hold. Buffers are filled a few hundred kilobytes a frame.
 */
import * as THREE from "three";
import type { Horizon } from "./horizon";
import { CLASSES, ENTRY, SIZES, type TileMesh } from "./pack";

/** the main picture this frame; light.ts sets it just before drawing */
export const look = {
  x: 0, y: 0, z: 0,
  /** pixels per radian, and how many pixels a part must cover to be drawn */
  px: 600, least: 1,
  horizon: null as Horizon | null,
};
/** hung on a shadow camera's frustum: see light.ts */
export interface ShadowPass {
  /** smallest part worth a texel (m), and how far from the camera this map reaches (m) */
  least: number; reach: number;
  /** when set: planes of a widened view and the way shadows fall; casters whose shadow stays outside are left out */
  view: THREE.Plane[] | null; fall: THREE.Vector3; floor: number;
}
export type PassFrustum = THREE.Frustum & { pass?: ShadowPass };

/** counts at an entry's offset 8 + this: everything not smaller than `m` metres */
const cut = (m: number) => { let k = 0; while (k < SIZES.length && SIZES[k] <= m) k++; return CLASSES - 1 - k; };
const MAX = 512;
class Runs {
  n = 0;
  readonly start = new Int32Array(MAX); readonly count = new Int32Array(MAX);
  add(s: number, c: number) {
    const k = this.n;
    if (k && this.start[k - 1] + this.count[k - 1] === s) { this.count[k - 1] += c; return; }
    if (k < MAX) { this.start[k] = s; this.count[k] = c; this.n = k + 1; }
  }
}
/** one shadow pass draws at once, so all tiles share a list */
const shade = new Runs(), key = new Float32Array(MAX), order = new Uint16Array(MAX), bytes = new Int32Array(MAX), counts = new Int32Array(MAX);
interface MultiDraw { multiDrawElementsWEBGL(mode: number, c: Int32Array, co: number, type: number, o: Int32Array, oo: number, n: number): void }
/** by context: the next visit to /ride brings a new one, and an extension dies with its own */
const multis = new WeakMap<WebGL2RenderingContext, MultiDraw | null>();

export class CellMesh extends THREE.Mesh<THREE.BufferGeometry, THREE.Material> {
  /** three sorts by its centre: kept at the nearest visible point, so that near tiles draw first */
  readonly boundingSphere = new THREE.Sphere();
  readonly bytes: number;
  private main = new Runs(); private hid: Uint8Array; private stamp = -1;
  private E: Float32Array; private m: number; private wide: number; private each: number;
  private todo: Array<{ buffer: WebGLBuffer; data: ArrayBufferView; at: number }> = []; private buffers: WebGLBuffer[] = [];
  readonly parts: TileMesh["parts"];

  constructor(private gl: WebGL2RenderingContext, d: TileMesh, material: THREE.Material, readonly ox: number, readonly oz: number) {
    super(new THREE.BufferGeometry(), material);
    const g = this.geometry, n = d.position.length / 3, short = d.index instanceof Uint16Array;
    this.E = d.entries; this.m = d.entries.length / ENTRY; this.hid = new Uint8Array(this.m); this.parts = d.parts;
    this.wide = short ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT; this.each = short ? 2 : 4;
    // sent through the copy target: three keeps the last thing's vertex array bound, and binding an index buffer there would swap that thing's own
    const add = (data: ArrayBufferView, type: number, size: number, bytesEach: number, norm: boolean, count = n) => {
      const buffer = gl.createBuffer()!;
      if (data === d.index) {
        // WebGL wants to be told first that this one holds indices; done with no vertex array bound
        const now = gl.getParameter(gl.VERTEX_ARRAY_BINDING) as WebGLVertexArrayObject | null;
        gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null); gl.bindVertexArray(now);
      }
      gl.bindBuffer(gl.COPY_WRITE_BUFFER, buffer); gl.bufferData(gl.COPY_WRITE_BUFFER, data.byteLength, gl.STATIC_DRAW);
      this.todo.push({ buffer, data, at: 0 }); this.buffers.push(buffer);
      return new THREE.GLBufferAttribute(buffer, type as THREE.AttributeGPUType, size, bytesEach as 1 | 2 | 4, count, norm) as unknown as THREE.BufferAttribute;
    };
    g.setAttribute("position", add(d.position, gl.FLOAT, 3, 4, false)); g.setAttribute("normal", add(d.normal, gl.BYTE, 4, 1, true));
    g.setAttribute("uv", add(d.uv, gl.FLOAT, 2, 4, false)); g.setAttribute("color", add(d.color, gl.UNSIGNED_BYTE, 4, 1, true));
    g.setAttribute("mat", add(d.mat, gl.UNSIGNED_BYTE, 4, 1, false));
    g.setIndex(add(d.index, this.wide, 1, this.each, false, d.index.length));
    this.bytes = this.todo.reduce((s, t) => s + t.data.byteLength, 0);
    this.castShadow = this.receiveShadow = true; this.matrixAutoUpdate = false;
  }
  /** send up to `budget` bytes to the card; returns what is left of the budget, negative while unfinished */
  fill(budget: number): number {
    const { gl } = this;
    while (this.todo.length) {
      if (budget <= 0) return -1;
      const t = this.todo[0], n = Math.min(t.data.byteLength - t.at, Math.max(4096, budget & ~3));
      gl.bindBuffer(gl.COPY_WRITE_BUFFER, t.buffer);
      gl.bufferSubData(gl.COPY_WRITE_BUFFER, t.at, new Uint8Array(t.data.buffer, t.data.byteOffset + t.at, n));
      t.at += n; budget -= n;
      if (t.at >= t.data.byteLength) this.todo.shift();
    }
    return Math.max(0, budget);
  }

  /** three asks this once per pass; the answer comes with the list of what to draw */
  intersectsFrustum(f: THREE.Frustum): boolean {
    const pass = (f as PassFrustum).pass;
    return pass ? this.cast(f, pass) : this.see(f);
  }
  private see(f: THREE.Frustum): boolean {
    const { E, main, ox, oz } = this, P = f.planes, H = look.horizon, k = look.least / look.px, ex = look.x - ox, ey = look.y, ez = look.z - oz;
    main.n = 0;
    if (H && this.stamp !== H.stamp) { this.stamp = H.stamp; this.hid.fill(0); }
    let n = 0;
    for (let e = 0, o = 0; e < this.m && n < MAX; e++, o += ENTRY) {
      if (!inside(P, E, o, ox, oz)) continue;
      if (H) {
        // asked once per horizon, however often the view turns
        let h = this.hid[e];
        if (!h) h = this.hid[e] = H.hides(E[o + 1] + ox, E[o + 3] + oz, E[o + 4] + ox, E[o + 6] + oz, E[o + 5]) ? 2 : 1;
        if (h === 2) continue;
      }
      const dx = Math.max(E[o + 1] - ex, 0, ex - E[o + 4]), dy = Math.max(E[o + 2] - ey, 0, ey - E[o + 5]), dz = Math.max(E[o + 3] - ez, 0, ez - E[o + 6]), d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      let i = n++;
      for (; i > 0 && key[i - 1] > d; i--) { key[i] = key[i - 1]; order[i] = order[i - 1]; }
      key[i] = d; order[i] = e;
    }
    for (let i = 0; i < n; i++) { const o = order[i] * ENTRY, c = E[o + 8 + cut(key[i] * k)]; if (c) main.add(E[o], c); }
    if (!main.n) return false;
    const o = order[0] * ENTRY, c = this.boundingSphere.center;
    c.set(Math.max(E[o + 1], Math.min(E[o + 4], ex)), Math.max(E[o + 2], Math.min(E[o + 5], ey)), Math.max(E[o + 3], Math.min(E[o + 6], ez)));
    return true;
  }
  private cast(f: THREE.Frustum, s: ShadowPass): boolean {
    const { E, ox, oz } = this, P = f.planes, at = 8 + cut(s.least);
    shade.n = 0;
    for (let e = 0, o = 0; e < this.m; e++, o += ENTRY) {
      if (!E[o + 7] || !E[o + at] || !inside(P, E, o, ox, oz)) continue;
      if (s.view && !falls(s.view, E, o, ox, oz, s)) continue;
      shade.add(E[o], E[o + at]);
    }
    return shade.n > 0;
  }
  private first(r: Runs) { this.geometry.setDrawRange(r.start[0], r.count[0]); }
  /** straight after three drew the first run: program and buffers are still bound */
  private rest(renderer: THREE.WebGLRenderer, r: Runs) {
    const n = r.n - 1, { gl, each, wide: type } = this;
    if (n <= 0) return;
    let multi = multis.get(gl);
    if (multi === undefined) multis.set(gl, (multi = gl.getExtension("WEBGL_multi_draw") as unknown as MultiDraw | null));
    let sum = 0;
    for (let i = 0; i < n; i++) { bytes[i] = r.start[i + 1] * each; counts[i] = r.count[i + 1]; sum += counts[i]; }
    if (multi) { multi.multiDrawElementsWEBGL(gl.TRIANGLES, counts, 0, type, bytes, 0, n); }
    else for (let i = 0; i < n; i++) gl.drawElements(gl.TRIANGLES, counts[i], type, bytes[i]);
    const c = renderer.info.render; c.calls += multi ? 1 : n; c.triangles += sum / 3;
  }
  onBeforeRender = () => this.first(this.main);
  onAfterRender = (r: THREE.WebGLRenderer) => this.rest(r, this.main);
  onBeforeShadow = () => this.first(shade);
  onAfterShadow = (r: THREE.WebGLRenderer) => this.rest(r, shade);
  dispose() { this.geometry.dispose(); for (const b of this.buffers) this.gl.deleteBuffer(b); this.todo = []; this.buffers = []; }
}

/** box of entry o against planes that point inwards */
function inside(P: THREE.Plane[], E: Float32Array, o: number, ox: number, oz: number): boolean {
  for (let i = 0; i < P.length; i++) {
    const p = P[i], n = p.normal;
    if (n.x * (E[n.x > 0 ? o + 4 : o + 1] + ox) + n.y * E[n.y > 0 ? o + 5 : o + 2] + n.z * (E[n.z > 0 ? o + 6 : o + 3] + oz) + p.constant < 0) return false;
  }
  return true;
}
/** can the shadow of the box reach the view? The box, stretched along the light down to the lowest ground */
function falls(P: THREE.Plane[], E: Float32Array, o: number, ox: number, oz: number, s: ShadowPass): boolean {
  const v = s.fall, L = Math.min(220, Math.max(0, E[o + 5] - s.floor) / Math.max(0.05, -v.y));
  for (let i = 0; i < P.length; i++) {
    const p = P[i], n = p.normal;
    const d = n.x * (E[n.x > 0 ? o + 4 : o + 1] + ox) + n.y * E[n.y > 0 ? o + 5 : o + 2] + n.z * (E[n.z > 0 ? o + 6 : o + 3] + oz) + p.constant;
    if (d < 0 && d + L * Math.max(0, n.x * v.x + n.y * v.y + n.z * v.z) < 0) return false;
  }
  return true;
}
