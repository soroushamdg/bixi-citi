/** Building blocks shared by the hand-made places: turned shapes, shopfronts put together piece by piece, benches, awnings. */
import { TRADES, type RideBuilding, type Trade } from "@/lib/ride/format";
import type { BuildCtx } from "../../core/build";
import { KIND, MAT, type Mat, type MeshWriter, type RGB } from "../../core/mesh";
import type { Face, Sty } from "../bld/face";
import type { Site } from "../bld/houses";
import type { Plan, Wall } from "../bld/plan";
import { SASH, wall, type Kit, type Open, type Row, type Sash } from "../bld/wall";
import { WORDS, type Word } from "./words";

export type FaceOf = (w: Wall) => Face;
export interface Signature {
  /** heights and colours, before either level of detail is drawn */
  tune?(p: Plan): void;
  /** one wall by hand; false leaves it to the kit */
  front?(s: Site, f: Face, w: Wall): boolean;
  /** one ground-floor shop of a larger building */
  shop?: NonNullable<Kit["shop"]>;
  /** added after the kit has drawn the rest */
  extra?(s: Site, m: MeshWriter, face: FaceOf): void;
  /** instead of everything the kit would draw */
  whole?(s: Site, m: MeshWriter, face: FaceOf): void;
  /** second level of detail: true when it replaces the plain version, false when it only adds to it */
  far?(b: BuildCtx, m: MeshWriter, p: Plan, face: FaceOf): boolean;
}
export type Entry = [id: RideBuilding["i"], what: Signature];

export const CREAM: RGB = [240, 234, 218], BLACK: RGB = [30, 30, 32], WHITE: RGB = [246, 244, 238], STEEL: RGB = [168, 172, 174];
export const paint = (f: Face, c: RGB, mat: Mat = MAT.woodPaint): Face => { f.m.style(mat, c, { rand: f.rand }); return f; };
/** a light: `strength` in tenths, on day and night unless `night` */
export const glow = (f: Face, c: RGB, strength: number, night = false): Face => { f.m.style(MAT.plain, c, { kind: KIND.glow, extra: night ? Math.min(200, strength * 2) : Math.min(255, 200 + strength) }); return f; };
export const ground = (w: Wall) => (l: number) => w.g0 + ((w.g1 - w.g0) * l) / w.L;

export function say(k: Kit, f: Face, text: Word, l: number, y: number, d: number, w: number, h: number, o: { style?: number; ink?: RGB; board?: RGB; night?: number; across?: 1 | -1 } = {}): void {
  // the atlas holds strips up to about 13 times as long as high: a longer board keeps its paint and carries the words in the middle
  const W = Math.min(w, h * 12.5);
  k.sign(f, l + (w - W) / 2, y, d, W, h, 3, WORDS.indexOf(text), o.style ?? 0, o.ink ?? WHITE, o.board ?? BLACK, o.night ?? 0.5, o.across);
}

/** a turned shape around the upright at (l, d): profile [radius, height] from bottom to top */
export function lathe(f: Face, l: number, d: number, prof: ReadonlyArray<readonly [number, number]>, seg = 12, smooth = false, ao = 1): void {
  const { m } = f, n = prof.length;
  const nor = prof.slice(1).map(([r, y], i) => { const dr = r - prof[i][0], dy = y - prof[i][1], L = Math.hypot(dr, dy) || 1; return [dy / L, -dr / L] as const; });
  m.shade(ao);
  let v = 0;
  for (let i = 0; i + 1 < n; i++) {
    const [r0, y0] = prof[i], [r1, y1] = prof[i + 1], H = Math.hypot(r1 - r0, y1 - y0);
    if (H < 1e-4) continue;
    const mix = (a: number) => { const p = nor[Math.max(0, a - 1)], q = nor[Math.min(n - 2, a)], x = p[0] + q[0], y = p[1] + q[1], L = Math.hypot(x, y) || 1; return [x / L, y / L]; };
    const A = smooth ? mix(i) : nor[i], B = smooth ? mix(i + 1) : nor[i], R = Math.max(r0, r1), o = m.n;
    for (let j = 0; j <= seg; j++) {
      const t = -(j / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), nx = f.ax * c + f.nx * s, nz = f.az * c + f.nz * s, u = (j / seg) * Math.PI * 2 * R;
      m.vert(f.X(l + c * r0, d + s * r0), f.base + y0, f.Z(l + c * r0, d + s * r0), nx * A[0], A[1], nz * A[0], u, v);
      m.vert(f.X(l + c * r1, d + s * r1), f.base + y1, f.Z(l + c * r1, d + s * r1), nx * B[0], B[1], nz * B[0], u, v + H);
    }
    for (let j = 0; j < seg; j++) { const a = o + j * 2; if (r0 > 1e-3) m.tri(a, a + 2, a + 3); if (r1 > 1e-3) m.tri(a, a + 3, a + 1); }
    v += H;
  }
}
/** a flat disc or part of one, facing out; a0…a1 in turns from the right, anticlockwise */
export function disc(f: Face, l: number, y: number, d: number, r: number, n = 16, a0 = 0, a1 = 1, ry = r): void {
  for (let i = 0; i < n; i++) { const P = (t: number) => { const a = (a0 + (a1 - a0) * t) * Math.PI * 2; return [l + Math.cos(a) * r, y + Math.sin(a) * ry, d]; }; f.tri3([l, y, d], P(i / n), P((i + 1) / n)); }
}
/** a band along an arch, standing `depth` out from the wall */
export function arch(f: Face, l: number, y: number, r0: number, r1: number, d: number, depth: number, n = 14, flat = 1): void {
  const P = (t: number, r: number, e: number) => { const a = Math.PI * (1 - t); return [l + Math.cos(a) * r, y + Math.sin(a) * r * flat, e]; };
  for (let i = 0; i < n; i++) {
    const a = i / n, z = (i + 1) / n, D = d + depth;
    f.quad(P(a, r0, D), P(z, r0, D), P(z, r1, D), P(a, r1, D)).quad(P(a, r1, D), P(z, r1, D), P(z, r1, d), P(a, r1, d)).quad(P(a, r0, d), P(z, r0, d), P(z, r0, D), P(a, r0, D), 0.6);
  }
}
export const bar = (f: Face, a: readonly [number, number, number], b: readonly [number, number, number], r: number, seg = 5): void => {
  f.m.bar([f.X(a[0], a[2]), f.base + a[1], f.Z(a[0], a[2])], [f.X(b[0], b[2]), f.base + b[1], f.Z(b[0], b[2])], r, seg);
};

export function bench(b: BuildCtx, f: Face, l0: number, l1: number, y: number, d: number, c: RGB = [176, 132, 88], back = true): void {
  f.m.style(MAT.wood, c, { rand: f.rand });
  for (const e of [0, 0.14, 0.28]) f.box(l0, l1, y + 0.42, y + 0.46, d + e, d + e + 0.12, "fklrtb");
  if (back) for (const e of [0.6, 0.76]) f.box(l0, l1, y + e, y + e + 0.12, d - 0.05, d - 0.015, "fklrt");
  paint(f, BLACK, MAT.metalPaint);
  for (const l of [l0 + 0.15, l1 - 0.2]) f.box(l, l + 0.05, y - 0.1, y + 0.42, d, d + 0.05, "fklr").box(l, l + 0.05, y - 0.1, y + 0.42, d + 0.34, d + 0.39, "fklr").box(l, l + 0.05, y + 0.38, y + 0.42, d, d + 0.39, "lr");
  b.seg(f.X(l0, d + 0.4), f.Z(l0, d + 0.4), f.X(l1, d + 0.4), f.Z(l1, d + 0.4), f.base + y + 0.8);
}
export function awning(f: Face, l0: number, l1: number, y0: number, y1: number, out: number, c0: RGB, c1: RGB = c0, drop = 0.22): void {
  const n = c0 === c1 ? 1 : Math.max(4, Math.round((l1 - l0) / 0.36)), W = l1 - l0;
  for (let i = 0; i < n; i++) {
    const p = l0 + (W * i) / n, q = l0 + (W * (i + 1)) / n, c = i % 2 ? c1 : c0;
    f.m.style(MAT.plain, c, { rand: f.rand }); f.quad([p, y0, out], [q, y0, out], [q, y1, 0.06], [p, y1, 0.06]).rect(p, q, y0 - drop, y0, out);
    f.m.style(MAT.plain, [c[0] * 0.75, c[1] * 0.75, c[2] * 0.75], { extra: 1 }); f.quad([p, y0 - 0.005, out], [p, y1 - 0.005, 0.06], [q, y1 - 0.005, 0.06], [q, y0 - 0.005, out], 0.55).back(p, q, y0 - drop, y0, out - 0.004, 0.7);
  }
  f.m.style(MAT.plain, c0, { rand: f.rand });
  for (const l of [l0, l1]) f.tri3([l, y0, out], [l, y1, 0.06], [l, y0, 0.06]).tri3([l, y0, out], [l, y0, 0.06], [l, y1, 0.06]);
}
/** swan-neck lamps over a board */
export function goosenecks(f: Face, l0: number, l1: number, y: number, n: number, c: RGB = BLACK): void {
  for (let i = 0; i < n; i++) {
    const l = l0 + ((l1 - l0) * (i + 0.5)) / n;
    paint(f, c, MAT.metalPaint); bar(f, [l, y, 0], [l, y + 0.28, 0.25], 0.014, 4); bar(f, [l, y + 0.28, 0.25], [l, y + 0.18, 0.55], 0.014, 4); lathe(f, l, 0.6, [[0.14, y + 0.02], [0.03, y + 0.17]], 8);
    glow(f, [255, 226, 176], 60, true).m.shade(1); f.flat(l - 0.07, l + 0.07, 0.53, 0.67, y + 0.03, -1);
  }
}

/* ---------- street level, left to right ---------- */

export type Part =
  | { t: "glass"; w: number; bulk?: number; panes?: number; trade?: Trade; dress?: (f: Face, l0: number, l1: number, y0: number, y1: number) => void }
  | { t: "door"; w: number; deep?: number; color?: RGB; leaves?: 1 | 2; trade?: Trade }
  | { t: "pier"; w: number; sty?: Sty; out?: number }
  | { t: "room"; w: number; bulk?: number; panes?: number; fill: (f: Face, l0: number, l1: number, floor: number, head: number) => void };
export interface Street { parts: Part[]; top: number; frame: RGB; base: Sty; trade: Trade; seed?: number; transom?: boolean; g: (l: number) => number; thick?: number }

/** fills l0…l1 of an open ground floor; widths are shares of the whole */
export function street(wf: Face, l0: number, l1: number, o: Street): void {
  const f = wf.fine, sum = o.parts.reduce((a, q) => a + q.w, 0), K = (l1 - l0) / sum, IN = 0.13, T = o.thick ?? 0.065, seed = o.seed ?? 0.4;
  const pane = (p: number, q: number, y0: number, y1: number, d: number, floor: number, t: Trade) => { f.m.style(MAT.plain, [255, 255, 255], { kind: KIND.shop, extra: TRADES.indexOf(t), rand: seed }); f.pane(p, q, y0, y1, d, p - l0, y0 - floor, q - l0, y1 - floor, 0.95, 0.75); };
  const frame = (p: number, q: number, y0: number, y1: number, d: number, n: number, tr = 0) => {
    paint(f, o.frame);
    const box = (a: number, z: number, b: number, t: number) => f.box(a, z, b, t, d - 0.05, d + 0.03, "ftlrb");
    box(p, q, y0, y0 + T); box(p, q, y1 - T, y1); if (tr) box(p, q, tr - T / 2, tr + T / 2);
    for (let i = 0; i <= n; i++) { const c = p + ((q - p) * i) / n; box(Math.max(p, c - T / 2), Math.min(q, c + T / 2), y0, y1); }
  };
  let l = l0;
  for (const q of o.parts) {
    const a = l, z = (l += q.w * K), floor = Math.max(o.g(a), o.g(z)) + 0.04, low = Math.min(o.g(a), o.g(z)) - 0.3, head = o.top, tr = o.transom !== false && head - floor > 2.8 ? floor + 2.25 : 0;
    if (q.t === "pier") { wf.set(q.sty ?? o.base).box(a, z, low, head, -IN, q.out ?? 0.02, "flr", 1, 0.7); continue; }
    paint(f, o.frame).flat(a, z, -IN, 0, head, -1, 0.5, 0.65);
    if (q.t === "door") {
      const D = -(q.deep ?? 0.3) - IN, dh = Math.min(head, floor + 2.18), col = q.color ?? o.frame, n = q.leaves ?? 1, W = (z - a) / n;
      f.set(o.base).side(a, D, 0, low, head, 1, 0.65).side(z, D, 0, low, head, -1, 0.65).rect(a, z, low, floor, 0, 0.6).flat(a, z, D, 0, floor, 1, 0.55, 0.85);
      paint(f, o.frame).flat(a, z, D, -IN, head, -1, 0.4);
      for (let i = 0; i < n; i++) {
        const p = a + W * i + 0.04, r = a + W * (i + 1) - 0.04;
        paint(f, col).rect(p, r, floor, dh, D, 0.6, 0.75);
        pane(p + 0.12, r - 0.12, floor + 0.34, dh - 0.14, D + 0.01, floor, q.trade ?? o.trade);
        paint(f, STEEL, MAT.metalPaint).box(i ? p + 0.05 : r - 0.09, i ? p + 0.09 : r - 0.05, floor + 0.85, floor + 1.3, D, D + 0.06, "flrt");
      }
      if (head > dh + 0.12) { pane(a, z, dh, head, D, floor, q.trade ?? o.trade); paint(f, o.frame).rect(a, z, dh - 0.04, dh + 0.05, D + 0.012); }
      continue;
    }
    const y0 = floor + (q.bulk ?? 0.5), n = q.panes ?? Math.max(1, Math.round((z - a) / 1.7));
    f.set(o.base).strip(a, z, low, low, y0, y0, -0.02, 0.6, 0.95).flat(a, z, -IN, -0.02, y0, 1, 0.85);
    if (q.t === "glass") { pane(a, z, y0, head, -IN, floor, q.trade ?? o.trade); q.dress?.(f, a, z, y0, head); }
    else q.fill(wf, a, z, floor, head);
    frame(a, z, y0, head, -IN + 0.04, n, tr);
  }
}

/* ---------- a small house over a shop ---------- */

export interface Floor { y0: number; y1: number; at: number[]; w: number; sash?: Sash; arch?: number; head?: 0 | 1 | 2 | 3; to: number }
/** the wall above an open ground floor that reaches up to `top`; floors carry window centres in metres */
export function upper(s: Site, f: Face, w: Wall, top: number, floors: Floor[], sty: Sty = s.p.look.front, side = 0.06): void {
  const rows: Row[] = [{ y0: Math.min(w.g0, w.g1) - 0.35, y1: top, o: [{ t: "none", l0: side, l1: w.L - side, y0: Math.min(w.g0, w.g1) - 0.35, y1: top - 0.001 }] }];
  let y = top;
  floors.forEach((q, i) => {
    const o: Open[] = q.at.map((c, j) => ({ t: "win", l0: c - q.w / 2, l1: c + q.w / 2, y0: q.y0, y1: q.y1, arch: q.arch ?? 0, head: q.head ?? 1, sill: true, sash: q.sash ?? SASH.hung, home: (s.p.home + i * 5) & 63, room: j & 3 }));
    rows.push({ y0: y, y1: q.to, o, a0: 0.95, a1: i === floors.length - 1 ? 0.7 : 0.95 });
    y = q.to;
  });
  wall(s.k, f, sty, 0, w.L, rows);
}
/** evenly spaced window centres */
export const spread = (n: number, a: number, z: number): number[] => Array.from({ length: n }, (_, i) => a + ((z - a) * (i + 0.5)) / n);
/** a plain board for the second level of detail */
export const board = (m: Face, l0: number, l1: number, y0: number, y1: number, c: RGB, d = 0.12): void => { m.m.style(MAT.woodPaint, c); m.box(l0, l1, y0, y1, 0, d, "ftb"); };
