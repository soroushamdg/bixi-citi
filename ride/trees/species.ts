/**
 * What makes a linden a linden: size, outline, branching, bark and October colours of the sixteen
 * groups in TREE order. Sizes are for a full-grown street tree of trunk diameter `dbh`.
 */
import { BARK } from "./layers";

export type RGB3 = readonly [number, number, number];
export interface Species {
  name: string;
  /** cm, m, m */
  dbh: number; h: number; r: number;
  /** clear trunk as a share of the height */
  base: number;
  /** crown radius (0…1) at t = 0 (crown base) … 1 (top) */
  outline: (t: number) => number;
  /** "fork": the trunk breaks into leaders; "leader": one stem to the top; the conifers and shrubs have their own growers */
  habit: "fork" | "leader" | "spruce" | "pine" | "stems";
  /** leaders and their angle from the vertical (degrees) */
  leaders: number; angle: number;
  /** upward (+) or drooping (−) pull on growing shoots, and sag of the long limbs (m) */
  pull: number; sag: number;
  /** spray size (m), how many of the leaf budget it uses, and how much the sprays hang */
  card: number; dense: number; hang: number;
  bark: number; barkTint: RGB3;
  /** tint per sRGB: summer sunlit and shaded leaf */
  green: RGB3; green2: RGB3;
  /** autumn: [weight, sunlit colour, inner colour, share of leaves still on] */
  autumn: Array<[number, RGB3, RGB3, number]>;
}
const smooth = (a: number, b: number, t: number) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
const dome = (peak: number, low = 0.35) => (t: number) => (t < peak ? low + (1 - low) * Math.sin(((t / peak) * Math.PI) / 2) : Math.sqrt(Math.max(0, 1 - ((t - peak) / (1 - peak)) ** 2)));
const cone = (belly: number) => (t: number) => smooth(-0.05, belly, t) * (1 - Math.max(0, t - belly) / (1 - belly)) ** 0.8;

const G = (r: number, g: number, b: number): RGB3 => [r, g, b];
const GOLD = G(214, 160, 34), LEMON = G(222, 188, 62), AMBER = G(202, 124, 30), ORANGE = G(204, 92, 26), RED = G(168, 42, 24), CRIMSON = G(138, 26, 28), RUST = G(140, 78, 36), BROWN = G(116, 80, 44), OLIVE = G(124, 122, 44), GREEN = G(86, 108, 44), LIME = G(158, 158, 54);

export const SPECIES: Species[] = [
  { name: "maple", dbh: 45, h: 13, r: 5.6, base: 0.22, outline: dome(0.42, 0.5), habit: "fork", leaders: 4, angle: 34, pull: 0.12, sag: 0.3, card: 0.84, dense: 1, hang: 0.25,
    bark: BARK.ridged, barkTint: G(122, 114, 104), green: G(82, 112, 44), green2: G(52, 78, 34),
    autumn: [[3, ORANGE, AMBER, 0.86], [2.4, RED, ORANGE, 0.74], [2.6, GOLD, LIME, 0.9], [1.6, LIME, GREEN, 1], [1.4, AMBER, OLIVE, 0.8]] },
  { name: "silverMaple", dbh: 75, h: 20, r: 8.6, base: 0.2, outline: dome(0.62, 0.38), habit: "fork", leaders: 5, angle: 30, pull: 0.22, sag: 1.3, card: 1.04, dense: 1, hang: 0.55,
    bark: BARK.flaky, barkTint: G(136, 130, 120), green: G(98, 124, 62), green2: G(62, 88, 48),
    autumn: [[3, LEMON, LIME, 0.78], [1.6, GOLD, OLIVE, 0.66], [2, LIME, GREEN, 0.9], [0.8, ORANGE, LEMON, 0.62]] },
  { name: "ash", dbh: 42, h: 14, r: 4.9, base: 0.24, outline: dome(0.45, 0.42), habit: "leader", leaders: 9, angle: 48, pull: 0.2, sag: 0, card: 0.92, dense: 0.8, hang: 0.3,
    bark: BARK.ridged, barkTint: G(130, 124, 112), green: G(84, 114, 48), green2: G(54, 82, 38),
    autumn: [[3, LEMON, GOLD, 0.5], [1, G(150, 84, 60), AMBER, 0.45], [1, GOLD, LIME, 0.65]] },
  { name: "linden", dbh: 42, h: 13.5, r: 4.4, base: 0.17, outline: cone(0.26), habit: "leader", leaders: 13, angle: 58, pull: 0.1, sag: 0.35, card: 0.76, dense: 1, hang: 0.4,
    bark: BARK.furrowed, barkTint: G(108, 102, 94), green: G(74, 104, 42), green2: G(46, 74, 32),
    autumn: [[3, G(206, 170, 48), LIME, 0.86], [2, LIME, GREEN, 1], [1, G(182, 138, 44), OLIVE, 0.6]] },
  { name: "honeyLocust", dbh: 36, h: 12.5, r: 5.6, base: 0.22, outline: dome(0.6, 0.45), habit: "fork", leaders: 4, angle: 38, pull: 0.1, sag: 0.2, card: 0.84, dense: 0.72, hang: 0.3,
    bark: BARK.plated, barkTint: G(104, 94, 84), green: G(112, 138, 54), green2: G(76, 104, 42),
    autumn: [[4, G(228, 184, 44), G(218, 176, 60), 0.82], [1.5, G(206, 186, 66), LIME, 0.95], [1, GOLD, AMBER, 0.55]] },
  { name: "elm", dbh: 55, h: 18, r: 7.4, base: 0.24, outline: (t) => (t < 0.72 ? 0.2 + 0.8 * smooth(0, 0.72, t) : Math.sqrt(Math.max(0, 1 - ((t - 0.72) / 0.28) ** 2))), habit: "fork", leaders: 6, angle: 24, pull: 0.12, sag: 1.6, card: 0.88, dense: 1, hang: 0.7,
    bark: BARK.furrowed, barkTint: G(114, 106, 96), green: G(76, 106, 44), green2: G(48, 76, 34),
    autumn: [[3, G(204, 162, 50), OLIVE, 0.72], [2, LIME, GREEN, 0.95], [1.4, G(176, 128, 44), BROWN, 0.5]] },
  { name: "oak", dbh: 48, h: 14.5, r: 6.2, base: 0.2, outline: dome(0.42, 0.55), habit: "leader", leaders: 10, angle: 66, pull: 0.12, sag: 0, card: 0.92, dense: 0.95, hang: 0.1,
    bark: BARK.furrowed, barkTint: G(112, 106, 98), green: G(70, 100, 42), green2: G(44, 70, 32),
    autumn: [[3, G(156, 62, 32), RUST, 0.92], [2, RUST, OLIVE, 0.95], [1.4, G(172, 104, 40), OLIVE, 1], [0.8, GREEN, GREEN, 1]] },
  { name: "hackberry", dbh: 34, h: 12, r: 5, base: 0.22, outline: dome(0.5, 0.42), habit: "fork", leaders: 5, angle: 38, pull: 0.1, sag: 0.4, card: 0.76, dense: 0.85, hang: 0.4,
    bark: BARK.furrowed, barkTint: G(136, 130, 120), green: G(88, 116, 48), green2: G(58, 84, 38),
    autumn: [[3, G(202, 176, 66), LIME, 0.72], [2, LIME, GREEN, 0.92]] },
  { name: "ginkgo", dbh: 26, h: 10.5, r: 3.3, base: 0.2, outline: cone(0.35), habit: "leader", leaders: 12, angle: 50, pull: 0.12, sag: 0, card: 0.64, dense: 0.8, hang: 0.1,
    bark: BARK.furrowed, barkTint: G(128, 116, 100), green: G(108, 138, 58), green2: G(74, 104, 44),
    autumn: [[4, G(234, 192, 38), G(226, 190, 54), 0.95], [1, G(200, 190, 66), LIME, 1]] },
  { name: "crabapple", dbh: 20, h: 5.8, r: 3.2, base: 0.2, outline: dome(0.42, 0.55), habit: "fork", leaders: 5, angle: 50, pull: 0.05, sag: 0.3, card: 0.53, dense: 0.72, hang: 0.2,
    bark: BARK.smooth, barkTint: G(108, 96, 88), green: G(74, 98, 44), green2: G(50, 72, 36),
    autumn: [[2, G(172, 74, 34), OLIVE, 0.66], [2, G(188, 130, 44), OLIVE, 0.6], [1.6, G(118, 104, 46), GREEN, 0.85], [1, CRIMSON, RUST, 0.6]] },
  { name: "lilac", dbh: 10, h: 4.2, r: 2, base: 0.06, outline: dome(0.55, 0.5), habit: "stems", leaders: 7, angle: 24, pull: 0.15, sag: 0.1, card: 0.50, dense: 0.6, hang: 0,
    bark: BARK.smooth, barkTint: G(118, 110, 100), green: G(76, 108, 48), green2: G(50, 78, 38),
    autumn: [[3, G(118, 126, 50), GREEN, 0.95], [1, G(166, 146, 60), OLIVE, 0.75]] },
  { name: "birch", dbh: 26, h: 12, r: 3.1, base: 0.14, outline: (t) => dome(0.35, 0.5)(t) * (1 - 0.25 * t), habit: "leader", leaders: 15, angle: 38, pull: 0.02, sag: 0.9, card: 0.68, dense: 0.7, hang: 1,
    bark: BARK.birch, barkTint: G(214, 208, 198), green: G(96, 126, 54), green2: G(66, 94, 42),
    autumn: [[4, G(224, 176, 40), G(212, 172, 56), 0.72], [1.2, LEMON, LIME, 0.9], [0.8, GOLD, AMBER, 0.4]] },
  { name: "poplar", dbh: 52, h: 20, r: 4.6, base: 0.16, outline: dome(0.36, 0.5), habit: "leader", leaders: 15, angle: 40, pull: 0.3, sag: 0, card: 0.88, dense: 0.95, hang: 0.4,
    bark: BARK.furrowed, barkTint: G(124, 120, 106), green: G(92, 124, 48), green2: G(60, 88, 38),
    autumn: [[3, G(218, 178, 44), LIME, 0.66], [2, G(196, 176, 60), GREEN, 0.85], [1, GOLD, BROWN, 0.45]] },
  { name: "spruce", dbh: 36, h: 15, r: 3.3, base: 0.05, outline: (t) => (1 - t) ** 0.85, habit: "spruce", leaders: 7, angle: 80, pull: 0, sag: 0, card: 0.84, dense: 1, hang: 0,
    bark: BARK.plated, barkTint: G(108, 90, 80), green: G(58, 84, 56), green2: G(30, 48, 32), autumn: [[2, G(60, 84, 54), G(30, 48, 32), 1], [1, G(92, 118, 112), G(48, 70, 62), 1]] },
  { name: "pine", dbh: 42, h: 15.5, r: 4.6, base: 0.22, outline: (t) => dome(0.3, 0.6)(t) * (1 - 0.35 * t), habit: "pine", leaders: 5, angle: 70, pull: 0.2, sag: 0, card: 0.76, dense: 1, hang: -0.2,
    bark: BARK.plated, barkTint: G(122, 98, 84), green: G(76, 100, 56), green2: G(42, 60, 38), autumn: [[1, G(80, 100, 54), G(44, 60, 36), 1]] },
  { name: "other", dbh: 30, h: 10.5, r: 4.2, base: 0.21, outline: dome(0.45, 0.45), habit: "fork", leaders: 5, angle: 40, pull: 0.12, sag: 0.3, card: 0.76, dense: 0.85, hang: 0.3,
    bark: BARK.smooth, barkTint: G(118, 108, 98), green: G(82, 112, 46), green2: G(54, 80, 36),
    autumn: [[2, G(196, 142, 44), OLIVE, 0.75], [1.6, ORANGE, AMBER, 0.75], [1.6, LIME, GREEN, 0.95], [1, RED, RUST, 0.7]] },
];

/** growth stages every species comes in: young, middle-aged and two old trees; share of the full trunk diameter */
export const STAGES = [0.3, 0.62, 1, 1.08] as const;
export const VARIANTS = SPECIES.length * STAGES.length;
export const heightOf = (s: Species, dbh: number) => s.h * (dbh / s.dbh) ** 0.55;
export const radiusOf = (s: Species, dbh: number) => s.r * (dbh / s.dbh) ** 0.68;

/** Which grown tree stands in for a trunk of `dbh` cm, and how it is stretched: [variant, sideways, upwards]. */
export function pick(kind: number, dbh: number, seed: number, out: { v: number; s: number; sy: number }): void {
  const s = SPECIES[kind], d = Math.max(4, Math.min(dbh || s.dbh * 0.6, s.dbh * 1.9)), k = d / s.dbh;
  const st = k < 0.43 ? 0 : k < 0.8 ? 1 : seed * 7 % 1 < 0.5 ? 2 : 3, vary = 0.92 + ((seed * 13) % 1) * 0.16;
  out.v = kind * STAGES.length + st;
  out.s = (radiusOf(s, d) / radiusOf(s, s.dbh * STAGES[st])) * vary;
  out.sy = (heightOf(s, d) / heightOf(s, s.dbh * STAGES[st])) * (0.94 + ((seed * 29) % 1) * 0.12);
}
