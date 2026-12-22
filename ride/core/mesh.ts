/**
 * MeshWriter: how the tile worker bakes static geometry. Everything static in
 * a tile that uses the shared world material ends up in one buffer and one
 * draw call.
 *
 *   position f32×3   relative to the tile's SW corner: x east, y up (absolute metres), z = −north
 *   normal   i8×4
 *   uv       f32×2   metres along the surface; textures tile in real units
 *   color    u8×4    rgb tint (sRGB, 255 = as photographed) + a = baked occlusion (255 = open)
 *   mat      u8×4    texture layer (MAT), kind (KIND), random, extra
 */
export const MAT = {
  brickRed: 0, brickBrown: 1, brickBuff: 2, brickPainted: 3, greystone: 4, limestone: 5, concrete: 6, stucco: 7,
  asphalt: 8, asphaltWorn: 9, sidewalk: 10, paver: 11, cobble: 12, gravel: 13, grass: 14, soil: 15,
  roofTar: 16, slate: 17, metalSheet: 18, metalPaint: 19, wood: 20, woodPaint: 21, copper: 22, granite: 23,
  leaves: 24, forest: 25, sand: 26, rubber: 27, plain: 28, tiles: 29, panel: 30, rock: 31,
} as const;
export type Mat = (typeof MAT)[keyof typeof MAT];

export const KIND = {
  solid: 0,
  /** window pane: the shader fakes a room behind it; `rand` picks the room, uv is 0…1 over the pane × its size in metres */
  window: 1,
  /** shop window: a deeper, lit interior; `extra` = trade index */
  shop: 2,
  /** glows with `light.night` (lit signs, lamps); tint is the colour */
  glow: 3,
  /** curtain-wall glass: whole façade cell per 1 uv */
  curtain: 4,
  /** LOD 1 façade: the shader draws windows on a flat wall; uv = metres, `extra` = pattern */
  facade: 5,
  /** road paint: worn, slightly retroreflective */
  paint: 6,
  /** lettering: uv addresses the runtime sign atlas */
  sign: 7,
} as const;
export type MatKind = (typeof KIND)[keyof typeof KIND];

export interface MeshData {
  position: Float32Array; normal: Int8Array; uv: Float32Array; color: Uint8Array; mat: Uint8Array; index: Uint32Array;
}
export type RGB = readonly [number, number, number];
type V3 = readonly [number, number, number];

export class MeshWriter {
  private cap = 1024; private icap = 2048;
  n = 0; ni = 0;
  private P = new Float32Array(this.cap * 3); private N = new Int8Array(this.cap * 4); private T = new Float32Array(this.cap * 2);
  private C = new Uint8Array(this.cap * 4); private M = new Uint8Array(this.cap * 4); private I = new Uint32Array(this.icap);
  /* current state, set through style() */
  private layer = 0; private kind = 0; private rand = 0; private extra = 0; private r = 255; private g = 255; private b = 255; private ao = 255;

  /** material state for everything that follows */
  style(layer: Mat, tint: RGB = [255, 255, 255], o: { kind?: MatKind; rand?: number; extra?: number; ao?: number } = {}): this {
    this.layer = layer; [this.r, this.g, this.b] = tint;
    this.kind = o.kind ?? 0; this.rand = Math.floor((o.rand ?? 0) * 255); this.extra = o.extra ?? 0; this.ao = Math.round((o.ao ?? 1) * 255);
    return this;
  }
  /** occlusion (0…1) for the vertices that follow */
  shade(ao: number): this { this.ao = Math.round(ao * 255); return this; }

  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number): number {
    if (this.n === this.cap) this.grow();
    const i = this.n++;
    this.P[i * 3] = x; this.P[i * 3 + 1] = y; this.P[i * 3 + 2] = z;
    this.N[i * 4] = nx * 127; this.N[i * 4 + 1] = ny * 127; this.N[i * 4 + 2] = nz * 127;
    this.T[i * 2] = u; this.T[i * 2 + 1] = v;
    this.C[i * 4] = this.r; this.C[i * 4 + 1] = this.g; this.C[i * 4 + 2] = this.b; this.C[i * 4 + 3] = this.ao;
    this.M[i * 4] = this.layer; this.M[i * 4 + 1] = this.kind; this.M[i * 4 + 2] = this.rand; this.M[i * 4 + 3] = this.extra;
    return i;
  }
  tri(a: number, b: number, c: number): this {
    if (this.ni + 3 > this.icap) { this.icap *= 2; const t = new Uint32Array(this.icap); t.set(this.I); this.I = t; }
    this.I[this.ni++] = a; this.I[this.ni++] = b; this.I[this.ni++] = c;
    return this;
  }
  /** counter-clockwise from outside; uv in metres from corner a unless given as [u0, v0, u1, v1] */
  quad(a: V3, b: V3, c: V3, d: V3, uv?: readonly [number, number, number, number]): this {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const [u0, v0, u1, v1] = uv ?? [0, 0, Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz)];
    const i = this.vert(a[0], a[1], a[2], nx, ny, nz, u0, v0);
    this.vert(b[0], b[1], b[2], nx, ny, nz, u1, v0); this.vert(c[0], c[1], c[2], nx, ny, nz, u1, v1); this.vert(d[0], d[1], d[2], nx, ny, nz, u0, v1);
    return this.tri(i, i + 1, i + 2).tri(i, i + 2, i + 3);
  }
  /**
   * box in a local frame: origin o, unit axis (ax, az) along its length in the ground plane, y up.
   * Spans l0…l1 along the axis, y0…y1 up, d0…d1 across (across = axis turned 90° clockwise seen from above).
   * `skip` leaves faces out: "t" top, "b" bottom, "f" d1 side, "k" d0 side, "l" l0 end, "r" l1 end.
   */
  box(o: V3, ax: number, az: number, l0: number, l1: number, y0: number, y1: number, d0: number, d1: number, skip = "b"): this {
    const cx = -az, cz = ax;
    const p = (l: number, y: number, d: number): V3 => [o[0] + ax * l + cx * d, o[1] + y, o[2] + az * l + cz * d];
    const has = (k: string) => !skip.includes(k);
    if (has("f")) this.quad(p(l0, y0, d1), p(l1, y0, d1), p(l1, y1, d1), p(l0, y1, d1), [l0, y0, l1, y1]);
    if (has("k")) this.quad(p(l1, y0, d0), p(l0, y0, d0), p(l0, y1, d0), p(l1, y1, d0), [-l1, y0, -l0, y1]);
    if (has("l")) this.quad(p(l0, y0, d0), p(l0, y0, d1), p(l0, y1, d1), p(l0, y1, d0), [d0, y0, d1, y1]);
    if (has("r")) this.quad(p(l1, y0, d1), p(l1, y0, d0), p(l1, y1, d0), p(l1, y1, d1), [-d1, y0, -d0, y1]);
    if (has("t")) this.quad(p(l0, y1, d1), p(l1, y1, d1), p(l1, y1, d0), p(l0, y1, d0), [l0, d0, l1, d1]);
    if (has("b")) this.quad(p(l0, y0, d0), p(l1, y0, d0), p(l1, y0, d1), p(l0, y0, d1), [l0, d0, l1, d1]);
    return this;
  }
  /** round bar between two points */
  bar(a: V3, b: V3, r: number, seg = 6): this {
    let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const L = Math.hypot(dx, dy, dz) || 1; dx /= L; dy /= L; dz /= L;
    const up: V3 = Math.abs(dy) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let ux = dy * up[2] - dz * up[1], uy = dz * up[0] - dx * up[2], uz = dx * up[1] - dy * up[0];
    const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
    const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
    const base = this.n;
    for (let k = 0; k <= seg; k++) {
      const t = (k / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      const nx = ux * c + vx * s, ny = uy * c + vy * s, nz = uz * c + vz * s;
      this.vert(a[0] + nx * r, a[1] + ny * r, a[2] + nz * r, nx, ny, nz, (k / seg) * Math.PI * 2 * r, 0);
      this.vert(b[0] + nx * r, b[1] + ny * r, b[2] + nz * r, nx, ny, nz, (k / seg) * Math.PI * 2 * r, L);
    }
    for (let k = 0; k < seg; k++) { const i = base + k * 2; this.tri(i, i + 2, i + 3).tri(i, i + 3, i + 1); }
    return this;
  }
  finish(): MeshData {
    return {
      position: this.P.slice(0, this.n * 3), normal: this.N.slice(0, this.n * 4), uv: this.T.slice(0, this.n * 2),
      color: this.C.slice(0, this.n * 4), mat: this.M.slice(0, this.n * 4), index: this.I.slice(0, this.ni),
    };
  }
  private grow() {
    this.cap *= 2;
    const g = <T extends Float32Array | Int8Array | Uint8Array>(a: T, k: number): T => { const t = new (a.constructor as new (n: number) => T)(this.cap * k); t.set(a as never); return t; };
    this.P = g(this.P, 3); this.N = g(this.N, 4); this.T = g(this.T, 2); this.C = g(this.C, 4); this.M = g(this.M, 4);
  }
}
