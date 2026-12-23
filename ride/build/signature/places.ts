/** The church with the dome, the kiosk in the square and its painted houses, the market, two walls for Leonard Cohen. */
import { MAT, type RGB } from "../../core/mesh";
import { IRON, type Face, type Sty } from "../bld/face";
import type { Site } from "../bld/houses";
import type { Plan, Wall } from "../bld/plan";
import { lid, ringsOf } from "../bld/roof";
import { stoop } from "../bld/stairs";
import { bays } from "../bld/layout";
import { SASH, wall, type Open, type Row } from "../bld/wall";
import { arch, bar, disc, glow, ground, lathe, paint, say, spread, type Entry, type Signature } from "./parts";

/* ---------- Saint-Michel-Archange, Saint-Viateur and Saint-Urbain (Aristide Beaugrand-Champagne, 1915) ---------- */
const BRICK: Sty = { mat: MAT.brickPainted, rgb: [226, 204, 166] }, BAND: Sty = { mat: MAT.brickPainted, rgb: [168, 98, 74] }, PALE: Sty = { mat: MAT.limestone, rgb: [248, 242, 228] };
const TURQUOISE: RGB = [106, 168, 158];
const DOME: Sty = { mat: MAT.metalPaint, rgb: TURQUOISE };
const frontOf = (p: Plan): Wall => p.walls.reduce((a, w) => (w.use === "front" && Math.abs(w.L - 18.3) < Math.abs(a.L - 18.3) ? w : a), p.walls[0]);
const BODY = 11.5, TOP = 16.2;
/** the big shapes, shared by both levels of detail; everything hangs off the Saint-Viateur front */
function domeAndTower(f: Face, seg: number): void {
  const c = f.L / 2, D = -19.5, R = 11.4, H = 12.6;
  // the square under the dome, with a great round arch in each side
  f.set(BRICK).box(c - H, c + H, BODY - 0.5, TOP, D - H, D + H, "fklr"); f.m.style(MAT.roofTar, [255, 255, 255]); f.flat(c - H, c + H, D - H, D + H, TOP);
  for (const [turn, l, d] of [[0, c - H, D + H], [-Math.PI / 2, c + H, D + H], [Math.PI, c + H, D - H], [Math.PI / 2, c - H, D - H]]) {
    const q = f.sub(l, d, turn, H * 2);
    q.set(BRICK); disc(q, H, TOP - 0.02, 0.05, 7.6, seg, 0, 0.5, 3.4);
    for (let i = 0; i < seg; i++) { const P = (t: number, e: number) => [H + Math.cos(t * Math.PI) * 7.6, TOP + Math.sin(t * Math.PI) * 3.4, e]; q.quad(P(i / seg, 0.05), P(i / seg, -4), P((i + 1) / seg, -4), P((i + 1) / seg, 0.05)); }
  }
  f.set(BRICK); lathe(f, c, D, [[R + 0.25, TOP - 0.3], [R + 0.25, TOP + 2.3], [R + 0.6, TOP + 2.45], [R + 0.6, TOP + 2.75], [R, TOP + 2.85]], seg * 2);
  const h = 10.6, prof: Array<[number, number]> = [];
  for (let i = 0; i <= Math.max(5, seg / 2); i++) { const a = (i / Math.max(5, seg / 2)) * Math.PI * 0.5; prof.push([Math.cos(a) * (R + 0.15), TOP + 2.8 + Math.sin(a) * h]); }
  prof[prof.length - 1][0] = 0;
  f.set(DOME); lathe(f, c, D, prof, seg * 2, true);
  lathe(f, c, D, [[0.9, TOP + 13.1], [0.9, TOP + 14.2], [1.1, TOP + 14.3], [0.5, TOP + 15], [0, TOP + 15.4]], 10);
}
/** the slender tower that reads as a minaret, at the Saint-Urbain corner */
function minaret(f: Face, seg: number, fine: boolean): void {
  const S = 2.35, l = f.L + 1.1, d = -3.6;
  f.set(BRICK).box(l - S, l + S, -0.5, 17.5, d - S, d + S, "fklr");
  const e = fine ? 0.012 : 0.05; for (let y = 1.6; y < 17; y += 1.15) f.set(BAND).box(l - S - e, l + S + e, y, y + 0.24, d - S - e, d + S + e, "fklr");
  f.set(PALE).box(l - S - 0.2, l + S + 0.2, 17.5, 17.9, d - S - 0.2, d + S + 0.2, "fklrtb");
  f.set(BRICK); lathe(f, l, d, [[S - 0.05, 17.9], [S - 0.35, 19], [S - 0.45, 32], [S - 0.1, 32.8], [S + 0.75, 33.7], [S + 0.75, 34]], seg);
  if (fine) { f.set(BAND); for (let y = 20; y < 31.8; y += 1.5) lathe(f, l, d, [[S - 0.345 - (y - 19) * 0.0077 + 0.02, y], [S - 0.345 - (y - 18.7) * 0.0077 + 0.02, y + 0.26]], seg); }
  // gallery, open lantern, its own little dome and cross
  f.set(PALE); lathe(f, l, d, [[S + 0.75, 34], [1, 34.05]], seg);
  if (fine) for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, z = ((i + 1) / 10) * Math.PI * 2, r = S + 0.6; f.set(PALE).quad([l + Math.cos(a) * r, 34, d + Math.sin(a) * r], [l + Math.cos(a) * r, 35, d + Math.sin(a) * r], [l + Math.cos(z) * r, 35, d + Math.sin(z) * r], [l + Math.cos(z) * r, 34, d + Math.sin(z) * r]).quad([l + Math.cos(z) * r, 34, d + Math.sin(z) * r], [l + Math.cos(z) * r, 35, d + Math.sin(z) * r], [l + Math.cos(a) * r, 35, d + Math.sin(a) * r], [l + Math.cos(a) * r, 34, d + Math.sin(a) * r]); }
  const n = fine ? 8 : 4; f.set(BRICK); for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * Math.PI * 2; lathe(f, l + Math.cos(a) * 1.35, d + Math.sin(a) * 1.35, [[0.24, 34], [0.24, 38.4]], fine ? 6 : 4); }
  if (fine) { f.m.style(MAT.metalPaint, [44, 42, 40]); lathe(f, l, d, [[0.9, 34], [0.9, 38.4]], 8, false, 0.4); }
  f.set(PALE); lathe(f, l, d, [[1.2, 38.3], [1.95, 38.4], [1.95, 38.9], [1.7, 39]], seg);
  f.set(DOME); lathe(f, l, d, [[1.75, 39], [1.8, 39.6], [1.55, 40.6], [1, 41.4], [0.4, 41.9], [0, 42.1]], seg, true);
  f.m.style(MAT.metalPaint, [206, 178, 96]); f.box(l - 0.05, l + 0.05, 42, 44.2, d - 0.05, d + 0.05, "fklrt").box(l - 0.5, l + 0.5, 43.3, 43.42, d - 0.05, d + 0.05, "fklrtb");
}
/** three leaves and a stem in pale brick: the parish was Irish */
function shamrock(f: Face, l: number, y: number, d: number, r: number): void { f.set(DOME); for (const a of [0.25, 0.92, 0.58]) disc(f, l + Math.cos(a * Math.PI * 2) * r * 0.62, y + Math.sin(a * Math.PI * 2) * r * 0.62, d, r * 0.52, 9); f.rect(l - r * 0.08, l + r * 0.08, y - r * 1.2, y, d); }

const archange: Entry = [100555041, {
  tune(p) { p.h = p.eave = BODY; p.plinth = 0.9; p.roof = "flat"; Object.assign(p.look, { front: BRICK, back: BRICK, stone: PALE, base: { mat: MAT.greystone, rgb: [214, 212, 206] }, trim: [88, 66, 50], door: [96, 52, 36] }); },
  whole(s, m, face) {
    const { p, k, b } = s, F0 = frontOf(p);
    for (const w of p.walls) {
      const f = face(w), L = w.L, main = w === F0, low = Math.min(w.g0, w.g1) - 0.4, o: Open[] = [], H = main ? TOP - 1 : BODY;
      f.set(p.look.base).strip(0, L, w.g0 - 0.35, w.g1 - 0.35, p.plinth, p.plinth, 0.06, 0.6, 0.9);
      if (main) {
        // a tall window of three lights under one arch on each side of the porch
        for (const c of [2.4, L - 2.4]) o.push({ t: "win", l0: c - 0.75, l1: c + 0.75, y0: 4.2, y1: 9.6, arch: 0.75, head: 2, sill: true, recess: 0.35, sash: SASH.steel, room: 2 });
      } else if (w.use !== "party" && L > 5) for (const q of bays(0.6, L - 0.6, 4.6, 1.9, 0.6)) o.push({ t: "win", l0: q.l0, l1: q.l1, y0: 3.4, y1: 9, arch: (q.l1 - q.l0) / 2, head: 2, sill: true, recess: 0.35, sash: SASH.steel, room: 2 });
      const row: Row = { y0: Math.max(low, p.plinth), y1: H, o, a0: 0.85, a1: 0.95 };
      wall(k, f, BRICK, 0, L, [row]);
      // red courses wrap the whole church, broken by the windows
      const F = f.fine;
      for (let y = 1.7; y < H - 1; y += 1.15) {
        let l = 0; F.set(BAND);
        for (const q of [...o.filter((e) => e.y0 < y + 0.24 && e.y1 > y), { l0: L, l1: L }]) { F.rect(l, q.l0 - (q.l0 < L ? 0.05 : 0), y, y + 0.24, 0.012); l = q.l1 + 0.05; }
      }
      // little arches under the eaves
      if (L > 2) { const n = Math.max(2, Math.round(L / 0.95)); for (let i = 0; i < n; i++) { const c = (L * (i + 0.5)) / n; F.set(PALE); arch(F, c, H - 0.95, 0.3, 0.44, 0, 0.12, 5); } f.set(PALE).box(0, L, H - 0.5, H, 0, 0.18, "ftb"); }
      b.seg(w.x0, w.z0, w.x0 + w.ax * L, w.z0 + w.az * L, p.base + H);
    }
    m.style(MAT.roofTar, [255, 255, 255], { rand: p.rand }); lid(m, ringsOf(p), p.base + BODY - 0.05);
    /* the Saint-Viateur front */
    const f = face(F0), F = f.fine, L = f.L, c = L / 2, g = ground(F0)(c), Y = p.plinth, H = TOP - 1;
    f.set(BRICK).box(0, L, BODY - 0.1, H, -6.8, -0.01, "klr"); f.m.style(MAT.roofTar, [255, 255, 255]); f.flat(0, L, -6.8, 0, H);
    f.set(BRICK); disc(f, c, H, 0, 6.4, 24, 0, 0.5, 4.2); f.quad([c + 6.4, H, -0.6], [c - 6.4, H, -0.6], [c - 3, H + 3.6, -0.6], [c + 3, H + 3.6, -0.6]);
    for (let i = 0; i < 24; i++) { const P = (t: number, e: number, q = 0) => [c + Math.cos(t * Math.PI) * (6.4 + q), H + Math.sin(t * Math.PI) * (4.2 + q), e]; f.set(PALE).quad(P(i / 24, 0.22, 0.3), P(i / 24, -0.7, 0.3), P((i + 1) / 24, -0.7, 0.3), P((i + 1) / 24, 0.22, 0.3)).quad(P(i / 24, 0.22, -0.15), P(i / 24, 0.22, 0.3), P((i + 1) / 24, 0.22, 0.3), P((i + 1) / 24, 0.22, -0.15)); }
    // recessed great arch: rose of coloured glass above, triple door below
    arch(f.set(PALE), c, 8.6, 4.3, 4.85, 0, 0.35, 22); for (const e of [-1, 1]) f.set(PALE).box(c + e * 4.575 - 0.275, c + e * 4.575 + 0.275, Y, 8.6, 0, 0.35, "flr");
    const N = 12, glass: RGB[] = [[58, 74, 116], [116, 52, 52], [54, 92, 80], [150, 116, 62]];
    for (let i = 0; i < N; i++) { glow(F, glass[i % 4], 30, true); disc(F, c, 8.9, 0.05, 2.9, 3, i / N + 0.008, (i + 1) / N - 0.008); }
    F.set(PALE); disc(F, c, 8.9, 0.07, 0.75, 12); arch(F, c, 8.9, 2.9, 3.25, 0, 0.16, 20); for (let i = 0; i < 20; i++) { const P = (t: number, r: number) => [c + Math.cos(-t * Math.PI) * r, 8.9 + Math.sin(-t * Math.PI) * r, 0.16]; F.quad(P(i / 20, 2.9), P(i / 20, 3.25), P((i + 1) / 20, 3.25), P((i + 1) / 20, 2.9)).quad(P((i + 1) / 20, 2.9), P((i + 1) / 20, 3.25), P(i / 20, 3.25), P(i / 20, 2.9)); }
    for (const x of [c - 2.75, c, c + 2.75]) {
      paint(f, p.look.door).rect(x - 0.95, x + 0.95, Y, Y + 2.7, 0.05, 0.6, 0.8); disc(f, x, Y + 2.7, 0.05, 0.95, 10, 0, 0.5);
      paint(F, [62, 34, 24]); for (const e of [-0.47, 0.47]) F.rect(x + e - 0.34, x + e + 0.34, Y + 0.2, Y + 1.2, 0.056).rect(x + e - 0.34, x + e + 0.34, Y + 1.4, Y + 2.5, 0.056); F.rect(x - 0.015, x + 0.015, Y, Y + 2.7, 0.06);
      for (let i = 0; i < 2; i++) { arch(f.set(i ? BAND : PALE), x, Y + 2.7, 0.95 + i * 0.2, 1.15 + i * 0.2, 0, 0.3 - i * 0.12, 12); for (const e of [-1, 1]) f.box(x + e * (1.05 + i * 0.2) - 0.1, x + e * (1.05 + i * 0.2) + 0.1, Y, Y + 2.7, 0, 0.3 - i * 0.12, "flr"); }
    }
    for (const x of [c - 6.2, c + 6.2]) shamrock(F, x, H - 2.6, 0.03, 0.75);
    shamrock(F, c, H + 2.6, 0.03, 0.9);
    stoop(k, f, c - 4.9, c + 4.9, Y, g, Math.min(F0.setback, 5), { land: 1.6, sty: { mat: MAT.limestone, rgb: [214, 210, 202] }, rail: true });
    domeAndTower(f, 20);
    // windows round the foot of the dome and in its four arches
    const D = -19.5; for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, q = f.sub(c + Math.cos(a) * 11.68, D + Math.sin(a) * 11.68, a - Math.PI / 2, 1); paint(q.fine, [40, 44, 52], MAT.plain).rect(-0.5, 0.5, TOP + 0.35, TOP + 1.4, 0.02); disc(q.fine, 0, TOP + 1.4, 0.02, 0.5, 8, 0, 0.5); arch(q.fine.set(PALE), 0, TOP + 1.4, 0.5, 0.66, 0, 0.08, 6); }
    f.m.style(MAT.metalPaint, [94, 152, 144]); for (let i = 0; i < 24; i++) { const a = ((i + 0.5) / 24) * Math.PI * 2; for (let j = 0; j < 7; j++) { const P = (t: number) => { const e = t * Math.PI * 0.49, r = Math.cos(e) * 11.62; return [c + Math.cos(a) * r, TOP + 2.8 + Math.sin(e) * 10.7, D + Math.sin(a) * r] as [number, number, number]; }; bar(F, P(j / 7), P((j + 1) / 7), 0.13, 4); } }
    minaret(f, 14, true);
    b.seg(f.X(L - 1.3, -1.2), f.Z(L - 1.3, -1.2), f.X(L + 3.5, -1.2), f.Z(L + 3.5, -1.2), p.base + 17);
  },
  far(_b, m, p, face) {
    for (const w of p.walls) {
      const q = face(w); q.set(BRICK).strip(0, w.L, w.g0 - 0.3, w.g1 - 0.3, BODY, BODY, 0, 0.7, 1);
      if (w.L > 3) { q.set(BAND); for (let y = 1.7; y < BODY - 1; y += 1.15) q.rect(0, w.L, y, y + 0.24, 0.05); }
    }
    m.style(MAT.roofTar, [255, 255, 255]); lid(m, ringsOf(p), p.base + BODY);
    const f = face(frontOf(p)), H = TOP - 1; f.set(BRICK).box(0, f.L, BODY, H, -6.8, 0, "fklrt"); disc(f, f.L / 2, H, 0, 6.4, 10, 0, 0.5, 4.2);
    paint(f, [84, 82, 84], MAT.plain); disc(f, f.L / 2, 8.9, 0.1, 2.9, 10); paint(f, p.look.door).rect(f.L / 2 - 3.7, f.L / 2 + 3.7, p.plinth, p.plinth + 3.2, 0.1);
    domeAndTower(f, 9); minaret(f, 8, false);
    return true;
  },
}];

/* ---------- Square Saint-Louis: the kiosk ---------- */
const kiosk: Entry = [143468188, {
  whole(s, _m, face) { drawKiosk(face(s.p.walls[0]), s.p, true, s); s.p.walls.forEach((w) => s.b.seg(w.x0, w.z0, w.x0 + w.ax * w.L, w.z0 + w.az * w.L, s.p.base + 3)); },
  far(_b, _m, p, face) { drawKiosk(face(p.walls[0]), p, false); return true; },
}];
function drawKiosk(f: Face, p: Plan, fine: boolean, s?: Site): void {
  const l = (p.cx - f.ox) * f.ax + (p.cz - f.oz) * f.az, d = (p.cx - f.ox) * f.nx + (p.cz - f.oz) * f.nz, R = 2.7, N = 8, seg = fine ? 16 : 8, green: RGB = [52, 92, 74], cream: RGB = [238, 230, 208];
  const P = (i: number, r: number) => { const a = ((i + 0.5) / N) * Math.PI * 2; return [l + Math.cos(a) * r, d + Math.sin(a) * r] as const; };
  f.set({ mat: MAT.greystone, rgb: [226, 222, 214] }); lathe(f, l, d, [[R + 0.55, -0.3], [R + 0.55, 0.2], [0, 0.21]], N * 2);
  for (let i = 0; i < N; i++) {
    const [a0, d0] = P(i + 1, R), [a1, d1] = P(i, R), W = Math.hypot(a1 - a0, d1 - d0), q = f.sub(a0, d0, Math.atan2(d1 - d0, a1 - a0), W);
    paint(q, cream).box(0, 0.12, 0.2, 2.95, -0.1, 0.05, "ftlr").box(W - 0.12, W, 0.2, 2.95, -0.1, 0.05, "ftlr").rect(0.12, W - 0.12, 2.5, 2.95, 0);
    paint(q, green).rect(0.12, W - 0.12, 0.2, 1.05, 0.02, 0.7, 0.95).box(0.1, W - 0.1, 1.05, 1.13, 0, 0.16, "ftb");
    if (fine) {
      paint(q.fine, [40, 72, 58]).rect(0.24, W / 2 - 0.05, 0.32, 0.94, 0.028).rect(W / 2 + 0.05, W - 0.24, 0.32, 0.94, 0.028);
      // serving hatches on the square's side, shutters on the rest
      q.m.style(MAT.plain, [255, 255, 255], { kind: 2, extra: i % 2 ? 0 : 28, rand: 0.37 }); q.pane(0.12, W - 0.12, 1.13, 2.5, -0.06, 0, 1, W - 0.24, 2.4, 0.9, 0.7);
      paint(q.fine, cream).box(W / 2 - 0.03, W / 2 + 0.03, 1.13, 2.5, -0.06, 0, "flr").box(0.12, W - 0.12, 2.05, 2.1, -0.06, 0, "ftb");
      s?.k.iron.panel(q, 0.05, 0.5, 2.62, W - 0.05, 0.5, 2.62, 0.33, IRON.fret, cream);
      if (i === 1 && s) say(s.k, q, "CAFÉ", 0.25, 2.58, 0.012, W - 0.5, 0.28, { style: 5, ink: green, board: cream, night: 0.6 });
      if (i === 2 && s) say(s.k, q, "GLACES", 0.25, 2.58, 0.012, W - 0.5, 0.28, { style: 5, ink: green, board: cream, night: 0.6 });
    } else { paint(q, [70, 78, 80]).rect(0.12, W - 0.12, 1.13, 2.5, -0.02); }
  }
  // the hat: a wide bell of slate, a lantern, a needle
  f.m.style(MAT.slate, [226, 214, 204], { rand: 0.3 }); lathe(f, l, d, [[R + 0.95, 2.92], [R + 0.2, 3.35], [1.75, 4.3], [0.85, 5.6], [0.72, 5.75]], N, false);
  paint(f, cream); lathe(f, l, d, [[R + 0.02, 2.93], [R + 0.95, 2.84], [R + 0.97, 2.94]], N); lathe(f, l, d, [[0.7, 5.7], [0.62, 5.8], [0.62, 6.35], [0.85, 6.42], [0.85, 6.5]], N);
  f.m.style(MAT.copper, [235, 244, 238]); lathe(f, l, d, [[0.88, 6.48], [0.5, 6.95], [0.1, 7.5], [0.03, 8.4], [0, 8.42]], seg);
  if (fine && s) { glow(f, [255, 220, 160], 30, true); lathe(f, l, d, [[0.635, 5.95], [0.635, 6.25]], N); s.b.lamp(f.X(l, d), f.base + 2.5, f.Z(l, d), [0.7, 0.59, 0.44], 8); }
}

/* ---------- painted houses ---------- */
type Coat = [front: RGB, trim: RGB, door: RGB, slate?: RGB];
/** keeps the house the kit would build, but gives it the colours, the stone front and the mansard of the square */
const painted = ([coat, trim, door, slate]: Coat, o: { stone?: boolean; brick?: boolean } = {}): Signature => ({
  tune(p) {
    // paint that has seen a few winters
    const old = p.look.front.mat, grey = (coat[0] + coat[1] + coat[2]) / 3, front = coat.map((c) => (c + (grey - c) * 0.2) * 0.95) as unknown as RGB;
    p.look.front = { mat: o.brick ? MAT.brickPainted : o.stone ? MAT.greystone : old === MAT.greystone ? MAT.limestone : MAT.brickPainted, rgb: front };
    p.look.trim = p.look.cornice = trim; p.look.sash = undefined; p.look.door = door;
    if (slate) p.look.slate = slate;
    if (slate && p.h > 7.4 && p.n > 1 && p.roof === "flat" && !p.g.m && p.walls.some((w) => w.use === "front" && w.L > 3)) {
      const top = p.h, cut = Math.min(2.9, top * 0.3);
      p.roof = "mansard"; p.eave = top - cut; p.n = Math.max(1, p.n - 1); p.parapet = 0.55; p.fh = (p.eave - p.plinth - 0.55) / p.n;
    }
  },
});
const W: RGB = [240, 236, 226], G: RGB = [220, 216, 208];
const SQUARE: Array<[number, Coat, { stone?: boolean; brick?: boolean }?]> = [
  // north side, 307 to 369: soft blues, ochre and rose between plain grey fronts
  [1446775397, [[196, 92, 74], W, [38, 70, 62], [214, 206, 198]], { brick: true }], [182029108, [[250, 246, 236], [70, 104, 134], [178, 54, 44], [120, 160, 196]], { stone: true }],
  [603145278, [[142, 172, 196], W, [214, 158, 48], [220, 212, 206]], { brick: true }], [893967739, [[248, 244, 236], [156, 52, 50], [40, 62, 98], [206, 112, 100]], { stone: true }],
  [1825269481, [[232, 206, 146], W, [50, 86, 72], [146, 178, 158]], { brick: true }], [1219701133, [[250, 248, 242], [58, 92, 78], [150, 40, 44], [136, 176, 150]], { stone: true }],
  [566254892, [[206, 142, 138], W, [44, 52, 84]], { brick: true }], [1282601439, [G, [82, 116, 140], [206, 96, 44], [224, 214, 204]], { stone: true }], [793413804, [[178, 196, 170], W, [122, 40, 46]], { brick: true }],
  // south side, 256 to 284
  [459070685, [[250, 246, 238], [132, 44, 46], [32, 66, 74], [208, 118, 104]], { stone: true }], [1707165722, [[176, 72, 62], [236, 226, 200], [44, 74, 104]], { brick: true }],
  [667048304, [[248, 246, 240], [54, 84, 74], [196, 128, 40], [222, 214, 206]], { stone: true }], [298312498, [[132, 160, 182], W, [170, 56, 44], [126, 158, 190]], { brick: true }],
  [11578250, [[236, 220, 180], [112, 60, 44], [62, 92, 74]], { brick: true }], [102278621, [[122, 146, 124], W, [208, 156, 60]], { brick: true }],
];
const ROWS: Array<[number, Coat]> = [
  // avenue Laval, 3624 to 3672, facing the square and on towards avenue des Pins
  [1256008004, [[216, 214, 206], [44, 80, 116], [186, 48, 40]]], [1439626081, [[202, 104, 78], W, [36, 72, 66]]], [644560868, [[222, 184, 104], [240, 236, 226], [46, 84, 112]]], [310656484, [[122, 156, 176], W, [208, 142, 40]]],
  [1705408617, [[164, 62, 56], [238, 228, 206], [54, 92, 80]]], [1619903732, [[238, 232, 218], [64, 104, 92], [170, 50, 60]]], [37385217, [[126, 152, 122], W, [196, 88, 44]]], [543728418, [[232, 228, 220], [128, 46, 48], [38, 60, 96]]], [118119408, [[206, 140, 126], W, [44, 66, 62]]], [1677429595, [[94, 122, 146], [240, 234, 220], [214, 162, 52]]],
  // rue Drolet above the square, 3686 to 3715
  [1324083401, [[214, 128, 72], W, [40, 82, 92]]], [462963521, [[116, 156, 160], [240, 234, 220], [182, 52, 46]]], [844094864, [[232, 200, 112], [66, 86, 74], [128, 44, 48]]], [980630404, [[178, 70, 64], W, [44, 78, 112]]], [2052128929, [[132, 158, 130], [240, 236, 226], [204, 146, 46]]],
  [1666375340, [[84, 112, 140], W, [206, 92, 46]]], [40602327, [[208, 134, 126], [240, 236, 226], [48, 84, 76]]], [226939127, [[236, 226, 200], [156, 54, 46], [36, 66, 90]]], [1316222975, [[150, 172, 186], W, [170, 48, 52]]],
];
const HOUSES: Entry[] = [...SQUARE.map(([id, c, o]): Entry => [id, painted(c, o)]), ...ROWS.map(([id, c]): Entry => [id, painted(c, { brick: true })])];

/* ---------- Marché Jean-Talon: the open hall and its stalls ---------- */
const PRODUCE: Array<[RGB, number]> = [[[224, 116, 30], 0.15], [[188, 40, 32], 0.06], [[96, 138, 52], 0.1], [[228, 184, 60], 0.09], [[122, 40, 74], 0.07], [[222, 206, 168], 0.08], [[152, 176, 74], 0.07], [[206, 70, 40], 0.08]];
function heap(f: Face, l0: number, l1: number, y: number, d0: number, d1: number, c: RGB, r: number, seed: number): void {
  const n = Math.max(1, Math.min(5, Math.floor((l1 - l0) / (r * 1.9)))), m = Math.max(1, Math.min(3, Math.floor((d1 - d0) / (r * 1.9))));
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const l = l0 + ((l1 - l0) * (i + 0.5)) / n, d = d0 + ((d1 - d0) * (j + 0.5)) / m, k = 0.86 + (((i * 7 + j * 13 + seed * 5) % 9) / 9) * 0.28, Y = y + ((i + j + seed) % 3) * r * 0.3;
    f.m.style(MAT.plain, [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)]); lathe(f, l, d, [[r, Y + r * 0.4], [r * 0.75, Y + r * 1.3], [0, Y + r * 1.62]], 5, true);
  }
}
const market: Entry = [2123319761, {
  whole(s, _m, face) { drawMarket(face(s.p.walls[0]), s.p, s); },
  far(_b, _m, p, face) { drawMarket(face(p.walls[0]), p); return true; },
}];
function drawMarket(f: Face, p: Plan, s?: Site): void {
  const L = f.L, W = p.walls[1].L, E = 3.4, R = 5.4, green: RGB = [40, 92, 70], cream: RGB = [240, 236, 224], g = Math.min(...p.walls.map((w) => Math.min(w.g0, w.g1)));
  const n = Math.round(L / 5), bay = L / n;
  // steel posts and the long tin roof with its raised ridge
  for (let i = 0; i <= n; i++) for (const d of [-0.5, -W + 0.5]) { const l = Math.min(L - 0.2, Math.max(0.2, bay * i)); paint(f, green, MAT.metalPaint).box(l - 0.08, l + 0.08, g - 0.2, E, d - 0.08, d + 0.08, "fklr"); if (s) s.b.cir(f.X(l, d), f.Z(l, d), 0.14, p.base + 3); }
  f.m.style(MAT.metalSheet, [150, 186, 168]);
  f.quad([-0.8, E, 0.9], [L + 0.8, E, 0.9], [L + 0.8, R, -W / 2], [-0.8, R, -W / 2]).quad([L + 0.8, E, -W - 0.9], [-0.8, E, -W - 0.9], [-0.8, R, -W / 2], [L + 0.8, R, -W / 2]);
  f.m.style(MAT.wood, [206, 184, 156]); f.quad([-0.8, E - 0.06, 0.9], [-0.8, R - 0.06, -W / 2], [L + 0.8, R - 0.06, -W / 2], [L + 0.8, E - 0.06, 0.9], 0.6).quad([L + 0.8, E - 0.06, -W - 0.9], [L + 0.8, R - 0.06, -W / 2], [-0.8, R - 0.06, -W / 2], [-0.8, E - 0.06, -W - 0.9], 0.6);
  paint(f, green, MAT.metalPaint).box(-0.8, L + 0.8, E - 0.3, E + 0.02, 0.86, 0.92, "fkb").box(-0.8, L + 0.8, E - 0.3, E + 0.02, -W - 0.92, -W - 0.86, "fkb");
  for (const [l, e] of [[-0.8, -1], [L + 0.8, 1]] as const) { const t = [[l, E - 0.05, 0.9], [l, R, -W / 2], [l, E - 0.05, -W - 0.9]]; paint(f, cream).tri3(t[0], t[1], t[2]); f.tri3(t[0], t[2], t[1]); if (s) say(s.k, f.sub(l, -W / 2 + (e < 0 ? -2.6 : 2.6), e < 0 ? Math.PI / 2 : -Math.PI / 2, 5.2), "MARCHÉ JEAN-TALON", 0, E + 0.12, 0.02, 5.2, 0.72, { style: 3, ink: green, board: cream, night: 0.5 }); }
  /* stalls back to back down the hall, produce tilted towards the aisles */
  const stripes: RGB[] = [[196, 54, 44], [46, 104, 78], [226, 170, 56], [52, 96, 140]];
  for (let i = 0; i < n; i++) for (const side of [0, 1]) {
    const a = bay * i + 0.45, z = bay * (i + 1) - 0.45, q = side ? f.sub(L, -W, Math.PI, L) : f, c = stripes[(i + side * 2) % 4];
    f.m.style(MAT.wood, [186, 152, 112]); q.box(a, z, g, g + 0.72, -1.95, -0.75, "flrkt", 1, 0.6);
    if (!s) { paint(q, PRODUCE[(i * 3 + side) % 8][0], MAT.plain).box(a, z, g + 0.72, g + 0.95, -1.9, -0.8, "ftlr"); continue; }
    const Q = q.fine, m = 4;
    for (let j = 0; j < m; j++) for (let row = 0; row < 2; row++) {
      const p0 = a + ((z - a) * j) / m, p1 = a + ((z - a) * (j + 1)) / m, d0 = -1.92 + row * 0.6, y = g + 0.94 - row * 0.2, [pc, r] = PRODUCE[(i * 5 + j * 3 + row * 2 + side) % 8];
      Q.m.style(MAT.wood, [222, 192, 148]); Q.box(p0 + 0.03, p1 - 0.03, y - 0.2, y + 0.05, d0, d0 + 0.56, "flrk").flat(p0 + 0.03, p1 - 0.03, d0, d0 + 0.56, y - 0.02, 1, 0.5);
      heap(Q, p0 + 0.06, p1 - 0.06, y - 0.02, d0 + 0.03, d0 + 0.53, pc, r, i + j);
      if (row) { paint(Q, cream, MAT.plain).rect((p0 + p1) / 2 - 0.13, (p0 + p1) / 2 + 0.13, y + 0.12, y + 0.3, d0 + 0.5); }
    }
    for (let j = 0; j < 9; j++) { const p0 = a - 0.3 + ((z - a + 0.6) * j) / 9, p1 = a - 0.3 + ((z - a + 0.6) * (j + 1)) / 9; f.m.style(MAT.plain, j % 2 ? cream : c); q.rect(p0, p1, 2.35, 2.68, 0.3).back(p0, p1, 2.35, 2.68, 0.29).quad([p0, 2.68, 0.3], [p1, 2.68, 0.3], [p1, 3.05, -0.5], [p0, 3.05, -0.5]).quad([p0, 2.67, 0.3], [p0, 3.04, -0.5], [p1, 3.04, -0.5], [p1, 2.67, 0.3], 0.6); }
    // pumpkins on the ground in front, it is October
    if (s.b.season === "autumn") heap(Q, a + 0.2, a + 1.7, g + 0.02, -0.62, 0.05, [230, 118, 32], 0.17, i);
    paint(Q, [40, 42, 44], MAT.metalPaint); lathe(Q, (a + z) / 2, -1.5, [[0.22, 2.55], [0.05, 2.75]], 8); bar(Q, [(a + z) / 2, 2.75, -1.5], [(a + z) / 2, 3.75, -1.5], 0.01, 3); glow(Q, [255, 222, 160], 40, true).flat((a + z) / 2 - 0.1, (a + z) / 2 + 0.1, -1.6, -1.4, 2.57, -1);
    if (i % 2 === side) s.b.lamp(q.X((a + z) / 2, -1.2), p.base + 2.4, q.Z((a + z) / 2, -1.2), [0.7, 0.6, 0.44], 7);
    s.b.seg(q.X(a, -0.75), q.Z(a, -0.75), q.X(z, -0.75), q.Z(z, -0.75), p.base + 1.2);
  }
}

/* ---------- for Leonard Cohen: two original paintings on the real walls, no portrait ---------- */
type Paint = (u: number, v: number) => RGB;
const mix = (a: RGB, b: RGB, t: number): RGB => { const k = Math.max(0, Math.min(1, t)); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; };
/** a fedora in three shapes: crown, band and brim; returns which one, or 0. x, y in brim half-widths */
function hat(x: number, y: number): number {
  const s = x * 0.985 - y * 0.17, t = x * 0.17 + y * 0.985;
  if (Math.abs(s) < 1 && Math.abs(t + 0.13 * s * s) < 0.105 * Math.sqrt(1 - s * s) + 0.012) return 3;
  const w = 0.56 - Math.max(0, t) * 0.17, top = 0.7 - 0.12 * Math.exp(-((s / 0.16) ** 2)) - 0.22 * s * s;
  if (t > 0 && Math.abs(s) < w && t < top) return t < 0.2 ? 2 : 1;
  return 0;
}
function bird(x: number, y: number): boolean {
  const body = (x / 1) ** 2 + ((y - 0.1 * x) / 0.46) ** 2 < 1, head = Math.hypot(x - 0.95, y - 0.42) < 0.36, beak = x > 1.2 && x < 1.62 && Math.abs(y - 0.42) < 0.11 * (1.62 - x) * 2.4, tail = x < -0.8 && x > -2 && Math.abs(y + 0.22 * (-x - 0.8) - 0.02) < 0.15;
  return body || head || beak || tail;
}
/** rows of flat colour; each row merges its runs, so sharp shapes cost few triangles */
function fresco(f: Face, l0: number, l1: number, y0: number, y1: number, d: number, step: number, colour: Paint): void {
  const n = Math.round((y1 - y0) / step), m = Math.round((l1 - l0) / (step * 0.55)), h = (y1 - y0) / n, w = (l1 - l0) / m;
  for (let j = 0; j < n; j++) {
    let from = 0, c = colour((0.5 / m), (j + 0.5) / n);
    for (let i = 1; i <= m; i++) {
      const q = i < m ? colour((i + 0.5) / m, (j + 0.5) / n) : null;
      if (q && Math.abs(q[0] - c[0]) + Math.abs(q[1] - c[1]) + Math.abs(q[2] - c[2]) < 7) continue;
      f.m.style(MAT.stucco, c, { rand: f.rand }); f.rect(l0 + from * w, l0 + i * w, y0 + j * h, y0 + (j + 1) * h, d);
      from = i; if (q) c = q;
    }
  }
}
/** Crescent Street: a tower of lit windows climbs out of the dusk and wears a hat; one bird on one wire */
const towerOfWindows = (A: number): Paint => (u, v) => {
  const Y = v * A, x = (u - 0.5) * 2, sky = mix(mix([232, 152, 84], [196, 92, 78], v * 2.2), [54, 58, 98], (v - 0.32) * 1.7), band = Math.floor((v + Math.sin(u * 5.2) * 0.012) * 26) % 2 ? 1 : 0.93;
  const S: RGB = [sky[0] * band, sky[1] * band, sky[2] * band], k = hat(x / 0.86, (Y - A * 0.79) / 0.86 * 2 * 0.5 * 2);
  if (k) return k === 2 ? [150, 62, 44] : k === 3 ? [38, 36, 44] : [56, 52, 60];
  // rings of sound spreading from under the brim
  const r = Math.hypot(x, (Y - A * 0.76) * 2);
  if (Y < A * 0.77 && Math.abs(x) > 0.42 && r > 0.55 && r < 2.6 && (r * 6.5) % 1 < 0.22) return mix(S, [250, 226, 176], 0.6 - r * 0.16);
  if (Math.abs(x) < 0.4 && Y < A * 0.755) {
    const fl = Y / 0.155, col = (x + 0.4) / 0.16, a = fl % 1, b = col % 1, lit = Math.sin(Math.floor(fl) * 12.9 + Math.floor(col) * 78.2) * 43758.5;
    if (a > 0.24 && a < 0.8 && b > 0.2 && b < 0.8) return lit - Math.floor(lit) > 0.36 ? [250, 206, 112] : [92, 80, 96];
    return x < 0.1 ? [120, 66, 62] : [88, 52, 60];
  }
  const wire = A * 0.2 + x * x * 0.05;
  if (Math.abs(Y - wire) < 0.012) return [34, 32, 42];
  if (bird((x - 0.68) / 0.115, (Y - wire - 0.036) * 2 / 0.115)) return [30, 30, 40];
  return S;
};
/** Napoléon: violet lines of force around an empty hat, over plum and cream */
const violetLines = (A: number): Paint => (u, v) => {
  const x = (u - 0.5) * 2, y = (v * A - A * 0.63) * 2, k = hat(x / 0.8, y / 0.8);
  if (k) return k === 2 ? [226, 168, 74] : k === 3 ? [44, 34, 58] : [66, 50, 82];
  const a = Math.atan2(y - 0.1, x), r = Math.hypot(x, y - 0.1), wave = r * 5.4 + Math.sin(a * 3 + r * 1.7) * 0.55, t = wave - Math.floor(wave), ground = mix([240, 226, 200], [212, 176, 186], v);
  const wire = -A * 1.06 + x * 0.06;
  if (Math.abs(y - wire) < 0.022) return [40, 32, 52];
  if (bird((x + 0.5) / 0.13, (y - wire - 0.065) / 0.13)) return [40, 32, 52];
  if (y < wire - 0.25) return Math.floor((y - wire) * 9) % 2 ? [92, 66, 130] : [116, 86, 156];
  return t < 0.34 ? mix([112, 74, 160], [70, 96, 158], Math.sin(a * 2) * 0.5 + 0.5) : ground;
};
const crescentWall = (w: Wall) => w.use !== "front" && w.L > 22.6 && w.L < 23.6, napoleonWall = (w: Wall) => w.L > 45 && w.L < 48;
function muralSignature(on: (w: Wall) => boolean, make: (aspect: number) => Paint, foot: number, span: [number, number], step: number): Signature {
  return {
    front(s, f, w) {
      if (!on(w)) return false;
      const top = s.p.h, sty = s.p.look.back;
      // lofts beyond the painting keep their windows
      const free = span[1] + 1.2, n = Math.floor((w.L - free - 0.6) / 3.4), end = n > 0 ? free : w.L;
      f.set(sty).strip(0, end, w.g0 - 0.35, w.g1 - 0.35, top, top, 0, 0.7, 1);
      if (n > 0) {
        const y = Math.max(w.g0, w.g1) + foot, H = (top - 0.6 - y) / Math.round((top - y) / 3.75), rows: Row[] = [{ y0: Math.min(w.g0, w.g1) - 0.35, y1: y, o: [] }];
        for (let q = y; q < top - 1.5; q += H) rows.push({ y0: q, y1: q + H, o: spread(n, free, w.L - 0.6).map((c, j) => ({ t: "win", l0: c - 1.05, l1: c + 1.05, y0: q + 0.95, y1: q + 3.05, sash: SASH.steel, sill: true, recess: 0.2, home: (s.p.home + rows.length * 3) & 63, room: j & 3 })) });
        rows.push({ y0: rows[rows.length - 1].y1, y1: top, o: [] });
        wall(s.k, f, sty, free, w.L, rows);
      }
      f.set(s.p.look.stone).box(0, w.L, top - 0.2, top + 0.02, 0, 0.2, "ftb");
      const y0 = Math.max(w.g0, w.g1) + foot, y1 = top - 0.5;
      fresco(f.fine, ...span, y0, y1, 0.16, step, make((y1 - y0) / (span[1] - span[0])));
      return true;
    },
    far(_b, _m, p, face) { for (const w of p.walls) if (on(w)) { const y0 = Math.max(w.g0, w.g1) + foot, y1 = p.h - 0.5; fresco(face(w), ...span, y0, y1, 0.3, 0.55, make((y1 - y0) / (span[1] - span[0]))); } return false; },
  };
}
const crescent: Entry = [398358960, muralSignature(crescentWall, towerOfWindows, 1, [0.2, 22.9], 0.24)];
const napoleon: Entry = [1018493499, muralSignature(napoleonWall, violetLines, 8.6, [3, 23.5], 0.18)];

export const PLACES: Entry[] = [archange, kiosk, market, crescent, napoleon, ...HOUSES];
