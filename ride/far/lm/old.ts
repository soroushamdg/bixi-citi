/** Stone landmarks you ride right up to: Old Montréal and the mountain. Sizes from OpenStreetMap outlines and published heights. */
import { MAT, type RGB } from "../../core/mesh";
import { Kit, row, st, type LmPart, type Op, type V } from "./kit";

const GREY = st(MAT.greystone, [236, 232, 224]), CUT = st(MAT.limestone, [232, 228, 218]), PALE = st(MAT.limestone), DARK = st(MAT.greystone, [178, 174, 168]), SLATE = st(MAT.slate, [226, 218, 208]), GRANITE = st(MAT.granite, [236, 234, 230]);
const COPPER = st(MAT.copper), TIN = st(MAT.metalSheet, [226, 230, 232]), WHITE = st(MAT.plain, [208, 208, 202]), IRON = st(MAT.metalPaint, [34, 36, 38]);
const WARM: RGB = [255, 214, 160];

/** Basilique Notre-Dame: Gothic Revival, 1829, towers 69 m */
export function notredame(): LmPart {
  const k = new Kit(), F = 55, S = 6, y0 = -S;
  k.rand = 0.35;
  /* nave and aisles: tall pointed windows between buttresses */
  k.use(DARK).flood(WARM, 0.1);
  const side = row(8, 9.4, { w: 2.6, y: 6.5, h: 15.5, a: 2, t: "stain", d: 0.7, trim: CUT }, -4);
  k.room(-46, F - 13, -18.5, 18.5, y0, 26, { r: side.map((o) => ({ ...o, c: o.c })), l: side.map((o) => ({ ...o, c: -o.c })) }, { skip: "fk" });
  for (let i = 0; i <= 8; i++) for (const s of [-1, 1]) { const x = -46 + 3.1 + i * 9.4 + 0.9; if (x > F - 15) continue; k.use(CUT).box(x - 0.8, x + 0.8, y0, 17, s > 0 ? 18.5 : -21, s > 0 ? 21 : -18.5).box(x - 0.65, x + 0.65, 17, 25, s > 0 ? 18.5 : -20, s > 0 ? 20 : -18.5).spike(x, s * 19.6, 25, 0.8, 5); }
  k.use(CUT).band(-46, F - 13, -18.5, 18.5, 25.2, 0.9, 0.35);
  k.gable(-46, F - 13, -19, 19, 26, 14.5, SLATE, DARK);
  k.use(DARK).lathe(-46, 0, [[14, y0], [14, 22]], 18, Math.PI / 2, Math.PI * 1.5).use(SLATE).lathe(-46, 0, [[14.6, 22], [0.2, 33]], 18, Math.PI / 2, Math.PI * 1.5);
  /* the screen between the towers: three great arches, niches, a window, battlements */
  k.flood(WARM, 0.85, 0, 62).use(GREY);
  k.wall([F - 4.2, 11.4], [F - 4.2, -11.4], 1.2, 41, [
    ...row(3, 7.2, { w: 1.9, y: 18.5, h: 7.5, a: 2, t: "dark", d: 0.8, trim: CUT }),
    { c: 0, w: 6.4, y: 28.4, h: 8.6, a: 2, t: "stain", d: 0.9, trim: CUT },
  ]);
  k.wall([F - 0.8, 11.4], [F - 0.8, -11.4], y0, 17, row(3, 7.2, { w: 5.2, y: 1.2, h: 13.2, a: 2, t: "none", d: 3.2, trim: CUT }));
  k.use(GREY).lid(F - 4.3, F - 0.8, -11.4, 11.4, 17).use(CUT).box(F - 1.2, F - 0.4, 16.4, 17.5, -11.4, 11.4);
  for (const z of [-7.2, 0, 7.2]) { // the doors deep in the porch, a statue in each niche
    k.use(DARK).wall([F - 3.5, z + 2.6], [F - 3.5, z - 2.6], 1.2, 14.6, [{ c: 0, w: 2.6, y: 1.2, h: 5.2, a: 2, t: "door", d: 0.5, trim: CUT }], { ghost: true });
    k.use(WHITE).lathe(F - 4.6, z, [[0.5, 18.6], [0.42, 21.2], [0.55, 22.1], [0.22, 22.5], [0.26, 23.1], [0, 23.4]], 8);
  }
  k.use(GREY).lid(F - 4.2, F - 0.8, -11.4, 11.4, 1.2);
  for (let z = -10.8; z <= 10.9; z += 1.8) k.use(CUT).box(F - 5, F - 3.8, 41, 42.6, z - 0.5, z + 0.5);
  k.use(GREY).room(F - 13, F - 4.3, -11.4, 11.4, 26, 41, {}, { skip: "frl", ghost: true }).lid(F - 13, F - 4.2, -11.4, 11.4, 41);
  /* two towers: buttressed corners, four stages, belfry, battlements and pinnacles */
  for (const s of [-1, 1]) {
    const z0 = s > 0 ? 11.4 : -22.8, z1 = z0 + 11.4, zc = (z0 + z1) / 2, x0 = F - 12, xc = F - 6;
    const stage = (o: Omit<Op, "c">): Op[] => [{ c: 0, ...o }];
    const low = [...stage({ w: 3.2, y: 5, h: 8.4, a: 2, t: "stain", d: 0.8, trim: CUT }), ...stage({ w: 3.2, y: 18.4, h: 7.6, a: 2, t: "stain", d: 0.8, trim: CUT }), ...stage({ w: 3.2, y: 30, h: 8, a: 2, t: "dark", d: 0.8, trim: CUT })];
    k.use(GREY).room(x0, F, z0, z1, y0, 43, { f: low, [s > 0 ? "r" : "l"]: low }, {});
    for (const y of [15.6, 27.6, 42]) k.use(CUT).band(x0, F, z0, z1, y, 0.9, 0.45);
    const bell = row(2, 3.6, { w: 2.1, y: 45.6, h: 12.4, a: 2, t: "dark", d: 0.9, trim: CUT });
    k.use(GREY).room(x0 + 0.5, F - 0.5, z0 + 0.5, z1 - 0.5, 43, 61, { f: bell, k: bell, r: bell, l: bell }, { ghost: true });
    k.use(CUT).band(x0 + 0.5, F - 0.5, z0 + 0.5, z1 - 0.5, 60.6, 1.1, 0.5).use(SLATE).lid(x0 + 0.5, F - 0.5, z0 + 0.5, z1 - 0.5, 61.8);
    for (const a of [x0 + 0.4, F - 0.4]) for (const b of [z0 + 0.4, z1 - 0.4]) {
      k.use(GREY).box(a - 1.05, a + 1.05, y0, 43, b - 1.05, b + 1.05).box(a - 0.85, a + 0.85, 43, 63, b - 0.85, b + 0.85).use(CUT).box(a - 1.05, a + 1.05, 63, 63.7, b - 1.05, b + 1.05).spike(a, b, 63.7, 0.85, 5.3);
    }
    for (let i = -2; i <= 2; i++) k.use(CUT).box(F - 1, F - 0.3, 61.7, 63.2, zc + i * 1.75 - 0.5, zc + i * 1.75 + 0.5).box(x0 + 0.3, x0 + 1, 61.7, 63.2, zc + i * 1.75 - 0.5, zc + i * 1.75 + 0.5).box(xc + i * 1.75 - 0.5, xc + i * 1.75 + 0.5, 61.7, 63.2, z0 + 0.3, z0 + 1).box(xc + i * 1.75 - 0.5, xc + i * 1.75 + 0.5, 61.7, 63.2, z1 - 1, z1 - 0.3);
  }
  k.flood(WARM, 0).use(GRANITE).steps(F - 0.8, F + 2.2, -11.2, 11.2, 0, 1.2, S);
  return k.finish("notredame");
}

/** Marché Bonsecours: 163 m of cut stone, a Doric porch and a tin dome 42 m up; front to rue Saint-Paul */
export function bonsecours(): LmPart {
  const k = new Kit(), y0 = -9; k.rand = 0.42;
  k.flood(WARM, 0.7, 0, 36);
  const f1: Omit<Op, "c"> = { w: 1.35, y: 1.3, h: 2.6, trim: CUT }, f2 = { w: 1.35, y: 6.6, h: 2.9, trim: CUT }, low = { w: 1.5, y: -5.2, h: 3, a: 1 as const, t: "win" as const, trim: CUT };
  const bays = (len: number) => { const n = Math.floor((len - 1.6) / 3.45); return { f: [...row(n, 3.45, f1), ...row(n, 3.45, f2)], b: [...row(n, 3.45, low), ...row(n, 3.45, f1), ...row(n, 3.45, f2)] }; };
  /* long wings, end pavilions, centre */
  const part = (x0: number, x1: number, z0: number, z1: number, h: number, skip = "") => {
    const b = bays(z1 - z0), e = bays(x1 - x0);
    k.use(CUT).room(x0, x1, z0, z1, y0, h, { f: b.f, k: b.b, r: e.f, l: e.f }, { skip });
    k.use(PALE).band(x0, x1, z0, z1, 5.2, 0.4, 0.15).band(x0, x1, z0, z1, h - 0.2, 0.8, 0.55);
    k.use(TIN).hip(x0 - 0.4, x1 + 0.4, z0 - 0.4, z1 + 0.4, h + 0.6, h + 4.2, (x1 - x0) / 2 - 0.4, 6);
  };
  part(-10, 9.5, -62.5, -13, 12, ""); part(-10, 9.5, 13, 62.5, 12, "");
  part(-12, 12, -81.7, -62.5, 13.4); part(-12, 12, 62.5, 81.7, 13.4);
  const c = bays(26); k.use(CUT).room(-12, 9.8, -13, 13, y0, 17, { f: [{ c: 0, w: 2.4, y: 0.9, h: 4.4, a: 1, t: "door", trim: PALE }, ...row(2, 6.4, f1), ...row(3, 6.4, f2)], k: c.b, r: [], l: [] }, {});
  k.use(PALE).band(-12, 9.8, -13, 13, 16.6, 0.9, 0.6).use(TIN).lid(-12, 9.8, -13, 13, 17.5);
  /* porch: six cast-iron Doric columns under a pediment */
  k.use(GRANITE).box(9.8, 13.6, y0, 0.9, -9.8, 9.8).steps(13.6, 15.8, -7, 7, -0.2, 0.9, 3);
  for (let i = 0; i < 6; i++) k.use(PALE).column(12.7, -8.6 + i * 3.44, 0.9, 11, 0.62, 1, 16);
  k.use(PALE).box(9.8, 13.6, 11.9, 14, -9.8, 9.8, "").gable(9.8, 13.6, -9.8, 9.8, 14, 3.4, TIN, PALE, "x", 0.5);
  /* drum with pilasters and windows, dome, lantern */
  k.use(CUT).room(-9, 7, -8, 8, 17, 21, {}, { ghost: true }).use(TIN).lid(-9, 7, -8, 8, 21);
  k.use(PALE).lathe(-1, 0, [[7, 20.8], [7, 22], [6.6, 22.2], [6.6, 29.4], [7.3, 29.7], [7.3, 30.5]], 32);
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, r = 6.75, x = -1 + Math.cos(a) * r, z = Math.sin(a) * r; if (i & 1) k.use(CUT).column(x, z, 22, 7.4, 0.42, 1, 8); else { const s = 0.62, tx = -Math.sin(a), tz = Math.cos(a), q = (u: number, y: number): V => [x - tx * u, y, z - tz * u]; k.m.style(MAT.plain, [120, 104, 84], { kind: 3, extra: 30 }); k.quad(q(-s, 23), q(s, 23), q(s, 27.8), q(-s, 27.8)); } }
  k.use(TIN).dome(-1, 0, 30.5, 6.9, 8.4, 32, 9, 1.3).use(PALE).lathe(-1, 0, [[1.5, 38.7], [1.2, 39], [1.2, 40.9], [1.5, 41.1]], 12).use(TIN).dome(-1, 0, 41.1, 1.45, 1.3, 12, 4).bar([-1, 42.3, 0], [-1, 45, 0], 0.07, 5);
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; let p: V | null = null; for (let j = 0; j <= 6; j++) { const t = (j / 6) * 1.35, q: V = [-1 + Math.cos(a) * 6.95 * Math.cos(t), 30.5 + 8.45 * Math.sin(t), Math.sin(a) * 6.95 * Math.cos(t)]; if (p) k.bar(p, q, 0.09, 3); p = q; } }
  for (const z of [-66, -40, -28, 28, 40, 66]) for (const x of [-8, 7]) k.use(CUT).box(x - 0.6, x + 0.6, 12, 18.5, z - 1.4, z + 1.4);
  return k.finish("bonsecours");
}

/** Hôtel de Ville: Second Empire, 1878, rebuilt 1926; the balcony of 1967 */
export function cityhall(): LmPart {
  const k = new Kit(), y0 = -8; k.rand = 0.3; k.flood([255, 226, 180], 0.85, 0, 34);
  const b1 = { w: 1.7, y: 2, h: 3.3, a: 1 as const, trim: CUT }, b2 = { w: 1.6, y: 7.6, h: 3.6, a: 1 as const, trim: CUT }, b3 = { w: 1.5, y: 13.2, h: 2.8, trim: CUT };
  const bays = (len: number, step = 3.9) => { const n = Math.max(1, Math.floor((len - 1.4) / step)); return [...row(n, step, b1), ...row(n, step, b2), ...row(n, step, b3)]; };
  const mansard = (x0: number, x1: number, z0: number, z1: number, y: number, h: number, i: number) => { k.use(COPPER).hip(x0 - 0.3, x1 + 0.3, z0 - 0.3, z1 + 0.3, y, y + h, i); k.use(PALE).box(x0 + i, x1 - i, y + h, y + h + 0.35, z0 + i, z1 - i, "bt"); };
  const dormers = (x: number, z0: number, z1: number, y: number, dir: 1 | -1) => { const n = Math.floor((z1 - z0) / 5); for (let i = 0; i < n; i++) { const z = z0 + ((i + 0.5) * (z1 - z0)) / n; k.use(PALE).box(Math.min(x, x + dir * 1.7), Math.max(x, x + dir * 1.7), y, y + 3, z - 1, z + 1); k.m.style(MAT.plain, [255, 255, 255], { kind: 1, rand: 0.4, extra: 5 | (8 << 4) }); const f = dir > 0 ? x + 1.72 : x - 1.72; if (dir > 0) k.quad([f, y + 0.5, z + 0.6], [f, y + 0.5, z - 0.6], [f, y + 2.3, z - 0.6], [f, y + 2.3, z + 0.6]); else k.quad([f, y + 0.5, z - 0.6], [f, y + 0.5, z + 0.6], [f, y + 2.3, z + 0.6], [f, y + 2.3, z - 0.6]); k.gable(Math.min(x, x + dir * 1.8), Math.max(x, x + dir * 1.8), z - 1.1, z + 1.1, y + 3, 0.9, COPPER, PALE, "x", 0.1); } };
  k.use(PALE).room(-18, 17.4, -34.7, 34.7, y0, 17.4, { f: bays(69.4), k: bays(69.4), r: bays(35.4), l: bays(35.4) });
  for (const y of [1.1, 6.6, 12.3]) k.use(CUT).band(-18, 17.4, -34.7, 34.7, y, 0.4, 0.2);
  k.use(PALE).band(-18, 17.4, -34.7, 34.7, 17, 1, 0.7); mansard(-18, 17.4, -34.7, 34.7, 18, 7, 3.4);
  dormers(15.4, -21, -6.5, 19, 1); dormers(15.4, 6.5, 21, 19, 1); dormers(-16, -30, 30, 19, -1);
  /* corner pavilions with their own steep roofs */
  for (const s of [-1, 1]) for (const [x0, x1] of [[9, 19.4], [-20, -10]]) {
    const z0 = s > 0 ? 24 : -36, z1 = z0 + 12; k.use(PALE).room(x0, x1, z0, z1, y0, 18.6, { f: bays(12, 4.6), k: bays(12, 4.6), r: bays(10, 4.2), l: bays(10, 4.2) });
    k.band(x0, x1, z0, z1, 18.2, 1, 0.6); mansard(x0, x1, z0, z1, 19.2, 10, 2.6); k.use(IRON).rail([[x0 + 2.8, 29.4, z0 + 2.8], [x1 - 2.8, 29.4, z0 + 2.8], [x1 - 2.8, 29.4, z1 - 2.8], [x0 + 2.8, 29.4, z1 - 2.8], [x0 + 2.8, 29.4, z0 + 2.8]], 1, 0.8, 0.04);
  }
  /* centre: porch with paired columns, the balcony, the tower and its clock */
  k.use(PALE).room(12, 20.2, -8, 8, y0, 20, { f: [...row(3, 4.6, { w: 2.3, y: 2, h: 3.9, a: 1, t: "door", trim: CUT }), ...row(3, 4.6, { w: 2.1, y: 7.8, h: 4, a: 1, t: "win", trim: CUT }), ...row(3, 4.6, b3)] });
  k.use(GRANITE).box(20.2, 24, y0, 2, -7.4, 7.4).steps(24, 29, -5.8, 5.8, -0.3, 2, 4);
  for (const z of [-6.6, -4.9, -1.8, 1.8, 4.9, 6.6]) k.use(PALE).column(22.9, z, 2, 4.6, 0.36, 2, 12);
  k.use(PALE).box(20.2, 23.9, 6.6, 7.5, -7.4, 7.4, "").rail([[23.6, 7.5, 7.2], [23.6, 7.5, -7.2]], 1.05, 0.42, 0.1).rail([[20.3, 7.5, 7.2], [23.6, 7.5, 7.2]], 1.05, 0.42, 0.1).rail([[20.3, 7.5, -7.2], [23.6, 7.5, -7.2]], 1.05, 0.42, 0.1);
  k.band(12, 20.2, -8, 8, 19.6, 1, 0.6); mansard(8, 20.2, -8, 8, 20.6, 9, 2.6);
  k.use(PALE).room(9.6, 18, -4.2, 4.2, 26, 34, {}, { ghost: true }).band(9.6, 18, -4.2, 4.2, 33.6, 0.8, 0.5);
  k.gable(17.2, 18.6, -2.8, 2.8, 32, 2.4, COPPER, PALE);
  k.sign(7, 18.08, 28, 31.6, -1.8, 1.8, [240, 236, 224], 120, true, 0.125);
  k.use(COPPER).hip(9.3, 18.3, -4.5, 4.5, 34.4, 38.6, 2.6).use(PALE).room(12.4, 15.2, -1.4, 1.4, 38.6, 41, {}, { ghost: true }).use(COPPER).dome(13.8, 0, 41, 2.1, 2, 12, 5).bar([13.8, 42.8, 0], [13.8, 52, 0], 0.09, 5);
  k.use(PALE).lathe(-18, 0, [[9, y0], [9, 17.4]], 20, Math.PI / 2, Math.PI * 1.5).use(COPPER).lathe(-18, 0, [[9.5, 17.6], [6, 23], [0.1, 25]], 20, Math.PI / 2, Math.PI * 1.5);
  return k.finish("cityhall");
}

/** Oratoire Saint-Joseph: Renaissance outside, Art Deco within; the dome, 60 m high in itself, tops out near 97 m over the street */
export function oratory(): LmPart {
  const k = new Kit(), y0 = -14, D = 19.5; k.rand = 0.5; k.flood([255, 224, 176], 0.8, 0, 78);
  const g = GRANITE, tall = (n: number, step: number): Op[] => [...row(n, step, { w: 2.2, y: 5, h: 9, a: 1, t: "stain", d: 0.7, trim: PALE }), ...row(n, step, { w: 2, y: 19, h: 5.5, t: "win", d: 0.6, trim: PALE })];
  k.use(g).room(D - 32, D + 32, -27, 27, y0, 32, { f: tall(2, 38), r: tall(6, 9.4), l: tall(6, 9.4) }).use(PALE).band(D - 32, D + 32, -27, 27, 31, 1.6, 1).band(D - 32, D + 32, -27, 27, 16, 0.6, 0.25).use(COPPER).lid(D - 32, D + 32, -27, 27, 32.7);
  /* portico: ten Corinthian columns 18 m tall */
  const P = D + 32;
  k.use(g).box(P, P + 12, y0, 3, -21, 21); for (let i = 0; i < 8; i++) k.use(PALE).column(P + 9.6, -18.2 + i * 5.2, 3, 19, 1.15, 2, 18);
  k.use(DARK).wall([P + 0.15, 20], [P + 0.15, -20], 3, 22, row(5, 7.4, { w: 3, y: 3, h: 7.4, a: 1, t: "door", d: 0.12, trim: PALE }), { ghost: true });
  k.use(PALE).box(P, P + 12, 22, 25.4, -21, 21, "").gable(P, P + 12, -21, 21, 25.4, 7.4, COPPER, PALE, "x", 0.8);
  /* drum, dome, lantern, cross */
  k.use(g).lathe(D, 0, [[22.4, 32], [22.4, 36], [20.6, 36.2], [20.6, 47.4]], 48);
  for (let i = 0; i < 24; i++) { const a = ((i + 0.5) / 24) * Math.PI * 2, b = (i / 24) * Math.PI * 2, tx = -Math.sin(b), tz = Math.cos(b), x = D + Math.cos(b) * 20.75, z = Math.sin(b) * 20.75; k.use(PALE).column(D + Math.cos(a) * 21.4, Math.sin(a) * 21.4, 36, 11.4, 0.55, 2, 8); k.m.style(MAT.plain, [96, 82, 70], { kind: 3, extra: 30 }); const q = (u: number, y: number): V => [x - tx * u, y, z - tz * u]; k.quad(q(-1.1, 37.6), q(1.1, 37.6), q(1.1, 44.6), q(-1.1, 44.6)); }
  k.use(PALE).lathe(D, 0, [[20.6, 47.4], [23, 47.8], [23, 49.4], [21, 49.6], [21, 51]], 48);
  k.use(COPPER).dome(D, 0, 51, 19.6, 25, 48, 14, 3.4);
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; let p: V | null = null; for (let j = 0; j <= 10; j++) { const t = (j / 10) * 1.4, q: V = [D + Math.cos(a) * 19.75 * Math.cos(t), 51 + 25.1 * Math.sin(t), Math.sin(a) * 19.75 * Math.cos(t)]; if (p) k.bar(p, q, 0.28, 4); p = q; } }
  k.use(PALE).lathe(D, 0, [[4, 75], [3.4, 75.6], [3.4, 80], [4, 80.4]], 16).use(COPPER).dome(D, 0, 80.4, 3.8, 4.4, 16, 6).use(WHITE).box(D - 0.25, D + 0.25, 84, 90, -0.25, 0.25).box(D - 0.25, D + 0.25, 87, 87.6, -1.6, 1.6, "");
  /* corner turrets, the uphill nave */
  for (const s of [-1, 1]) { const x = D + 27, z = s * 24; k.use(g).room(x - 4, x + 4, z - 4, z + 4, 32, 40, { f: [{ c: 0, w: 2, y: 34, h: 4.6, a: 1, t: "dark" }], r: [{ c: 0, w: 2, y: 34, h: 4.6, a: 1, t: "dark" }], l: [{ c: 0, w: 2, y: 34, h: 4.6, a: 1, t: "dark" }] }, { ghost: true }).use(PALE).band(x - 4, x + 4, z - 4, z + 4, 39.6, 0.8, 0.5).use(COPPER).dome(x, z, 40.4, 3.9, 4.6, 16, 6); }
  k.use(g).room(D - 85, D - 32, -20, 20, y0, 26, { r: tall(5, 9.6), l: tall(5, 9.6) }).use(PALE).band(D - 85, D - 32, -20, 20, 25.4, 1, 0.6).gable(D - 85, D - 32, -20.4, 20.4, 26.4, 9, COPPER, g);
  /* the stairs: a middle flight for pilgrims on their knees, one on each side */
  k.flood(WARM, 0.3, -14, 6);
  for (const [a, b] of [[-15, -5.2], [-4.4, 4.4], [5.2, 15]] as const) { k.use(g).steps(P + 12, P + 20, a, b, -1.6, 3, 9).steps(P + 24, P + 36, a, b, -8.4, -1.6, 7).use(PALE).box(P + 20, P + 24, y0, -1.6, a, b); }
  for (const z of [-15.4, -4.8, 4.8, 15.4]) k.use(IRON).rail([[P + 12, 3, z], [P + 20, -1.6, z], [P + 24, -1.6, z], [P + 36, -8.4, z]], 1, 1.4, 0.03);
  return k.finish("oratory");
}

/** Tour de l'Horloge: sailors' memorial, 1922, 45 m */
export function clock(): LmPart {
  const k = new Kit(), w = 3.5, y0 = -4; k.rand = 0.6; k.flood([255, 236, 206], 0.9, 0, 44);
  k.use(WHITE).room(-5.6, 5.6, -5.6, 5.6, y0, 4.4, { f: [{ c: 0, w: 1.9, y: 0.3, h: 3.2, a: 1, t: "door", trim: CUT }], r: row(2, 4, { w: 1.1, y: 1.2, h: 2.1 }), l: row(2, 4, { w: 1.1, y: 1.2, h: 2.1 }), k: row(2, 4, { w: 1.1, y: 1.2, h: 2.1 }) }).band(-5.6, 5.6, -5.6, 5.6, 4.2, 0.6, 0.35).lid(-5.6, 5.6, -5.6, 5.6, 4.8);
  const slit = [{ c: 0, w: 0.8, y: 8, h: 4.4 }, { c: 0, w: 0.8, y: 15.5, h: 4.4 }, { c: 0, w: 0.8, y: 23, h: 4.4 }], op = { f: slit, k: slit, r: slit, l: slit };
  k.room(-w, w, -w, w, 4.8, 33, op, { ghost: true });
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(a * w - 0.75, a * w + 0.75, 4.8, 33.4, b * w - 0.75, b * w + 0.75);
  k.band(-w, w, -w, w, 33, 0.9, 1).room(-w - 0.5, w + 0.5, -w - 0.5, w + 0.5, 33.9, 40.2, {}, { ghost: true }).band(-w - 0.5, w + 0.5, -w - 0.5, w + 0.5, 40, 0.9, 0.6).lid(-w - 1, w + 1, -w - 1, w + 1, 40.9);
  // a clock on each side
  for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a), d = w + 0.62, r = 2.3, q = (u: number, y: number): V => [c * d - s * -u, y, s * d + c * -u]; k.m.style(MAT.plain, [244, 240, 226], { kind: 7, extra: 210, rand: 1 }); k.m.quad(q(-r, 37 - r), q(r, 37 - r), q(r, 37 + r), q(-r, 37 + r), [0, 0, 0.125, 0.125]); k.use(IRON); }
  k.use(WHITE).lathe(0, 0, [[2.9, 40.9], [2.9, 43.4], [3.2, 43.6]], 8).use(COPPER).dome(0, 0, 43.6, 2.9, 2.2, 16, 5).bar([0, 45.6, 0], [0, 49, 0], 0.06, 5);
  k.use(WHITE).room(-3.8, 3.8, -23, -5.6, y0, 6.6, { f: row(3, 5, { w: 2.6, y: 0.4, h: 4.6, a: 1, t: "dark", d: 1 }), k: row(3, 5, { w: 2.6, y: 0.4, h: 4.6, a: 1, t: "dark", d: 1 }) }).band(-3.8, 3.8, -23, -5.6, 6.4, 0.5, 0.3).lid(-3.8, 3.8, -23, -5.6, 6.9);
  return k.finish("clock");
}

/** Chalet du Mont-Royal, 1932 */
export function chalet(): LmPart {
  const k = new Kit(); k.rand = 0.45; const R = st(MAT.slate, [196, 176, 160]), S = st(MAT.greystone, [244, 236, 222]);
  k.flood(WARM, 0.35, 0, 12);
  const door: Omit<Op, "c"> = { w: 3.1, y: 0.5, h: 5.4, a: 1, t: "glass", d: 0.6, trim: CUT };
  k.use(S).room(-9, 11, -20, 20, -3, 8.4, { f: row(7, 5.2, door), k: row(7, 5.2, { ...door, y: 1.6, h: 4 }) }).use(CUT).band(-9, 11, -20, 20, 8.1, 0.6, 0.4);
  k.gable(-9, 11, -21, 21, 8.7, 6.4, R, S, "z", 1);
  for (const s of [-1, 1]) { const z0 = s > 0 ? 20 : -28, z1 = z0 + 8; k.use(S).room(-13, 14.5, z0, z1, -3, 7, { f: [{ c: 0, w: 2.8, y: 1, h: 4, a: 1, t: "win", trim: CUT }], r: s > 0 ? row(4, 6, { w: 1.6, y: 1.4, h: 2.8 }) : [], l: s < 0 ? row(4, 6, { w: 1.6, y: 1.4, h: 2.8 }) : [] }); k.gable(-13, 14.5, z0, z1, 7, 4, R, S, "x", 0.8); }
  k.use(S).box(-3, -1, 13, 17.4, -8, -5.6).box(-3, -1, 13, 17.4, 5.6, 8).use(GRANITE).steps(11, 13.2, -18, 18, 0, 0.5, 2);
  return k.finish("chalet");
}

/** the lit cross of 1924: 31.4 m of steel lattice */
export function cross(): LmPart {
  const k = new Kit(), H = 31.4, Y = 23; k.use(st(MAT.concrete)).block(-2.4, 2.4, -2, 0.8, -2.4, 2.4);
  const s = st(MAT.metalPaint, [150, 154, 156]); k.use(s);
  const c = 0.95; for (const a of [-c, c]) for (const b of [-c, c]) { k.bar([a, 0.8, b], [a, H, b], 0.11, 4); for (const e of [-1, 1]) k.bar([a, Y + b, e * c], [a, Y + b, e * 5.4], 0.1, 4); }
  for (let y = 0.8; y < H - 1; y += 1.9) for (const a of [-c, c]) { k.bar([a, y, -c], [a, y + 1.9, c], 0.05, 3).bar([a, y, c], [a, y + 1.9, -c], 0.05, 3).bar([-c, y, a], [c, y + 1.9, a], 0.05, 3); }
  for (const e of [-1, 1]) for (let z = c; z < 5.2; z += 1.5) for (const a of [-c, c]) k.bar([a, Y - c, e * z], [a, Y + c, e * (z + 1.5)], 0.05, 3);
  k.glow([255, 246, 226], 130);
  for (const x of [-1.15, 1.15]) { for (let y = 2; y < H; y += 1.05) for (const z of [-0.75, 0.75]) k.m.box([0, 0, 0], 1, 0, x - 0.11, x + 0.11, y, y + 0.3, z - 0.15, z + 0.15, ""); for (let z = -5.3; z <= 5.31; z += 0.96) for (const y of [Y - 0.8, Y + 0.6]) k.m.box([0, 0, 0], 1, 0, x - 0.11, x + 0.11, y, y + 0.3, z - 0.15, z + 0.15, ""); }
  return k.finish("cross");
}
