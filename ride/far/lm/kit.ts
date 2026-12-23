/**
 * Modelling kit for landmarks: walls with real openings, columns, domes, stairs, all baked with the world material.
 * Local frame: x to the front, y up from the site's ground, z to the right of someone looking out of the front door.
 */
import { KIND, MAT, MeshWriter, type Mat, type MeshData, type RGB } from "../../core/mesh";

export type V = readonly [number, number, number];
export interface Sty { m: Mat; c: RGB }
export const st = (m: Mat, c: RGB = [255, 255, 255]): Sty => ({ m, c });
export type OpKind = "win" | "door" | "dark" | "glass" | "stain" | "none";
/** an opening: middle and width along the wall, sill and height, head (0 flat, 1 round, 2 pointed), what fills it */
export interface Op { c: number; w: number; y: number; h: number; a?: 0 | 1 | 2; t?: OpKind; d?: number; trim?: Sty; n?: number }
export interface LmPart {
  key: string; mesh: MeshData;
  /** floodlight per vertex, rgb and strength */
  flood: Uint8Array;
  /** walls x0, z0, x1, z1, top and posts x, z, r, top: local, heights over the site's ground */
  seg: number[]; cir: number[];
}
const DOOR: RGB = [70, 44, 30];

export class Kit {
  readonly m = new MeshWriter(true);
  readonly seg: number[] = []; readonly cir: number[] = [];
  private marks: Array<{ n: number; c: RGB; y0: number; y1: number; k: number }> = [];
  private cur: Sty = st(MAT.limestone);
  private seed = 1; rand = 0.5;
  use(s: Sty, ao = 1): this { this.cur = s; this.m.style(s.m, s.c, { ao, rand: this.rand }); return this; }
  /** floodlit from here on: strongest at y0, a third left at y1; k 0 turns it off */
  flood(c: RGB, k: number, y0 = 0, y1 = 40): this { this.marks.push({ n: this.m.n, c, y0, y1, k }); return this; }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }

  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, skip = "b"): this { this.m.box([0, 0, 0], 1, 0, x0, x1, y0, y1, z0, z1, skip); return this; }
  /** a box others can run into */
  block(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, skip = "b"): this { this.fence([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y1); return this.box(x0, x1, y0, y1, z0, z1, skip); }
  fence(p: Array<[number, number]>, top: number, closed = true) { for (let i = 0; i < p.length - (closed ? 0 : 1); i++) { const a = p[i], b = p[(i + 1) % p.length]; this.seg.push(a[0], a[1], b[0], b[1], top); } }
  bar(a: V, b: V, r: number, seg = 6): this { this.m.bar(a, b, r, seg); return this; }
  tri(a: V, b: V, c: V): this { this.m.quad(a, b, c, c); return this; }
  quad(a: V, b: V, c: V, d: V): this { this.m.quad(a, b, c, d); return this; }

  /**
   * Wall from a to b (x, z), left to right seen from outside. Openings measure from the wall's middle.
   * `solid` leaves it out of the collisions (upper storeys, projections).
   */
  wall(a: readonly [number, number], b: readonly [number, number], y0: number, y1: number, ops: Op[] = [], o: { ghost?: boolean; fac?: number; n?: number } = {}): this {
    const m = this.m, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, nx = -uz, nz = ux, s = this.cur;
    const P = (l: number, y: number, d = 0): V => [a[0] + ux * l + nx * d, y, a[1] + uz * l + nz * d];
    if (!o.ghost && y0 < 1.5) this.seg.push(a[0], a[1], b[0], b[1], y1);
    const style = (q: Sty, ao = 1) => m.style(q.m, q.c, { rand: this.rand, ao });
    style(s);
    if (o.fac !== undefined) { // a plain wall whose windows the shader draws: o.n storeys of pattern o.fac
      const n = o.n ?? Math.max(1, Math.round((y1 - y0) / 3.6)), code = Math.max(0, Math.min(15, Math.round(((y1 - y0) / n - 2.6) / 0.2))), H = 2.6 + 0.2 * code, B = [2.5, 2.4, 2.6, 3.2, 3, 3.4, 1.5, 3, 2.8, 2.4, 4, 6, 3.2, 4.5, 5, 3.8][o.fac];
      m.style(s.m, s.c, { kind: KIND.facade, rand: this.rand, extra: o.fac | (code << 4) });
      m.quad(P(0, y0), P(L, y0), P(L, y1), P(0, y1), [0, 0, B * Math.max(1, Math.round(L / B)), n * H]);
      return this;
    }
    // rows of windows that do not stand in line: cut the wall between two of them, where nothing is in the way
    if (ops.some((p, i) => ops.some((q, k) => k < i && (Math.abs(p.c - q.c) > 5e-4 || Math.abs(p.w - q.w) > 5e-4) && Math.abs(p.c - q.c) < (p.w + q.w) / 2 - 0.01))) {
      const cut = ops.map((p) => p.y).sort((p, q) => p - q).find((y) => ops.some((p) => p.y < y - 1e-3) && !ops.some((p) => p.y < y - 1e-3 && p.y + p.h > y + 1e-3));
      if (cut !== undefined) {
        this.wall(a, b, y0, cut, ops.filter((p) => p.y < cut - 1e-3), { ghost: true }); this.cur = s;
        return this.wall(a, b, cut, y1, ops.filter((p) => p.y >= cut - 1e-3), { ghost: true });
      }
    }
    const cols = new Map<string, Op[]>();
    for (const p of ops) { const k = `${p.c.toFixed(3)},${p.w.toFixed(3)}`; const l = cols.get(k); if (l) l.push(p); else cols.set(k, [p]); }
    let at = 0;
    for (const col of [...cols.values()].sort((p, q) => p[0].c - q[0].c)) {
      const l0 = L / 2 + col[0].c - col[0].w / 2, l1 = l0 + col[0].w;
      if (l0 < at - 0.01 || l1 > L + 0.01) continue;
      if (l0 > at + 0.01) m.quad(P(at, y0), P(l0, y0), P(l0, y1), P(at, y1), [at, y0, l0, y1]);
      let y = y0;
      for (const p of col.sort((p, q) => p.y - q.y)) {
        if (p.y > y + 0.01) m.quad(P(l0, y), P(l1, y), P(l1, p.y), P(l0, p.y), [l0, y, l1, p.y]);
        this.opening(P, p, l0, l1, s, style); style(s); y = p.y + p.h;
      }
      if (y < y1 - 0.01) m.quad(P(l0, y), P(l1, y), P(l1, y1), P(l0, y1), [l0, y, l1, y1]);
      at = l1;
    }
    if (at < L - 0.01) m.quad(P(at, y0), P(L, y0), P(L, y1), P(at, y1), [at, y0, L, y1]);
    return this;
  }
  private opening(P: (l: number, y: number, d?: number) => V, p: Op, l0: number, l1: number, s: Sty, style: (s: Sty, ao?: number) => unknown) {
    const m = this.m, w = l1 - l0, top = p.y + p.h, kind = p.a ?? 0, D = -(p.d ?? 0.35), n = kind ? Math.max(4, Math.min(12, Math.round(w * 3)) & ~1) : 0;
    const rise = kind === 1 ? w / 2 : kind === 2 ? Math.min(w * 0.95, p.h * 0.6) : 0, sp = top - rise;
    const head: Array<[number, number]> = [];
    for (let i = 0; i <= n; i++) { const t = (i / (n || 1)) * 2 - 1; head.push([l0 + ((t + 1) / 2) * w, kind === 1 ? sp + rise * Math.sqrt(Math.max(0, 1 - t * t)) : sp + rise * (1 - Math.abs(t) ** 1.7)]); }
    style(s);
    if (kind) for (let i = 0; i < n; i++) { const [a, ya] = head[i], [b, yb] = head[i + 1]; m.quad(P(a, ya), P(b, yb), P(b, top), P(a, top), [a, ya, b, top]); }
    style(p.trim ?? s, 0.7);
    m.quad(P(l0, p.y, 0), P(l0, p.y, D), P(l0, sp, D), P(l0, sp, 0)).quad(P(l1, p.y, D), P(l1, p.y, 0), P(l1, sp, 0), P(l1, sp, D)).quad(P(l0, p.y, 0), P(l1, p.y, 0), P(l1, p.y, D), P(l0, p.y, D));
    if (kind) for (let i = 0; i < n; i++) { const [a, ya] = head[i], [b, yb] = head[i + 1]; m.quad(P(a, ya, D), P(b, yb, D), P(b, yb, 0), P(a, ya, 0)); }
    else m.quad(P(l0, top, D), P(l1, top, D), P(l1, top, 0), P(l0, top, 0));
    if (p.trim) { // a raised surround
      style(p.trim); const t = 0.22, e = 0.09, bar = (a0: number, b0: number, a1: number, b1: number) => { m.quad(P(a0, b0, e), P(a1, b0, e), P(a1, b1, e), P(a0, b1, e)).quad(P(a0, b0, 0), P(a0, b0, e), P(a0, b1, e), P(a0, b1, 0)).quad(P(a1, b0, e), P(a1, b0, 0), P(a1, b1, 0), P(a1, b1, e)).quad(P(a0, b1, e), P(a1, b1, e), P(a1, b1, 0), P(a0, b1, 0)); };
      bar(l0 - t, p.y, l0, sp); bar(l1, p.y, l1 + t, sp);
      if (kind) for (let i = 0; i < n; i++) { const [a, ya] = head[i], [b, yb] = head[i + 1]; m.quad(P(a, ya, e), P(b, yb, e), P(b, yb + t, e), P(a, ya + t, e)).quad(P(a, ya + t, e), P(b, yb + t, e), P(b, yb + t, 0), P(a, ya + t, 0)); }
      else bar(l0 - t, top, l1 + t, top + t);
      if (p.y > 0.4) { style(p.trim); const a = P(l0 - t, p.y, 0), b = P(l1 + t, p.y, 0); m.quad(P(l0 - t, p.y - 0.18, 0.2), P(l1 + t, p.y - 0.18, 0.2), P(l1 + t, p.y, 0.2), P(l0 - t, p.y, 0.2)).quad(P(l0 - t, p.y, 0.2), P(l1 + t, p.y, 0.2), b, a); }
    }
    const t = p.t ?? "win";
    if (t === "none") return;
    const fan = (y0: number) => { // the filled shape, flat at depth D
      m.quad(P(l0, y0, D), P(l1, y0, D), P(l1, sp, D), P(l0, sp, D));
      if (kind) for (let i = 0; i < n; i++) { const [a, ya] = head[i], [b, yb] = head[i + 1]; m.quad(P(a, sp, D), P(b, sp, D), P(b, yb, D), P(a, ya, D)); }
    };
    if (t === "dark") { m.style(MAT.plain, [26, 26, 28], { ao: 0.5 }); fan(p.y); return; }
    if (t === "stain") { // leaded glass, faintly lit from inside after dark
      m.style(MAT.plain, [104, 58, 30], { kind: KIND.glow, extra: 14 }); fan(p.y);
      style(p.trim ?? s, 0.8); const k = Math.max(1, Math.round(w / 1.3)); for (let i = 1; i < k; i++) { const l = l0 + (w * i) / k; this.mull(P, l - 0.07, l + 0.07, p.y, sp, D); }
      for (let y = p.y + 2.2; y < sp; y += 2.2) this.mull(P, l0, l1, y - 0.05, y + 0.05, D);
      return;
    }
    if (t === "door") { // two leaves with panels, a glazed head above
      const dh = Math.min(p.h - rise * 0.6, 2.9, sp - p.y > 0.5 ? sp - p.y : 2.9), leaves = Math.max(1, Math.round(w / 1.15));
      if (top - p.y - dh > 0.1) { m.style(MAT.plain, [120, 96, 74], { kind: KIND.glow, extra: 34 }); m.quad(P(l0, p.y + dh, D), P(l1, p.y + dh, D), P(l1, sp, D), P(l0, sp, D)); if (kind) for (let i = 0; i < n; i++) { const [a, ya] = head[i], [b, yb] = head[i + 1]; m.quad(P(a, sp, D), P(b, sp, D), P(b, yb, D), P(a, ya, D)); } }
      for (let i = 0; i < leaves; i++) {
        const a = l0 + (w * i) / leaves + 0.03, b = l0 + (w * (i + 1)) / leaves - 0.03;
        m.style(MAT.woodPaint, DOOR, { ao: 0.9 }); m.quad(P(a, p.y, D + 0.04), P(b, p.y, D + 0.04), P(b, p.y + dh, D + 0.04), P(a, p.y + dh, D + 0.04));
        m.style(MAT.woodPaint, [92, 60, 42], { ao: 0.8 }); for (const [q0, q1] of [[0.1, 0.42], [0.48, 0.92]]) m.quad(P(a + 0.14, p.y + dh * q0, D + 0.07), P(b - 0.14, p.y + dh * q0, D + 0.07), P(b - 0.14, p.y + dh * q1, D + 0.07), P(a + 0.14, p.y + dh * q1, D + 0.07));
        m.style(MAT.metalPaint, [196, 164, 92]); const h = i & 1 ? a + 0.1 : b - 0.1; m.quad(P(h - 0.025, p.y + 0.95, D + 0.1), P(h + 0.025, p.y + 0.95, D + 0.1), P(h + 0.025, p.y + 1.3, D + 0.1), P(h - 0.025, p.y + 1.3, D + 0.1));
      }
      return;
    }
    // panes no larger than the shader's rooms, bars between
    const nx = Math.max(1, p.n ?? Math.ceil(w / (t === "glass" ? 2.6 : 1.3))), ny = Math.max(1, Math.ceil((sp - p.y) / (t === "glass" ? 3 : 1.7))), pw = w / nx, ph = (sp - p.y) / ny, home = Math.floor(this.rnd() * 63);
    m.style(MAT.plain, [255, 255, 255], { kind: KIND.window, rand: (home * 4 + 0.5) / 255, extra: Math.max(0, Math.min(15, Math.round(pw / 0.2) - 1)) | (Math.max(0, Math.min(15, Math.round(ph / 0.2) - 1)) << 4) });
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) m.quad(P(l0 + i * pw, p.y + j * ph, D), P(l0 + (i + 1) * pw, p.y + j * ph, D), P(l0 + (i + 1) * pw, p.y + (j + 1) * ph, D), P(l0 + i * pw, p.y + (j + 1) * ph, D), [0, 0, pw, ph]);
    if (kind) for (let i = 0; i < n; i++) { const [a, ya] = head[i], [b, yb] = head[i + 1]; m.quad(P(a, sp, D), P(b, sp, D), P(b, yb, D), P(a, ya, D), [0.3, 1, 0.5, 1.2]); }
    m.style(MAT.metalPaint, t === "glass" ? [52, 54, 58] : [224, 222, 214]);
    for (let i = 0; i <= nx; i++) this.mull(P, l0 + i * pw - 0.04, l0 + i * pw + 0.04, p.y, sp, D);
    for (let j = 0; j <= ny; j++) this.mull(P, l0, l1, p.y + j * ph - 0.04, p.y + j * ph + 0.04, D);
  }
  private mull(P: (l: number, y: number, d?: number) => V, a: number, b: number, y0: number, y1: number, D: number) { const e = D + 0.07; this.m.quad(P(a, y0, e), P(b, y0, e), P(b, y1, e), P(a, y1, e)); }

  /** four walls: f faces +x, k −x, r +z, l −z; openings by side */
  room(x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, ops: { f?: Op[]; k?: Op[]; r?: Op[]; l?: Op[] } = {}, o: { ghost?: boolean; fac?: number; n?: number; skip?: string } = {}): this {
    const has = (c: string) => !o.skip?.includes(c), w = (a: [number, number], b: [number, number], p?: Op[]) => { const s = this.cur; this.wall(a, b, y0, y1, p, p?.length ? { ...o, fac: undefined } : o); this.cur = s; };
    if (has("f")) w([x1, z1], [x1, z0], ops.f); if (has("k")) w([x0, z0], [x0, z1], ops.k); if (has("r")) w([x0, z1], [x1, z1], ops.r); if (has("l")) w([x1, z0], [x0, z0], ops.l);
    this.use(this.cur); return this;
  }
  /** string course or cornice all round a rectangle */
  band(x0: number, x1: number, z0: number, z1: number, y: number, h: number, e: number): this { return this.box(x0 - e, x1 + e, y, y + h, z0 - e, z1 + e, ""); }
  lid(x0: number, x1: number, z0: number, z1: number, y: number): this { this.m.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]); return this; }
  /** turned shape round an upright axis: [radius, height] from bottom to top */
  lathe(x: number, z: number, p: Array<[number, number]>, seg = 16, a0 = 0, a1 = Math.PI * 2): this {
    const m = this.m; let run = 0;
    for (let i = 1; i < p.length; i++) {
      const [r0, y0] = p[i - 1], [r1, y1] = p[i], l = Math.hypot(r1 - r0, y1 - y0); if (l < 1e-4) continue;
      const ny = (r0 - r1) / l, nr = (y1 - y0) / l, base = m.n;
      for (let k = 0; k <= seg; k++) { const a = a0 + ((a1 - a0) * k) / seg, c = Math.cos(a), s = Math.sin(a), u = a * Math.max(r0, r1); m.vert(x + c * r0, y0, z + s * r0, c * nr, ny, s * nr, -u, run); m.vert(x + c * r1, y1, z + s * r1, c * nr, ny, s * nr, -u, run + l); }
      for (let k = 0; k < seg; k++) { const q = base + k * 2; m.tri(q, q + 1, q + 3).tri(q, q + 3, q + 2); }
      run += l;
    }
    return this;
  }
  dome(x: number, z: number, y: number, r: number, h: number, seg = 24, rings = 8, r1 = 0): this { const p: Array<[number, number]> = []; for (let i = 0; i <= rings; i++) { const t = (i / rings) * Math.PI / 2; p.push([Math.max(r1, r * Math.cos(t)), y + h * Math.sin(t)]); } return this.lathe(x, z, p, seg); }
  /** a column with base and capital; order 0 plain, 1 Doric, 2 leafy */
  column(x: number, z: number, y0: number, h: number, r: number, order: 0 | 1 | 2 = 1, seg = 14): this {
    const y1 = y0 + h;
    if (y0 < 1.5) this.cir.push(x, z, r * 1.2, y1);
    if (!order) return this.lathe(x, z, [[r, y0], [r, y1]], seg);
    this.box(x - r * 1.4, x + r * 1.4, y0, y0 + r * 0.45, z - r * 1.4, z + r * 1.4);
    const cap = order === 2 ? r * 2.2 : r * 0.8;
    this.lathe(x, z, [[r * 1.32, y0 + r * 0.45], [r * 1.32, y0 + r * 0.7], [r * 1.05, y0 + r * 0.95], [r, y0 + h * 0.33], [r * 0.85, y1 - cap - r * 0.4], [r * 0.95, y1 - cap - r * 0.3], [r * 0.95, y1 - cap - r * 0.15], [r * 0.85, y1 - cap], ...(order === 2 ? [[r * 1.12, y1 - cap * 0.62], [r * 0.95, y1 - cap * 0.58], [r * 1.35, y1 - r * 0.45]] as Array<[number, number]> : [[r * 1.25, y1 - r * 0.4]] as Array<[number, number]>)], seg);
    return this.box(x - r * 1.4, x + r * 1.4, y1 - r * 0.45, y1, z - r * 1.4, z + r * 1.4, "");
  }
  /** ridge along x (or z), gable ends closed in the wall's own style */
  gable(x0: number, x1: number, z0: number, z1: number, y: number, h: number, roof: Sty, ends?: Sty, along: "x" | "z" = "x", eave = 0.4): this {
    const X = along === "x", c = X ? (z0 + z1) / 2 : (x0 + x1) / 2, m = this.m, k = h / ((X ? z1 - z0 : x1 - x0) / 2) * eave;
    this.use(roof);
    if (X) m.quad([x0, y - k, z1 + eave], [x1, y - k, z1 + eave], [x1, y + h, c], [x0, y + h, c]).quad([x1, y - k, z0 - eave], [x0, y - k, z0 - eave], [x0, y + h, c], [x1, y + h, c]);
    else m.quad([x1 + eave, y - k, z1], [x1 + eave, y - k, z0], [c, y + h, z0], [c, y + h, z1]).quad([x0 - eave, y - k, z0], [x0 - eave, y - k, z1], [c, y + h, z1], [c, y + h, z0]);
    if (ends) { this.use(ends); if (X) this.tri([x1, y, z1], [x1, y, z0], [x1, y + h, c]).tri([x0, y, z0], [x0, y, z1], [x0, y + h, c]); else this.tri([x0, y, z1], [x1, y, z1], [c, y + h, z1]).tri([x1, y, z0], [x0, y, z0], [c, y + h, z0]); }
    return this;
  }
  /** four slopes to a smaller flat or a point */
  hip(x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, i: number, k = i): this {
    const m = this.m, X0 = x0 + i, X1 = x1 - i, Z0 = z0 + k, Z1 = z1 - k;
    m.quad([x0, y0, z1], [x1, y0, z1], [X1, y1, Z1], [X0, y1, Z1]).quad([x1, y0, z1], [x1, y0, z0], [X1, y1, Z0], [X1, y1, Z1]).quad([x1, y0, z0], [x0, y0, z0], [X0, y1, Z0], [X1, y1, Z0]).quad([x0, y0, z0], [x0, y0, z1], [X0, y1, Z1], [X0, y1, Z0]);
    if (X1 - X0 > 0.05 && Z1 - Z0 > 0.05) this.lid(X0, X1, Z0, Z1, y1);
    return this;
  }
  /** a square spike */
  spike(x: number, z: number, y: number, r: number, h: number): this { return this.hip(x - r, x + r, z - r, z + r, y, y + h, r); }
  /** flight going up towards −x from x1 at y0 to x0 at y1 */
  steps(x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, foot = 1.5): this {
    const n = Math.max(1, Math.round((y1 - y0) / 0.165)), d = (x1 - x0) / n, h = (y1 - y0) / n;
    for (let i = 0; i < n; i++) this.box(x0, x1 - i * d, i ? y0 + i * h - 0.02 : y0 - foot, y0 + (i + 1) * h, z0, z1, i ? "bk" : "b");
    this.fence([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y1); return this;
  }
  /** posts and a rail along a line of points */
  rail(p: V[], h = 1, gap = 0.28, r = 0.07): this {
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1], b = p[i], L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(L / gap)), q = (k: number, y: number): V => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k + y, a[2] + (b[2] - a[2]) * k];
      const ux = (b[0] - a[0]) / L, uz = (b[2] - a[2]) / L;
      for (const y of [0.08, h]) this.m.box([a[0], (a[1] + b[1]) / 2, a[2]], ux, uz, 0, L, y - 0.08, y + 0.04, -0.13, 0.13, "");
      for (let k = 0; k <= n; k++) this.m.bar(q(k / n, 0.1), q(k / n, h - 0.05), r, 4);
      this.seg.push(a[0], a[2], b[0], b[2], a[1] + h);
    }
    return this;
  }
  /** lettering from the landmarks' own atlas: rows of 1/8, on a wall facing +x */
  sign(row: number, x: number, y0: number, y1: number, z0: number, z1: number, board: RGB, lit: number, open = false, u = 1): this {
    this.m.style(MAT.plain, board, { kind: KIND.sign, extra: lit, rand: open ? 1 : 0 });
    this.m.quad([x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1], [0, 1 - (row + 1) / 8, u, 1 - row / 8]); return this;
  }
  glow(c: RGB, extra: number): this { this.m.style(MAT.plain, c, { kind: KIND.glow, extra }); return this; }
  curtain(s: Sty, extra: number): (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, n: number, skip?: string) => this {
    return (x0, x1, z0, z1, y0, y1, n, skip = "") => {
      const m = this.m.style(s.m, s.c, { kind: KIND.curtain, rand: this.rand, extra }), g = (a: V, b: V) => { const c = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 1.5)); m.quad(a, b, [b[0], y1, b[2]], [a[0], y1, a[2]], [0, 0, c, n]); };
      if (!skip.includes("f")) g([x1, y0, z1], [x1, y0, z0]); if (!skip.includes("k")) g([x0, y0, z0], [x0, y0, z1]); if (!skip.includes("r")) g([x0, y0, z1], [x1, y0, z1]); if (!skip.includes("l")) g([x1, y0, z0], [x0, y0, z0]);
      if (y0 < 1.5) this.fence([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y1);
      return this;
    };
  }
  finish(key: string): LmPart {
    const { m, marks } = this, n = m.n, P = m.raw.position, flood = new Uint8Array(n * 4);
    marks.push({ n, c: [0, 0, 0], y0: 0, y1: 1, k: 0 });
    for (let i = 0; i < marks.length - 1; i++) { const a = marks[i]; if (a.k) for (let v = a.n; v < marks[i + 1].n; v++) { const t = Math.max(0, Math.min(1, (P[v * 3 + 1] - a.y0) / (a.y1 - a.y0))); flood[v * 4] = a.c[0]; flood[v * 4 + 1] = a.c[1]; flood[v * 4 + 2] = a.c[2]; flood[v * 4 + 3] = 255 * a.k * (1 - 0.7 * t); } }
    return { key, mesh: m.finish(), flood, seg: this.seg, cir: this.cir };
  }
}
/** evenly spaced copies of an opening along a wall */
export const row = (n: number, step: number, o: Omit<Op, "c">, c = 0): Op[] => Array.from({ length: n }, (_, i) => ({ ...o, c: c + (i - (n - 1) / 2) * step }));
