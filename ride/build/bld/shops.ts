/** Street level where the records name a shop: bulkhead, glass, a recessed door, the signboard, an awning. */
import { STYLE, TRADES, type Trade } from "@/lib/ride/format";
import type { BuildCtx } from "../../core/build";
import { KIND, MAT, type RGB } from "../../core/mesh";
import { type Face } from "./face";
import { pick, type Shop } from "./plan";
import type { Kit } from "./wall";

/** board, letters: sober shopkeepers' colours, several per kind of trade */
const DARK: Array<[RGB, RGB]> = [[[28, 30, 32], [240, 236, 226]], [[24, 48, 40], [232, 214, 160]], [[92, 24, 28], [244, 236, 220]], [[22, 38, 66], [240, 238, 230]], [[62, 42, 30], [238, 222, 190]]];
const LIGHT: Array<[RGB, RGB]> = [[[236, 232, 222], [34, 34, 36]], [[226, 220, 204], [96, 28, 28]], [[214, 226, 222], [24, 62, 66]], [[240, 238, 232], [22, 62, 112]]];
const BRIGHT: Array<[RGB, RGB]> = [[[206, 164, 62], [34, 30, 26]], [[158, 38, 34], [252, 246, 232]], [[24, 104, 72], [250, 246, 232]], [[30, 92, 150], [252, 250, 240]], [[176, 82, 40], [252, 246, 236]], [[70, 48, 78], [250, 240, 232]]];
const BRIGHT_TRADES = new Set<Trade>(["depanneur", "grocery", "fastfood", "pharmacy", "icecream", "laundry", "electronics", "fish", "toys", "hardware"]);
const AWNING: Array<[RGB, RGB]> = [[[36, 84, 62], [236, 232, 218]], [[148, 32, 32], [238, 232, 218]], [[32, 52, 92], [236, 234, 226]], [[40, 42, 44], [40, 42, 44]], [[196, 152, 60], [240, 234, 214]], [[92, 32, 36], [92, 32, 36]], [[36, 84, 62], [36, 84, 62]]];
const AWNING_TRADES = new Set<Trade>(["cafe", "restaurant", "bakery", "bagel", "grocery", "florist", "butcher", "cheese", "fish", "icecream", "depanneur", "books"]);
const LATE = new Set<Trade>(["cafe", "restaurant", "bar", "depanneur", "grocery", "pharmacy", "fastfood", "icecream", "hotel", "theatre", "bagel"]);
const TERRACE_TRADES = new Set<Trade>(["cafe", "restaurant", "bar", "icecream", "bakery"]);
/** lettering style in the sign atlas (ride/modules/signs.ts) by trade */
const LETTERS: Partial<Record<Trade, number[]>> = {
  cafe: [2, 1, 4], restaurant: [1, 2, 5, 3], bar: [3, 4, 2], bakery: [2, 1], bagel: [3, 0], grocery: [3, 0], depanneur: [0, 3], pharmacy: [0], clothes: [4, 5, 0], books: [1, 5],
  records: [4, 3], hair: [2, 5], florist: [2, 1], bank: [0, 1], gallery: [5, 0], antiques: [1, 5], hotel: [5, 1], theatre: [4, 3], cheese: [1, 2], butcher: [3, 1], tattoo: [3, 4], furniture: [0, 5],
};

/** The shop fills l0…l1 of a hole in the wall from the ground to `top`; `g` is the ground at l, relative to the base. */
export function shopfront(b: BuildCtx, k: Kit, wf: Face, s: Shop, l0: number, l1: number, top: number, g: (l: number) => number, room: number): void {
  if (k.shop?.(b, k, wf, s, l0, l1, top, g, room)) return;
  let f = wf.fine;
  const w = l1 - l0, trade = TRADES[s.trade] ?? "other", vacant = trade === "vacant", rnd = b.rng((k.p.g.i ^ (s.index * 7919 + 13)) | 0);
  const bright = BRIGHT_TRADES.has(trade), [board, ink] = vacant ? [[92, 92, 90] as RGB, [240, 240, 236] as RGB] : pick(bright && rnd() < 0.75 ? BRIGHT : rnd() < 0.6 ? DARK : LIGHT, rnd());
  const frame: RGB = rnd() < 0.55 ? [38, 40, 42] : rnd() < 0.5 ? k.look.trim : board, seed = rnd();
  const stone = k.p.g.s === STYLE.oldMontreal, P = Math.min(stone ? 0.5 : 0.26, w * (stone ? 0.1 : 0.06)), a = l0 + P, z = l1 - P, W = z - a;
  // door in the middle of wide fronts, at one end of narrow ones
  const dw = Math.min(1.15, W * 0.42), deep = room < 0.3 || rnd() < 0.7 ? 0.95 : 0.25, mid = W > 5.4, side = rnd() < 0.5;
  const dl = mid ? a + W / 2 - dw / 2 : side ? a + 0.05 : z - dw - 0.05, dr = dl + dw, floor = g((dl + dr) / 2) + 0.03;
  const band0 = top - Math.min(stone ? 0.72 : 0.95, (top - floor) * 0.27), bulk = floor + (rnd() < 0.25 ? 0.18 : 0.5), head = band0 - 0.06, IN = 0.12;
  const paint = (c: RGB, ao = 1) => f.m.style(MAT.woodPaint, c, { rand: f.rand, ao });
  /* piers, head and signboard */
  f.set(stone ? k.look.front : rnd() < 0.5 ? k.look.stone : { mat: MAT.woodPaint, rgb: frame });
  const low = Math.min(g(l0), g(l1)) - 0.3;
  f.box(l0, a, low, band0, -0.05, 0.04, "flr", 1, 0.6).box(z, l1, low, band0, -0.05, 0.04, "flr", 1, 0.6);
  paint(frame);
  f.extrude(l0, l1, [[0, band0 - 0.05], [0.09, band0 - 0.03], [0.09, band0 + 0.04], [0.05, band0 + 0.06], [0.05, top - 0.13], [0.2, top - 0.08], [0.22, top], [0, top + 0.02]]);
  const sh = top - 0.17 - (band0 + 0.1), sw = w - 0.24;
  const lit = rnd() < 0.5, style = pick(LETTERS[trade] ?? [0, 1, 3, 4, 5], rnd());
  if (vacant) { paint(board); f.rect(l0 + 0.12, l1 - 0.12, band0 + 0.1, top - 0.17, 0.07); }
  else k.sign(f, l0 + 0.12, band0 + 0.1, 0.07, sw, sh, 0, s.index, style, ink, board, lit ? 0.8 : 0.35);
  f.m.style(MAT.woodPaint, frame).shade(0.5); f.flat(a, z, -IN, 0.05, band0 - 0.05, -1, 0.45, 0.6);
  // gooseneck lamps over an unlit board
  if (!lit && !vacant && w > 2.6) {
    const n = Math.min(4, Math.round(w / 1.6));
    for (let i = 0; i < n; i++) { const l = l0 + ((i + 0.5) * w) / n; f.m.style(MAT.metalPaint, [32, 33, 35]); f.box(l - 0.015, l + 0.015, top + 0.06, top + 0.1, 0, 0.5, "ftblr"); f.box(l - 0.08, l + 0.08, top - 0.04, top + 0.08, 0.42, 0.58, "fklrt"); }
  }

  const glass = (F: Face, p: number, q: number, y0: number, y1: number, d: number, u: number) => {
    F.m.style(MAT.plain, [255, 255, 255], { kind: KIND.shop, extra: s.trade, rand: seed });
    F.pane(p, q, y0, y1, d, u + p, y0 - floor, u + q, y1 - floor, 0.95, 0.7);
  };
  const bar = (F: Face, p: number, q: number, y0: number, y1: number, d: number) => { paint(frame); F.rect(p, q, y0, y1, d, 0.9, 0.75); };
  /* one side of glass: bulkhead, panes, transom bar */
  const bay = (p: number, q: number) => {
    if (q - p < 0.12) return;
    const n = Math.max(1, Math.round((q - p) / 1.9)), tr = head - floor > 2.75 ? floor + 2.25 : 0;
    paint(board); f.strip(p, q, g(p) - 0.3, g(q) - 0.3, bulk, bulk, -0.03, 0.55, 0.95);
    if (bulk - floor > 0.35) { paint([board[0] * 0.8, board[1] * 0.8, board[2] * 0.8]); for (let i = 0; i < n; i++) f.rect(p + ((q - p) * i) / n + 0.1, p + ((q - p) * (i + 1)) / n - 0.1, floor + 0.12, bulk - 0.09, -0.025, 0.8); }
    paint(frame); f.flat(p, q, -IN, 0, bulk, 1, 0.8);
    glass(f, p, q, bulk, head, -IN, -l0);
    bar(f, p, q, bulk, bulk + 0.06, -IN + 0.03); bar(f, p, q, head - 0.06, head + 0.02, -IN + 0.03);
    if (tr) bar(f, p, q, tr - 0.035, tr + 0.035, -IN + 0.03);
    for (let i = 0; i <= n; i++) { const c = p + ((q - p) * i) / n; bar(f, Math.max(p, c - 0.035), Math.min(q, c + 0.035), bulk, head, -IN + 0.035); }
  };
  bay(a, dl); bay(dr, z);
  /* the recess: splayed glass on both sides, tiles underfoot, the door at the back */
  {
    const D = -deep - IN, sp = deep > 0.5 ? 0.16 : 0;
    f.m.style(MAT.tiles, [214, 210, 200]); f.quad([dl, floor, 0], [dr, floor, 0], [dr - sp, floor, D], [dl + sp, floor, D], 0.65);
    f.set(k.look.base).rect(dl, dr, Math.min(g(dl), g(dr)) - 0.3, floor, 0, 0.6);
    paint(frame); f.quad([dl, head, 0], [dl + sp, head, D], [dr - sp, head, D], [dr, head, 0], 0.45);
    const Ls = Math.hypot(sp, D);
    for (const left of [true, false]) {
      const F = left ? f.sub(dl, 0, -Math.PI / 2 + Math.atan2(sp, -D), Ls) : f.sub(dr - sp, D, Math.PI / 2 - Math.atan2(sp, -D), Ls);
      if (deep > 0.5) { paint(board); F.rect(0, Ls, floor, bulk, 0, 0.55, 0.75); glass(F, 0, Ls, bulk, head, 0, 0); bar(F, 0, 0.05, bulk, head, 0.01); bar(F, Ls - 0.05, Ls, bulk, head, 0.01); }
      else { paint(frame); F.rect(0, Ls, floor, head, 0, 0.6); }
    }
    const p = dl + sp, q = dr - sp, dh = Math.min(head, floor + 2.15), col: RGB = rnd() < 0.5 ? frame : k.look.door;
    paint(col); f.rect(p, q, floor, dh, D, 0.5, 0.65);
    glass(f, p + 0.13, q - 0.13, floor + 0.32, dh - 0.13, D + 0.01, -l0);
    if (head > dh + 0.1) { glass(f, p, q, dh, head, D, -l0); bar(f, p, q, dh - 0.03, dh + 0.05, D + 0.012); }
    f.m.style(MAT.metalPaint, [190, 186, 176]); f.rect(q - 0.2, q - 0.16, floor + 0.85, floor + 1.35, D + 0.03, 0.8);
  }
  if (vacant) {
    // the orange and black card every empty window gets
    const [p, q] = dl - a > z - dr ? [a, dl] : [dr, z], c = (p + q) / 2, cw = Math.min(1.3, (q - p) * 0.7);
    k.sign(f, c - cw / 2, floor + 1.25, -IN + 0.045, cw, cw * 0.42, 2, 0, 0, [250, 246, 238], [206, 78, 26], 0);
    return;
  }
  // what the window throws on the pavement: only trades that keep evening hours, light.ts knows no closing time
  if (LATE.has(trade)) for (let i = 0, n = w > 7 ? 2 : 1; i < n; i++) { const l = l0 + ((i + 0.5) * w) / n; b.lamp(f.X(l, 0.9), f.base + floor + 1.9, f.Z(l, 0.9), [0.34, 0.24, 0.14], 5.5); }
  /* awning */
  const canopy = AWNING_TRADES.has(trade) ? rnd() < 0.62 : rnd() < 0.16;
  if (canopy) {
    f = wf;
    const [c0, c1] = pick(AWNING, rnd()), out = 1.05 + rnd() * 0.3, y1 = band0 - 0.02, y0 = Math.max(floor + 2.2, y1 - 0.62), n = c0 === c1 || Math.abs(c0[0] - c1[0]) < 2 ? 1 : Math.max(4, Math.round(w / 0.42)), p0 = l0 + 0.08, pw = w - 0.16;
    for (let i = 0; i < n; i++) {
      const p = p0 + (pw * i) / n, q = p0 + (pw * (i + 1)) / n;
      f.m.style(MAT.plain, i % 2 ? c1 : c0, { rand: f.rand });
      f.quad([p, y0, out], [q, y0, out], [q, y1, 0.1], [p, y1, 0.1]);
      f.rect(p, q, y0 - 0.2, y0, out);
      f.m.style(MAT.plain, [(i % 2 ? c1 : c0)[0] * 0.75, (i % 2 ? c1 : c0)[1] * 0.75, (i % 2 ? c1 : c0)[2] * 0.75], { extra: 1 });
      f.quad([p, y0 - 0.005, out], [p, y1 - 0.005, 0.1], [q, y1 - 0.005, 0.1], [q, y0 - 0.005, out], 0.55);
    }
    f.m.style(MAT.plain, c0, { rand: f.rand });
    for (const l of [p0, p0 + pw]) { f.tri3([l, y0, out], [l, y1, 0.1], [l, y0, 0.1]); f.tri3([l, y0, out], [l, y0, 0.1], [l, y1, 0.1]); }
  }
  /* a board hung over the sidewalk */
  f = wf;
  if (rnd() < (canopy ? 0.18 : 0.42) && w > 2.4) {
    const l = side ? l0 + 0.15 : l1 - 0.15, bw = 0.72, bh = 0.46, y = Math.max(floor + 2.7, top + 0.12), c = rnd() < 0.5 ? board : ink, t = c === board ? ink : board;
    f.m.style(MAT.metalPaint, [34, 35, 37]); f.box(l - 0.02, l + 0.02, y + bh + 0.05, y + bh + 0.09, 0, bw + 0.2, "ftblr");
    for (const d of [0.2, bw + 0.04]) f.box(l - 0.008, l + 0.008, y + bh, y + bh + 0.06, d, d + 0.016, "fklr");
    paint(c); f.box(l - 0.025, l + 0.025, y, y + bh, 0.14, 0.14 + bw, "ftbk");
    k.sign(f, l, y, 0.14, bw, bh, 0, s.index, style, t, c, 0.3, 1); k.sign(f, l, y, 0.14, bw, bh, 0, s.index, style, t, c, 0.3, -1);
  }
  /* a hint of a terrace: two chairs, a round table, a planter */
  if (TERRACE_TRADES.has(trade) && b.season !== "winter" && rnd() < 0.45 && W > 3.6) {
    const c = dl - a > z - dr ? a + 0.2 : dr + 0.2, chair: RGB = pick<RGB>([[180, 44, 36], [40, 90, 84], [44, 46, 48], [206, 160, 60]], rnd());
    const y = (l: number) => g(l) + 0.01, n = Math.min(2, Math.floor((Math.max(dl - a, z - dr) - 0.2) / 1.5));
    for (let i = 0; i < n; i++) {
      const o = c + i * 1.5, Y = y(o + 0.6);
      f.m.style(MAT.metalPaint, [60, 62, 64]); f.box(o + 0.57, o + 0.63, Y, Y + 0.72, 0.42, 0.48, "fklr").box(o + 0.32, o + 0.88, Y + 0.71, Y + 0.74, 0.17, 0.73, "fklrtb");
      f.m.style(MAT.metalPaint, chair);
      for (const [x, back] of [[o + 0.02, 0], [o + 0.98, 1]]) { f.box(x - 0.17, x + 0.17, Y + 0.42, Y + 0.45, 0.28, 0.62, "fklrtb"); const p = back ? x + 0.15 : x - 0.17; f.box(p, p + 0.02, Y + 0.45, Y + 0.85, 0.28, 0.62, "fklrt"); for (const e of [-0.15, 0.13]) for (const d of [0.29, 0.59]) f.box(x + e, x + e + 0.02, Y, Y + 0.42, d, d + 0.02, "flr"); }
      b.cir(f.X(o + 0.6, 0.45), f.Z(o + 0.6, 0.45), 0.55, f.base + Y + 0.9);
    }
  }
}
