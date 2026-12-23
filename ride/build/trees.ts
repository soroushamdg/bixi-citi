/**
 * Where trees and everything around them stand. Emits instance lists for ride/modules/trees.ts and critters.ts:
 *
 *   tree  scale = trunk diameter (cm), variant = TREE kind, extra = 0 recorded | 1 forest on the mountain | 2 back yard (atmosphere);
 *         its fraction: how much narrower than grown free
 *   mini  scale, variant = MINI plant, extra = 0 plain | 1 flowering
 *   leaf  scale = size (m), variant = TREE kind (+ 32 for a drift of many), extra = seed of the tree it fell from
 *   crit  variant = CRIT kind, extra = how many
 *
 * and the tree pits as plain geometry.
 */
import { SURF, TREE, PROP, STYLE, type TreeKind } from "@/lib/ride/format";
import { RIDE_TILE } from "@/lib/ride/geo";
import { KERB, type BuildCtx, type Builder } from "../core/build";
import { MAT, type RGB } from "../core/mesh";
import { MINI } from "../trees/mesh";
import { SPECIES, radiusOf } from "../trees/species";
import { CRIT } from "../trees/kinds";
import { plans } from "./ground";

const T = RIDE_TILE, UP = new Set<number>([SURF.none, SURF.sidewalk, SURF.island, SURF.plaza, SURF.grass, SURF.path, SURF.wood, SURF.sand, SURF.pitch]);
/** what grows wild on Mount Royal, by cumulative share */
const WILD: Array<[number, TreeKind]> = [[0.42, TREE.maple], [0.66, TREE.oak], [0.75, TREE.ash], [0.84, TREE.linden], [0.92, TREE.birch], [0.96, TREE.elm], [1, TREE.spruce]];
const YARD: Array<[number, TreeKind]> = [[0.24, TREE.maple], [0.4, TREE.crabapple], [0.56, TREE.lilac], [0.7, TREE.other], [0.8, TREE.elm], [0.88, TREE.spruce], [1, TREE.ash]];
const draw = (l: Array<[number, TreeKind]>, u: number) => l.find(([p]) => u <= p)![1];
/** the lookout and the path behind it, where the park keeps the view of downtown open: x east, y north, eye level */
const VIEWS = [[-148, -1261, 190], [-182, -1190, 200]] as const;
/** true when a tree with its top at `top` would stand in front of the skyline: east to south of a lookout, above a line 7° down */
const blocks = (x: number, y: number, top: number) => VIEWS.some(([vx, vy, eye]) => { const d = Math.hypot(x - vx, y - vy), a = Math.atan2(x - vx, y - vy); return d < 260 && a > 0.95 && a < 3.25 && top > eye - d * 0.12; });
const tall = (k: number, dbh: number) => SPECIES[k].h * Math.min(1.1, Math.max(0.35, (dbh / SPECIES[k].dbh) ** 0.6));
const LANE = new Set<number>([SURF.road, SURF.bikeway]);
const evergreen = (k: number) => k === TREE.spruce || k === TREE.pine;

export const trees: Builder = (b) => {
  const t = b.tile, R = b.rng((t.u * 7349 + t.w * 9151) | 0), P = b.lod === 0 ? plans.get(b) : undefined;
  const lift = (x: number, y: number) => (P ? P.lift(x, y) : UP.has(b.surfAt(x, y)) ? KERB : 0), h = (x: number, y: number) => (P ? P.D.h(x, y) : b.h(x, y));

  /* houses on a one-metre raster: nothing grows through a floor */
  const house = new Uint8Array(T * T);
  for (const q of t.bld) scan(q.r[0], (x, y) => { house[y * T + x] = 1; });
  const built = (x: number, y: number, pad = 0) => {
    for (let j = Math.floor(y - pad); j <= y + pad; j++) for (let i = Math.floor(x - pad); i <= x + pad; i++) if (i >= 0 && j >= 0 && i < T && j < T && house[j * T + i]) return true;
    return false;
  };

  /* ---------- trees ---------- */
  const taken = new Uint8Array(100 * 100), list: Array<[kind: number, x: number, y: number, dbh: number, seed: number, r: number]> = [];
  const plant = (kind: number, x: number, y: number, dbh: number, seed: number, extra: number) => {
    const y0 = h(x, y) + lift(x, y), r = radiusOf(SPECIES[kind], Math.min(dbh, SPECIES[kind].dbh * 1.9));
    // conifers keep their lowest boughs: beside a street the city clips them back to the kerb
    let clip = 0;
    if (evergreen(kind)) for (let a = 0; a < 16; a++) for (let d = 0.4; d < r * (1 - clip); d += 0.4) if (LANE.has(b.surfAt(x + Math.cos(a * 0.3927) * d, y + Math.sin(a * 0.3927) * d))) { clip = Math.min(0.6, 1 - d / r); break; }
    b.inst("tree", x, y0 - 0.03, -y, seed * 6.283, dbh, kind, seed, extra + clip);
    list.push([kind, x, y, dbh, seed, r]);
    taken[Math.min(99, Math.max(0, Math.floor(y / 2))) * 100 + Math.min(99, Math.max(0, Math.floor(x / 2)))] = 1;
    if (kind === TREE.lilac) { if (dbh > 8) b.cir(x, -y, 0.35, y0 + 2); } else b.cir(x, -y, Math.max(0.06, dbh / 200) * 1.05, y0 + 5);
  };
  for (const [k, cx, cy, d] of t.tree) {
    const x = cx / 100, y = cy / 100;
    const dbh = d || Math.round(SPECIES[k].dbh * (0.35 + R() * 0.4)), seed = R();
    // in the wood the data's own trees are inferred too: no inventory counts them
    if (b.surfAt(x, y) === SURF.wood && blocks(x + t.u * T, y + t.w * T, h(x, y) + tall(k, dbh))) continue;
    plant(k, x, y, dbh, seed, 0);
  }
  const free = (x: number, y: number, r: number) => {
    for (let j = Math.floor((y - r) / 2); j <= (y + r) / 2; j++) for (let i = Math.floor((x - r) / 2); i <= (x + r) / 2; i++) if (i >= 0 && j >= 0 && i < 100 && j < 100 && taken[j * 100 + i]) return false;
    return true;
  };
  // the mountain's wood is not in the inventory: fill it
  if (t.surf.some((s) => s.s === SURF.wood)) {
    const S = 6.4, N = Math.floor(T / S);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (i + 0.12 + R() * 0.76) * S, y = (j + 0.12 + R() * 0.76) * S, u = R(), v = R(), w = R();
      if (b.surfAt(x, y) !== SURF.wood || b.surfAt(x + 1.4, y) !== SURF.wood || b.surfAt(x - 1.4, y) !== SURF.wood || b.surfAt(x, y + 1.4) !== SURF.wood || b.surfAt(x, y - 1.4) !== SURF.wood || built(x, y, 2) || !free(x, y, 2)) continue;
      const k = draw(WILD, u), dbh = SPECIES[k].dbh * (0.28 + 0.75 * v * v);
      if (blocks(x + t.u * T, y + t.w * T, h(x, y) + tall(k, dbh))) continue;
      plant(k, x, y, dbh, w, 1);
      if (!b.lod && v < 0.3) { const X = x + 2 + w, Y = y + 1.5; if (b.surfAt(X, Y) === SURF.wood) b.inst("mini", X, h(X, Y) + lift(X, Y), -Y, w * 6, 0.7 + v * 2, MINI.sapling, v * 3.3); }
    }
  }
  // back yards are private, so the city does not count their trees; without them the alleys would look bald
  {
    const S = 15, N = Math.floor(T / S);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (i + R()) * S, y = (j + R()) * S, u = R(), v = R(), w = R();
      if (w > 0.42 || b.surfAt(x, y) !== SURF.none || built(x, y, 2.4) || !built(x, y, 13) || !free(x, y, 5)) continue;
      let ok = true;
      for (let a = 0; a < 8 && ok; a++) { const s = b.surfAt(x + Math.cos(a * 0.785) * 5, y + Math.sin(a * 0.785) * 5); if (s === SURF.road || s === SURF.sidewalk) ok = false; }
      if (!ok || b.surfAt(x + 1, y) === SURF.alley || b.surfAt(x - 1, y) === SURF.alley) continue;
      const k = draw(YARD, u); plant(k, x, y, SPECIES[k].dbh * (0.25 + 0.6 * v), w / 0.42, 2);
    }
  }
  if (b.lod) return;

  pits(b, list, h, lift);

  /* ---------- front gardens and walls ---------- */
  for (const q of t.bld) {
    if (q.lm || q.s === STYLE.shed) continue;
    const r = q.r[0], n = r.length / 2, S = b.rng(q.i ^ 0x51ab), ivy = q.y && q.y < 1945 && S() < 0.16;
    for (const [k, back] of q.f) {
      const i = (k + 1) % n, ax = r[k * 2] / 100, ay = r[k * 2 + 1] / 100, ex = r[i * 2] / 100 - ax, ey = r[i * 2 + 1] / 100 - ay, L = Math.hypot(ex, ey);
      if (L < 3) continue;
      const nx = ey / L, ny = -ex / L, face = Math.atan2(nx, ny);
      const at = (s: number, d: number): [number, number] => [ax + (ex / L) * s + nx * d, ay + (ey / L) * s + ny * d];
      if (ivy) { const s = S() < 0.5 ? 1.2 : L - 1.2, [x, y] = at(s, 0.02); if (x > 0 && y > 0 && x < T && y < T) b.inst("mini", x, h(x, y) + KERB, -y, face + Math.PI, 0.65 + S() * 0.25, MINI.ivy, S()); }
      if (back < 130 || q.sh?.length) continue;
      const kind = S(), d = Math.min(back / 100 - 0.45, 6);
      for (let s = 0.8 + S(); s < L - 0.7; s += 1.1 + S() * 1.5) {
        const [x, y] = at(s, kind < 0.5 ? d : 0.7), u = S(), v = S();
        if (u > 0.55 || x < 0 || y < 0 || x >= T || y >= T || (b.surfAt(x, y) !== SURF.none && b.surfAt(x, y) !== SURF.grass)) continue;
        const bed = v < 0.45;
        b.inst("mini", x, h(x, y) + KERB, -y, bed ? face + 1.5708 * (u < 0.1 ? 0.2 : 0) : u * 60, 0.75 + v * 0.5, bed ? MINI.bed : v < 0.9 ? MINI.shrub : MINI.shrubTall, S(), bed || v > 0.7 ? 1 : 0);
      }
    }
  }

  /* ---------- fallen leaves ---------- */
  if (b.season === "autumn") {
    const C = 10, N = T / C + 2, near: number[][] = Array.from({ length: N * N }, () => []);
    list.forEach(([k, x, y], i) => { if (!evergreen(k)) near[Math.min(N - 1, Math.max(0, Math.floor(x / C) + 1)) + N * Math.min(N - 1, Math.max(0, Math.floor(y / C) + 1))].push(i); });
    let who = 0;
    const fall = (x: number, y: number) => {
      let s = 0, best = 0;
      const ci = Math.floor(x / C) + 1, cj = Math.floor(y / C) + 1;
      for (let j = Math.max(0, cj - 1); j <= Math.min(N - 1, cj + 1); j++) for (let i = Math.max(0, ci - 1); i <= Math.min(N - 1, ci + 1); i++) for (const q of near[i + N * j]) {
        const a = list[q], d = Math.hypot(a[1] - x, a[2] - y) / (a[5] * 1.6 + 2), k = 1 - d;
        if (k > 0) { s += k; if (k * R() > best) { best = k; who = q; } }
      }
      return Math.min(1, s);
    };
    // drifts along the kerbs, on top of the flat strip the ground draws
    if (P) for (const k of P.kerbs) {
      if (k.low === SURF.rail) continue;
      for (let i = 0; i + 3 < k.p.length; i += 2) {
        const x0 = k.p[i], y0 = k.p[i + 1], ex = k.p[i + 2] - x0, ey = k.p[i + 3] - y0, L = Math.hypot(ex, ey);
        if (L < 0.05) continue;
        const dx = ex / L, dy = ey / L;
        for (let s = R() * 0.4; s < L; s += 0.42) {
          const x = x0 + dx * s, y = y0 + dy * s, f = fall(x, y);
          if (R() > f * 1.3) continue;
          const size = 0.4 + R() * 0.45 * (0.5 + f), d = size * 0.24 + R() * 0.1 + (R() < 0.12 ? 0.35 : 0), X = x + dy * d, Y = y - dx * d;
          if (X < 0 || Y < 0 || X >= T || Y >= T) continue;
          b.inst("leaf", X, h(X, Y) + 0.022 + R() * 0.022, -Y, Math.atan2(dx, dy) + (R() - 0.5) * 0.5, size, 32 + list[who][0], R(), list[who][4]);
          // the top of a drift is loose: these are what the wheels throw up
          for (let q = 0; q < 5; q++) {
            const u = X + (R() - 0.5) * size, v = Y + (R() - 0.5) * size;
            if (u >= 0 && v >= 0 && u < T && v < T) b.inst("leaf", u, h(u, v) + 0.05 + R() * 0.02, -v, R() * 6.283, 0.075 + R() * 0.05, list[who][0], R(), list[who][4]);
          }
        }
      }
    }
    let left = 4200;
    for (const [k, x, y, , seed, r] of list) {
      if (evergreen(k)) continue;
      const wood = b.surfAt(x, y) === SURF.wood;
      for (let q = Math.round((wood ? 13 : 18) + (wood ? 0 : r * 8)); q > 0 && left > 0; q--) {
        const a = R() * 6.283, d = (R() + R() * 0.7) * (r * 1.15 + 0.8), X = x + Math.cos(a) * d, Y = y + Math.sin(a) * d, s = b.surfAt(X, Y);
        if (X < 0 || Y < 0 || X >= T || Y >= T || s === SURF.water || built(X, Y) || ((s === SURF.road || s === SURF.bikeway) && R() < 0.45)) continue;
        const heap = (s === SURF.grass || s === SURF.none) && R() < 0.16;
        b.inst("leaf", X, h(X, Y) + lift(X, Y) + (heap ? 0.03 : 0.015), -Y, R() * 6.283, heap ? 0.5 + R() * 0.6 : 0.075 + R() * 0.06, (heap ? 32 : 0) + k, R(), seed);
        left--;
      }
    }
  }

  critters(b, list, h, lift);
};

/** squares of soil, some under an iron grate, some behind a low hoop fence or planted */
function pits(b: BuildCtx, list: Array<[number, number, number, number, number, number]>, h: (x: number, y: number) => number, lift: (x: number, y: number) => number) {
  const P = plans.get(b), w = b.mesh("pits:ns"), IRON: RGB = [132, 116, 102];
  let fence: ReturnType<BuildCtx["mesh"]> | null = null;
  for (const [, x, y, dbh, seed] of list) {
    if (b.surfAt(x, y) !== SURF.sidewalk && b.surfAt(x, y) !== SURF.plaza) continue;
    // square to the nearest kerb
    let ax = 1, ay = 0, d0 = 36;
    if (P) for (const k of P.kerbs) for (let i = 0; i + 3 < k.p.length; i += 2) {
      const x0 = k.p[i], y0 = k.p[i + 1], ex = k.p[i + 2] - x0, ey = k.p[i + 3] - y0, l2 = ex * ex + ey * ey;
      if (l2 < 0.01) continue;
      const s = Math.max(0, Math.min(1, ((x - x0) * ex + (y - y0) * ey) / l2)), d = (x0 + ex * s - x) ** 2 + (y0 + ey * s - y) ** 2;
      if (d < d0) { d0 = d; const l = Math.sqrt(l2); ax = ex / l; ay = ey / l; }
    }
    const gap = Math.sqrt(d0), trunk = dbh / 200, half = Math.max(0.42, trunk + 0.16, Math.min(0.62, gap - 0.14)), long = half + (seed > 0.5 ? 0.42 : 0.08), kind = (seed * 7) % 1;
    const p = (l: number, d: number, up: number): [number, number, number] => { const X = x + ax * l - ay * d, Y = y + ay * l + ax * d; return [X, h(X, Y) + lift(x, y) + up, -Y]; };
    // right at the kerb there is no room for one: it would stick out over the road
    if ([[-long, -half], [long, -half], [long, half], [-long, half]].some(([l, d]) => LANE.has(b.surfAt(x + ax * l - ay * d, y + ay * l + ax * d)))) continue;
    // soil mounds slightly towards the trunk
    w.style(MAT.soil, [150, 126, 104], { ao: 0.85 });
    const c = [p(-long, -half, 0.012), p(long, -half, 0.012), p(long, half, 0.012), p(-long, half, 0.012)], q = trunk + 0.12, m = [p(-q, -q, 0.05), p(q, -q, 0.05), p(q, q, 0.05), p(-q, q, 0.05)];
    for (let k = 0; k < 4; k++) w.quad(c[k], c[(k + 1) % 4], m[(k + 1) % 4], m[k]);
    w.quad(m[0], m[1], m[2], m[3]);
    if (kind < 0.3) {
      // cast-iron grate: rings of bars around the opening
      w.style(MAT.metalPaint, IRON, { ao: 0.9 });
      const hole = Math.max(0.26, trunk + 0.08);
      for (const [l0, l1, s0, s1] of [[-long, long, -half, -half + 0.05], [-long, long, half - 0.05, half], [-long, -long + 0.05, -half, half], [long - 0.05, long, -half, half]]) w.quad(p(l0, s0, 0.02), p(l1, s0, 0.02), p(l1, s1, 0.02), p(l0, s1, 0.02));
      for (let s = -long + 0.1; s < long - 0.05; s += 0.075) {
        const inner = Math.abs(s) < hole ? Math.sqrt(hole * hole - s * s) : 0;
        for (const [d1, d2] of inner ? [[-half, -inner], [inner, half]] : [[-half, half]]) if (d2 > d1) w.quad(p(s, d1, 0.02), p(s + 0.036, d1, 0.02), p(s + 0.036, d2, 0.02), p(s, d2, 0.02));
      }
    } else {
      // steel edging
      w.style(MAT.metalPaint, [96, 90, 84], { ao: 0.9 });
      for (let k = 0; k < 4; k++) { const e = [[-long, -half, long, -half], [long, -half, long, half], [long, half, -long, half], [-long, half, -long, -half]][k]; w.quad(p(e[0], e[1], 0), p(e[2], e[3], 0), p(e[2], e[3], 0.035), p(e[0], e[1], 0.035)); }
      if (kind > 0.8) for (const s of [-0.6, 0.6]) if (long > 0.7) { const at = p(s * long, 0, 0); b.inst("mini", at[0], at[1], at[2], Math.atan2(ax, ay) + 1.5708, 0.62, MINI.bed, seed, 1); }
      if (kind > 0.62 && gap > 0.5) {
        fence ??= b.mesh("pitrail").style(MAT.metalPaint, [38, 38, 40]);
        const run = [[-long, half], [-long, -half], [long, -half], [long, half]];
        for (let k = 0; k < 3; k++) {
          const [l0, s0] = run[k], [l1, s1] = run[k + 1], L = Math.hypot(l1 - l0, s1 - s0), n = Math.max(2, Math.round(L / 0.26));
          fence.bar(p(l0, s0, 0), p(l0, s0, 0.46), 0.013, 4); fence.bar(p(l0, s0, 0.36), p(l1, s1, 0.36), 0.008, 3); fence.bar(p(l0, s0, 0.1), p(l1, s1, 0.1), 0.008, 3);
          for (let i = 1; i < n; i++) { const f = i / n; fence.bar(p(l0 + (l1 - l0) * f, s0 + (s1 - s0) * f, 0.1), p(l0 + (l1 - l0) * f, s0 + (s1 - s0) * f, i % 2 ? 0.44 : 0.36), 0.006, 3); }
        }
        fence.bar(p(long, half, 0), p(long, half, 0.46), 0.013, 4);
      }
    }
  }
}

/** spots where animals like to be; the module decides who is home */
function critters(b: BuildCtx, list: Array<[number, number, number, number, number, number]>, h: (x: number, y: number) => number, lift: (x: number, y: number) => number) {
  const R = b.rng((b.tile.u * 311 + b.tile.w * 733) | 0), t = b.tile;
  const spot = (kind: number, x: number, y: number, up: number, heading: number, n: number) => { if (x > 0 && y > 0 && x < T && y < T) b.inst("crit", x, h(x, y) + lift(x, y) + up, -y, heading, 1, kind, R(), n); };
  for (const [k, x, y, dbh, seed] of list) {
    const s = b.surfAt(x, y), park = s === SURF.grass || s === SURF.wood;
    if (dbh > 22 && k !== TREE.lilac && seed < (park ? 0.16 : 0.07)) spot(CRIT.squirrel, x, y, 0, seed * 40, dbh / 200);
  }
  for (const [k, x, y, deg] of t.prop) {
    const X = x / 100, Y = y / 100, u = R();
    if (k === PROP.bench && u < 0.16) spot(CRIT.pigeon, X + (R() - 0.5) * 3, Y + (R() - 0.5) * 3, 0, 0, 5 + Math.floor(R() * 9));
    else if (k === PROP.busShelter && u < 0.12) spot(CRIT.pigeon, X, Y + 2, 0, 0, 3 + Math.floor(R() * 5));
    // in a row on the cross-arm
    else if (k === PROP.utilityPole && u < 0.22) spot(CRIT.sparrow, X, Y, 8.56 - lift(X, Y), (deg * Math.PI) / 180 + Math.PI / 2, 4 + Math.floor(R() * 5));
    else if (k === PROP.table && u < 0.3) spot(CRIT.sparrow, X + 0.8, Y + 0.6, 0, 0, 3 + Math.floor(R() * 4));
  }
  for (let q = 0; q < 26; q++) {
    const x = R() * T, y = R() * T, s = b.surfAt(x, y), a = R() * 6.283;
    if (s === SURF.plaza) spot(CRIT.pigeon, x, y, 0, a, 6 + Math.floor(R() * 10));
    else if (s === SURF.grass && q < 6) spot(q % 2 ? CRIT.sparrow : CRIT.squirrel, x, y, 0, a, q % 2 ? 5 : 0);
    else if ((s === SURF.alley || s === SURF.greenAlley) && q < 20) spot(q % 3 ? CRIT.cat : CRIT.raccoon, x, y, 0, a, 1);
    else if (s === SURF.water && q < 8) spot(CRIT.gull, x, y, 5 + R() * 9, a, 3 + Math.floor(R() * 4));
  }
  // cats sun themselves by the front wall
  for (const q of t.bld) if (q.s === STYLE.plex && q.i % 41 === 0 && q.f.length) {
    const [k, back] = q.f[0], r = q.r[0], n = r.length / 2, i = (k + 1) % n, ax = r[k * 2] / 100, ay = r[k * 2 + 1] / 100, ex = r[i * 2] / 100 - ax, ey = r[i * 2 + 1] / 100 - ay, L = Math.hypot(ex, ey) || 1;
    if (back > 90) spot(CRIT.cat, ax + ex * 0.3 + (ey / L) * 0.6, ay + ey * 0.3 - (ex / L) * 0.6, 0, Math.atan2(ey, -ex), 1);
  }
}

/** every whole-metre cell inside a ring of centimetres */
function scan(r: number[], f: (x: number, y: number) => void) {
  const n = r.length, xs: number[] = [];
  let y0 = 1e9, y1 = -1e9;
  for (let i = 1; i < n; i += 2) { y0 = Math.min(y0, r[i]); y1 = Math.max(y1, r[i]); }
  for (let y = Math.max(0, Math.floor(y0 / 100)); y < Math.min(T, y1 / 100); y++) {
    const c = y * 100 + 50;
    xs.length = 0;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) if (r[i + 1] > c !== r[j + 1] > c) xs.push(((r[j] - r[i]) * (c - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]);
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.floor(xs[k] / 100)); x < Math.min(T, xs[k + 1] / 100); x++) f(x, y);
  }
}
