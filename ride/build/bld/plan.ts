/** Reads one building of a tile: its walls, base, storeys and looks. Both levels of detail start here. */
import { RIDE_TILE } from "@/lib/ride/geo";
import { STYLE, SURF, TRADES, type Flat, type RideBuilding, type RideTile, type Trade } from "@/lib/ride/format";
import type { BuildCtx } from "../../core/build";
import { MAT, type Mat, type RGB } from "../../core/mesh";
import type { Sty } from "./face";
import { storeysFor } from "./layout";
import type { Kin } from "./complex";

export type WallUse = "front" | "alley" | "rear" | "side" | "party";
export interface Shop { at: number; w: number; trade: number; index: number }
/** One straight run of a ring; collinear edges are merged. Points are tile-local, z = −north. */
export interface Wall {
  x0: number; z0: number; ax: number; az: number; L: number; use: WallUse;
  /** clear depth to the sidewalk (fronts), metres */
  setback: number; civic: number; shops: Shop[];
  /** ground at both ends, metres above the building's base */
  g0: number; g1: number;
  /** height above the base up to which another part of the same tower stands in front, at l along the wall */
  cover?: (l: number) => number;
}
export interface Look {
  /** front, and the cheaper wall used on the sides and back */
  front: Sty; back: Sty; stone: Sty; base: Sty;
  /** painted wood: window frames, doors, cornice; and the ironwork */
  trim: RGB; door: RGB; cornice: RGB; iron: RGB; rail: number;
  /** the moving part of the windows, often lighter than the casing */
  sash?: RGB;
  /** paint or slate on a mansard */
  slate?: RGB;
}
export interface Plan {
  g: RideBuilding; walls: Wall[]; base: number; h: number;
  n: number; fh: number; plinth: number; parapet: number;
  rnd: () => number; rand: number; home: number; look: Look; shops: boolean;
  /** top of the walls: below h when the roof is pitched or a mansard takes the last storey */
  roof: "flat" | "gable" | "mansard" | "false"; eave: number;
  /** direction of the ridge, x and z */
  rx: number; rz: number;
  /** centre, tile-local */
  cx: number; cz: number; area: number;
}

const hash = (x: number, y: number, k: number) => {
  let a = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(k, 974634777)) | 0;
  a = Math.imul(a ^ (a >>> 13), 1274126177);
  return ((a ^ (a >>> 16)) >>> 0) / 4294967296;
};
export const pick = <T>(a: readonly T[], r: number): T => a[Math.min(a.length - 1, Math.floor(r * a.length))];

/* ---------- colours ---------- */

// the sun and the picture's contrast push brick towards orange: tints pull it back to the dusty reds of the Plateau
const RED: RGB[] = [[226, 236, 242], [208, 220, 228], [238, 240, 236], [190, 206, 216], [222, 218, 220]];
const BROWN: RGB[] = [[240, 246, 248], [222, 226, 228], [248, 244, 236], [206, 212, 216]];
const BUFF: RGB[] = [[236, 242, 250], [222, 228, 236], [242, 240, 232], [212, 220, 230]];
const PAINTED: RGB[] = [[224, 218, 206], [196, 190, 180], [136, 76, 66], [120, 132, 128], [206, 176, 120], [92, 108, 124], [232, 230, 224]];
/** window and cornice paint on the Plateau: mostly white and cream, then the brave ones */
const TRIM: RGB[] = [
  [238, 236, 230], [238, 236, 230], [230, 224, 208], [236, 234, 228], [44, 46, 48], [40, 42, 44], [44, 66, 56], [104, 44, 44], [52, 66, 90], [66, 56, 50], [74, 104, 102],
];
const DOOR: RGB[] = [
  [150, 34, 32], [30, 78, 60], [28, 60, 110], [214, 158, 40], [36, 118, 122], [96, 44, 88], [206, 92, 36], [40, 42, 46], [122, 70, 38], [236, 232, 222], [86, 124, 74], [70, 108, 148], [164, 48, 70],
];
const IRON_C: RGB[] = [[26, 27, 29], [26, 27, 29], [30, 31, 32], [34, 48, 42], [205, 204, 198], [66, 68, 72], [84, 34, 32]];
const S = (mat: Mat, rgb: RGB): Sty => ({ mat, rgb });
const brick = (k: number, r: number): Sty => (k === 0 ? S(MAT.brickRed, pick(RED, r)) : k === 1 ? S(MAT.brickBrown, pick(BROWN, r)) : k === 2 ? S(MAT.brickBuff, pick(BUFF, r)) : S(MAT.brickPainted, pick(PAINTED, r)));

function lookOf(g: RideBuilding, wx: number, wy: number, rnd: () => number): Look {
  // the row's taste: a 48 m cell shares its brick and stone, two houses in three follow it
  const cx = Math.floor(wx / 48), cy = Math.floor(wy / 48), row = (k: number) => hash(cx, cy, k), follow = rnd() < 0.62;
  const a = follow ? row(1) : rnd(), t = follow ? row(2) * 0.8 + rnd() * 0.2 : rnd();
  const trim = pick(TRIM, follow ? row(3) * 0.7 + rnd() * 0.3 : rnd());
  const look: Look = {
    front: brick(a < 0.44 ? 0 : a < 0.72 ? 1 : a < 0.93 ? 2 : 3, t),
    back: brick(rnd() < 0.34 ? 0 : 1, rnd()),
    stone: S(MAT.limestone, [226, 222, 214]), base: S(MAT.concrete, [205, 202, 196]),
    trim, door: pick(DOOR, rnd()), cornice: rnd() < 0.7 ? trim : pick(TRIM, rnd()),
    iron: pick(IRON_C, follow ? row(4) * 0.75 : rnd()), rail: rnd() < 0.55 ? 1 : 2,
  };
  // dark casings mostly hold cream sashes: all-dark windows read as holes from across the street
  if (Math.max(...trim) < 130 && hash(g.i | 0, 3, 5) < 0.62) look.sash = [226, 220, 204];
  switch (g.s) {
    case STYLE.greystone:
      look.front = S(MAT.greystone, pick<RGB>([[255, 255, 255], [236, 234, 230], [222, 222, 220], [255, 250, 240]], t));
      look.stone = S(MAT.greystone, [255, 252, 246]); look.base = S(MAT.greystone, [205, 203, 198]);
      break;
    case STYLE.oldMontreal: {
      const s = pick<RGB>([[236, 232, 222], [220, 216, 206], [248, 242, 230], [208, 206, 200]], rnd());
      // farmhouse rubble for the oldest, coursed greystone and smooth ashlar for the 19th-century stores
      const tallOnes = g.h > 1350, r = rnd(), wall = tallOnes ? (r < 0.6 ? MAT.greystone : MAT.limestone) : r < 0.45 ? MAT.rock : MAT.greystone;
      look.front = S(wall, wall === MAT.rock ? [255, 253, 246] : wall === MAT.limestone ? pick<RGB>([[226, 226, 222], [208, 210, 210]], rnd()) : s); look.back = S(rnd() < 0.6 ? MAT.greystone : MAT.brickRed, rnd() < 0.5 ? [228, 226, 220] : [212, 216, 216]);
      look.stone = S(MAT.limestone, [236, 232, 224]); look.base = S(MAT.rock, [198, 194, 186]);
      look.trim = pick<RGB>([[236, 232, 222], [44, 58, 50], [52, 40, 36], [40, 52, 70], [120, 36, 34], [220, 210, 184]], rnd());
      break;
    }
    case STYLE.walkup:
      look.front = look.back = brick(rnd() < 0.62 ? 2 : rnd() < 0.5 ? 1 : 0, rnd());
      look.trim = pick<RGB>([[228, 228, 226], [70, 60, 52], [176, 178, 180]], rnd()); look.cornice = look.trim;
      look.stone = S(MAT.concrete, [225, 222, 215]); look.rail = rnd() < 0.7 ? 1 : 5;
      break;
    case STYLE.modernLow: case STYLE.condo: {
      const r = rnd();
      look.front = r < 0.3 ? brick(2, rnd()) : r < 0.55 ? brick(0, rnd()) : r < 0.78 ? S(MAT.brickBrown, [150, 148, 150]) : S(MAT.panel, pick<RGB>([[214, 214, 210], [62, 64, 68], [172, 168, 160]], rnd()));
      look.back = S(MAT.panel, pick<RGB>([[196, 194, 188], [92, 94, 98], [150, 146, 138]], rnd()));
      look.stone = S(MAT.panel, pick<RGB>([[58, 60, 64], [206, 204, 198], [128, 92, 62], [70, 76, 84]], rnd()));
      look.trim = look.cornice = rnd() < 0.8 ? [38, 40, 43] : [222, 222, 220]; look.iron = [44, 46, 49]; look.rail = rnd() < 0.55 ? 9 : 1;
      break;
    }
    case STYLE.towerConcrete:
      look.front = look.back = pick([S(MAT.concrete, [235, 230, 220]), S(MAT.concrete, [208, 200, 188]), S(MAT.brickBuff, [245, 236, 222]), S(MAT.brickBrown, [226, 214, 205]), S(MAT.concrete, [222, 222, 222])], rnd());
      look.stone = S(MAT.concrete, [225, 222, 216]); look.trim = [120, 116, 110]; look.iron = [52, 54, 58]; look.rail = rnd() < 0.5 ? 1 : 5;
      break;
    case STYLE.towerGlass:
      look.front = look.back = S(MAT.panel, pick<RGB>([[92, 98, 104], [58, 62, 68], [150, 154, 156], [70, 78, 84], [120, 108, 96]], rnd()));
      look.stone = S(MAT.granite, [210, 208, 206]); look.trim = [70, 74, 78];
      break;
    case STYLE.office:
      look.front = rnd() < 0.7 ? S(MAT.limestone, pick<RGB>([[244, 240, 230], [226, 220, 208], [250, 244, 232]], rnd())) : brick(rnd() < 0.5 ? 2 : 0, rnd());
      look.back = brick(rnd() < 0.5 ? 2 : 1, rnd()); look.stone = S(MAT.limestone, [240, 236, 226]); look.base = S(MAT.granite, [205, 203, 200]);
      look.trim = pick<RGB>([[60, 62, 60], [48, 60, 54], [92, 72, 52]], rnd()); look.cornice = pick<RGB>([[232, 226, 212], [112, 150, 132], [206, 200, 188]], rnd());
      break;
    case STYLE.industrial:
      look.front = look.back = rnd() < 0.8 ? S(MAT.brickRed, pick(RED, rnd())) : brick(pick([1, 2, 3], rnd()), rnd());
      look.trim = pick<RGB>([[52, 72, 62], [58, 60, 62], [122, 128, 126], [40, 46, 50]], rnd());
      break;
    case STYLE.warehouse:
      look.front = look.back = pick([S(MAT.metalSheet, [226, 226, 222]), S(MAT.concrete, [232, 228, 220]), S(MAT.brickBuff, [235, 228, 215]), S(MAT.brickRed, [235, 225, 220])], rnd());
      look.trim = [76, 80, 84];
      break;
    case STYLE.civic: {
      const old = g.y > 0 && g.y < 1945;
      look.front = old ? (rnd() < 0.5 ? S(MAT.limestone, [238, 234, 224]) : brick(rnd() < 0.6 ? 0 : 2, rnd())) : brick(rnd() < 0.7 ? 2 : 0, rnd());
      look.back = old ? brick(2, rnd()) : look.front; look.stone = S(MAT.limestone, [242, 238, 228]);
      look.trim = old ? pick<RGB>([[232, 230, 222], [58, 78, 66]], rnd()) : [92, 96, 100]; look.cornice = [232, 228, 216];
      break;
    }
    case STYLE.church:
      look.front = look.back = rnd() < 0.72 ? S(MAT.greystone, [240, 238, 232]) : S(MAT.brickRed, [240, 226, 218]);
      look.stone = S(MAT.limestone, [240, 236, 228]); look.base = S(MAT.greystone, [205, 203, 198]); look.trim = [72, 60, 48]; look.door = pick<RGB>([[122, 40, 34], [70, 46, 32], [38, 62, 50]], rnd());
      break;
    case STYLE.shed:
      look.front = look.back = pick([S(MAT.metalSheet, [200, 200, 196]), S(MAT.wood, [205, 196, 186]), S(MAT.woodPaint, [146, 150, 148]), brick(0, rnd()), S(MAT.woodPaint, [96, 112, 100]), S(MAT.stucco, [206, 200, 188])], rnd());
      break;
  }
  return look;
}

/* ---------- what stands where ---------- */

/** One-metre grid of which building covers a spot: keeps stairs, galleries and windows out of the neighbours. */
export class Occupancy {
  static readonly M = 30; static readonly N = RIDE_TILE + 60;
  readonly id = new Int16Array(Occupancy.N * Occupancy.N);
  constructor(bld: RideBuilding[]) {
    const { M, N } = Occupancy, xs: number[] = [];
    bld.forEach((g, k) => {
      if (g.m) return;
      const r = g.r[0];
      let lo = 1e9, hi = -1e9;
      for (let i = 1; i < r.length; i += 2) { if (r[i] < lo) lo = r[i]; if (r[i] > hi) hi = r[i]; }
      for (let j = Math.max(0, Math.ceil(lo / 100 + M - 0.5)); j < N && j + 0.5 - M <= hi / 100; j++) {
        const y = (j + 0.5 - M) * 100;
        xs.length = 0;
        for (const q of g.r)
          for (let a = q.length - 2, b = 0; b < q.length; a = b, b += 2)
            if (q[a + 1] > y !== q[b + 1] > y) xs.push(q[a] + ((y - q[a + 1]) / (q[b + 1] - q[a + 1])) * (q[b] - q[a]));
        xs.sort((p, q) => p - q);
        for (let s = 0; s + 1 < xs.length; s += 2)
          for (let i = Math.max(0, Math.ceil(xs[s] / 100 + M - 0.5)); i < N && i + 0.5 - M <= xs[s + 1] / 100; i++) this.id[j * N + i] = k + 1;
      }
    });
  }
  /** index + 1 of the building at tile-local x, z; 0 when free */
  at(x: number, z: number): number {
    const i = Math.floor(x + Occupancy.M), j = Math.floor(-z + Occupancy.M);
    return i >= 0 && j >= 0 && i < Occupancy.N && j < Occupancy.N ? this.id[j * Occupancy.N + i] : 0;
  }
}
/** how far one can build out from a wall (0…max m) before a neighbour, a street or a sidewalk; `lane` also stops at alleys */
export function clearDepth(b: BuildCtx, occ: Occupancy, self: number, w: Wall, l0: number, l1: number, max: number): number {
  const nx = -w.az, nz = w.ax;
  for (let d = 0.6; d <= max + 1e-6; d += 0.4)
    for (let k = 0; k <= 4; k++) {
      const l = l0 + ((l1 - l0) * k) / 4, x = w.x0 + w.ax * l + nx * d, z = w.z0 + w.az * l + nz * d, o = occ.at(x, z);
      if (o && o !== self) return Math.max(0, d - 0.6);
      const s = b.surfAt(x, -z);
      if (s === SURF.road || s === SURF.sidewalk || s === SURF.bikeway || s === SURF.alley || s === SURF.greenAlley || s === SURF.plaza) return Math.max(0, d - 0.55);
    }
  return max;
}

const ringWalls = (b: BuildCtx, g: RideBuilding, r: Flat, outer: boolean): Wall[] => {
  const n = r.length / 2, use: WallUse[] = [], front = new Map<number, [number, number]>();
  const p = new Set(outer ? g.p : []), a = new Set(outer ? g.a : []);
  if (outer) for (const [k, s, c] of g.f) front.set(k, [s / 100, c]);
  // a yard wall that looks away from every street is a back
  const dir = (k: number): [number, number] => { const q = ((k + 1) % n) * 2, dx = r[q] - r[k * 2], dy = r[q + 1] - r[k * 2 + 1], L = Math.hypot(dx, dy) || 1; return [dx / L, dy / L]; };
  const fd = [...front.keys()].map(dir);
  for (let k = 0; k < n; k++) {
    const [dx, dy] = dir(k);
    use.push(p.has(k) ? "party" : front.has(k) ? "front" : a.has(k) ? "alley" : outer && fd.some(([x, y]) => x * dx + y * dy < -0.8) ? "rear" : "side");
  }
  const shops = new Map<number, Shop[]>();
  if (outer) g.sh?.forEach(([e, at, w, t], index) => { const l = shops.get(e) ?? []; l.push({ at: at / 100, w: w / 100, trade: TRADES.indexOf(t as Trade), index }); shops.set(e, l); });
  const out: Wall[] = [];
  let k0 = 0;
  // start at a real corner so no run wraps around
  const bends = (k: number) => { const [x0, y0] = dir((k + n - 1) % n), [x1, y1] = dir(k); return Math.abs(x0 * y1 - y0 * x1) > 0.03 || x0 * x1 + y0 * y1 < 0 || use[(k + n - 1) % n] !== use[k]; };
  while (k0 < n && !bends(k0)) k0++;
  if (k0 === n) k0 = 0;
  for (let i = 0; i < n; ) {
    const k = (k0 + i) % n, x0 = r[k * 2] / 100, y0 = r[k * 2 + 1] / 100;
    let j = i + 1;
    while (j < n && !bends((k0 + j) % n)) j++;
    const q = ((k0 + j) % n) * 2, x1 = r[q] / 100, y1 = r[q + 1] / 100, L = Math.hypot(x1 - x0, y1 - y0);
    if (L > 0.02) {
      const w: Wall = { x0, z0: -y0, ax: (x1 - x0) / L, az: -(y1 - y0) / L, L, use: use[k], setback: 99, civic: 0, shops: [], g0: b.h(x0, y0), g1: b.h(x1, y1) };
      let at = 0;
      for (let e = i; e < j; e++) {
        const ke = (k0 + e) % n, f = front.get(ke), q2 = ((ke + 1) % n) * 2;
        if (f) { w.setback = Math.min(w.setback, f[0]); w.civic ||= f[1]; }
        for (const s of shops.get(ke) ?? []) w.shops.push({ ...s, at: s.at + at });
        at += Math.hypot(r[q2] - r[ke * 2], r[q2 + 1] - r[ke * 2 + 1]) / 100;
      }
      w.shops.sort((s, t) => s.at - t.at);
      out.push(w);
    }
    i = j;
  }
  return out;
};

export function planOf(b: BuildCtx, tile: RideTile, g: RideBuilding, kin: Kin | null = null): Plan | null {
  const { h: high, l: count } = g, floor = (g.m ?? 0) / 100;
  if (kin && kin.lead !== g) g = { ...g, i: kin.lead.i, s: kin.lead.s, y: kin.lead.y };
  const r = g.r[0];
  if (!r || r.length < 6) return null;
  const walls = g.r.flatMap((q, i) => ringWalls(b, g, q, i === 0));
  if (walls.length < 3) return null;
  let cx = 0, cy = 0, area = 0;
  for (let i = r.length - 2, j = 0; j < r.length; i = j, j += 2) {
    const c = (r[i] * r[j + 1] - r[j] * r[i + 1]) / 1e4;
    area += c; cx += ((r[i] + r[j]) * c) / 100; cy += ((r[i + 1] + r[j + 1]) * c) / 100;
  }
  cx /= 3 * area || 1; cy /= 3 * area || 1; area /= 2;
  if (area < 2) return null;
  // `h` is the top above the ground, also for parts that start higher up
  const rnd = b.rng(g.i), h = Math.max(1, high / 100 - floor, floor ? 0 : 2.4), shops = walls.some((w) => w.shops.length > 0);
  // the ground the house was set out from: the middle of its widest front, on the raised (kerb-high) side
  const fronts = walls.filter((w) => w.use === "front"), main = fronts.reduce<Wall | null>((a, w) => (!a || w.L > a.L ? w : a), null);
  const ground = main ? (main.g0 + main.g1) / 2 : walls.reduce((s, w) => s + (w.g0 + w.g1) / 2, 0) / walls.length;
  const base = ground + 0.15 + (g.m ?? 0) / 100;
  for (const w of walls) { w.g0 += 0.15 - base + floor; w.g1 += 0.15 - base + floor; if (kin) w.cover = (l) => kin.cover(w.x0 + w.ax * l - w.az * 0.4, w.z0 + w.az * l + w.ax * 0.4) - floor; }
  const room = fronts.reduce((m, w) => Math.min(m, w.setback), 9), s = g.s;
  let plinth = 0.15;
  if (!shops && fronts.length) {
    if (s === STYLE.plex || s === STYLE.brickRow) plinth = room < 0.7 ? 0.17 : 0.55 + rnd() * 0.35;
    else if (s === STYLE.greystone) plinth = room < 0.9 ? 0.18 : room < 2.4 ? 0.75 : 1.05 + rnd() * 0.3;
    else if (s === STYLE.walkup || s === STYLE.civic) plinth = room < 1 ? 0.2 : 0.85;
    else if (s === STYLE.oldMontreal) plinth = 0.3;
    else if (s === STYLE.industrial || s === STYLE.office) plinth = room < 0.6 ? 0.2 : 0.7;
  }
  /* the roof decides how high the walls go */
  const [rx, rz, wide] = ridgeOf(walls, main, s === STYLE.church), long = area / (wide || 1);
  let roof: Plan["roof"] = "flat", eave = h;
  const dice = hash(g.i | 0, 7, 11);
  if (s === STYLE.church) { roof = "gable"; eave = Math.max(4, Math.min(h * 0.62, h - Math.min(wide * 0.55, 11))); }
  else if (s === STYLE.oldMontreal && !g.m && g.r.length === 1 && h < 14.5 && wide < 17 && long > 4 && dice < 0.62) { roof = "gable"; eave = h - Math.min(wide * 0.48, h * 0.42, 5.2); }
  else if (s === STYLE.greystone && !g.m && fronts.length && h > 7.5 && g.l > 1 && dice < 0.4) { roof = "mansard"; eave = h - Math.min(2.9, h * 0.3); }
  else if (s === STYLE.plex && !g.m && fronts.length && h > 6 && dice < 0.17) { roof = "false"; eave = h - 1.15; }
  else if (s === STYLE.shed && area < 60 && h < 5 && dice < 0.35) { roof = "gable"; eave = h - Math.min(1.1, wide * 0.2); }
  const pitched = roof !== "flat";
  const parapet = s === STYLE.church ? 0 : pitched ? (roof === "gable" ? 0.1 : 0.55) : s === STYLE.shed || s === STYLE.warehouse ? 0.25 : s === STYLE.towerGlass || s === STYLE.towerConcrete || s === STYLE.office || s === STYLE.industrial || s === STYLE.civic ? 1.1 : s === STYLE.plex || s === STYLE.greystone || s === STYLE.brickRow ? 0.85 : 0.6;
  const big = s === STYLE.industrial || s === STYLE.warehouse || s === STYLE.civic || s === STYLE.office;
  const levels = roof === "mansard" || (roof === "gable" && g.l > 1 && s !== STYLE.shed) ? g.l - 1 : floor ? Math.max(1, Math.round((count * h) / (h + floor))) : count;
  const { n, fh } = s === STYLE.church ? { n: 1, fh: eave - plinth } : storeysFor(eave, levels, plinth, parapet, 2.45, big || shops ? 6 : 4.6, big ? 4 : 3.2);
  return {
    g, walls, base, h, n, fh, plinth, parapet, rnd, rand: rnd(), home: Math.floor(rnd() * 64), shops, cx, cz: -cy, area, roof, eave, rx, rz,
    look: lookOf(g, tile.u * RIDE_TILE + cx, tile.w * RIDE_TILE + cy, rnd),
  };
}
/** ridge direction (along the street, or a church's long way) and the width across it */
function ridgeOf(walls: Wall[], main: Wall | null, long: boolean): [number, number, number] {
  const across = (ax: number, az: number) => { let lo = 1e9, hi = -1e9; for (const w of walls) { const t = w.x0 * -az + w.z0 * ax; lo = Math.min(lo, t); hi = Math.max(hi, t); } return hi - lo; };
  if (!long) { const w = main ?? walls.reduce((a, b) => (b.L > a.L ? b : a)); return [w.ax, w.az, across(w.ax, w.az)]; }
  let best: [number, number, number] = [1, 0, 1e9];
  for (const w of walls) if (w.L > 3) { const t = across(w.ax, w.az); if (t < best[2] - 0.5) best = [w.ax, w.az, t]; }
  return best;
}
