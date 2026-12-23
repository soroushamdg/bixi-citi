/** Picture palaces: the Rialto, the Outremont, the old Globe on the Main and the Saint-Denis. */
import { MAT, KIND, type RGB } from "../../core/mesh";
import { int, IRON, type Face, type Sty } from "../bld/face";
import type { Site } from "../bld/houses";
import type { Plan } from "../bld/plan";
import { cornice, SASH, wall, type Open, type Row } from "../bld/wall";
import { arch, BLACK, board, disc, glow, ground, lathe, paint, say, spread, street, upper, type Entry, type Part } from "./parts";
import type { Word } from "./words";

const STONE: Sty = { mat: MAT.limestone, rgb: [250, 242, 222] };
const flat = (p: Plan, n: number, h: number, front: Sty, trim: RGB) => { p.n = n; p.h = p.eave = h; p.roof = "flat"; p.plinth = 0.17; p.fh = (h - 0.17 - p.parapet) / n; p.shops = true; p.look.front = front; p.look.trim = trim; p.look.sash = undefined; };

/** a canopy over the doors: lit soffit, a row of bulbs, letters on three sides */
function marquee(s: Site, f: Face, l0: number, l1: number, y0: number, y1: number, out: number, text: Word, o: { face: RGB; ink: RGB; rim: RGB; style: number }): void {
  const { k, b } = s, F = f.fine;
  paint(f, o.rim, MAT.metalPaint).box(l0, l1, y0, y1, 0, out, "ftblr");
  paint(f, [o.rim[0] * 0.8, o.rim[1] * 0.8, o.rim[2] * 0.8], MAT.metalPaint).box(l0 - 0.08, l1 + 0.08, y1 - 0.1, y1 + 0.06, 0, out + 0.08, "ftblr").box(l0 - 0.08, l1 + 0.08, y0 - 0.03, y0 + 0.09, 0, out + 0.08, "ftblr");
  const h = y1 - y0 - 0.4;
  say(k, f, text, l0 + 0.15, y0 + 0.2, out + 0.012, l1 - l0 - 0.3, h, { style: o.style, ink: o.ink, board: o.face, night: 1 });
  if (out > 1.2) { say(k, f, text, l0 - 0.01, y0 + 0.2, 0.15, out - 0.3, h, { style: o.style, ink: o.ink, board: o.face, night: 1, across: -1 }); say(k, f, text, l1 + 0.01, y0 + 0.2, 0.15, out - 0.3, h, { style: o.style, ink: o.ink, board: o.face, night: 1, across: 1 }); }
  const n = Math.round((l1 - l0) / 0.32), m = Math.round(out / 0.32);
  glow(F, [255, 220, 150], 26);
  for (let i = 0; i <= n; i++) { const l = l0 + ((l1 - l0) * i) / n; F.box(l - 0.035, l + 0.035, y0 + 0.005, y0 + 0.075, out + 0.08, out + 0.13, "flrtb"); }
  for (let i = 0; i < m; i++) { const d = ((i + 0.5) * out) / m; F.box(l0 - 0.13, l0 - 0.08, y0 + 0.005, y0 + 0.075, d - 0.035, d + 0.035, "flkt").box(l1 + 0.08, l1 + 0.13, y0 + 0.005, y0 + 0.075, d - 0.035, d + 0.035, "frkt"); }
  for (let i = 0; i < Math.floor((l1 - l0) / 1.1); i++) { const l = l0 + 0.6 + i * 1.1; glow(F, [255, 232, 186], 24); F.flat(l - 0.3, l + 0.3, out * 0.25, out * 0.8, y0 - 0.034, -1); }
  for (const t of [0.25, 0.75]) b.lamp(f.X(l0 + (l1 - l0) * t, out * 0.7), f.base + y0 - 0.2, f.Z(l0 + (l1 - l0) * t, out * 0.7), [0.7, 0.59, 0.41], 9);
}
/** framed bills beside the doors */
function posters(f: Face, at: number[], y: number, d: number): void {
  const C: RGB[] = [[196, 60, 46], [40, 92, 120], [230, 176, 70], [96, 62, 110], [54, 110, 82]];
  at.forEach((l, i) => { paint(f, [176, 146, 84], MAT.metalPaint).box(l - 0.42, l + 0.42, y, y + 1.3, d, d + 0.05, "ftlrb"); paint(f, C[i % 5], MAT.plain).rect(l - 0.36, l + 0.36, y + 0.06, y + 1.24, d + 0.053); paint(f, C[(i + 2) % 5], MAT.plain); disc(f, l, y + 0.75, d + 0.056, 0.24, 10); paint(f, [244, 238, 224], MAT.plain).rect(l - 0.28, l + 0.28, y + 0.16, y + 0.26, d + 0.056).rect(l - 0.2, l + 0.2, y + 0.32, y + 0.37, d + 0.056); });
}
/** oval shield with leaves either side */
function cartouche(f: Face, l: number, y: number, r: number, d: number): void {
  f.set(STONE); disc(f, l, y, d + 0.16, r * 0.72, 14, 0, 1, r); arch(f, l, y, r * 0.72, r * 0.98, d, 0.2, 10);
  for (const q of [-1, 1]) { f.quad([l + q * r * 0.6 - 0.02, y - r * 0.9, d + 0.12], [l + q * r * 1.6, y - r * 0.55, d + 0.05], [l + q * r * 1.7, y + r * 0.1, d + 0.05], [l + q * r * 0.6 + 0.02, y + r * 0.5, d + 0.12]).quad([l + q * r * 0.6 + 0.02, y + r * 0.5, d + 0.12], [l + q * r * 1.7, y + r * 0.1, d + 0.05], [l + q * r * 1.6, y - r * 0.55, d + 0.05], [l + q * r * 0.6 - 0.02, y - r * 0.9, d + 0.12]); }
}

/* ---------- Rialto, 5723 avenue du Parc: seven bays after the Paris Opéra ---------- */
const rialto: Entry = [479909773, {
  tune: (p) => { flat(p, 4, 15.2, STONE, [88, 96, 92]); p.look.stone = STONE; p.look.base = { mat: MAT.granite, rgb: [205, 202, 198] }; },
  front(s, f, w) {
    if (w.use !== "front" || w.L < 25) return false;
    const L = w.L, g = ground(w), { k } = s, y = Math.max(w.g0, w.g1), T = y + 3.9, P = 4.9, B = (L - 2 * P) / 5, cx = (i: number) => P + B * (i + 0.5), Y1 = y + 4.9, Y2 = y + 11.3, Y3 = s.p.h - 0.7;
    const win = (c: number, W: number, y0: number, y1: number, o: Partial<Open> = {}): Open => ({ t: "win", l0: c - W / 2, l1: c + W / 2, y0, y1, recess: 0.35, sash: SASH.casement, sill: true, head: 0, home: s.p.home, room: 1, ...o });
    const rows: Row[] = [
      { y0: y - 0.5, y1: T, o: [{ t: "none", l0: 0.1, l1: L - 0.1, y0: y - 0.5, y1: T - 0.001 }] },
      { y0: T, y1: Y1, o: [] },
      { y0: Y1, y1: Y2, a1: 0.85, o: [...[0, 1, 2, 3, 4].map((i) => win(cx(i), 2.1, Y1 + 0.95, Y1 + 5.2, { arch: 1.05, sash: SASH.steel })), ...[P / 2, L - P / 2].map((c) => win(c, 1.9, Y1 + 0.95, Y1 + 4.3, { head: 3 }))] },
      { y0: Y2, y1: s.p.h, a1: 0.7, o: [...[0, 1, 2, 3, 4].map((i) => win(cx(i), 1.5, Y2 + 0.95, Y2 + 2.35)), ...[P / 2, L - P / 2].map((c) => win(c, 1.5, Y2 + 0.95, Y2 + 2.35))] },
    ];
    wall(k, f, STONE, 0, L, rows);
    const pierS: Sty = STONE, shop: Part[] = [{ t: "pier", w: 0.45, sty: pierS }, { t: "glass", w: 3.6, panes: 2, trade: "restaurant" }, { t: "pier", w: 0.35, sty: pierS }, { t: "door", w: 1, trade: "restaurant" }, { t: "pier", w: 0.45, sty: pierS }, { t: "glass", w: 3.1, panes: 2, trade: "gallery" }, { t: "pier", w: 0.7, sty: pierS }];
    street(f, 0.1, L - 0.1, {
      top: T, frame: [70, 48, 36], base: { mat: MAT.granite, rgb: [205, 202, 198] }, trade: "theatre", g, seed: 0.44,
      parts: [...shop, { t: "door", w: 2.1, leaves: 2, deep: 1.1, color: [122, 34, 30] }, { t: "pier", w: 0.4, sty: pierS }, { t: "door", w: 2.1, leaves: 2, deep: 1.1, color: [122, 34, 30] }, { t: "pier", w: 0.4, sty: pierS }, { t: "door", w: 2.1, leaves: 2, deep: 1.1, color: [122, 34, 30] }, ...[...shop].reverse()],
    });
    const F = f.fine;
    // the great order: columns between the middle bays, paired pilasters on the end pavilions
    f.set(STONE).extrude(0, L, [[0, Y1 - 0.95], [0.18, Y1 - 0.9], [0.18, Y1 - 0.3], [0.34, Y1 - 0.2], [0.34, Y1], [0, Y1 + 0.02]], "lr");
    for (let i = 0; i <= 5; i++) {
      const l = P + B * i, d = 0.42;
      f.set(STONE).box(l - 0.46, l + 0.46, Y1, Y1 + 0.95, 0, 0.85, "ftlr").box(l - 0.42, l + 0.42, Y2 - 1.0, Y2 - 0.82, 0, 0.82, "ftblr");
      lathe(f, l, d, [[0.4, Y1 + 0.95], [0.4, Y1 + 1.05], [0.32, Y1 + 1.12], [0.32, Y1 + 1.2], [0.28, Y1 + 5], [0.29, Y1 + 5.05], [0.3, Y1 + 5.1], [0.42, Y1 + 5.4]], 14);
      if (i < 5) k.iron.panel(f, l + 0.46, 0.3, Y1, l + B - 0.46, 0.3, Y1, 0.95, IRON.turned, [238, 230, 210]);
    }
    for (const c of [0.45, P - 0.9, L - P + 0.9, L - 0.45]) { f.set(STONE).box(c - 0.33, c + 0.33, Y1, Y2 - 0.82, 0, 0.22, "flr").box(c - 0.4, c + 0.4, Y2 - 1.05, Y2 - 0.82, 0, 0.32, "ftblr").box(c - 0.42, c + 0.42, Y1, Y1 + 0.5, 0, 0.32, "ftlr"); }
    // round medallions between arch and entablature, swags over the pavilions
    for (let i = 0; i < 5; i++) { arch(F.set(STONE), cx(i), Y1 + 4.15, 1.05, 1.32, 0, 0.1); F.box(cx(i) - 0.16, cx(i) + 0.16, Y1 + 5.1, Y1 + 5.62, 0, 0.24, "ftblr"); }
    for (const c of [P / 2, L - P / 2]) cartouche(f, c, Y1 + 5.3, 0.42, 0.02);
    f.set(STONE).extrude(0, L, [[0, Y2 - 0.82], [0.9, Y2 - 0.8], [0.9, Y2 - 0.45], [0.96, Y2 - 0.4], [1.2, Y2 - 0.12], [1.22, Y2], [0, Y2 + 0.08]], "lr");
    // attic: pilaster strips, garlands, then the crown with its cartouche
    for (let i = 0; i <= 5; i++) f.set(STONE).box(P + B * i - 0.36, P + B * i + 0.36, Y2, Y3, 0, 0.2, "flr");
    cornice(k, f, "stone", 0, L, s.p.h, { sty: STONE, h: 0.95, out: 0.75 });
    f.set(STONE).box(P - 0.2, L - P + 0.2, s.p.h, s.p.h + 0.75, -0.35, 0.1, "ftklr").box(P - 0.3, L - P + 0.3, s.p.h + 0.75, s.p.h + 0.9, -0.42, 0.2, "ftkblr");
    for (const c of [P / 2, L - P / 2]) { f.set(STONE); disc(f, c, s.p.h, 0.12, P / 2 - 0.15, 16, 0, 0.5, 1.45); arch(f, c, s.p.h, P / 2 - 0.35, P / 2 - 0.05, 0.05, 0.3, 16, 0.62); f.quad([c + P / 2, s.p.h, -0.3], [c - P / 2, s.p.h, -0.3], [c - 0.6, s.p.h + 1.45, -0.3], [c + 0.6, s.p.h + 1.45, -0.3]); cartouche(f, c, s.p.h + 0.62, 0.4, 0.14); }
    cartouche(f, L / 2, s.p.h + 0.95, 0.8, 0.12);
    marquee(s, f, L / 2 - 4.3, L / 2 + 4.3, T - 0.05, T + 1.25, 2.3, "RIALTO", { face: [250, 246, 232], ink: [188, 26, 26], rim: [128, 28, 28], style: 5 });
    posters(F, [L / 2 - 4.0, L / 2 + 4.0], y + 1.1, 0.03);
    // floor of light on the columns after dark
    for (const t of [0.12, 0.35, 0.65, 0.88]) s.b.lamp(f.X(L * t, 2.2), f.base + Y1 + 0.6, f.Z(L * t, 2.2), [0.7, 0.57, 0.38], 7);
    return true;
  },
  far(_b, _m, p, face) {
    for (const w of p.walls) if (w.use === "front" && w.L > 25) { const f = face(w), y = Math.max(w.g0, w.g1), B = (w.L - 9.8) / 5; for (let i = 0; i <= 5; i++) f.set(STONE).box(4.9 + B * i - 0.35, 4.9 + B * i + 0.35, y + 4.9, y + 10.4, 0, 0.7, "flr"); f.set(STONE).box(0, w.L, y + 10.4, y + 11.3, 0, 1, "ftb"); paint(f, [214, 170, 156], MAT.metalPaint).box(w.L / 2 - 4.3, w.L / 2 + 4.3, y + 3.85, y + 5.15, 0, 2.3, "ftblr"); }
    return false;
  },
}];

/* ---------- Théâtre Outremont, 1240 avenue Bernard ---------- */
const WHITE_STONE: Sty = { mat: MAT.limestone, rgb: [255, 252, 244] }, YELLOW: Sty = { mat: MAT.brickBuff, rgb: [255, 244, 214] };
/** the hall itself: a tall plain box of yellow brick behind the stone front */
function hall(f: Face, L: number, y: number, h: number): void {
  const l0 = 0.6, l1 = L - 0.6, d1 = -6.5, d0 = -25;
  f.set(YELLOW).box(l0, l1, y - 0.5, h, d0, d1, "fklr"); f.m.style(MAT.roofTar, [255, 255, 255]); f.flat(l0, l1, d0, d1, h);
}
const outremont: Entry = [2000099221, {
  tune: (p) => { flat(p, 2, 8.6, WHITE_STONE, [58, 62, 64]); p.look.stone = WHITE_STONE; p.look.back = YELLOW; },
  front(s, f, w) {
    if (w.use !== "front" || w.L < 27) return false;
    const L = w.L, g = ground(w), { k } = s, y = Math.max(w.g0, w.g1), T = y + 3.4, H = s.p.h, F = f.fine, P = 5, c = L / 2, at = [2.5, 7.2, 21.4, 26.1];
    const rows: Row[] = [
      { y0: y - 0.5, y1: T, o: [{ t: "none", l0: 0.1, l1: L - 0.1, y0: y - 0.5, y1: T - 0.001 }] },
      { y0: T, y1: H, a1: 0.85, o: [...at.map((m): Open => ({ t: "win", l0: m - 0.85, l1: m + 0.85, y0: y + 4.5, y1: y + 6.5, sash: SASH.triple, sill: true, recess: 0.2, home: s.p.home, room: 1 })), ...[c - 2.6, c, c + 2.6].map((m): Open => ({ t: "win", l0: m - 0.75, l1: m + 0.75, y0: y + 5.2, y1: y + 7.2, sash: SASH.steel, recess: 0.3, home: s.p.home, room: 2 }))] },
    ];
    wall(k, f, WHITE_STONE, 0, L, rows);
    const side: Part[] = [{ t: "pier", w: 0.5, sty: WHITE_STONE }, { t: "glass", w: 3.2, panes: 2, trade: "restaurant" }, { t: "pier", w: 0.3, sty: WHITE_STONE }, { t: "door", w: 1, trade: "restaurant" }, { t: "pier", w: 0.3, sty: WHITE_STONE }, { t: "glass", w: 3.2, panes: 2, trade: "restaurant" }, { t: "pier", w: 0.8, sty: WHITE_STONE }];
    const doors: Part[] = [0, 1, 2, 3].flatMap((i): Part[] => [{ t: "door", w: 1.9, leaves: 2, deep: 0.9, color: [148, 118, 66] }, ...(i < 3 ? [{ t: "pier", w: 0.3, sty: WHITE_STONE } as Part] : [])]);
    street(f, 0.1, L - 0.1, { top: T, frame: [60, 56, 50], base: { mat: MAT.granite, rgb: [120, 118, 118] }, trade: "theatre", g, seed: 0.6, parts: [...side, ...doors, ...[...side].reverse()] });
    // fluted pilasters, a chiselled frieze of chevrons, medallions
    for (const l of [0.45, P - 0.15, c - 4.6, c - 1.3, c + 1.3, c + 4.6, L - P + 0.15, L - 0.45]) {
      const top = Math.abs(l - c) < 5 ? H + 0.5 : H - 0.4;
      f.set(WHITE_STONE).box(l - 0.38, l + 0.38, T + 0.2, top, 0, 0.2, "ftlr");
      F.m.style(MAT.limestone, [188, 184, 174]); for (let j = -2; j <= 2; j++) F.rect(l + j * 0.14 - 0.028, l + j * 0.14 + 0.028, T + 0.5, top - 0.35, 0.204);
    }
    f.set(WHITE_STONE).box(0, L, T + 0.02, T + 0.24, 0, 0.14, "ftb").box(0, L, H - 0.95, H - 0.85, 0, 0.1, "ftb").box(0, L, H - 0.12, H + 0.1, -0.3, 0.2, "ftkblr").box(c - 5, c + 5, H, H + 0.9, -0.4, 0.05, "fklrt").box(c - 1.7, c + 1.7, H + 0.9, H + 1.5, -0.4, 0.05, "fklrt");
    F.m.style(MAT.limestone, [204, 198, 184]);
    for (let i = 0, n = Math.round(L / 0.42); i < n; i++) { const a = (L * i) / n, z = (L * (i + 1)) / n, m = (a + z) / 2; F.tri3([a + 0.02, H - 0.8, 0.03], [z - 0.02, H - 0.8, 0.03], [m, H - 0.2, 0.03]); }
    for (const l of [c - 2.95, c, c + 2.95]) { F.set(WHITE_STONE); disc(F, l, H + 0.42, 0.13, 0.3, 14); F.m.style(MAT.limestone, [196, 190, 176]); disc(F, l, H + 0.42, 0.135, 0.18, 8); }
    marquee(s, f, c - 4.7, c + 4.7, T - 0.1, T + 1.0, 2.3, "OUTREMONT", { face: [28, 30, 36], ink: [255, 214, 120], rim: [178, 182, 184], style: 4 });
    posters(F, [c - 4.35, c + 4.35], y + 1, 0.03);
    // the big box, its geometry in brick, and the name across it
    const hh = y + 15.6;
    hall(f, L, y, hh);
    const D = -6.5;
    F.m.style(MAT.brickBrown, [236, 226, 210], { rand: f.rand });
    for (const l of [4.2, L - 4.2]) for (let i = 0; i < 3; i++) { const r = 1.9 - i * 0.62; F.rect(l - r, l + r, hh - 3.3 + r * 1.1, hh - 3.3 + r * 1.1 + 0.14, D + 0.02).rect(l - r, l + r, hh - 3.3 - r * 1.1 - 0.14, hh - 3.3 - r * 1.1, D + 0.02).rect(l - r, l - r + 0.14, hh - 3.3 - r * 1.1, hh - 3.3 + r * 1.1, D + 0.02).rect(l + r - 0.14, l + r, hh - 3.3 - r * 1.1, hh - 3.3 + r * 1.1, D + 0.02); }
    f.set(WHITE_STONE).box(0.5, L - 0.5, hh, hh + 0.2, D - 0.3, D + 0.1, "ftkblr");
    say(k, f, "THÉÂTRE OUTREMONT", c - 6.4, hh - 3.1, D + 0.05, 12.8, 1.35, { style: 5, ink: [62, 44, 34], board: [214, 190, 142], night: 0.8 });
    return true;
  },
  far(_b, _m, p, face) {
    for (const w of p.walls) if (w.use === "front" && w.L > 27) { const f = face(w), y = Math.max(w.g0, w.g1); hall(f, w.L, y, y + 15.6); paint(f, [90, 88, 84], MAT.metalPaint).box(w.L / 2 - 4.7, w.L / 2 + 4.7, y + 3.3, y + 4.4, 0, 2.3, "ftblr"); }
    return false;
  },
}];

/* ---------- Cinéma L'Amour, 4015 Saint-Laurent ---------- */
function heart(f: Face, l: number, y: number, d: number, r: number): void {
  const N = 16, P = (i: number) => { const t = (i / N) * Math.PI * 2; return [l + r * Math.sin(t) ** 3, y + (r / 16) * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)), d]; };
  for (let i = 0; i < N; i++) f.tri3([l, y, d], P(i + 1), P(i));
}
const lamour: Entry = [1450076096, {
  tune: (p) => { flat(p, 3, 11.2, { mat: MAT.brickBuff, rgb: [240, 236, 226] }, [226, 222, 210]); p.look.cornice = [228, 222, 206]; },
  front(s, f, w) {
    if (!w.shops.some((q) => q.at < 1) || w.L < 10) return false;
    const L = w.L, g = ground(w), { k } = s, y = Math.max(w.g0, w.g1), T = y + 3.2, F = f.fine, c = L / 2, H = s.p.h, red: RGB = [196, 24, 36];
    upper(s, f, w, T, [{ y0: y + 5.6, y1: y + 7.3, at: spread(5, 0.9, L - 0.9), w: 1.1, sash: SASH.single, to: y + 7.9 }, { y0: y + 8.2, y1: y + 9.6, at: spread(5, 0.9, L - 0.9), w: 1.1, arch: 0.5, sash: SASH.single, to: H }]);
    street(f, 0.06, L - 0.06, {
      top: T, frame: [48, 44, 46], base: { mat: MAT.tiles, rgb: [92, 28, 34] }, trade: "vacant", g, seed: 0.35,
      parts: [{ t: "pier", w: 1.9 }, { t: "door", w: 1.9, leaves: 2, deep: 1.2, color: [60, 40, 40], trade: "theatre" }, { t: "pier", w: 0.7 }, { t: "glass", w: 1.3, bulk: 1, panes: 1, trade: "theatre" }, { t: "pier", w: 0.7 }, { t: "door", w: 1.9, leaves: 2, deep: 1.2, color: [60, 40, 40], trade: "theatre" }, { t: "pier", w: 1.9 }],
    });
    // the façade of the vaudeville house it was built as: a stone frame and a raised middle
    const st = { mat: MAT.limestone, rgb: [244, 236, 216] } as Sty;
    for (const l of [0.35, L - 0.35]) f.set(st).box(l - 0.35, l + 0.35, T + 1.2, H - 0.5, 0, 0.22, "flr");
    f.set(st).box(0, L, y + 7.6, y + 7.85, 0, 0.16, "ftb"); cornice(k, f, "stone", 0, L, H, { sty: st, h: 0.8, out: 0.5 });
    f.set(st).box(c - 2.4, c + 2.4, H, H + 0.7, -0.35, 0.05, "fklrt"); disc(f, c, H + 0.7, 0.05, 2.1, 14, 0, 0.5, 0.75); arch(f, c, H + 0.7, 2.0, 2.2, 0, 0.12, 12, 0.36); f.quad([c + 2.1, H + 0.7, -0.02], [c - 2.1, H + 0.7, -0.02], [c - 0.7, H + 1.4, -0.02], [c + 0.7, H + 1.4, -0.02]);
    marquee(s, f, 0.7, L - 0.7, T + 0.1, T + 1.75, 1.9, "CINÉMA L'AMOUR", { face: [252, 248, 240], ink: red, rim: red, style: 3 });
    glow(F, [255, 40, 60], 20); heart(F, c, y + 6.05 + 0.4, 0.3, 0.62); paint(F, [120, 12, 24]); heart(f, c, y + 6.45, 0.27, 0.72);
    posters(F, [1, L - 1], y + 1, 0.03);
    s.b.lamp(f.X(c, 1.4), f.base + y + 6.4, f.Z(c, 1.4), [0.7, 0.19, 0.22], 8);
    return true;
  },
  far(_b, _m, p, face) { for (const w of p.walls) if (w.L > 10 && w.shops.length) board(face(w), 0.7, w.L - 0.7, Math.max(w.g0, w.g1) + 3.3, Math.max(w.g0, w.g1) + 4.95, [232, 120, 118], 1.9); return false; },
}];

/* ---------- Théâtre Saint-Denis, now Espace St-Denis ---------- */
const PANEL: Sty = { mat: MAT.panel, rgb: [52, 54, 60] };
const saintDenis: Entry = [1400246675, {
  tune: (p) => { flat(p, 3, 13.4, PANEL, [40, 42, 46]); p.look.back = { mat: MAT.brickBrown, rgb: [226, 226, 224] }; p.look.stone = { mat: MAT.panel, rgb: [120, 122, 126] }; },
  front(s, f, w) {
    if (w.use !== "front" || w.L < 50) return false;
    const L = w.L, g = ground(w), { k } = s, y = Math.max(w.g0, w.g1), T = y + 3.7, H = s.p.h, F = f.fine, A = 14.5, Z = 46.5, BR: Sty = { mat: MAT.brickBuff, rgb: [244, 238, 226] };
    const low = Math.min(w.g0, w.g1) - 0.35, end = (a: number, z: number, n: number): Row[] => [
      { y0: low, y1: T, o: [{ t: "none", l0: a + 0.05, l1: z - 0.05, y0: low, y1: T - 0.001 }] },
      { y0: T, y1: H - 1.2, o: [0, 1].flatMap((i) => spread(n, a + 0.4, z - 0.4).map((c, j): Open => ({ t: "win", l0: c - 0.8, l1: c + 0.8, y0: y + 5 + i * 3.4, y1: y + 7 + i * 3.4, sash: SASH.hung, head: 1, sill: true, home: (s.p.home + i) & 63, room: j & 3 }))).sort((p, q) => p.y0 - q.y0).filter((q) => q.y0 < y + 6) },
    ];
    // brick wings either side keep the scale of the street
    for (const [a, z, n] of [[0, A, 5], [Z, L, 5]]) {
      const rows = end(a, z, n), up: Row = { y0: y + 7.7, y1: H - 1.2, a1: 0.8, o: rows[1].o.map((q) => ({ ...q, y0: q.y0 + 3.2, y1: q.y1 + 3.0, home: (s.p.home + 7) & 63 })) };
      rows[1].y1 = y + 7.7;
      wall(k, f, BR, a, z, [...rows, up]);
      street(f, a + 0.05, z - 0.05, { top: T, frame: [40, 42, 46], base: { mat: MAT.granite, rgb: [130, 130, 132] }, trade: "restaurant", g, seed: a ? 0.7 : 0.3, parts: [{ t: "pier", w: 0.5, sty: BR }, { t: "glass", w: 4.6, panes: 3 }, { t: "pier", w: 0.4, sty: BR }, { t: "door", w: 1.1 }, { t: "pier", w: 0.4, sty: BR }, { t: "glass", w: 4.6, panes: 3, trade: "bar" }, { t: "pier", w: 0.5, sty: BR }] });
      cornice(k, f, "simple", a, z, H - 1.2, { rgb: [70, 72, 76] });
      f.set(BR).box(a, z, H - 1.2, H - 1.1, -0.5, 0.02, "ft");
    }
    // the middle: doors all along, then two storeys of glass behind dark fins, foyer lights showing
    f.set(PANEL).box(A, Z, H - 2.6, H + 0.9, 0, 0.5, "ftlrb").box(A, A + 0.6, low, H, 0, 0.5, "flr").box(Z - 0.6, Z, low, H, 0, 0.5, "flr").strip(A, Z, low, low, y + 0.02, y + 0.02);
    street(f, A + 0.6, Z - 0.6, { top: T, frame: [36, 38, 42], base: PANEL, trade: "theatre", g, seed: 0.9, transom: false, thick: 0.08, parts: [0, 1, 2, 3, 4].flatMap((i): Part[] => [{ t: i % 2 ? "glass" : "door", w: i % 2 ? 4 : 5.6, ...(i % 2 ? { bulk: 0.12, panes: 2 } : { leaves: 4 as unknown as 2, deep: 1.1, color: [56, 58, 62] as RGB }) } as Part, ...(i < 4 ? [{ t: "pier", w: 0.5 } as Part] : [])]) });
    const y0 = T + 1.35, y1 = H - 2.6, n = 16, W = (Z - A - 1.2) / n;
    f.set(PANEL).rect(A + 0.6, Z - 0.6, T, y0, 0);
    for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { F.m.style(MAT.plain, [255, 255, 255], { kind: KIND.window, rand: int(((s.p.home + j) & 63) * 4 + 1), extra: 0xdd }); const a = A + 0.6 + W * i, h = (y1 - y0) / 2; F.pane(a, a + W, y0 + j * h, y0 + (j + 1) * h, -0.05); }
    f.set(PANEL); for (let i = 0; i <= n; i++) { const l = A + 0.6 + W * i; f.box(l - 0.05, l + 0.05, y0, y1, -0.05, i % 2 ? 0.16 : 0.42, "flr"); } f.box(A + 0.6, Z - 0.6, (y0 + y1) / 2 - 0.12, (y0 + y1) / 2 + 0.12, -0.05, 0.1, "ftb");
    glow(F, [255, 196, 120], 12); for (let i = 0; i < n; i += 1) F.rect(A + 0.8 + W * i, A + 0.4 + W * (i + 1), (y0 + y1) / 2 - 0.24, (y0 + y1) / 2 - 0.16, -0.03);
    marquee(s, f, A + 3, Z - 3, T + 0.05, T + 1.35, 2.4, "ESPACE ST-DENIS", { face: [24, 24, 30], ink: [255, 255, 250], rim: [36, 38, 44], style: 4 });
    say(k, f, "THÉÂTRE", (A + Z) / 2 - 9.5, H - 1.75, 0.51, 7, 1.9, { style: 4, ink: [240, 240, 236], board: [44, 46, 52], night: 1 });
    say(k, f, "ST-DENIS", (A + Z) / 2 - 1.5, H - 1.75, 0.51, 11, 1.9, { style: 4, ink: [240, 240, 236], board: [44, 46, 52], night: 1 });
    // the blade that can be read from Ontario Street
    paint(f, [150, 28, 40], MAT.metalPaint).box(A + 0.1, A + 0.42, T + 1.7, H + 2.6, 0.55, 2.0, "fktblr");
    for (const [i, q] of (["THÉÂTRE", "ST-DENIS"] as Word[]).entries()) for (const e of [-1, 1] as const) say(k, f, q, A + (e < 0 ? 0.12 : 0.4), T + 5.6 - i * 2.2, 0.62, 1.3, 0.55, { style: 3, ink: BLACK, board: [250, 246, 236], night: 1, across: e });
    glow(F, [255, 70, 80], 24); for (let i = 0; i < 12; i++) F.box(A + 0.2, A + 0.32, T + 1.9 + i * 0.75, T + 1.98 + i * 0.75, 2.0, 2.05, "flrtb");
    return true;
  },
  far(_b, _m, p, face) { for (const w of p.walls) if (w.L > 50) { const f = face(w), y = Math.max(w.g0, w.g1); board(f, 14.5, 46.5, p.h - 2.6, p.h + 0.9, [90, 92, 96], 0.5); board(f, 17.5, 43.5, y + 3.75, y + 5.05, [70, 70, 76], 2.4); } return false; },
}];

export const THEATRES: Entry[] = [rialto, outremont, lamour, saintDenis];
