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

/**
 * What the world shader (ride/modules/materials.ts) expects from each KIND.
 * Shared rules
 *   - Walls: u runs left → right seen from outside, v runs up (MeshWriter.quad and box do this). Metres unless said otherwise.
 *   - Flat ground (road, alley, plaza, grass): uv = (x east, y north) tile-local metres, rand 0. Texture sizes divide 200 m, so tiles
 *     join, and road paint finds the same asphalt. Sidewalks: u along the kerb, v away from it (slab joints every 1.5 m both ways).
 *   - Tint multiplies the photographed texture, sRGB; 255 = as photographed. Layers `plain`, `metalPaint`, `woodPaint`, `stucco`,
 *     `brickPainted`, `panel` are near white, so the tint is the colour you get. The others already have their real colour: tint gently.
 *   - ao (color.a) darkens ambient light, not the sun; snow and rain also avoid places with ao < 0.45 (porches, under stairs).
 *   - `rand` in style() is 0…1 and becomes an integer 0…255. To send an integer n, pass (n + 0.5) / 255.
 *
 * solid    rand: one value per building; shifts the texture and varies its tone a little, so neighbours differ. 0 = no shift.
 *          extra: 0 normal, 1 = sheltered (never gets snow or rain).
 * window   One quad per opening (sash, frame and muntins may be geometry in front). uv = metres from the pane's bottom-left corner.
 *          extra = pane size: min(15, round(w / 0.2) − 1) | min(15, round(h / 0.2) − 1) << 4   (0.2…3.2 m; 0 = unknown, read as 1 × 1.6 m).
 *          rand as integer = home * 4 + k: home 0…63 per dwelling (its windows light up together, same blinds and lamp colour),
 *          k 0…3 tells its windows apart (room, furniture, how far the blind is down). Tint = glass tint, normally white. Layer ignored.
 * shop     uv = metres; u from the left end of the whole shopfront, v from the shop's floor (a pane on a 0.5 m bulkhead starts at v = 0.5),
 *          so shelves line up across panes. extra = index in TRADES. rand: one per shop. Tint = white. Lit by opening hours; "vacant" stays dark.
 * glow     Tint = light colour; visible unlit by day. extra: 0 = standard lamp glass (night only); 1…200 = night only, strength extra / 20;
 *          201…255 = always on (signals, OPEN signs), strength (extra − 200) / 10. rand unused.
 * curtain  uv in CELLS, not metres: u = metres / module width (≈ 1.5), v = storeys from the base (integer = floor slab). rand per building.
 *          Tint and layer = spandrel and mullions. extra = frame | glass << 2 | homes << 4:
 *          frame 0 aluminium grid, 1 ribbon windows with opaque bands, 2 vertical fins, 3 flush glass; glass 0 neutral, 1 blue, 2 green, 3 bronze;
 *          homes 1 = condo tower (lit like homes, curtains) instead of offices.
 * facade   LOD 1: one quad per wall, layer and tint = wall material exactly as at LOD 0, rand = home base of the building (0…1).
 *          uv = metres: u from the wall's left end, v from the ground-floor level (v < 0 = foundation, no windows).
 *          extra = pattern | s << 4, pattern = STYLE value (below), storey height H = 2.6 + 0.2 s metres (s 0…15).
 *          The shader puts one opening in each bay B × storey H, centred. So nothing is cut at the ends, stretch uv a little:
 *          u end = B * max(1, round(length / B)), v end of the top storey = H * storeys; anything above that (parapet): a separate `solid` quad.
 *          pattern  B (m)  window w × h, sill (m), look
 *          0 plex            2.5   1.0 × 1.8  0.7   stone lintel and sill, white double hung; ground floor and up: one door in three bays
 *          1 greystone       2.4   1.05 × 2.0 0.6   segmental arch, stone surround
 *          2 brickRow        2.6   1.1 × 1.6  0.8   concrete sill
 *          3 walkup          3.2   1.9 × 1.4  0.9   sliding window; every third bay a balcony door with dark rail
 *          4 modernLow       3.0   1.8 × 1.7  0.7   dark frame
 *          5 condo           3.4   2.6 × 2.2  0.3   dark frame, panel strip, balcony every other bay
 *          6 towerGlass      1.5   use KIND.curtain; as a façade it is a plain glass grid
 *          7 towerConcrete   3.0   2.0 × 1.6  0.8   slab line each storey
 *          8 office          2.8   1.7 × 2.1  0.8   grouped, string course each storey, stone surround
 *          9 oldMontreal     2.4   0.95 × 1.7 0.7   small casements, stone surround, some with shutters
 *          10 industrial     4.0   2.9 × 2.4  0.8   steel sash with many panes, segmental arch
 *          11 warehouse      6.0   high strip 4.6 × 0.8 near the top of the storey
 *          12 civic          3.2   2.1 × 2.0  0.8   three lights, string course
 *          13 church         4.5   1.4 × tall pointed arch, stained glass (one storey: H is the whole height, s = 15 → 5.6; stretch v)
 *          14 shed           5.0   no windows; a garage door every bay
 *          15 shopfront      3.8   ground floor of shops: 3.1 × 2.3 glass, sill 0.45, signboard above; one storey high, its own quad.
 *          Rear walls: same style. Party walls: KIND.solid.
 * paint    Layer = the road underneath (asphalt, asphaltWorn, …), uv = ground uv as above (NOT along the stroke), tint = paint colour.
 *          Where the paint is worn off the shader draws that road, so no holes. extra = wear 0 (as new) … 255 (almost gone). rand 0.
 *          The vertex shader pulls paint and signs towards the camera: lifting them 5 mm is enough against z-fighting.
 * sign     uv = 0…1 in the runtime sign atlas. The module that owns the atlas sets `worldMaterial.userData.signAtlas.value = texture`
 *          (rgba, sRGB, straight alpha). Letters lie over the tint (= board colour). extra = how brightly it is lit at night,
 *          0 unlit … 255 bright box. Works at any size.
 */
export const KIND = {
  solid: 0,
  /** window pane: the shader fakes a room behind it */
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

interface Store { cap: number; icap: number; P: Float32Array; N: Int8Array; T: Float32Array; C: Uint8Array; M: Uint8Array; I: Uint32Array }
/** buffers of finished writers, largest last: a worker builds many tiles, and growing and collecting these was a third of its time */
const spare: Store[] = [];
const store = (cap: number, icap: number): Store => ({ cap, icap, P: new Float32Array(cap * 3), N: new Int8Array(cap * 4), T: new Float32Array(cap * 2), C: new Uint8Array(cap * 4), M: new Uint8Array(cap * 4), I: new Uint32Array(icap) });

export class MeshWriter {
  private cap: number; private icap: number;
  n = 0; ni = 0;
  private P: Float32Array; private N: Int8Array; private T: Float32Array;
  private C: Uint8Array; private M: Uint8Array; private I: Uint32Array;
  /* current state, set through style() */
  private layer = 0; private kind = 0; private rand = 0; private extra = 0; private r = 255; private g = 255; private b = 255; private ao = 255;

  /** `big` = expect a lot: takes the largest spare buffers there are */
  constructor(big = false) {
    const s = (big ? spare.pop() : spare.shift()) ?? store(1024, 2048);
    this.cap = s.cap; this.icap = s.icap; this.P = s.P; this.N = s.N; this.T = s.T; this.C = s.C; this.M = s.M; this.I = s.I;
  }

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
  /** copies out what was written; the writer is spent after this, its buffers go to the next one */
  finish(): MeshData {
    const d = {
      position: this.P.slice(0, this.n * 3), normal: this.N.slice(0, this.n * 4), uv: this.T.slice(0, this.n * 2),
      color: this.C.slice(0, this.n * 4), mat: this.M.slice(0, this.n * 4), index: this.I.slice(0, this.ni),
    };
    this.release();
    return d;
  }
  /** the raw buffers, valid until release() */
  get raw(): MeshData { return { position: this.P, normal: this.N, uv: this.T, color: this.C, mat: this.M, index: this.I }; }
  release() {
    let k = 0;
    while (k < spare.length && spare[k].cap < this.cap) k++;
    spare.splice(k, 0, { cap: this.cap, icap: this.icap, P: this.P, N: this.N, T: this.T, C: this.C, M: this.M, I: this.I });
    if (spare.length > 8) spare.shift();
    this.n = this.ni = this.cap = this.icap = 0;
  }
  private grow() {
    this.cap *= 2;
    const g = <T extends Float32Array | Int8Array | Uint8Array>(a: T, k: number): T => { const t = new (a.constructor as new (n: number) => T)(this.cap * k); t.set(a as never); return t; };
    this.P = g(this.P, 3); this.N = g(this.N, 4); this.T = g(this.T, 2); this.C = g(this.C, 4); this.M = g(this.M, 4);
  }
}
