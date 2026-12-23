/** Landmarks of the twentieth century and after. Sizes from OpenStreetMap outlines and published heights. */
import { project } from "@/lib/geo";
import { MAT, type RGB } from "../../core/mesh";
import { SITES, toLocal } from "../places";
import { Kit, row, st, type LmPart, type Op, type V } from "./kit";

const CONC = st(MAT.concrete, [238, 236, 230]), DCONC = st(MAT.concrete, [196, 194, 190]), GRANITE = st(MAT.granite, [236, 234, 230]), CUT = st(MAT.limestone, [232, 228, 218]), WHITE = st(MAT.plain, [230, 230, 226]), STEEL = st(MAT.metalPaint, [150, 154, 158]), DARK = st(MAT.metalPaint, [44, 47, 52]), TAR = st(MAT.roofTar), ALU = st(MAT.panel, [176, 182, 188]), COPPER = st(MAT.copper), WOOD = st(MAT.wood);
const WARM: RGB = [255, 214, 160], TAU = Math.PI * 2;
const siteOf = (k: string) => SITES.find((s) => s.key === k)!;
const localOf = (key: string, lat: number, lon: number) => { const [x, y] = project(lat, lon); return toLocal(siteOf(key), x, y); };

/** Habitat 67: 354 precast boxes in three hills, terraces on the roofs of the boxes below */
export function habitat(): LmPart {
  const k = new Kit(), L = 284, W = 89, C = 5.35, S = 11.7, NI = Math.floor(L / C), NJ = Math.floor(W / C), occ = Array.from({ length: 12 }, () => new Uint8Array(NI * NJ));
  const hills = [[0.2, 12, 0.15], [0.52, 11, 0.14], [0.82, 9, 0.12]], r = () => k.rnd();
  const may = (l: number, i: number, j: number) => hills.some(([c, h, s]) => l < h && Math.abs(i / NI - c) < s * 1.5 * (1 - l / (h + 1)) && Math.abs(j / NJ - 0.5) < 0.44 - l * 0.026);
  for (let l = 0; l < 12; l++) for (let i = 0; i < NI - 1; i++) for (let j = 0; j < NJ - 1; j++) {
    if (occ[l][i * NJ + j] || !may(l, i, j) || r() < 0.34) continue;
    const ax = r() < 0.5, a = ax ? i + 1 : i, b = ax ? j : j + 1;
    if (occ[l][a * NJ + b] || !may(l, a, b) || (l && !occ[l - 1][i * NJ + j] && !occ[l - 1][a * NJ + b])) continue;
    occ[l][i * NJ + j] = occ[l][a * NJ + b] = 1;
    const x = -L / 2 + (i + (ax ? 1 : 0.5)) * C, z = -W / 2 + (j + (ax ? 0.5 : 1)) * C, hx = (ax ? S : C) / 2 - 0.08, hz = (ax ? C : S) / 2 - 0.08, y = l * 3.2 - (l ? 0 : 1.5), top = l * 3.2 + 3.05;
    k.rand = r(); k.use(CONC);
    // bare concrete; glass at the ends and one small window on a long side. Panes lie a finger over the wall: 350 boxes
    k.box(x - hx, x + hx, y, top, z - hz, z + hz);
    if (!l) k.fence([[x - hx, z - hz], [x + hx, z - hz], [x + hx, z + hz], [x - hx, z + hz]], top);
    const free = (e: number, a: number, b: number) => { const p = i + (ax ? (e > 0 ? 2 : -1) : a), q = j + (ax ? b : e > 0 ? 2 : -1); return p < 0 || q < 0 || p >= NI || q >= NJ || !occ[l][p * NJ + q]; };
    k.m.style(MAT.plain, [255, 255, 255], { kind: 1, rand: (Math.floor(r() * 63) * 4 + 0.5) / 255, extra: 8 | (10 << 4) });
    const y0 = l * 3.2 + 0.4, y1 = y0 + 2.2, e = 0.03;
    for (const s of [-1, 1]) if (free(s, 0, 0)) for (const o of [-0.95, 0.95]) {
      const c0 = o - 0.9 * s, c1 = o + 0.9 * s;
      if (ax) k.m.quad([x + s * (hx + e), y0, z + c1], [x + s * (hx + e), y0, z + c0], [x + s * (hx + e), y1, z + c0], [x + s * (hx + e), y1, z + c1], [0, 0, 1.8, 2.2]);
      else k.m.quad([x + c0, y0, z + s * (hz + e)], [x + c1, y0, z + s * (hz + e)], [x + c1, y1, z + s * (hz + e)], [x + c0, y1, z + s * (hz + e)], [0, 0, 1.8, 2.2]);
    }
    if (r() < 0.6) { const s = r() < 0.5 ? -1 : 1; if (ax) k.m.quad([x - 3 * s, y0 + 0.5, z + s * (hz + e)], [x - 1.4 * s, y0 + 0.5, z + s * (hz + e)], [x - 1.4 * s, y1, z + s * (hz + e)], [x - 3 * s, y1, z + s * (hz + e)], [0, 0, 1.6, 1.7]); else k.m.quad([x + s * (hx + e), y0 + 0.5, z + 3 * s], [x + s * (hx + e), y0 + 0.5, z + 1.4 * s], [x + s * (hx + e), y1, z + 1.4 * s], [x + s * (hx + e), y1, z + 3 * s], [0, 0, 1.6, 1.7]); }
    k.use(CONC);
    // parapet planters where the roof is a terrace
    k.box(ax ? x + hx - 0.4 : x - hx, x + hx, top, top + 0.7, ax ? z - hz : z + hz - 0.4, z + hz).use(st(MAT.leaves, [150, 170, 110])).box(ax ? x + hx - 0.35 : x - hx + 0.1, x + hx - 0.05, top + 0.7, top + 1, ax ? z - hz + 0.1 : z + hz - 0.35, z + hz - 0.05);
  }
  k.rand = 0.5; k.use(DCONC);
  for (const y of [15.9, 28.7]) k.box(-L * 0.4, L * (y > 20 ? 0.2 : 0.36), y, y + 0.5, -1.5, 1.5, "").box(-L * 0.4, L * (y > 20 ? 0.2 : 0.36), y + 0.5, y + 1.5, -1.6, -1.45).box(-L * 0.4, L * (y > 20 ? 0.2 : 0.36), y + 0.5, y + 1.5, 1.45, 1.6);
  for (const [c, h] of hills) for (const dx of [-14, 0, 14]) k.block((c - 0.5) * L + dx - 2.6, (c - 0.5) * L + dx + 2.6, -1, (dx ? 0.8 : 1) * h * 3.2 + 2, -2.6, 2.6);
  return k.finish("habitat");
}

/** Stade olympique and the 165 m tower, leaning 45° over it: 1976, tower 1987 */
export function stadium(): LmPart {
  const k = new Kit(), a = 143, b = 126; k.rand = 0.5;
  const ring = (f: number, y: number, t: number): V => [Math.cos(t) * a * f, y, Math.sin(t) * b * f], N = 34;
  k.flood([210, 226, 255], 0.35, 0, 55);
  /* ribs: each a bent beam that stands on two feet and reaches in over the seats */
  const prof: Array<[number, number, number, number]> = [[1.0, -3, 5, 2.4], [1.02, 12, 4.4, 2.2], [0.985, 28, 4, 2], [0.9, 41, 4.4, 1.9], [0.79, 48.5, 4.6, 1.7], [0.69, 50, 2.6, 1.5]];
  for (let i = 0; i < N; i++) {
    const t = ((i + 0.5) / N) * TAU, tx = -Math.sin(t), tz = Math.cos(t);
    k.use(CONC);
    for (let j = 1; j < prof.length; j++) {
      const [f0, y0, d0, w0] = prof[j - 1], [f1, y1, d1, w1] = prof[j], p0 = ring(f0, y0, t), p1 = ring(f1, y1, t), up = j > 3 ? 1 : 0;
      const o0: V = [p0[0] - Math.cos(t) * d0 * (1 - up), p0[1] - d0 * up, p0[2] - Math.sin(t) * d0 * (1 - up)], o1: V = [p1[0] - Math.cos(t) * d1 * (j > 2 ? 0 : 1), p1[1] - d1 * (j > 2 ? 1 : 0), p1[2] - Math.sin(t) * d1 * (j > 2 ? 0 : 1)];
      const s = (p: V, w: number): V => [p[0] + tx * w, p[1], p[2] + tz * w];
      k.quad(s(p0, w0), s(p0, -w0), s(p1, -w1), s(p1, w1)).quad(s(o0, -w0), s(o0, w0), s(o1, w1), s(o1, -w1)).quad(s(p0, -w0), s(o0, -w0), s(o1, -w1), s(p1, -w1)).quad(s(o0, w0), s(p0, w0), s(p1, w1), s(o1, w1));
    }
    const f = ring(1, 0, t); k.fence([[f[0] + tx * 2.4, f[2] + tz * 2.4], [f[0] - tx * 2.4, f[2] - tz * 2.4]], 20, false);
  }
  /* the wall behind the ribs, the seats' underside, roof ring and membrane, in bands */
  const band = (f0: number, y0: number, f1: number, y1: number, n = 68, flip = false) => { for (let i = 0; i < n; i++) { const t0 = (i / n) * TAU, t1 = ((i + 1) / n) * TAU, p = [ring(f0, y0, t1), ring(f0, y0, t0), ring(f1, y1, t0), ring(f1, y1, t1)]; if (flip) k.quad(p[1], p[0], p[3], p[2]); else k.quad(p[0], p[1], p[2], p[3]); } };
  k.use(DCONC); band(0.93, -3, 0.93, 6); band(0.93, 11, 0.94, 14); band(0.94, 14, 0.955, 30); band(0.955, 30, 0.86, 42);
  k.use(st(MAT.plain, [66, 74, 84])); band(0.925, 6, 0.925, 11);
  k.use(st(MAT.metalSheet, [226, 228, 230])); band(0.88, 40.5, 0.7, 50.4); k.use(CONC); band(0.7, 50.4, 0.64, 50.4); band(0.64, 50.4, 0.64, 47);
  k.use(st(MAT.plain, [214, 218, 220])); band(0.64, 48.5, 0.42, 53); band(0.42, 53, 0.2, 55.4); band(0.2, 55.4, 0.001, 56);
  for (let i = 0; i < 68; i++) { const p = ring(0.93, 0, (i / 68) * TAU), q = ring(0.93, 0, ((i + 1) / 68) * TAU); k.seg.push(p[0], p[2], q[0], q[2], 30); }
  /* tower: three shells rising from a wide foot, curved back over the roof */
  const spine = (u: number): [number, number] => [a + 46 - 104 * u ** 1.28, 163 * u], n = 14;
  k.flood([210, 226, 255], 0.6, 0, 165);
  for (const e of [-1, 0, 1]) for (let i = 0; i < n; i++) {
    const cs = (u: number) => { const [x, y] = spine(u), w = (e ? 5.4 : 9) * (1 - 0.35 * u), d = (e ? 17 : 11) * (1 - 0.52 * u), off = e * (8.5 - 1.6 * u) * (1 - 0.2 * u); return { x0: x - d * (e ? 0.35 : 0.9), x1: x + d * (e ? 0.75 : 0.35), y, z0: off - w / 2, z1: off + w / 2 }; };
    const p = cs(i / n), q = cs((i + 1) / n);
    k.use(e ? CONC : st(MAT.concrete, [214, 214, 212]));
    k.quad([p.x1, p.y, p.z1], [p.x1, p.y, p.z0], [q.x1, q.y, q.z0], [q.x1, q.y, q.z1]).quad([p.x0, p.y, p.z0], [p.x0, p.y, p.z1], [q.x0, q.y, q.z1], [q.x0, q.y, q.z0]).quad([p.x0, p.y, p.z1], [p.x1, p.y, p.z1], [q.x1, q.y, q.z1], [q.x0, q.y, q.z1]).quad([p.x1, p.y, p.z0], [p.x0, p.y, p.z0], [q.x0, q.y, q.z0], [q.x1, q.y, q.z0]);
    // offices behind glass in the back between the shells
    if (!e && i < 11) { k.m.style(MAT.panel, [70, 78, 88], { kind: 4, rand: 0.4, extra: 1 }); k.m.quad([p.x1 + 0.05, p.y, p.z1], [p.x1 + 0.05, p.y, p.z0], [q.x1 + 0.05, q.y, q.z0], [q.x1 + 0.05, q.y, q.z1], [0, i * 3, 5, i * 3 + 3]); }
  }
  const [hx, hy] = spine(1); k.use(CONC).box(hx - 13, hx + 7, hy - 6, hy - 3, -11, 11, "").use(DARK); k.curtain(st(MAT.panel, [60, 66, 74]), 3)(hx - 12.5, hx + 6.5, -10.5, 10.5, hy - 3, hy + 1.5, 1); k.use(CONC).box(hx - 13, hx + 7, hy + 1.5, hy + 4, -11, 11, "");
  for (let i = 0; i < 26; i++) { const t = (i / 25 - 0.5) * 2.7, e = ring(0.6, 50, t); k.use(STEEL).bar([hx - 8, hy - 6 - (i % 5), (i - 12.5) * 0.5], [e[0] - 14, e[1], e[2]], 0.18, 3); }
  k.use(CONC).block(a + 18, a + 72, -3, 12, -26, 26, "b"); k.curtain(st(MAT.panel, [74, 82, 92]), 1)(a + 17.8, a + 72.2, -26.2, 26.2, 3, 9, 2, "");
  return k.finish("stadium");
}

/** Édifice Sun Life: 1914 to 1933, grey granite, colonnades on three storeys and again near the top */
export function sunlife(): LmPart {
  const k = new Kit(), L = 128, W = 64; k.rand = 0.4; k.flood(WARM, 0.5, 0, 122);
  const X = L / 2 - 3, Z = W / 2 - 3, op = { w: 2.2, y: 5.5, h: 4, trim: CUT }, wins = (len: number, st0: number): Op[] => { const n = Math.floor((len - 6) / 6.1); return [...row(n, 6.1, { ...op, y: st0 }), ...row(n, 6.1, { ...op, y: st0 + 6.4 }), ...row(n, 6.1, { ...op, y: st0 + 12.6 })]; };
  k.use(GRANITE).room(-X, X, -Z, Z, -5, 27, { f: [...wins(2 * Z, 4.6).filter((o) => Math.abs(o.c) > 11), ...row(3, 6.1, { w: 3, y: 1.6, h: 7.2, a: 1, t: "door", trim: CUT }), ...row(3, 6.1, { ...op, y: 17.2 })], k: wins(2 * Z, 4.6), r: wins(2 * X, 4.6), l: wins(2 * X, 4.6) });
  k.band(-X, X, -Z, Z, 0, 3.8, 0); k.box(-X - 3, X + 3, -5, 1.6, -Z - 3, Z + 3); k.fence([[-X - 3, -Z - 3], [X + 3, -Z - 3], [X + 3, Z + 3], [-X - 3, Z + 3]], 1.6);
  const cols = (x0: number, x1: number, z0: number, z1: number, y: number, h: number, r: number, step: number, seg: number) => { const nx = Math.round((x1 - x0) / step), nz = Math.round((z1 - z0) / step); for (let i = 0; i <= nx; i++) for (const z of [z0, z1]) k.column(x0 + ((x1 - x0) * i) / nx, z, y, h, r, 2, seg); for (let i = 1; i < nz; i++) for (const x of [x0, x1]) k.column(x, z0 + ((z1 - z0) * i) / nz, y, h, r, 2, seg); };
  k.use(st(MAT.granite, [250, 248, 244])); cols(-X - 1.4, X + 1.4, -Z - 1.4, Z + 1.4, 3.8, 18.6, 1, 6.1, 12);
  k.use(GRANITE).box(-X - 3, X + 3, 22.4, 26, -Z - 3, Z + 3, "").box(-X - 3.7, X + 3.7, 26, 27.2, -Z - 3.7, Z + 3.7, ""); k.steps(X + 3, X + 6, -11, 11, 0, 1.6, 3);
  const body = (x: number, z: number, y0: number, y1: number, n: number) => k.use(GRANITE).room(-x, x, -z, z, y0, y1, {}, { fac: 8, n, ghost: true }).band(-x, x, -z, z, y1 - 0.4, 1.1, 0.8).use(TAR).lid(-x, x, -z, z, y1 + 0.72);
  body(X - 4, Z - 3, 27, 76, 12); body(X - 16, Z - 9, 76, 98, 5); body(X - 28, Z - 14, 98, 112, 3); body(X - 38, Z - 17, 112, 120, 2);
  k.use(st(MAT.granite, [250, 248, 244])); cols(-X + 14.4, X - 14.4, -Z + 7.4, Z - 7.4, 77, 17, 0.8, 6.4, 8);
  k.use(GRANITE).hip(-X + 37, X - 37, -Z + 16, Z - 16, 120.7, 124, 6);
  return k.finish("sunlife");
}

/** Place Ville Marie: 188 m cross of aluminium and glass, 1962 */
export function pvm(): LmPart {
  const k = new Kit(), S = 45, A = 17; k.rand = 0.55;
  const sk = k.curtain(st(MAT.panel, [150, 156, 162]), 1 | (0 << 2));
  // lobby behind columns, forty-two storeys, dark plant floors
  k.curtain(st(MAT.panel, [70, 74, 80]), 3)(-S + 3, S - 3, -A + 3, A - 3, -2, 12, 2); k.curtain(st(MAT.panel, [70, 74, 80]), 3)(-A + 3, A - 3, -S + 3, S - 3, -2, 12, 2);
  for (let i = -3; i <= 3; i++) for (const e of [-1, 1]) for (const t of [A - 0.8, 0]) if (Math.abs(i) > 1 || t) { k.use(ALU).column(i * 14.6, e * (t || A - 0.8), -2, 14, 0.95, 0, 10).column(e * (t || A - 0.8), i * 14.6, -2, 14, 0.95, 0, 10); }
  const slab = (y: number, h: number, e: number, s = ALU) => k.use(s).box(-S - e, S + e, y, y + h, -A - e, A + e, "").box(-A - e, A + e, y, y + h, -S - e, S + e, "");
  slab(12, 1.2, 0.3);
  const cross = (y0: number, y1: number, n: number) => { sk(-S, S, -A, A, y0, y1, n, ""); sk(-A, A, -S, S, y0, y1, n, ""); };
  cross(13.2, 88, 19); slab(88, 5, -0.15, DARK); cross(93, 176, 21); slab(176, 7, -0.15, DARK); slab(183, 5, 0.5);
  // inner corners step back in small notches
  for (const a of [-1, 1]) for (const b of [-1, 1]) sk(Math.min(a * A, a * (A + 6)), Math.max(a * A, a * (A + 6)), Math.min(b * A, b * (A + 6)), Math.max(b * A, b * (A + 6)), 13.2, 183, 42);
  for (const s of [-1, 1]) for (let i = -5; i <= 5; i++) k.use(ALU).box(s * S - 0.25, s * S + 0.25, 12, 188, i * 3.1 - 0.12, i * 3.1 + 0.12, "").box(i * 3.1 - 0.12, i * 3.1 + 0.12, 12, 188, s * S - 0.25, s * S + 0.25, "");
  k.use(TAR).lid(-S, S, -A, A, 188.1).lid(-A, A, -S, S, 188.1).use(DARK).box(-14, 14, 188, 195, -14, 14).use(STEEL).lathe(0, 0, [[3, 195], [3, 199], [0.4, 199.4]], 12).bar([8, 195, 8], [8, 209, 8], 0.2, 5);
  k.use(GRANITE).box(-52, 52, -4, 0.25, -52, 52);
  return k.finish("pvm");
}

/** 1000 De La Gauchetière: 205 m, stepped granite and glass under a copper pyramid, 1992 */
export function mille(): LmPart {
  const k = new Kit(), g = st(MAT.granite, [238, 226, 216]); k.rand = 0.65; const gl = k.curtain(st(MAT.granite, [226, 214, 206]), 1 | (1 << 2)), rib = k.curtain(st(MAT.granite, [232, 220, 212]), 0 | (1 << 2));
  k.flood(WARM, 0.4, 0, 60).use(g).room(-54, 54, -42, 42, -3, 7, { f: row(9, 8.6, { w: 6.4, y: 0.3, h: 5.4, t: "glass", d: 0.8 }), k: row(9, 8.6, { w: 6.4, y: 0.3, h: 5.4, t: "glass", d: 0.8 }), r: row(12, 8.6, { w: 6.4, y: 0.3, h: 5.4, t: "glass", d: 0.8 }), l: row(12, 8.6, { w: 6.4, y: 0.3, h: 5.4, t: "glass", d: 0.8 }) }).band(-54, 54, -42, 42, 6.6, 0.8, 0.4);
  gl(-54, 54, -42, 42, 7.4, 26, 5); k.use(g).band(-54, 54, -42, 42, 25.4, 1.2, 0.3).use(TAR).lid(-54, 54, -42, 42, 26.7);
  // rotunda over the main door
  k.use(g).lathe(50, 0, [[9, -3], [9, 1]], 24, -1.57, 1.57).use(st(MAT.panel, [96, 108, 118])).lathe(50, 0, [[8.6, 1], [8.6, 24]], 24, -1.57, 1.57).use(COPPER).lathe(50, 0, [[9.4, 24], [6, 28], [0.1, 30]], 24, -1.57, 1.57);
  const cx = 6.5, tier = (hx: number, hz: number, y0: number, y1: number) => { const n = Math.round((y1 - y0) / 3.9); rib(cx - hx, cx + hx, -hz, hz, y0, y1, n); k.use(g).band(cx - hx, cx + hx, -hz, hz, y1 - 0.5, 1, 0.3).use(TAR).lid(cx - hx, cx + hx, -hz, hz, y1 + 0.52); for (const a of [-1, 1]) for (const b of [-1, 1]) k.use(g).box(cx + a * hx - 2.4, cx + a * hx + 2.4, y0, y1 + 1.4, b * hz - 2.4, b * hz + 2.4); };
  tier(29, 34, 26, 40); tier(25, 30, 40, 128); tier(22.5, 27, 128, 164); tier(20, 23, 164, 181);
  gl(cx - 9, cx + 9, -23.6, 23.6, 40, 176, 34); gl(cx - 25.6, cx + 25.6, -10, 10, 40, 176, 34);
  k.flood([255, 226, 170], 0.8, 181, 206).use(COPPER).hip(cx - 20.5, cx + 20.5, -23.5, 23.5, 182, 204, 19.6, 22.6);
  for (const e of [-1, 1]) k.gable(cx - 21, cx + 21, e * 9 - 5, e * 9 + 5, 182, 5, COPPER, g, "x", 0.1);
  k.use(STEEL).bar([cx, 204, 0], [cx, 210, 0], 0.15, 5);
  return k.finish("mille");
}

/** Complexe Desjardins: three towers and a hotel over a hall, 1976 */
export function desjardins(): LmPart {
  const k = new Kit(); k.rand = 0.35; const c = st(MAT.concrete, [226, 218, 206]);
  const shop: Op[] = row(15, 10.6, { w: 8.4, y: 0.5, h: 4.4, t: "glass", d: 1.2 });
  k.use(c).room(-84, 84, -84, 84, -4, 7, { f: shop, k: shop, r: shop, l: shop }).room(-84, 84, -84, 84, 7, 22, {}, { fac: 8, n: 4, ghost: true }).band(-84, 84, -84, 84, 21.6, 1.4, 0.6).band(-84, 84, -84, 84, 6.6, 0.9, 0.5).use(TAR).lid(-84, 84, -84, 84, 23);
  k.use(st(MAT.panel, [130, 146, 156])).hip(-12, 28, -22, 18, 23, 34, 18);
  const [hx, hz] = localOf("desjardins", 45.507249, -73.565025);
  k.use(st(MAT.concrete, [214, 204, 190])).room(hx + 28, hx + 47, hz - 29, hz + 29, 22, 60, {}, { fac: 7, n: 12, ghost: true }).room(hx - 47, hx + 28, hz - 20, hz - 0.6, 22, 60, {}, { fac: 7, n: 12, ghost: true }).use(TAR).lid(hx + 28, hx + 47, hz - 29, hz + 29, 60).lid(hx - 47, hx + 28, hz - 20, hz - 0.6, 60);
  const q: Array<[number, number]> = [[23.7, 15.7], [21.1, 18.6], [19.4, 18.6], [18.5, 19.6], [18.5, 21.2], [15.7, 23.8]], plan: Array<[number, number]> = [];
  for (const [a, b, f] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 0], [1, -1, 1]]) { const p = q.map(([x, z]) => [a * x, b * z] as [number, number]); plan.push(...(f ? p.reverse() : p)); }
  const green: RGB = [34, 118, 66]; // dark bronze by day
  for (const [lat, lon, h] of [[45.506863, -73.564075, 152], [45.507576, -73.563706, 130], [45.508107, -73.56447, 108]]) {
    const [x, z] = localOf("desjardins", lat, lon), top = h - 5, fin = 18, n = plan.length;
    for (let i = 0; i < n; i++) {
      const [ax, az] = plan[(i + 1) % n], [bx, bz] = plan[i], l = Math.hypot(bx - ax, bz - az), cells = Math.max(1, Math.round(l / 1.5));
      k.m.style(MAT.concrete, [232, 224, 212], { kind: 4, rand: 0.3 + h * 0.001, extra: 1 | (3 << 2) }); k.m.quad([x + ax, 22, z + az], [x + bx, 22, z + bz], [x + bx, top - fin, z + bz], [x + ax, top - fin, z + az], [0, 0, cells, Math.round((top - fin - 22) / 3.8)]);
      k.m.style(MAT.panel, [40, 46, 48], { ao: 0.8 }); k.quad([x + ax, top - fin, z + az], [x + bx, top - fin, z + bz], [x + bx, top, z + bz], [x + ax, top, z + az]);
    }
    k.use(DCONC).box(x - 22, x + 22, top - 0.1, top + 0.8, z - 15, z + 15).box(x - 15, x + 15, top - 0.1, top + 0.8, z - 22, z + 22).box(x - 10, x + 10, top, h + 2, z - 10, z + 10);
    k.glow(green, 150); for (let t = -14.4; t < 14.5; t += 2.4) for (const e of [-1, 1]) k.m.box([0, 0, 0], 1, 0, x + e * 23.95 - 0.2, x + e * 23.95 + 0.2, top - fin, top, z + t - 0.2, z + t + 0.2, "bt").box([0, 0, 0], 1, 0, x + t - 0.2, x + t + 0.2, top - fin, top, z + e * 24.05 - 0.2, z + e * 24.05 + 0.2, "bt");
    k.glow(green, 190); for (const e of [-1, 1]) for (const y of [top - fin, top - 0.5]) k.m.box([0, 0, 0], 1, 0, x + e * 24 - 0.25, x + e * 24 + 0.25, y, y + 0.5, z - 16, z + 16, "").box([0, 0, 0], 1, 0, x - 16, x + 16, y, y + 0.5, z + e * 24.1 - 0.25, z + e * 24.1 + 0.25, "");
  }
  return k.finish("desjardins");
}

/** Salle Wilfrid-Pelletier, 1963: a curved colonnade over the esplanade */
export function pda(): LmPart {
  const k = new Kit(), F = 50; k.rand = 0.5; k.flood(WARM, 0.55, 0, 32);
  const g = st(MAT.concrete, [240, 236, 228]);
  k.use(g).room(-50, F - 12, -36, 36, -4, 27, { k: row(8, 8, { w: 2.4, y: 1, h: 3 }) }, { skip: "f" }).use(DCONC).lid(-50, F - 12, -36, 36, 27).box(-40, -8, 27, 36, -20, 20);
  k.curtain(st(MAT.panel, [96, 84, 70]), 3)(F - 14, F - 8, -34, 34, 1.4, 25, 3, "k"); k.use(GRANITE).box(-50, F + 4, -4, 1.4, -38, 38).steps(F + 4, F + 8, -30, 30, 0, 1.4, 4);
  for (let i = -8; i <= 8; i++) k.use(WHITE).column(F - 1.2 - (i * i) * 0.045, i * 4.25, 1.4, 24, 0.55, 1, 12);
  k.use(g).box(F - 14, F + 1.4, 25.4, 29.4, -37, 37, "").box(F - 14, F + 2, 29.4, 30.2, -37.6, 37.6, "");
  return k.finish("pda");
}
export function maisonneuve(): LmPart {
  const k = new Kit(), F = 35.5; k.rand = 0.45; const g = st(MAT.concrete, [206, 200, 192]);
  k.use(g).room(-F, F - 9, -33, 33, -4, 26, { k: row(7, 8, { w: 3, y: 0.6, h: 3 }) }, {}).band(-F, F - 9, -33, 33, 25.6, 1.8, 0.6).use(TAR).lid(-F, F - 9, -33, 33, 27.45).use(g).box(-22, 2, 27.4, 36.4, -17, 17);
  k.curtain(st(MAT.panel, [84, 78, 72]), 0)(F - 9, F, -30, 30, 0.6, 19, 4, "k"); k.use(DARK).box(F - 9, F + 2.4, 19, 20.2, -31, 31, ""); for (let z = -28.8; z <= 28.9; z += 4.8) k.box(F + 0.1, F + 0.6, 0, 19, z - 0.2, z + 0.2); k.use(GRANITE).box(F - 9, F + 3, -4, 0.6, -31, 31);
  const [px, pz] = localOf("maisonneuve", 45.508213, -73.565961); // the esplanade's pool: 26 × 32 m
  k.use(GRANITE).block(px - 13.7, px + 13.7, -2, 0.55, pz - 16.4, pz + 16.4).use(st(MAT.plain, [58, 74, 80])).lid(px - 13, px + 13, pz - 15.7, pz + 15.7, 0.57);
  return k.finish("maisonneuve");
}
export function symphonique(): LmPart {
  const k = new Kit(), F = 19; k.rand = 0.3; const g = st(MAT.panel, [206, 202, 194]);
  k.use(g).room(-F, F - 9, -49.5, 49.5, -4, 28, { k: row(10, 8, { w: 2, y: 1, h: 2.6 }) }).use(TAR).lid(-F, F - 9, -49.5, 49.5, 28).use(g).box(-15, 7, 28, 34, -44, 32);
  k.curtain(st(MAT.wood, [214, 172, 120]), 1)(F - 9, F - 0.8, -51, 51, 0.4, 24, 5, "k"); for (let z = -50; z <= 50.1; z += 2.6) k.use(WOOD).box(F - 0.7, F + 0.2, 0.3, 24, z - 0.17, z + 0.17); k.use(DARK).box(F - 10, F + 1.6, 24, 25.2, -52, 52, "").use(GRANITE).box(F - 10, F + 1.4, -4, 0.4, -52, 52);
  return k.finish("symphonique");
}

/** Centre Bell, 1996 */
export function bell(): LmPart {
  const k = new Kit(), X = 73, Z = 53.5; k.rand = 0.6; const brick = st(MAT.brickRed, [238, 214, 200]);
  const gl: Omit<Op, "c"> = { w: 6.2, y: 0.5, h: 5.2, t: "glass", d: 0.8 }, up = { w: 5, y: 10, h: 7, t: "glass" as const, d: 0.6 };
  const wall = (n: number): Op[] => [...row(n, 8.6, gl), ...row(n, 8.6, up)];
  k.use(brick).room(-X, X, -Z, Z, -4, 30, { k: wall(11), r: wall(15), l: wall(15), f: wall(11).filter((o) => Math.abs(o.c) > 26) }).use(CUT).band(-X, X, -Z, Z, 7.4, 0.9, 0.3).band(-X, X, -Z, Z, 20, 0.6, 0.3).band(-X, X, -Z, Z, 29.4, 1.4, 0.7);
  k.use(st(MAT.metalSheet, [196, 200, 204])).hip(-X, X, -Z, Z, 30.8, 39, 16).use(DARK).box(-30, 30, 38.6, 42, -16, 16);
  k.curtain(st(MAT.panel, [72, 80, 90]), 0 | (1 << 2))(X - 1, X + 6, -25, 25, 0, 20, 5, "k"); k.use(DARK).box(X - 2, X + 11, 20, 21.2, -27, 27, ""); for (const z of [-22, -11, 0, 11, 22]) k.use(STEEL).column(X + 9.6, z, 0, 20, 0.4, 0, 10);
  return k.finish("bell");
}

/** La Grande Roue: legs and platform; the turning part is drawn by the module */
export const WHEEL = { hub: 31.5, r: 27, n: 42 };
export function wheel(): LmPart {
  const k = new Kit(); k.use(DCONC).block(-8, 8, -3, 1.4, -16, 16).lid(-8, 8, -16, 16, 1.4).use(st(MAT.metalPaint, [236, 238, 240]));
  for (const x of [-1, 1]) { for (const z of [-1, 1]) k.bar([x * 6.4, 1.4, z * 13.5], [x * 1.9, WHEEL.hub, 0], 0.62, 10); k.bar([x * 4.6, 12.4, -8.6], [x * 4.6, 12.4, 8.6], 0.3, 8).bar([x * 3.2, 21.6, -4.5], [x * 3.2, 21.6, 4.5], 0.3, 8); }
  k.bar([-2.6, WHEEL.hub, 0], [2.6, WHEEL.hub, 0], 1.1, 14).use(st(MAT.metalPaint, [150, 160, 170])).steps(8, 11.5, -5, 5, 0, 1.4, 3).rail([[8, 1.4, 16], [8, 1.4, 5]], 1.05, 0.5, 0.03).rail([[8, 1.4, -5], [8, 1.4, -16]], 1.05, 0.5, 0.03);
  k.use(st(MAT.woodPaint, [40, 62, 92])).block(10, 14, -2, 3.2, -13, -8).use(WHITE).box(9.6, 14.6, 3.2, 3.5, -13.5, -7.5, "");
  return k.finish("wheel");
}
export function wheelRotor(): LmPart {
  const k = new Kit(), R = WHEEL.r; k.use(st(MAT.metalPaint, [236, 238, 240]));
  const p = (x: number, r: number, i: number, n: number): V => { const a = (i / n) * TAU; return [x, Math.sin(a) * r, Math.cos(a) * r]; };
  for (const x of [-1.5, 1.5]) { for (let i = 0; i < 84; i++) { k.bar(p(x, R, i, 84), p(x, R, i + 1, 84), 0.2, 5).bar(p(x, R - 1.9, i, 84), p(x, R - 1.9, i + 1, 84), 0.13, 4); k.bar(p(x, R, i, 84), p(x, R - 1.9, i + 1, 84), 0.07, 3); } for (let i = 0; i < 21; i++) k.bar(p(x * 0.6, 1, i, 21), p(x, R - 1.9, i, 21), 0.06, 4); }
  for (let i = 0; i < 42; i++) k.bar(p(-1.5, R, i, 42), p(1.5, R, i, 42), 0.12, 4);
  k.glow([150, 190, 255], 70); for (const x of [-1.75, 1.75]) for (let i = 0; i < 126; i++) k.m.bar(p(x, R - 0.9, i + 0.2, 126), p(x, R - 0.9, i + 0.6, 126), 0.1, 3);
  return k.finish("rotor");
}
export function cabin(): LmPart {
  const k = new Kit(); k.use(WHITE).box(-1.15, 1.15, -3, -2.2, -1.2, 1.2, "").box(-1.05, 1.05, -0.6, -0.35, -1.1, 1.1, "").use(DARK); for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(a - 0.06, a + 0.06, -2.2, -0.6, b - 0.06, b + 0.06);
  k.m.style(MAT.plain, [70, 92, 110], { kind: 3, extra: 12 }); for (const b of [-1, 1]) k.m.box([0, 0, 0], 1, 0, -0.98, 0.98, -2.2, -0.6, b - 0.02, b + 0.02, "bt").box([0, 0, 0], 1, 0, b - 0.02, b + 0.02, -2.2, -0.6, -0.98, 0.98, "bt");
  k.use(STEEL).bar([-0.9, -0.35, 0], [0, 0.1, 0], 0.07, 4).bar([0.9, -0.35, 0], [0, 0.1, 0], 0.07, 4);
  return k.finish("cabin");
}

/** Serres du Jardin botanique */
export function greenhouses(): LmPart {
  const k = new Kit(), X = 32; k.rand = 0.4; const brick = st(MAT.brickBuff), gl = st(MAT.panel, [150, 172, 172]);
  k.use(brick).room(X - 25, X, -20, 20, -3, 12, { f: [{ c: 0, w: 3.4, y: 0.4, h: 4.6, a: 1, t: "door", trim: CUT }, ...row(2, 22, { w: 4, y: 1, h: 6, t: "glass", trim: CUT })] }).use(CUT).band(X - 25, X, -20, 20, 11.6, 1, 0.4).gable(X - 25, X, -20, 20, 12.6, 4.6, COPPER, brick, "z", 0.6);
  k.use(gl); const house = (x0: number, x1: number, z: number, w: number, h: number, r: number) => { // aluminium bars over glass
    k.use(st(MAT.concrete)).block(x0, x1, -2, 1.1, z - w / 2, z + w / 2, "b"); k.curtain(gl, 0 | (2 << 2) | 16)(x0, x1, z - w / 2, z + w / 2, 1.1, h, 1);
    k.m.style(MAT.panel, [160, 182, 180], { kind: 4, rand: 0.2, extra: 3 | (2 << 2) | 16 }); const n = Math.round((x1 - x0) / 1.5); k.m.quad([x0, h, z + w / 2], [x1, h, z + w / 2], [x1, h + r, z], [x0, h + r, z], [0, 0, n, 2]).quad([x1, h, z - w / 2], [x0, h, z - w / 2], [x0, h + r, z], [x1, h + r, z], [0, 0, n, 2]);
    k.use(gl).tri([x1, h, z + w / 2], [x1, h, z - w / 2], [x1, h + r, z]).tri([x0, h, z - w / 2], [x0, h, z + w / 2], [x0, h + r, z]).use(WHITE); for (let x = x0; x <= x1 + 0.1; x += (x1 - x0) / Math.max(2, Math.round((x1 - x0) / 5))) k.bar([x, h, z + w / 2 + 0.05], [x, h + r + 0.05, z], 0.09, 4).bar([x, h, z - w / 2 - 0.05], [x, h + r + 0.05, z], 0.09, 4); k.bar([x0, h + r, z], [x1, h + r, z], 0.12, 4);
  };
  house(-26, 7, 0, 24, 8, 8); for (let i = 0; i < 8; i++) for (const s of [-1, 1]) house(-26 + ((i * 7) % 3) * 4, 16 - ((i * 5) % 3) * 5, s * (28 + i * 12), 10.4, 4.4, 3.4 + (i % 3) * 0.9);
  for (const s of [-1, 1]) house(16, 22, s * 72, 96, 3.6, 2.4);
  return k.finish("greenhouses");
}

/** Farine Five Roses: 4.6 m letters on the roof of the mill; the building below comes from the city's own blocks */
export function fiveroses(): LmPart {
  const k = new Kit(), Y = 40; k.rand = 0.5;
  k.use(CONC); for (let i = 0; i < 6; i++) k.lathe(-6, -21 + i * 8.4, [[4.2, -3], [4.2, 34]], 16); k.block(-2, 10, -3, 34, -25, 25, "b").use(TAR).lid(-10, 10, -25, 25, 34).use(DCONC).box(-8, 8, 34, Y, -15, 15);
  k.use(DARK); for (let z = -26; z <= 26.1; z += 4.33) k.bar([1, 34, z], [1, Y + 12, z], 0.12, 4).bar([1, Y + 9, z], [-4, 34, z], 0.09, 4); for (const y of [Y, Y + 5.4, Y + 6, Y + 11.4]) k.bar([1, y, -26], [1, y, 26], 0.1, 4);
  k.m.style(MAT.plain, [120, 16, 12], { kind: 7, extra: 255, rand: 1 });
  // two lines: FARINE above FIVE ROSES, as on the roof; readable from both sides
  for (const [y0, u0, u1, w] of [[Y + 6, 0, 0.375, 19], [Y + 0.4, 0.42, 1, 29]]) { k.m.quad([1.3, y0, w / 2], [1.3, y0, -w / 2], [1.3, y0 + 5, -w / 2], [1.3, y0 + 5, w / 2], [u0, 7 / 8, u1, 1]).quad([0.7, y0, -w / 2], [0.7, y0, w / 2], [0.7, y0 + 5, w / 2], [0.7, y0 + 5, -w / 2], [u0, 7 / 8, u1, 1]); }
  return k.finish("fiveroses");
}

/** Buckminster Fuller's dome for Expo 67, seen across the water */
export function biosphere(): LmPart {
  const k = new Kit(), R = 38, cy = 24, g = (1 + Math.sqrt(5)) / 2, V0: V[] = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]];
  const Fc = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]], n = 7, seen = new Set<string>();
  k.use(st(MAT.metalPaint, [170, 174, 176]));
  const at = (f: number[], i: number, j: number): V => { const [a, b, c] = f.map((q) => V0[q]), w = n - i - j, p = [0, 1, 2].map((q) => (a[q] * w + b[q] * i + c[q] * j) / n), l = Math.hypot(p[0], p[1], p[2]); return [(p[0] / l) * R, (p[1] / l) * R + cy, (p[2] / l) * R]; };
  const strut = (p: V, q: V) => { if (p[1] < 0 && q[1] < 0) return; const s = [p, q].map((v) => v.map((x) => x.toFixed(1)).join()).sort().join("|"); if (seen.has(s)) return; seen.add(s); k.bar(p, q, 0.17, 3); const c = (v: V): V => [v[0] * 0.965, cy + (v[1] - cy) * 0.965, v[2] * 0.965]; k.bar(c(p), c(q), 0.1, 3); };
  for (const f of Fc) for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) { strut(at(f, i, j), at(f, i + 1, j)); strut(at(f, i, j), at(f, i, j + 1)); strut(at(f, i + 1, j), at(f, i, j + 1)); }
  k.use(WHITE).box(-14, 14, -2, 7, -16, 16).box(-10, 16, 7.4, 13, -9, 9).box(-16, 6, 13.4, 19, -7, 7).box(-3, 3, 0, 27, -3, 3); k.glow([110, 140, 255], 8).m.box([0, 0, 0], 1, 0, -14.1, 14.1, 1, 6, -16.1, 16.1, "bt");
  return k.finish("biosphere");
}
/** Calder's L'Homme, 21 m of bare steel */
export function calder(): LmPart {
  const k = new Kit(); k.use(st(MAT.metalSheet, [170, 172, 174]));
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.3, r = i & 1 ? 9 : 7, s = 0.12, P = (q: number, y: number, e: number): V => [Math.cos(a) * q - Math.sin(a) * s * e, y, Math.sin(a) * q + Math.cos(a) * s * e], c: Array<[number, number, number]> = [[r, r - 2.4, 0], [r * 0.62, r * 0.32, 7], [r * 0.32, 0, 12], [0.9, -0.3, 15.5]]; for (let j = 1; j < 4; j++) { const [o0, i0, y0] = c[j - 1], [o1, i1, y1] = c[j]; k.quad(P(o0, y0, -1), P(i0, y0, -1), P(i1, y1, -1), P(o1, y1, -1)).quad(P(i0, y0, 1), P(o0, y0, 1), P(o1, y1, 1), P(i1, y1, 1)); } }
  const disc = (x: number, y: number, z: number, r: number, a: number) => { for (let i = 0; i < 20; i++) { const p = (t: number): V => [x + Math.cos(a) * Math.cos(t) * r, y + Math.sin(t) * r, z + Math.sin(a) * Math.cos(t) * r], q = p((i / 20) * TAU), w = p(((i + 1) / 20) * TAU); k.tri([x, y, z], q, w).tri([x, y, z], w, q); } };
  disc(0.4, 18.4, 0.5, 2.9, 0.5); disc(-2.6, 16.4, 1.2, 2.3, 1.3); disc(2.4, 15.6, -1.6, 2, -0.4);
  return k.finish("calder");
}
/** Marché Atwater, 1933 */
export function atwater(): LmPart {
  const k = new Kit(), X = 65, Z = 18; k.rand = 0.4; const b = st(MAT.brickBuff, [244, 226, 196]); k.flood(WARM, 0.5, 0, 34);
  k.use(b).room(-X, X, -Z, Z, -3, 11, { r: [...row(20, 6.2, { w: 4.4, y: 0.4, h: 3.2, t: "glass" }), ...row(20, 6.2, { w: 3, y: 6, h: 2.6 })], l: [...row(20, 6.2, { w: 4.4, y: 0.4, h: 3.2, t: "glass" }), ...row(20, 6.2, { w: 3, y: 6, h: 2.6 })] }).use(CUT).band(-X, X, -Z, Z, 10.6, 0.9, 0.3).use(TAR).lid(-X, X, -Z, Z, 11.4);
  const x = X - 6; k.use(b).box(x - 5.5, x + 5.5, -3, 24, -5.5, 5.5).use(CUT).band(x - 5.5, x + 5.5, -5.5, 5.5, 23.6, 0.7, 0.3).use(b).box(x - 4.2, x + 4.2, 24, 30, -4.2, 4.2).box(x - 3, x + 3, 30, 34, -3, 3).use(COPPER).spike(x, 0, 34, 2.6, 3);
  k.sign(7, x + 5.56, 16.6, 21, -2.2, 2.2, [240, 236, 224], 200, true, 0.125);
  return k.finish("atwater");
}
