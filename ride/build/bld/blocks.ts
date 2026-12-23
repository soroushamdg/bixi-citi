/** Everything bigger or later than a house: apartment blocks, towers, offices, mills, schools, sheds, Old Montréal. */
import { STYLE } from "@/lib/ride/format";
import { KIND, MAT, type RGB } from "../../core/mesh";
import { int, IRON, type Face, type Iron, type Sty } from "./face";
import { levels, type Site } from "./houses";
import { bays } from "./layout";
import { clearDepth, pick, type Plan, type Wall } from "./plan";
import { shopfront } from "./shops";
import { deck, railing, stoop } from "./stairs";
import { blank, cornice, foundation, SASH, wall, type Open, type Row, type Sash } from "./wall";

/** a stretch of wall whose windows the shader draws: high floors and the second level of detail (see KIND.facade) */
export const BAY: Record<number, number> = { 0: 2.5, 1: 2.4, 2: 2.6, 3: 3.2, 4: 3, 5: 3.4, 6: 1.5, 7: 3, 8: 2.8, 9: 2.4, 10: 4, 11: 6, 12: 3.2, 13: 4.5, 14: 5, 15: 3.8 };
export function facade(f: Face, sty: Sty, l0: number, l1: number, b0: number, b1: number, y1: number, pattern: number, v0: number, floors: number, storey: number, rand: number, d = 0): void {
  if (l1 - l0 < 0.02) return;
  const s = Math.max(0, Math.min(15, Math.round((storey - 2.6) / 0.2))), H = 2.6 + 0.2 * s, B = BAY[pattern], { m } = f;
  m.style(sty.mat, sty.rgb, { kind: KIND.facade, rand, extra: pattern | (s << 4) });
  const u = B * Math.max(1, Math.round((l1 - l0) / B)), vt = (v0 + floors) * H, k = (floors * H) / (y1 - Math.max(b0, b1) || 1), top = y1;
  m.shade(0.72);
  const i = m.vert(f.X(l0, d), f.base + b0, f.Z(l0, d), f.nx, 0, f.nz, 0, vt - (top - b0) * k);
  m.vert(f.X(l1, d), f.base + b1, f.Z(l1, d), f.nx, 0, f.nz, u, vt - (top - b1) * k);
  m.shade(1);
  m.vert(f.X(l1, d), f.base + y1, f.Z(l1, d), f.nx, 0, f.nz, u, vt); m.vert(f.X(l0, d), f.base + y1, f.Z(l0, d), f.nx, 0, f.nz, 0, vt);
  m.tri(i, i + 1, i + 2).tri(i, i + 2, i + 3);
}
export function curtain(f: Face, sty: Sty, l0: number, l1: number, y0: number, y1: number, v0: number, floors: number, module: number, extra: number, d = 0): void {
  f.m.style(sty.mat, sty.rgb, { kind: KIND.curtain, rand: f.rand, extra });
  const n = Math.max(1, Math.round((l1 - l0) / module));
  f.pane(l0, l1, y0, y1, d, 0, v0, n, v0 + floors, v0 ? 1 : 0.8, 1);
}

interface Spec { pitch: number; w: number; sill: number; h: number; sash: Sash; head?: 0 | 1 | 2 | 3; arch?: number; sills?: boolean; recess?: number; pattern: number; high: number }
const SPEC: Record<number, Spec> = {
  [STYLE.walkup]: { pitch: 3.2, w: 1.9, sill: 0.9, h: 1.4, sash: SASH.slider, sills: true, pattern: 3, high: 7 },
  [STYLE.modernLow]: { pitch: 3, w: 1.8, sill: 0.6, h: 1.9, sash: SASH.triple, recess: 0.1, pattern: 4, high: 6 },
  [STYLE.condo]: { pitch: 3.4, w: 2.5, sill: 0.25, h: 2.3, sash: SASH.triple, recess: 0.12, pattern: 5, high: 8 },
  [STYLE.towerConcrete]: { pitch: 3, w: 2, sill: 0.8, h: 1.6, sash: SASH.slider, recess: 0.16, pattern: 7, high: 5 },
  [STYLE.office]: { pitch: 2.8, w: 1.7, sill: 0.75, h: 2.1, sash: SASH.hung, head: 1, sills: true, recess: 0.24, pattern: 8, high: 7 },
  [STYLE.oldMontreal]: { pitch: 2.4, w: 0.98, sill: 0.7, h: 1.75, sash: SASH.small, sills: true, recess: 0.24, pattern: 9, high: 7 },
  [STYLE.industrial]: { pitch: 4, w: 2.9, sill: 0.85, h: 2.5, sash: SASH.steel, head: 2, arch: 0.28, sills: true, recess: 0.2, pattern: 10, high: 7 },
  [STYLE.warehouse]: { pitch: 6, w: 3.6, sill: 99, h: 0.8, sash: SASH.steel, recess: 0.08, pattern: 11, high: 4 },
  [STYLE.civic]: { pitch: 3.2, w: 2.1, sill: 0.8, h: 2, sash: SASH.triple, head: 1, sills: true, recess: 0.2, pattern: 12, high: 6 },
};

export function blockWall(s: Site, f: Face, w: Wall, main: boolean): void {
  const { p, k, b } = s, { rnd, look } = p, st = p.g.s, y = levels(p), n = p.n, L = w.L, sp = SPEC[st] ?? SPEC[STYLE.walkup], g = (l: number) => w.g0 + ((w.g1 - w.g0) * l) / L;
  const front = w.use === "front", top = p.roof === "gable" ? p.eave : p.h, sty = front || st === STYLE.oldMontreal ? look.front : look.back, late: Array<() => void> = [];
  const party = w.use === "party", clear = party || L < 1.2 ? 0 : front ? Math.min(w.setback, 5) : clearDepth(b, s.occ, s.self, w, 0.2, L - 0.2, 2.2);
  // above its neighbours a tall block has windows on every side; what they hide costs one quad
  if (party && L > 3 && p.h > 17) { f.set(sty).strip(0, L, w.g0 - 0.3, w.g1 - 0.3, y[0], y[0]); facade(f, sty, 0, L, y[0], y[0], y[n], sp.pattern, 0, n, (y[n] - y[0]) / n, int(p.home)); f.set(sty).rect(0, L, y[n], top); return; }
  // the foot of this wall is inside another part of the tower: only what rises above it shows
  const low = buried(w);
  if (low > 5) { if (low < y[n] - 1.5) facade(f, sty, 0, L, y[0], y[0], y[n], sp.pattern, 0, n, (y[n] - y[0]) / n, int(p.home)); else f.set(sty).rect(0, L, y[0], y[n]); f.set(sty).rect(0, L, y[n], top); return; }
  if (!front && (party || clear < 0.7) && L > 4.5) { blank(k, f, sty, w.g0, w.g1, top); return; }
  if (party || L < 1.2 || (!front && clear < 0.7)) { foundation(k, f, look.base, w.g0, w.g1, y[0]); f.set(sty).rect(0, L, y[0], top, 0, 0.85, 1); if (front) topOff(s, f, w, main); return; }

  const pitch = sp.pitch, count = Math.max(1, Math.round(L / pitch)), many = p.walls.reduce((a, q) => a + q.L, 0) / pitch * n;
  k.detail = many > 260 ? (front ? 1 : 0) : front ? 2 : 1;
  const real = Math.min(n, n > sp.high ? 4 : sp.high), rows: Row[] = [];
  const cell = L / count, old = p.g.y > 0 && p.g.y < 1945, civicArch = st === STYLE.civic && old && p.rand < 0.4 ? 0.3 : 0;
  const dwell = (i: number, c: number) => (p.home + i * 7 + Math.floor(c / 2) * 3) & 63;
  // balconies stand in the same bays all the way up
  const balc = front || w.use !== "side" ? (st === STYLE.walkup ? 3 : st === STYLE.condo ? 2 : st === STYLE.modernLow && n > 1 ? 3 : 0) : 0, balcAt = Math.floor(p.rand * (balc || 1)), reach = Math.min(1.3, clear - 0.1);
  const entry = main && !w.shops.length ? (st === STYLE.warehouse || st === STYLE.shed ? 0 : Math.floor(count / 2)) : -1;
  const shops = w.shops.map((q) => ({ q, a: Math.max(0.15, q.at), z: Math.min(L - 0.15, q.at + q.w) })).filter((v) => v.z - v.a > 1.8);
  const windowRow = (i: number): Open[] => {
    const o: Open[] = [], H = y[i + 1] - y[i];
    for (let c = 0; c < count; c++) {
      const m = cell * (c + 0.5);
      let ww = Math.min(sp.w, cell * 0.76), y0 = y[i] + Math.min(sp.sill, H * 0.28), y1 = Math.min(y[i + 1] - 0.4, y0 + sp.h * (H > 3.9 ? H / 3.9 : 1));
      if (sp.sill > 9) { y1 = y[i + 1] - 0.7; y0 = y1 - sp.h; ww = Math.min(4.6, cell * 0.76); }
      if (i === 0 && c === entry) continue;
      if (i === 0 && shops.some((v) => m + ww / 2 > v.a - 0.2 && m - ww / 2 < v.z + 0.2)) continue;
      if (y0 < Math.max(g(m - ww / 2), g(m + ww / 2)) + 0.12) continue;
      if (balc && reach > 0.7 && c % balc === balcAt && (i > 0 || p.plinth > 0.7) && (balc !== 2 || cell > 2.6)) {
        o.push({ t: "win", l0: m - Math.min(1, ww / 2), l1: m + Math.min(1, ww / 2), y0: y[i] + 0.04, y1: Math.min(y[i + 1] - 0.35, y[i] + 2.25), sash: SASH.slider, recess: 0.1, home: dwell(i, c), room: 0 });
        if (i > 0) late.push(() => blockBalcony(s, f, m - Math.min(cell * 0.48, 1.75), m + Math.min(cell * 0.48, 1.75), reach, y[i]));
        continue;
      }
      o.push({ t: "win", l0: m - ww / 2, l1: m + ww / 2, y0, y1, sash: sp.sash, head: sp.head ?? 0, arch: civicArch || (sp.arch && old ? sp.arch : 0), sill: sp.sills, recess: sp.recess, home: st === STYLE.office || st === STYLE.civic || st === STYLE.industrial ? (p.home + i) & 63 : dwell(i, c), room: c & 3 });
    }
    return o;
  };
  for (let i = 0; i < real; i++) rows.push({ y0: y[i], y1: i === n - 1 ? top : y[i + 1], a0: i ? 1 : 0.8, a1: i === n - 1 ? 0.75 : 1, o: windowRow(i) });
  if (shops.length) for (const v of shops) {
    rows[0].o = rows[0].o.filter((q) => q.l1 < v.a || q.l0 > v.z);
    rows[0].o.push({ t: "none", l0: v.a, l1: v.z, y0: y[0] - 0.001, y1: y[1] - 0.15 });
    late.push(() => shopfront(b, k, f, v.q, v.a, v.z, y[1] - 0.15, g, w.setback));
  }
  if (entry >= 0) entrance(s, f, w, cell * (entry + 0.5), Math.min(cell * 0.92, 3.4), y, rows, late, g);
  if (st === STYLE.warehouse && (front || w.use === "alley") && L > 6) {
    const m = L * (0.25 + 0.5 * rnd()), G = Math.max(g(m - 1.8), g(m + 1.8)) + 0.02, H = Math.min(3.4, y[1] - G - 0.5);
    rows[0].o = rows[0].o.filter((q) => q.l1 < m - 2 || q.l0 > m + 2 || q.y0 > G + H + 0.2);
    if (rows[0].o.every((q) => q.l1 < m - 1.8 || q.l0 > m + 1.8)) rows[0].o.push({ t: "garage", l0: m - 1.6, l1: m + 1.6, y0: Math.max(y[0], G), y1: Math.max(y[0], G) + H, door: pick<RGB>([[206, 206, 202], [120, 126, 130], [70, 84, 96]], rnd()) });
  }

  if (!shops.length) foundation(k, f, look.base, w.g0, w.g1, y[0]);
  else { let l = 0; for (const v of [...shops, { a: L, z: L }]) { if (v.a - l > 0.01) f.set(look.base).strip(l, v.a, Math.min(y[0], g(l)) - 0.35, Math.min(y[0], g(v.a)) - 0.35, y[0], y[0], 0, 0.55, 0.75); l = Math.max(l, v.z); } }
  wall(k, f, sty, 0, L, rows);
  if (real < n) {
    facade(f, sty, 0, L, y[real], y[real], y[n], sp.pattern, real, n - real, (y[n] - y[real]) / (n - real), int(p.home));
    f.set(sty).rect(0, L, y[n], top, 0, 1, 0.75);
  }
  dress(s, f, w, y, count, cell, front);
  late.forEach((q) => q());
  topOff(s, f, w, main);
  k.detail = 2;
}

function blockBalcony(s: Site, f: Face, l0: number, l1: number, d: number, y: number): void {
  const { k } = s, { look } = s.p, conc: Sty = { mat: MAT.concrete, rgb: [214, 211, 204] };
  deck(k, f, l0, l1, d, y, { t: 0.17, top: conc, fascia: s.p.g.s === STYLE.walkup ? [226, 224, 218] : [198, 197, 192] });
  railing(k, f, l0, l1, d, y, { kind: look.rail as Iron, rgb: look.rail === IRON.boards ? look.trim : look.rail === IRON.glass ? [196, 214, 216] : look.iron, h: 1.05 });
}

/** the way in: a pair of doors, a surround that suits the period, steps */
function entrance(s: Site, f: Face, w: Wall, m: number, room: number, y: number[], rows: Row[], late: Array<() => void>, g: (l: number) => number): void {
  const { p, k } = s, { look, rnd } = p, st = p.g.s, grand = st === STYLE.office || st === STYLE.civic, half = Math.min(room / 2 - 0.25, grand ? 1.25 : st === STYLE.oldMontreal ? 0.55 : 1), Y = Math.max(y[0], g(m) + 0.03);
  const H = Math.min(y[1] - Y - 0.4, grand ? 3.2 : 2.7);
  if (half < 0.4 || H < 1.9) return;
  const modern = st === STYLE.walkup || st === STYLE.condo || st === STYLE.modernLow || st === STYLE.towerConcrete;
  if (half < 0.7) rows[0].o.push({ t: "door", l0: m - half, l1: m + half, y0: Y, y1: Y + H, transom: H > 2.4 ? H - 2.1 : 0, head: st === STYLE.oldMontreal ? 0 : 1, arch: st === STYLE.oldMontreal && p.rand < 0.4 ? 0.2 : 0, room: 1, civic: w.civic, recess: 0.3 });
  else { // two leaves behind one opening
    rows[0].o.push({ t: "none", l0: m - half, l1: m + half, y0: Y, y1: Y + H });
    late.push(() => {
      const R = modern ? 0.35 : 0.5, c: RGB = modern ? look.trim : look.door, tr = Math.min(Y + 2.2, Y + H - 0.1);
      f.set(look.front).side(m - half, -R, 0, Y, Y + H, 1, 0.7).side(m + half, -R, 0, Y, Y + H, -1, 0.7).flat(m - half, m + half, -R, 0, Y + H, -1, 0.45, 0.6);
      f.set(look.stone).flat(m - half, m + half, -R, 0.02, Y, 1, 0.6, 0.9);
      f.m.style(MAT.plain, [255, 255, 255], { kind: KIND.window, rand: int(((p.home & 63) << 2) | 1) }); f.pane(m - half, m + half, Y, Y + H, -R, 0, 0, half * 2, H, 0.8, 0.6);
      f.m.style(MAT.metalPaint, c);
      for (const l of [m - half, m - 0.05, m + half - 0.1]) f.rect(l, l + 0.1, Y, Y + H, -R + 0.03, 0.7);
      for (const q of [Y, tr, Y + H - 0.08]) f.rect(m - half, m + half, q, q + (q === Y ? 0.28 : 0.08), -R + 0.032, 0.7);
      if (!modern) for (const q of [-1, 1]) { f.m.style(MAT.woodPaint, c); const a = m + (q < 0 ? -half + 0.1 : 0.05); f.rect(a, a + half - 0.15, Y + 0.28, Y + 1, -R + 0.03, 0.7); }
    });
  }
  late.push(() => {
    const a = m - half - 0.2, z = m + half + 0.2, D = stoop(k, f, a, z, Y, g(m), Math.max(0.3, Math.min(w.setback, 3) - 0.1), { land: grand ? 1.1 : 0.9, rail: Y - g(m) > 0.5, sty: { mat: grand ? MAT.limestone : MAT.concrete, rgb: [214, 211, 204] } });
    if (D > 0.5) for (const q of [a, z]) s.seg(f.X(q, 0), f.Z(q, 0), f.X(q, D), f.Z(q, D), f.base + Y);
    if (grand) { // pilasters and a hood
      f.set(look.stone).box(a - 0.35, a, Y - 0.1, Y + H + 0.1, 0, 0.2, "flr").box(z, z + 0.35, Y - 0.1, Y + H + 0.1, 0, 0.2, "flr");
      cornice(k, f, "stone", a - 0.5, z + 0.5, Y + H + 0.62, { h: 0.55, out: 0.5 });
      if (w.civic) k.sign(f, m - 0.3, Y + H + 0.14, 0.05, 0.6, 0.26, 1, w.civic, 1, [40, 40, 42], look.stone.rgb, 0);
    } else if (modern) {
      const D2 = Math.min(1.5, Math.max(0.4, w.setback - 0.2)), c = pick<RGB>([[60, 62, 66], [222, 220, 214], look.trim], rnd());
      f.m.style(MAT.metalPaint, c); f.box(a - 0.15, z + 0.15, Y + H + 0.02, Y + H + 0.24, 0, D2, "ftblr");
      if (w.civic) k.sign(f, m - 0.32, Y + H + 0.03, D2 + 0.01, 0.64, 0.2, 1, w.civic, 0, [240, 240, 236], c, 0.5);
      f.m.style(MAT.plain, [255, 226, 180], { kind: KIND.glow, extra: 30 }); f.flat(m - 0.35, m + 0.35, 0.2, Math.max(0.3, D2 - 0.2), Y + H + 0.015, -1);
    } else if (rnd() < 0.5) cornice(k, f, "stone", a, z, Y + H + 0.4, { h: 0.34, out: 0.26 });
  });
}

/** piers, bands and shutters that give each family its face */
function dress(s: Site, f: Face, w: Wall, y: number[], count: number, cell: number, front: boolean): void {
  const { p, k } = s, { look } = p, st = p.g.s, n = p.n, L = w.L, stone = look.stone, base0 = Math.min(w.g0, w.g1) - 0.3;
  const free = (l: number) => !w.shops.some((q) => l > q.at - 0.25 && l < q.at + q.w + 0.25);
  switch (st) {
    case STYLE.office: {
      if (!front) return;
      f.set(stone);
      for (let i = 1; i <= n; i++) if (i === 1 || i === n - 1 || p.rand < 0.4) f.box(0, L, y[i] - 0.16, y[i] + 0.1, 0, i === 1 ? 0.16 : 0.09, "ftb");
      const every = Math.max(2, Math.round(5.6 / cell));
      for (let c = 0; c <= count; c += every) { const l = Math.min(L - 0.25, Math.max(0.25, c * cell)); f.box(l - 0.25, l + 0.25, free(l) ? base0 : y[1], y[n] - 0.1, 0, 0.13, "flr", 1, 0.7); }
      break;
    }
    case STYLE.industrial: {
      f.set(look.front);
      if (w.L > 6) for (let c = 0; c <= count; c++) { const l = Math.min(L - 0.3, Math.max(0.3, c * cell)); if (free(l)) f.box(l - 0.3, l + 0.3, base0, y[n] - 0.05, 0, 0.12, "flrt", 1, 0.7); }
      f.extrude(0, L, [[0, y[n] - 0.05], [0.12, y[n] - 0.02], [0.12, y[n] + 0.2], [0.18, y[n] + 0.22], [0.18, y[n] + 0.34], [0, y[n] + 0.36]], "");
      // a wall sign left from when the mill had one: just the worn whitewash, no lettering we would have to invent
      if (w.use === "side" && L > 9 && n > 1 && p.rand > 0.4) { f.m.style(MAT.brickPainted, [198, 192, 178], { rand: f.rand }); f.rect(L * 0.18, L * 0.82, y[n] - 1.7, y[n] - 0.1, 0.006); }
      break;
    }
    case STYLE.civic: {
      f.set(stone);
      if (p.g.y && p.g.y < 1945) { for (let i = 1; i <= n; i++) f.box(0, L, y[i] - 0.14, y[i] + 0.06, 0, 0.08, "ftb"); if (front) for (const l of [0.4, L - 0.4]) f.box(l - 0.4, l + 0.4, y[0], y[n], 0, 0.08, "flr"); }
      else for (let c = 0; c <= count; c++) { const l = Math.min(L - 0.12, Math.max(0.12, c * cell)); f.box(l - 0.12, l + 0.12, y[0], y[n], 0, 0.16, "flr"); }
      break;
    }
    case STYLE.towerConcrete: {
      f.m.style(MAT.concrete, [216, 213, 206], { rand: f.rand });
      for (let i = 1; i <= n; i++) f.box(0, L, y[i] - 0.2, y[i], 0, 0.1, "ftb");
      for (let c = 0; c <= count; c += 2) { const l = Math.min(L - 0.2, Math.max(0.2, c * cell)); f.box(l - 0.2, l + 0.2, y[1], y[n], 0, 0.22, "flr"); }
      // a stack of balconies on the long sides
      if (L > 14 && w.use !== "party" && p.rand < 0.75) for (const m of [L * 0.22, L * 0.78]) {
        const c = (Math.floor(m / cell) + 0.5) * cell;
        for (let i = 1; i < n; i++) { f.m.style(MAT.concrete, [214, 211, 204]); f.box(c - cell * 0.9, c + cell * 0.9, y[i] - 0.18, y[i], 0, 1.35, "ftblr"); railing(k, f, c - cell * 0.9, c + cell * 0.9, 1.35, y[i], { kind: look.rail as Iron, rgb: look.iron, h: 1.05 }); }
      }
      break;
    }
    case STYLE.condo: case STYLE.modernLow: {
      // vertical panels between groups of windows, one tone against the brick
      f.set(stone);
      for (let c = 1; c < count; c += 2) { const l = c * cell; if (free(l)) f.box(l - 0.18, l + 0.18, y[0], y[n] - 0.1, 0, 0.05, "flr"); }
      if (n > 2) { const T = y[n - 1]; f.box(0, L, T - 0.12, T + 0.08, 0, 0.09, "ftb"); }
      break;
    }
    case STYLE.walkup: {
      f.set(look.stone); for (let i = 1; i < n; i++) if (p.rand < 0.4) f.box(0, L, y[i] - 0.12, y[i] + 0.05, 0, 0.03, "ftb");
      break;
    }
    case STYLE.oldMontreal: {
      const late = p.roof === "flat", quoin = look.stone;
      if (!front && w.use === "side") return;
      f.set(quoin);
      if (front && late) for (let i = 1; i < n; i++) f.box(0, L, y[i] - 0.13, y[i] + 0.06, 0, 0.07, "ftb");
      f = f.fine.set(quoin);
      if (L > 3 && front) for (let i = 0, q = y[0]; q + 0.38 < Math.min(y[n], 24); q += 0.4, i++) { const e = i % 2 ? 0.42 : 0.62; f.box(0, e, q, q + 0.37, 0, 0.025, "fr").box(L - e, L, q, q + 0.37, 0, 0.025, "fl"); }
      const shut = front && p.rand < 0.34 && !late, col = p.look.door;
      for (let i = 0; i < Math.min(n, 5); i++) for (let c = 0; c < count; c++) {
        const m = cell * (c + 0.5), ww = Math.min(0.98, cell * 0.76), H = y[i + 1] - y[i], y0 = y[i] + Math.min(0.7, H * 0.28), y1 = Math.min(y[i + 1] - 0.4, y0 + 1.75 * (H > 3.9 ? H / 3.9 : 1));
        if (i === 0 && ((c === Math.floor(count / 2) && !w.shops.length) || !free(m))) continue;
        if (y0 < Math.max(w.g0, w.g1) + 0.12) continue;
        f.set(quoin);
        // dressed jambs and lintel on the rough wall
        f.box(m - ww / 2 - 0.17, m - ww / 2, y0 - 0.05, y1 + 0.24, 0, 0.03, k.detail === 2 ? "fl" : "f").box(m + ww / 2, m + ww / 2 + 0.17, y0 - 0.05, y1 + 0.24, 0, 0.03, k.detail === 2 ? "fr" : "f").rect(m - ww / 2, m + ww / 2, y1, y1 + 0.24, 0.03);
        if (shut && k.detail === 2) for (const q of [-1, 1]) { const a = m + (q < 0 ? -ww - 0.19 : ww / 2 + 0.17); f.m.style(MAT.woodPaint, col); f.box(a, a + ww / 2 + 0.02, y0, y1, 0.03, 0.075, "ftlr"); f.m.style(MAT.woodPaint, [col[0] * 0.7, col[1] * 0.7, col[2] * 0.7]); f.rect(a + 0.07, a + ww / 2 - 0.05, y0 + 0.1, (y0 + y1) / 2 - 0.05, 0.078).rect(a + 0.07, a + ww / 2 - 0.05, (y0 + y1) / 2 + 0.05, y1 - 0.1, 0.078); }
      }
      break;
    }
  }
}

function topOff(s: Site, f: Face, w: Wall, main: boolean): void {
  const { p, k } = s, { look } = p, st = p.g.s, L = w.L, top = p.roof === "gable" ? p.eave : p.h, front = w.use === "front";
  if (w.use === "party") return;
  if (st === STYLE.office && front) cornice(k, f, "stone", 0, L, top, { rgb: look.cornice, sty: look.cornice[0] < 150 ? { mat: MAT.copper, rgb: [235, 240, 235] } : look.stone, h: 1.1, out: 0.7 });
  else if (st === STYLE.civic && front && p.g.y && p.g.y < 1945) {
    cornice(k, f, "stone", 0, L, top - 0.15, { h: 0.8, out: 0.45 });
    if (main && L > 14) { // a pediment over the entrance bay
      const c = L / 2, W = Math.min(5, L * 0.16), H = W * 0.36;
      f.set(look.front).tri3([c - W, top, 0.1], [c + W, top, 0.1], [c, top + H, 0.1]).tri3([c + W, top, -0.4], [c - W, top, -0.4], [c, top + H, -0.4]);
      f.set(look.stone).quad([c - W - 0.2, top, 0.3], [c, top + H + 0.12, 0.3], [c, top + H + 0.12, -0.45], [c - W - 0.2, top, -0.45]).quad([c, top + H + 0.12, 0.3], [c + W + 0.2, top, 0.3], [c + W + 0.2, top, -0.45], [c, top + H + 0.12, -0.45]);
    }
  } else if (st === STYLE.oldMontreal && front) cornice(k, f, "stone", 0, L, top, p.roof === "gable" ? { h: 0.4, out: 0.28 } : { h: 0.95, out: 0.6 });
  else if (st !== STYLE.industrial && st !== STYLE.oldMontreal) { f.m.style(MAT.metalPaint, st === STYLE.condo || st === STYLE.modernLow ? look.trim : [168, 170, 168], { rand: f.rand }); f.box(0, L, top - 0.16, top + 0.02, 0, 0.05, "fb"); }
}

/** height up to which a wall stands inside other parts of its tower, everywhere along it */
export function buried(w: Wall): number {
  if (!w.cover) return 0;
  let h = 1e9;
  for (let i = 0; i < 7 && h > 0; i++) h = Math.min(h, w.cover((w.L * (i + 0.5)) / 7));
  return h;
}
/** the stretches of a wall where nothing covers height y */
function openRuns(w: Wall, y: number, step = 1.5): Array<[number, number]> {
  if (!w.cover) return [[0, w.L]];
  const out: Array<[number, number]> = [], n = Math.max(1, Math.round(w.L / step));
  for (let i = 0; i < n; i++) {
    const a = (w.L * i) / n, z = (w.L * (i + 1)) / n, q = out[out.length - 1];
    if (w.cover((a + z) / 2) > y) continue;
    if (q && q[1] === a) q[1] = z; else out.push([a, z]);
  }
  return out;
}

/** glass tower: a stone or glass podium, then a curtain wall with its mullions standing proud */
export function glassWall(s: Site, f: Face, w: Wall, main: boolean): void {
  const { p, k, b } = s, { look } = p, y = levels(p), n = p.n, L = w.L, g = (l: number) => w.g0 + ((w.g1 - w.g0) * l) / L;
  const extra = glassOf(p), frame = extra & 3;
  foundation(k, f, look.base, w.g0, w.g1, y[0]);
  if (w.use === "party") { if (n > 1 && L > 2) { f.set(look.back).rect(0, L, y[0], y[1]); curtain(f, look.front, 0, L, y[1], y[n], 1, n - 1, 1.5, extra); f.set(look.front).rect(0, L, y[n], p.h); } else f.set(look.back).rect(0, L, y[0], p.h, 0, 0.8, 1); return; }
  const top = p.h;
  /* mullions, bands and copings stop where another part of the tower begins */
  const trims = () => {
    f.m.style(MAT.metalPaint, look.trim, { rand: f.rand });
    for (const [a, z] of openRuns(w, y[1] + 0.1)) f.box(a, z, y[1] - 0.25, y[1] + 0.1, 0, 0.18, "ftb");
    const mod = Math.max(1, Math.round(L / 1.5)), step = frame === 3 ? 4 : L > 60 ? 2 : 1;
    if (frame !== 1) for (let i = 0; i <= mod; i += step) {
      const l = (L * i) / mod, from = Math.max(y[1] + 0.1, w.cover ? w.cover(l) + 0.1 : 0);
      if (from < top - 0.5) f.box(Math.max(0, l - 0.035), Math.min(L, l + 0.035), from, top, 0, frame === 2 ? 0.3 : 0.12, "flr");
    }
    else for (let i = 2; i <= n; i++) for (const [a, z] of openRuns(w, y[i] + 0.35)) f.box(a, z, y[i] - 0.5, y[i] + 0.35, 0, 0.09, "ftb");
    for (const [a, z] of openRuns(w, top)) f.box(a, z, top - 0.35, top + 0.03, 0, 0.14, "ftb");
  };
  if (buried(w) > y[1]) { if (n > 1) curtain(f, look.front, 0, L, y[1], y[n], 1, n - 1, 1.5, extra); f.set(look.front).rect(0, L, y[n], p.h); trims(); return; }
  // ground floor: tall glass between stone piers
  const shops = w.shops.map((q) => ({ q, a: Math.max(0.15, q.at), z: Math.min(L - 0.15, q.at + q.w) })).filter((v) => v.z - v.a > 1.8), rows: Row[] = [{ y0: y[0], y1: y[1], o: [], a0: 0.8 }], late: Array<() => void> = [];
  for (const v of shops) { rows[0].o.push({ t: "none", l0: v.a, l1: v.z, y0: y[0] - 0.001, y1: y[1] - 0.2 }); late.push(() => shopfront(b, k, f, v.q, v.a, v.z, y[1] - 0.2, g, w.setback)); }
  if (w.use === "front" || L > 6) for (const u of bays(0.2, L - 0.2, 4.6, 3.9, 0.86)) if (!shops.some((v) => u.l1 > v.a - 0.1 && u.l0 < v.z + 0.1) && y[0] + 0.1 > Math.max(g(u.l0), g(u.l1))) rows[0].o.push({ t: "win", l0: u.l0, l1: u.l1, y0: y[0] + 0.12, y1: y[1] - 0.5, sash: SASH.triple, recess: 0.35, home: p.home, room: 1, trim: look.trim });
  k.detail = 1;
  wall(k, f, look.stone, 0, L, rows);
  late.forEach((q) => q());
  const yn = y[n];
  if (n > 1) curtain(f, look.front, 0, L, y[1], yn, 1, n - 1, 1.5, extra);
  f.set(look.front).rect(0, L, yn, top);
  trims();
  if (main && !shops.length && L > 8) { const c = L / 2; f.m.style(MAT.metalPaint, look.trim); f.box(c - 3, c + 3, y[1] - 0.9, y[1] - 0.6, 0, Math.min(2.4, Math.max(0.5, w.setback - 0.3)), "ftblr"); }
  k.detail = 2;
}
/** curtain-wall variant of a tower, the same at both levels of detail */
export const glassOf = (p: Plan): number => Math.floor(p.rand * 3.99) | (Math.floor(hash4(p.g.i) * 3.99) << 2) | ((p.g.y > 2000 && hash4(p.g.i + 1) < 0.55 ? 1 : 0) << 4);
const hash4 = (n: number) => { let a = Math.imul(n ^ 0x5bd1e995, 0x2545f491); a ^= a >>> 15; a = Math.imul(a, 0x7a5d39e9); return ((a ^ (a >>> 14)) >>> 0) / 4294967296; };

/** garages and sheds on the alley */
export function shedWall(s: Site, f: Face, w: Wall): void {
  const { p, k } = s, { look, rnd } = p, L = w.L, top = p.roof === "gable" ? p.eave : p.h, g = Math.max(w.g0, w.g1), open = w.use === "alley" || w.use === "front";
  const rows: Row[] = [{ y0: g, y1: top, o: [], a0: 0.7 }];
  f.set(look.base).strip(0, L, w.g0 - 0.3, w.g1 - 0.3, g, g, 0, 0.6);
  // the alley lies at road level, 15 cm under the yards
  if (open && L > 2.7 && top - g > 2.1) {
    const n = Math.max(1, Math.floor(L / 3.4)), H = Math.min(2.25, top - g - 0.25), c = pick<RGB>([[232, 230, 224], [120, 92, 66], [96, 108, 104], [150, 60, 50], [70, 92, 116]], rnd());
    for (const u of bays(0.2, L - 0.2, (L - 0.4) / n, 2.6, 0.88)) rows[0].o.push({ t: "garage", l0: u.l0, l1: u.l1, y0: g, y1: g + H, door: c, recess: 0.1 });
  } else if (w.use !== "party" && L > 2 && top - g > 2) { const c = L * 0.5; rows[0].o.push(rnd() < 0.5 ? { t: "door", l0: c - 0.42, l1: c + 0.42, y0: g, y1: g + Math.min(2, top - g - 0.15), transom: 0, room: 3 } : { t: "win", l0: c - 0.4, l1: c + 0.4, y0: g + 1.1, y1: Math.min(top - 0.2, g + 1.75), sash: SASH.slider, recess: 0.08 }); }
  k.detail = 1;
  wall(k, f, look.front, 0, L, rows);
  f.m.style(MAT.metalPaint, look.trim); f.box(0, L, top - 0.16, top + 0.02, 0, 0.06, "fb");
  k.detail = 2;
}
