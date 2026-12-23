/**
 * Every tree within the streamed tiles. Three levels, one draw call each: near and mid trees are chosen
 * per frame on the CPU into fixed instance buffers; far trees are baked pictures in one buffer that only
 * changes when tiles do. Levels cross-fade by dither.
 */
import * as THREE from "three";
import type { RideCtx, TileState } from "../core/types";
import { INST } from "../core/build";
import { RIDE_TILE } from "@/lib/ride/geo";
import { TREE } from "@/lib/ride/format";
import { grow } from "./grow";
import { BARKS, LAYERS, TEX } from "./layers";
import { MID_Q, MINI, MINIS, MINI_Q, NEAR_Q, STORE_W, Store, bounds, writeMid, writeMini, writeNear } from "./mesh";
import { BARK_LAYERS, FRAMES, bakeMaterial, farMaterial, treeDepth, treeMaterial, type TreeUniforms } from "./shader";
import { SPECIES, STAGES, VARIANTS, pick, type RGB3 } from "./species";

const F = 8, U = 4, MARGIN = 8;
/** what one tile holds, in the layout of the instance buffers; `wide` = reach of each crown */
interface Stand { t: TileState; key: string; x0: number; x1: number; z0: number; z1: number; n: number; f: Float32Array; u: Uint32Array; far: Float32Array; wide: Float32Array; tall: Float32Array; minis: number; mf: Float32Array; mu: Uint32Array; dbh: Float32Array }

const pack = (r: number, g: number, b: number, a: number) => (Math.max(0, Math.min(255, r)) | (Math.max(0, Math.min(255, g)) << 8) | (Math.max(0, Math.min(255, b)) << 16) | (Math.max(0, Math.min(255, a)) << 24)) >>> 0;
const fr = (v: number) => v - Math.floor(v);

/** the colours a tree wears: written to `out` as [outer + kept, inner + evergreen, bark, 0] */
export function dress(kind: number, seed: number, season: string, out: Uint32Array, o: number) {
  const s = SPECIES[kind], ever = kind === TREE.spruce || kind === TREE.pine;
  let a: RGB3 = s.green, b: RGB3 = s.green2, keep = 1;
  if (season === "autumn") {
    let w = 0; for (const p of s.autumn) w += p[0];
    let u = fr(seed * 5.77) * w, q = s.autumn[0];
    for (const p of s.autumn) { q = p; u -= p[0]; if (u <= 0) break; }
    [, a, b, keep] = q;
    keep *= 0.82 + 0.24 * fr(seed * 11.3);
  } else if (season === "winter") keep = 0;
  // no two trees alike: a slow drift in brightness and warmth
  const l = 0.88 + 0.26 * fr(seed * 23.1), t = (fr(seed * 37.7) - 0.5) * (season === "autumn" ? 0.2 : 0.12), dark = 0.85 + 0.3 * fr(seed * 41.9), k = s.barkTint;
  out[o] = pack(a[0] * l * (1 + t), a[1] * l * (1 - t * 0.5), a[2] * l, Math.min(1, keep) * 255);
  out[o + 1] = pack(b[0] * l * (1 + t), b[1] * l * (1 - t * 0.5), b[2] * l, ever ? 255 : 0);
  out[o + 2] = pack(k[0] * dark, k[1] * dark, k[2] * dark, 255);
  out[o + 3] = 0;
}

async function strip(url: string, layers: number): Promise<Uint8ClampedArray> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0);
  bmp.close();
  return g.getImageData(0, 0, TEX, TEX * layers).data;
}
function arrayTexture(data: Uint8Array<ArrayBuffer>, layers: number, wrap: THREE.Wrapping, aniso: number) {
  const t = new THREE.DataArrayTexture(data, TEX, TEX, layers);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = wrap;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}
/** rows bottom-up, as GL wants them */
function flip(src: Uint8ClampedArray, layers: number, put: (d: Uint8Array, o: number, s: Uint8ClampedArray, i: number) => void) {
  const d = new Uint8Array(new ArrayBuffer(TEX * TEX * layers * 4));
  for (let l = 0; l < layers; l++) for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) put(d, ((l * TEX + y) * TEX + x) * 4, src, ((l * TEX + TEX - 1 - y) * TEX + x) * 4);
  return d;
}

function quads(n: number): THREE.BufferAttribute {
  const i = new Uint32Array(n * 6);
  for (let k = 0; k < n; k++) i.set([k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3], k * 6);
  return new THREE.BufferAttribute(i, 1);
}

/** instance buffers with a fill count; uploads only what was written, without allocating */
class Batch {
  f: Float32Array; u: Uint32Array; n = 0; peak = 0;
  geo = new THREE.InstancedBufferGeometry();
  private at: THREE.InstancedInterleavedBuffer; private cols: THREE.InstancedBufferAttribute;
  private r0 = { start: 0, count: 0 }; private r1 = { start: 0, count: 0 };
  constructor(public cap: number, index: THREE.BufferAttribute, position?: THREE.BufferAttribute) {
    this.f = new Float32Array(cap * F); this.u = new Uint32Array(cap * U);
    this.at = new THREE.InstancedInterleavedBuffer(this.f, F, 1).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedInterleavedBuffer;
    this.cols = new THREE.InstancedBufferAttribute(this.u, U).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.cols.gpuType = THREE.IntType;
    this.geo.setIndex(index);
    if (position) this.geo.setAttribute("position", position);
    this.geo.setAttribute("iPos", new THREE.InterleavedBufferAttribute(this.at, 4, 0));
    this.geo.setAttribute("iForm", new THREE.InterleavedBufferAttribute(this.at, 4, 4));
    this.geo.setAttribute("iCol", this.cols);
    this.geo.instanceCount = 0;
  }
  push(s: Float32Array, u: Uint32Array, i: number, ax: number, az: number, slot = -1) {
    this.peak++;
    if (this.n >= this.cap) return;
    const o = this.n * F, a = i * F, c = this.n * U, b = i * U, d = this.f;
    d[o] = s[a] - ax; d[o + 1] = s[a + 1]; d[o + 2] = s[a + 2] - az; d[o + 3] = s[a + 3]; d[o + 4] = s[a + 4]; d[o + 5] = s[a + 5]; d[o + 6] = slot < 0 ? s[a + 6] : slot; d[o + 7] = s[a + 7];
    this.u[c] = u[b]; this.u[c + 1] = u[b + 1]; this.u[c + 2] = u[b + 2]; this.u[c + 3] = u[b + 3];
    this.n++;
  }
  begin() { this.n = 0; this.peak = 0; }
  end() {
    this.geo.instanceCount = this.n;
    if (!this.n) return;
    this.r0.count = this.n * F; this.r1.count = this.n * U;
    this.at.updateRanges[0] = this.r0; this.cols.updateRanges[0] = this.r1;
    this.at.needsUpdate = true; this.cols.needsUpdate = true;
  }
}

export interface Forest {
  init(progress: (p: number) => void): Promise<void>;
  onTile(t: TileState): void; offTile(t: TileState): void;
  late(): void; retune(): void; dispose(): void;
  /** recorded or invented trees near a place: calls back with x, y, z, trunk radius, height, kind, seed */
  each(x: number, z: number, r: number, f: (x: number, y: number, z: number, trunk: number, height: number, kind: number, seed: number) => void): void;
  leaves: THREE.Texture | null;
  counts: { near: number; mid: number; shadow: number; far: number; mini: number };
}

export function createForest(ctx: RideCtx): Forest {
  const group = new THREE.Group(); group.name = "trees"; group.matrixAutoUpdate = false;
  ctx.scene.add(group);
  const stands = new Map<string, Stand>(), L = ctx.light;
  const eye = { value: new THREE.Vector3() }, wind = { value: new THREE.Vector3() }, sun = { value: new THREE.Vector3(0, 1, 0) }, snow = { value: 0 }, day = { value: 1 }, time = L.time, band = { value: new THREE.Vector4() }, miniBand = { value: new THREE.Vector4() };
  const leaves = { value: null as THREE.Texture | null }, bark = { value: null as THREE.Texture | null };
  const uni = (store: { value: THREE.Texture | null }, q: number, b = band): TreeUniforms => ({ uStore: store, uVerts: { value: q * 4 }, uLeaves: leaves, uBark: bark, uEye: eye, uBand: b, uWind: wind, uTime: time, uSun: sun, uSnow: snow, uDay: day });
  const sNear = { value: null as THREE.Texture | null }, sMid = { value: null as THREE.Texture | null }, sMini = { value: null as THREE.Texture | null };
  const uNear = uni(sNear, NEAR_Q), uMid = uni(sMid, MID_Q), uMini = uni(sMini, MINI_Q, miniBand);

  /* ---------- draws ---------- */
  const mat = (o: { a2c: boolean }) => new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0, side: THREE.DoubleSide, alphaToCoverage: o.a2c });
  const msaa = () => ctx.q.msaa > 0;
  const setup = <T extends THREE.Material>(m: T) => L.setup(m, { snow: false });
  const mNear = setup(treeMaterial(mat({ a2c: msaa() }), uNear, "near")), mMid = setup(treeMaterial(mat({ a2c: msaa() }), uMid, "mid")), mMini = setup(treeMaterial(mat({ a2c: msaa() }), uMini, "mini"));
  const near = new Batch(48, quads(NEAR_Q)), mid = new Batch(420, quads(MID_Q)), shade = new Batch(420, mid.geo.index!), mini = new Batch(700, quads(MINI_Q));
  const mesh = (g: THREE.InstancedBufferGeometry, m: THREE.Material, name: string) => {
    const o = new THREE.Mesh(g, m); o.name = name; o.frustumCulled = false; o.receiveShadow = true; o.matrixAutoUpdate = false; group.add(o); return o;
  };
  const oNear = mesh(near.geo, mNear, "trees:near"), oMid = mesh(mid.geo, mMid, "trees:mid"), oMini = mesh(mini.geo, mMini, "trees:mini");
  // the shadow caster is its own mesh with the coarse tree; it draws nothing in the colour pass
  const oShade = mesh(shade.geo, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }), "trees:shadow");
  oShade.castShadow = true; oShade.receiveShadow = false; oShade.customDepthMaterial = treeDepth(uMid);
  oShade.onBeforeRender = () => { shade.geo.instanceCount = 0; };
  oShade.onBeforeShadow = () => { shade.geo.instanceCount = shade.n; };

  const quad = new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3), qi = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1);
  let far = new Batch(4096, qi, quad), oFar: THREE.Mesh | null = null, farDirty = false, season = ctx.season();
  const FARS = 3, sizes = { value: Array.from({ length: SPECIES.length * FARS }, () => new THREE.Vector2(1, 1)) };
  const farSlot = (v: number) => Math.floor(v / STAGES.length) * FARS + Math.max(0, (v % STAGES.length) - 1);
  /** a young tree far away is the middle-aged picture, smaller */
  const farScale = new Float32Array(VARIANTS * 2).fill(1);
  const half = new Float32Array(VARIANTS), top = new Float32Array(VARIANTS);
  const atlas = { value: null as unknown as THREE.Texture };
  let rt: THREE.WebGLArrayRenderTarget | null = null, baked = "";

  /* ---------- baking the far pictures ---------- */
  const bake = () => {
    const season = ctx.season();
    if (!rt || !sNear.value) return;
    // summer and autumn share the leafy pictures: colour comes per tree
    const want = season === "winter" ? "bare" : "leafy";
    if (want === baked) return;
    baked = want;
    const r = ctx.renderer, b = new Batch(1, near.geo.index!), m = bakeMaterial({ ...uNear, uWind: { value: new THREE.Vector3() }, uBand: { value: new THREE.Vector4(1e6, 2e6, 1e6, 2e6) } });
    const o = new THREE.Mesh(b.geo, m), sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(); o.frustumCulled = false; sc.add(o);
    const old = r.getRenderTarget(), clear = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), auto = r.autoClear, sh = r.shadowMap.autoUpdate;
    r.autoClear = false; r.shadowMap.autoUpdate = false; r.setClearColor(0x000000, 0);
    const px = rt.width / FRAMES.x, pick3 = { v: 0, s: 1, sy: 1 };
    rt.texture.generateMipmaps = false;
    for (let k = 0; k < SPECIES.length; k++) for (let st = 1; st < STAGES.length; st++) {
      const v = k * STAGES.length + st, slot = farSlot(v), z = sizes.value[slot];
      pick3.v = v;
      b.begin();
      const f = new Float32Array([0, 0, 0, 0, 1, 1, v, 0.37]), u = new Uint32Array(4);
      dress(k, 0.37, want === "bare" ? "winter" : "summer", u, 0);
      if (want === "leafy") u[0] = ((u[0] & 0xffffff) | (0xdc << 24)) >>> 0;
      b.push(f, u, 0, 0, 0); b.end();
      for (let q = 0; q < FRAMES.x * FRAMES.y; q++) {
        const high = q >= FRAMES.side, az = high ? (q - FRAMES.side + 0.5) * Math.PI : (q / FRAMES.side) * Math.PI * 2, el = high ? FRAMES.highEl : FRAMES.lowEl, h = z.x * (high ? FRAMES.spread : 1);
        cam.left = cam.bottom = -h; cam.right = cam.top = h; cam.near = 1; cam.far = 200; cam.updateProjectionMatrix();
        cam.position.set(Math.cos(az) * Math.cos(el) * 90, z.y + Math.sin(el) * 90, Math.sin(az) * Math.cos(el) * 90); cam.lookAt(0, z.y, 0); cam.updateMatrixWorld();
        rt.viewport.set((q % FRAMES.x) * px, Math.floor(q / FRAMES.x) * px, px, px); rt.scissor.copy(rt.viewport); rt.scissorTest = true;
        r.setRenderTarget(rt, slot);
        r.clear();
        if (slot === sizes.value.length - 1 && q === FRAMES.x * FRAMES.y - 1) rt.texture.generateMipmaps = true;
        r.render(sc, cam);
      }
    }
    r.setRenderTarget(old); r.autoClear = auto; r.shadowMap.autoUpdate = sh; r.setClearColor(clear, ca);
    b.geo.dispose(); m.dispose();
  };

  /* ---------- tiles ---------- */
  const pk = { v: 0, s: 1, sy: 1 };
  const buildStand = (t: TileState): Stand => {
    const T = t.built!.inst.tree ?? new Float32Array(0), M = t.built!.inst.mini ?? new Float32Array(0), n = T.length / INST, m = M.length / INST, ox = t.u * RIDE_TILE, oz = -t.w * RIDE_TILE, season = ctx.season();
    const s: Stand = { t, key: t.key, x0: ox, x1: ox + RIDE_TILE, z0: oz - RIDE_TILE, z1: oz, n, f: new Float32Array(n * F), u: new Uint32Array(n * U), far: new Float32Array(n * F), wide: new Float32Array(n), tall: new Float32Array(n), dbh: new Float32Array(n), minis: m, mf: new Float32Array(m * F), mu: new Uint32Array(m * U) };
    for (let i = 0; i < n; i++) {
      const a = i * INST, o = i * F, kind = T[a + 5], seed = T[a + 6];
      pick(kind, T[a + 4], seed, pk); { const clip = T[a + 7] % 1; pk.s *= 1 - clip; pk.sy *= 1 - 0.75 * clip; }
      s.f[o] = T[a] + ox; s.f[o + 1] = T[a + 1]; s.f[o + 2] = T[a + 2] + oz; s.f[o + 3] = T[a + 3]; s.f[o + 4] = pk.s; s.f[o + 5] = pk.sy; s.f[o + 6] = pk.v; s.f[o + 7] = seed;
      for (let k = 0; k < F; k++) s.far[o + k] = s.f[o + k];
      s.far[o + 4] *= farScale[pk.v * 2]; s.far[o + 5] *= farScale[pk.v * 2 + 1]; s.far[o + 6] = farSlot(pk.v);
      dress(kind, seed, season, s.u, i * U);
      s.wide[i] = half[pk.v] * pk.s; s.tall[i] = top[pk.v] * pk.sy; s.dbh[i] = T[a + 4];
    }
    for (let i = 0; i < m; i++) {
      const a = i * INST, o = i * F, seed = M[a + 6], k = M[a + 5];
      s.mf[o] = M[a] + ox; s.mf[o + 1] = M[a + 1]; s.mf[o + 2] = M[a + 2] + oz; s.mf[o + 3] = M[a + 3]; s.mf[o + 4] = s.mf[o + 5] = M[a + 4]; s.mf[o + 6] = k; s.mf[o + 7] = seed;
      dressMini(k, seed, M[a + 7] > 0.5, season, s.mu, i * U);
    }
    return s;
  };

  /* ---------- choosing what to draw ---------- */
  const planes = new THREE.Frustum(), pv = new THREE.Matrix4();
  let ease = 1;
  const reach = () => { const q = ctx.q; return q.level === "low" ? [15, 48, 32, 38] : q.level === "standard" ? [26, 80, 60, 60] : q.level === "high" ? [46, 120, 95, 95] : [64, 175, 130, 130]; };
  const inside = (x: number, y: number, z: number, r: number) => { for (let i = 0; i < 6; i++) { const p = planes.planes[i]; if (p.normal.x * x + p.normal.y * y + p.normal.z * z + p.constant < -r) return false; } return true; };

  const rebuildFar = () => {
    farDirty = false;
    let n = 0;
    for (const s of stands.values()) n += s.n;
    if (n > far.cap) {
      const cap = Math.ceil(n * 1.3); far.geo.dispose(); far = new Batch(cap, qi, quad);
      if (oFar) oFar.geometry = far.geo;
    }
    if (!oFar) { oFar = mesh(far.geo, mFar, "trees:far"); oFar.receiveShadow = false; }
    // positions relative to where the group stands now
    const ax = group.position.x, az = group.position.z;
    far.begin();
    for (const s of stands.values()) for (let i = 0; i < s.n; i++) far.push(s.far, s.u, i, ax, az);
    far.end();
  };
  const mFar = setup(farMaterial(new THREE.MeshStandardMaterial({ roughness: 0.9, alphaToCoverage: msaa() }), { ...uNear }, atlas, sizes));

  const self: Forest = {
    leaves: null,
    counts: { near: 0, mid: 0, shadow: 0, far: 0, mini: 0 },
    async init(progress) {
      const an = Math.min(4, ctx.renderer.capabilities.getMaxAnisotropy());
      const [lv, bk, bh] = await Promise.all([strip("/ride/trees/leaves.webp", LAYERS), strip("/ride/trees/bark.webp", BARK_LAYERS), strip("/ride/trees/barkh.webp", BARK_LAYERS)]);
      leaves.value = self.leaves = arrayTexture(flip(lv, LAYERS, (d, o, s, i) => { d[o] = s[i]; d[o + 1] = s[i + 1]; d[o + 2] = s[i + 2]; d[o + 3] = 255; }), LAYERS, THREE.RepeatWrapping, an);
      const colour = flip(bk, BARK_LAYERS, (d, o, s, i) => { d[o] = s[i]; d[o + 1] = s[i + 1]; d[o + 2] = s[i + 2]; });
      flip(bh, BARK_LAYERS, (d, o, s, i) => { colour[o + 3] = s[i]; });
      bark.value = arrayTexture(colour, BARKS.length, THREE.RepeatWrapping, an);
      progress(0.3);
      /* grow the wood: a few milliseconds a tree, with room for the page to breathe */
      const near_ = new Store(NEAR_Q, VARIANTS), mid_ = new Store(MID_Q, VARIANTS), mini_ = new Store(MINI_Q, MINIS);
      for (let k = 0; k < SPECIES.length; k++) {
        for (let st = 0; st < STAGES.length; st++) {
          const v = k * STAGES.length + st, g = grow(k, st), b = bounds(g);
          writeNear(near_, v, g); writeMid(mid_, v, g);
          half[v] = b.half; top[v] = b.top;
          if (st) sizes.value[farSlot(v)].set(b.half, b.cy);
        }
        const v = k * STAGES.length;
        farScale[v * 2] = half[v] / half[v + 1]; farScale[v * 2 + 1] = top[v] / top[v + 1];
        progress(0.3 + (0.6 * (k + 1)) / SPECIES.length);
        await new Promise((ok) => setTimeout(ok));
      }
      writeMini(mini_);
      const tex = (s: Store) => { const t = new THREE.DataTexture(s.data as Uint32Array<ArrayBuffer>, STORE_W, s.rows, THREE.RGBAIntegerFormat, THREE.UnsignedIntType); t.internalFormat = "RGBA32UI"; t.needsUpdate = true; return t; };
      sNear.value = tex(near_); sMid.value = tex(mid_); sMini.value = tex(mini_);
      const px = ctx.q.level === "low" ? 64 : 128;
      rt = new THREE.WebGLArrayRenderTarget(px * FRAMES.x, px * FRAMES.y, SPECIES.length * FARS, { depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
      atlas.value = rt.texture;
      bake();
      // tiles that came in before the trees had grown
      for (const t of ctx.world.tiles()) if (t.built) self.onTile(t);
      progress(1);
    },
    onTile(t) { if (!sNear.value) return; stands.set(t.key, buildStand(t)); farDirty = true; },
    offTile(t) { if (stands.delete(t.key)) farDirty = true; },
    late() {
      if (!sNear.value) return;
      const cam = ctx.camera, p = cam.position;
      cam.updateMatrixWorld();
      planes.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      // numbers in the shader stay small near the camera
      const ax = Math.round(p.x / 400) * 400, az = Math.round(p.z / 400) * 400;
      if (ax !== group.position.x || az !== group.position.z) { group.position.set(ax, 0, az); group.updateMatrix(); group.updateMatrixWorld(true); farDirty = true; }
      if (farDirty) rebuildFar();
      eye.value.set(p.x - ax, p.y, p.z - az); wind.value.copy(L.wind.value); sun.value.copy(L.sunDir); day.value = 1 - L.night.value; snow.value = ctx.season() === "winter" ? Math.max(0.85, L.snow.value) : L.snow.value;
      const R = reach(), n1 = R[0] * ease, m1 = Math.max(n1 + 20, R[1] * ease), sh = R[2] * ease, k1 = R[3];
      band.value.set(n1 - Math.min(MARGIN, n1 * 0.4), n1, m1 - (ctx.q.level === "low" ? 9 : 22), m1); miniBand.value.set(k1 - 12, k1, 0, 0);
      near.begin(); mid.begin(); shade.begin(); mini.begin();
      const n0 = band.value.x, max = Math.max(m1, sh, k1);
      for (const s of stands.values()) {
        const dx = Math.max(s.x0 - p.x, 0, p.x - s.x1), dz = Math.max(s.z0 - p.z, 0, p.z - s.z1);
        if (dx * dx + dz * dz > max * max) continue;
        const f = s.f;
        for (let i = 0, o = 0; i < s.n; i++, o += F) {
          const x = f[o], z = f[o + 2], ex = x - p.x, ez = z - p.z, d2 = ex * ex + ez * ez;
          if (d2 > max * max) continue;
          const d = Math.sqrt(d2), r = s.wide[i], h = s.tall[i] * 0.5, y = f[o + 1] + h, see = inside(x, y, z, Math.max(r, h) * 1.15);
          if (see && d < n1) near.push(f, s.u, i, ax, az);
          if (see && d > n0 && d < m1) mid.push(f, s.u, i, ax, az);
          // a shadow can fall into the picture from a tree outside it
          if (d < sh && (see || d < 14 || inside(x, y, z, Math.max(r, h) + 16))) shade.push(f, s.u, i, ax, az);
        }
        const g = s.mf;
        for (let i = 0, o = 0; i < s.minis; i++, o += F) {
          const x = g[o], z = g[o + 2], d2 = (x - p.x) ** 2 + (z - p.z) ** 2;
          if (d2 < k1 * k1 && inside(x, g[o + 1] + 1.5, z, 3.2)) mini.push(g, s.mu, i, ax, az);
        }
      }
      near.end(); mid.end(); shade.end(); mini.end();
      shade.geo.instanceCount = shade.n;
      oNear.visible = near.n > 0; oMid.visible = mid.n > 0; oMini.visible = mini.n > 0; oShade.visible = shade.n > 0;
      // a dense wood draws its levels closer in, so that the cost stays flat
      const q = ctx.q.level, cn = q === "low" ? 4 : q === "standard" ? 12 : q === "high" ? 14 : 40, cm = q === "low" ? 34 : q === "standard" ? 90 : q === "high" ? 115 : 330;
      const load = Math.max(near.peak / cn, mid.peak / cm, shade.peak / (cm * 0.58));
      ease += (Math.max(0.35, Math.min(1, ease / Math.sqrt(Math.max(0.2, load)))) - ease) * (load > 1.6 ? 0.5 : 0.06);
      const c = self.counts; c.near = near.n; c.mid = mid.n; c.shadow = shade.n; c.far = far.n; c.mini = mini.n;
    },
    retune() {
      for (const m of [mNear, mMid, mMini, mFar]) if (m.alphaToCoverage !== msaa()) { m.alphaToCoverage = msaa(); m.needsUpdate = true; }
      ease = 1;
      bake();
      // the new season shows at once, not when the tiles have been built again
      if (season === ctx.season()) return;
      season = ctx.season();
      for (const s of stands.values()) stands.set(s.key, buildStand(s.t));
      farDirty = true;
    },
    each(x, z, r, f) {
      for (const s of stands.values()) {
        if (x < s.x0 - r || x > s.x1 + r || z < s.z0 - r || z > s.z1 + r) continue;
        for (let i = 0; i < s.n; i++) { const o = i * F, a = s.f[o], c = s.f[o + 2]; if ((a - x) ** 2 + (c - z) ** 2 < r * r) f(a, s.f[o + 1], c, s.dbh[i] / 200, s.tall[i], Math.floor(s.f[o + 6] / STAGES.length), s.f[o + 7]); }
      }
    },
    dispose() {
      ctx.scene.remove(group);
      for (const b of [near, mid, shade, mini, far]) b.geo.dispose();
      for (const m of [mNear, mMid, mMini, mFar, oShade.material as THREE.Material, oShade.customDepthMaterial!]) m.dispose();
      for (const t of [sNear, sMid, sMini, leaves, bark]) t.value?.dispose();
      rt?.dispose();
    },
  };
  return self;
}

const PETALS: RGB3[] = [[226, 180, 40], [196, 84, 40], [150, 60, 120], [214, 206, 196], [170, 40, 60], [120, 90, 170]];
function dressMini(k: number, seed: number, bloom: boolean, season: string, out: Uint32Array, o: number) {
  const g = 0.85 + 0.3 * fr(seed * 9.1), aut = season === "autumn", win = season === "winter";
  let a: RGB3 = [78, 104, 46], b: RGB3 = [50, 72, 34], c: RGB3 = [96, 82, 68], keep = 1, ever = 0;
  if (k === MINI.ivy) { if (aut) { a = fr(seed * 5) < 0.6 ? [124, 34, 26] : [140, 78, 32]; b = [96, 92, 40]; keep = 0.85; } else if (!win) { a = [66, 96, 42]; b = [42, 66, 32]; } else keep = 0; }
  else if (k === MINI.bed) { c = PETALS[Math.floor(fr(seed * 17.3) * PETALS.length)]; if (aut) { a = [122, 118, 52]; b = [92, 92, 44]; keep = 0.8; } if (win) { a = [120, 98, 66]; b = [92, 76, 54]; c = [104, 86, 62]; ever = 255; keep = 0.35; } }
  else if (k === MINI.sapling) { if (aut) { a = [196, 156, 48]; b = [130, 128, 48]; keep = 0.7; } else if (win) keep = 0; }
  // boxwood and yew stay green, spirea and burning bush turn
  else if (fr(seed * 3.7) < 0.45) ever = 255;
  else if (aut) { a = bloom ? [170, 44, 44] : [182, 122, 44]; b = bloom ? [120, 50, 40] : [116, 112, 46]; keep = 0.85; } else if (win) keep = 0;
  out[o] = pack(a[0] * g, a[1] * g, a[2] * g, keep * 255); out[o + 1] = pack(b[0] * g, b[1] * g, b[2] * g, ever); out[o + 2] = pack(c[0], c[1], c[2], 255); out[o + 3] = 0;
}
