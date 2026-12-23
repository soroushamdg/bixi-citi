/**
 * Where a station stands. The feed gives one point, good to a few metres; the city's kerbs, trees and walls say what
 * fits there. A grid turned with the street is laid over the place, every cell is judged, and the cheapest free strip
 * near the point wins: a parking lane first, then sidewalk, square or park. Pure: takes tiles, returns metres.
 */
import { PROP, SURF, type RideTile, type StreetGraphFile } from "@/lib/ride/format";
import { RIDE_TILE, tileKey } from "@/lib/ride/geo";
import { SURF_CELL, SURF_N } from "../core/build";
import type { Graph } from "../core/types";

/** dock to dock along the row; the kiosk and its map take KIOSK metres at one end */
export const PITCH = 0.74, KIOSK = 1.5;
/** from the back of the dock to the rear mudguard */
export const DEPTH = 2;
/** the bike's middle stands this far behind the dock post */
export const REACH = 1.02;

/** heading: the way a docked bike faces, radians, 0 = north, clockwise; x, z in three.js metres */
export interface Spot { x: number; z: number; heading: number }
export interface Layout {
  /** the posts, in walking order */
  docks: Spot[];
  /** the pay kiosk; it faces away from the docks' backs, as the riders come */
  kiosk: Spot;
  /** middle of it all, and how far that is from the point on record */
  x: number; z: number; moved: number;
  onStreet: boolean;
  /** nothing fitted: it stands on the recorded point, whatever is there */
  forced: boolean;
}
export interface Ground { tile(u: number, w: number): { data: RideTile; surf: Uint8Array | null } | undefined }

const C = 0.5, HU = 34, HV = 21, NU = (2 * HU) / C, NV = (2 * HV) / C, D = Math.round(DEPTH / C);
/** what a cell costs when free; anything missing is closed */
const COST: Partial<Record<number, number>> = {
  [SURF.sidewalk]: 0.35, [SURF.plaza]: 0.2, [SURF.island]: 0.5, [SURF.parking]: 0.3, [SURF.path]: 0.9, [SURF.grass]: 0.9, [SURF.none]: 1.3, [SURF.pitch]: 1.8, [SURF.sand]: 1.8, [SURF.wood]: 1.8,
};
const RAISED = new Set<number>([SURF.none, SURF.sidewalk, SURF.island, SURF.plaza, SURF.grass, SURF.path, SURF.wood, SURF.sand, SURF.pitch]);
const SHUT = 1e6;
/** how much air a thing needs */
const AIR: Partial<Record<number, number>> = { [PROP.busShelter]: 2.4, [PROP.metro]: 3, [PROP.statue]: 2, [PROP.fountain]: 4, [PROP.playground]: 5, [PROP.busStop]: 1.2, [PROP.table]: 1.2, [PROP.bikeRack]: 1.1, [PROP.bench]: 1.1, [PROP.picnic]: 1.3, [PROP.mural]: 0 };

/** direction of the nearest street, and which way its traffic runs beside the point */
export function streetHeading(graph: Pick<Graph, "nearest" | "line"> & { file: Pick<StreetGraphFile, "e"> }, x: number, z: number): { heading: number; width: number } | null {
  const E = graph.file.e, hit = graph.nearest(x, z, 60, (e) => E[e][2] >= 1 && E[e][2] <= 5) ?? graph.nearest(x, z, 120, (e) => E[e][2] >= 1 && E[e][2] <= 9);
  if (!hit) return null;
  const l = graph.line(hit.edge);
  let run = 0, i = 2;
  for (; i < l.length - 2; i += 2) { const d = Math.hypot(l[i] - l[i - 2], l[i + 1] - l[i - 1]); if (run + d >= hit.at) break; run += d; }
  const e = E[hit.edge], dx = l[i] - l[i - 2], dz = l[i + 1] - l[i - 1], right = dx * (z - l[i - 1]) - dz * (x - l[i - 2]) >= 0;
  // two-way: the side you stand on; one-way: the only way
  const way = e[4] !== 0 ? e[4] : right ? 1 : -1;
  return { heading: Math.atan2(dx * way, -dz * way), width: e[8] / 10 };
}

interface Grid { cost: Float32Array; raised: Uint8Array; shut: Uint8Array }

/** every cell round the point, in the street's frame: u along, v to its right */
function survey(g: Ground, px: number, pz: number, h: number): Grid {
  const n = NU * NV, cost = new Float32Array(n).fill(SHUT), raised = new Uint8Array(n), shut = new Uint8Array(n);
  const s = Math.sin(h), c = Math.cos(h);
  const surfAt = (x: number, z: number): number => {
    const u = Math.floor(x / RIDE_TILE), w = Math.floor(-z / RIDE_TILE), t = g.tile(u, w);
    if (!t?.surf) return -1;
    return t.surf[Math.min(SURF_N - 1, Math.floor((-z - w * RIDE_TILE) / SURF_CELL)) * SURF_N + Math.min(SURF_N - 1, Math.floor((x - u * RIDE_TILE) / SURF_CELL))];
  };
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    const u = (i + 0.5) * C - HU, v = (j + 0.5) * C - HV, k = surfAt(px + u * s + v * c, pz - u * c + v * s), o = j * NU + i;
    cost[o] = COST[k] ?? SHUT; raised[o] = RAISED.has(k) ? 1 : 0;
  }
  const local = (x: number, z: number): [number, number] => { const dx = x - px, dz = z - pz; return [dx * s - dz * c, dx * c + dz * s]; };
  const disc = (x: number, z: number, r: number) => {
    const [u, v] = local(x, z);
    if (Math.abs(u) > HU + r || Math.abs(v) > HV + r) return;
    const i0 = Math.max(0, Math.floor((u - r + HU) / C)), i1 = Math.min(NU - 1, Math.floor((u + r + HU) / C)), j0 = Math.max(0, Math.floor((v - r + HV) / C)), j1 = Math.min(NV - 1, Math.floor((v + r + HV) / C));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (Math.hypot((i + 0.5) * C - HU - u, (j + 0.5) * C - HV - v) < r + 0.1) shut[j * NU + i] = 1;
  };
  const u0 = Math.floor((px - HU) / RIDE_TILE), u1 = Math.floor((px + HU) / RIDE_TILE), w0 = Math.floor((-pz - HU) / RIDE_TILE), w1 = Math.floor((-pz + HU) / RIDE_TILE);
  for (let w = w0; w <= w1; w++) for (let u = u0; u <= u1; u++) {
    const t = g.tile(u, w)?.data;
    if (!t) continue;
    const X = (cm: number) => u * RIDE_TILE + cm / 100, Z = (cm: number) => -(w * RIDE_TILE + cm / 100);
    // parking: the lane itself, and a little beyond, since hydrants and corners leave gaps
    for (const [x, y, deg, len] of t.park) {
      const a = (deg * Math.PI) / 180, [cu, cv] = local(X(x), Z(y));
      if (Math.abs(cu) > HU + 8 || Math.abs(cv) > HV + 8) continue;
      const au = Math.cos(a - h), av = Math.sin(a - h), half = len / 200;
      for (let q = -half - 3.5; q <= half + 3.5; q += 0.25) for (let k = -1.05; k <= 1.05; k += 0.35) {
        const i = Math.floor((cu + au * q - av * k + HU) / C), j = Math.floor((cv + av * q + au * k + HV) / C);
        if (i < 0 || j < 0 || i >= NU || j >= NV || raised[j * NU + i]) continue;
        cost[j * NU + i] = Math.min(cost[j * NU + i], Math.abs(q) <= half + 0.3 ? 0 : 0.8);
      }
    }
    for (const [, x, y, dbh] of t.tree) disc(X(x), Z(y), 0.45 + dbh / 200);
    for (const [k, x, y] of t.prop) { const r = AIR[k] ?? 0.4; if (r) disc(X(x), Z(y), r); }
    for (const b of t.bld) {
      const r = b.r[0];
      if (b.m && b.m > 300) continue; // it hangs overhead
      let a = Infinity, bb = -Infinity, cc = Infinity, dd = -Infinity;
      const q: Array<[number, number]> = [];
      for (let i = 0; i < r.length; i += 2) { const p = local(X(r[i]), Z(r[i + 1])); q.push(p); a = Math.min(a, p[0]); bb = Math.max(bb, p[0]); cc = Math.min(cc, p[1]); dd = Math.max(dd, p[1]); }
      if (a > HU || bb < -HU || cc > HV || dd < -HV) continue;
      for (let j = Math.max(0, Math.floor((cc + HV) / C)); j <= Math.min(NV - 1, Math.floor((dd + HV) / C)); j++) {
        const v = (j + 0.5) * C - HV, xs: number[] = [];
        for (let i = 0; i < q.length; i++) { const [au, av] = q[i], [bu, bv] = q[(i + 1) % q.length]; if (av > v !== bv > v) xs.push(au + ((bu - au) * (v - av)) / (bv - av)); }
        xs.sort((m, n2) => m - n2);
        for (let k = 0; k + 1 < xs.length; k += 2) for (let i = Math.max(0, Math.floor((xs[k] - 0.5 + HU) / C)); i <= Math.min(NU - 1, Math.floor((xs[k + 1] + 0.5 + HU) / C)); i++) shut[j * NU + i] = 1;
      }
    }
  }
  for (let o = 0; o < n; o++) if (shut[o]) cost[o] = SHUT;
  return { cost, raised, shut };
}

/** running sums along u, so any strip is two lookups a row */
const sums = (a: ArrayLike<number>) => { const s = new Float64Array((NU + 1) * NV); for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) s[j * (NU + 1) + i + 1] = s[j * (NU + 1) + i] + a[j * NU + i]; return s; };
interface Strip { i: number; j: number; len: number; rows: number; cost: number; face: 1 | -1; street: boolean }

export function placeStation(g: Ground, x: number, z: number, docks: number, heading: number, seed = 0): Layout {
  const n = Math.max(3, docks), grid = survey(g, x, z, heading), cost = sums(grid.cost), up = sums(grid.raised);
  const sum = (s: Float64Array, i: number, j: number, len: number, rows: number) => { let v = 0; for (let k = j; k < j + rows; k++) v += s[k * (NU + 1) + i + len] - s[k * (NU + 1) + i]; return v; };
  const open = (i: number, j: number, len: number, rows: number, kerb: boolean) => j >= 0 && j + rows <= NV && sum(cost, i, j, len, rows) < SHUT && (!kerb || sum(up, i, j, len, rows) > len * rows * 0.9);

  const judge = (i: number, j: number, len: number, rows: number): Strip | null => {
    const area = len * rows, c = sum(cost, i, j, len, rows);
    if (c >= SHUT) return null;
    const r = sum(up, i, j, len, rows) / area;
    // never half on the kerb
    if (r > 0.06 && r < 0.94) return null;
    const street = r < 0.5, uc = (i + len / 2) * C - HU, vc = (j + rows / 2) * C - HV;
    let total = c / area + Math.abs(uc) * 0.05 + Math.abs(vc) * 0.12, face: 1 | -1;
    if (street) {
      // wheels to the kerb: one long side must be raised ground
      const far = j + rows + 1 < NV ? sum(up, i, j + rows + 1, len, 1) / len : 0, near = j >= 2 ? sum(up, i, j - 2, len, 1) / len : 0;
      if (Math.max(far, near) < 0.7) return null;
      face = far >= near ? 1 : -1;
    } else {
      const ahead = open(i, j + rows, len, 3, true), behind = open(i, j - 3, len, 3, true);
      // people still have to pass
      if (!ahead && !behind) total += 1.2;
      face = behind && !ahead ? 1 : ahead && !behind ? -1 : vc > 0 ? 1 : -1;
    }
    return { i, j, len, rows, cost: total, face, street };
  };
  const best = (len: number, rows: number, only?: (s: Strip) => boolean): Strip | null => {
    let b: Strip | null = null;
    for (let j = 1; j + rows < NV; j++) for (let i = 0; i + len <= NU; i++) { const s = judge(i, j, len, rows); if (s && (!b || s.cost < b.cost) && (!only || only(s))) b = s; }
    return b;
  };

  const sh = Math.sin(heading), ch = Math.cos(heading), world = (u: number, v: number) => ({ x: x + u * sh + v * ch, z: z - u * ch + v * sh });
  const first = seed < 0.5;
  const row = (out: Spot[], u0: number, v: number, count: number, face: 1 | -1) => { for (let k = 0; k < count; k++) out.push({ ...world(u0 + (k + 0.5) * PITCH, v), heading: heading + (face * Math.PI) / 2 }); };
  const done = (list: Spot[], kiosk: Spot, onStreet: boolean, forced = false): Layout => {
    const m = list.reduce((a, d) => ({ x: a.x + d.x / list.length, z: a.z + d.z / list.length }), { x: 0, z: 0 });
    return { docks: list, kiosk, ...m, moved: Math.hypot(m.x - x, m.z - z), onStreet, forced };
  };

  const cells = (count: number, extra: number) => Math.ceil((count * PITCH + extra) / C - 1e-6);
  const single = cells(n, KIOSK) <= NU ? best(cells(n, KIOSK), D) : null;
  // two rows back to back, where there is room for four metres
  const half = Math.ceil(n / 2), twin = n >= 16 ? best(cells(half, KIOSK), 2 * D, (s) => !s.street) : null;
  if (twin && twin.cost + 0.35 < (single?.cost ?? Infinity)) {
    const u = twin.i * C - HU + (first ? KIOSK : 0), v = (twin.j + D) * C - HV, list: Spot[] = [];
    // posts in the middle, bikes to both sides
    row(list, u, v - 0.14, half, 1); row(list, u, v + 0.14, n - half, -1);
    return done(list, { ...world(first ? u - KIOSK / 2 : u + half * PITCH + KIOSK / 2, v), heading: heading + (twin.face * -Math.PI) / 2 }, false);
  }
  const post = (s: Strip) => (s.face > 0 ? (s.j + s.rows) * C - HV - 0.16 : s.j * C - HV + 0.16);
  if (single && single.cost < 3) {
    const slack = (single.len * C - n * PITCH - KIOSK) / 2, u = single.i * C - HU + slack + (first ? KIOSK : 0), v = post(single), list: Spot[] = [];
    row(list, u, v, n, single.face);
    return done(list, { ...world(first ? u - KIOSK / 2 : u + n * PITCH + KIOSK / 2, v - single.face * 0.1), heading: heading - (single.face * Math.PI) / 2 }, single.street);
  }

  /* broken by trees, lamps and driveways: as many short runs as it takes, nearest first */
  const runs: Strip[] = [], list: Spot[] = [], units = [8, 4, 3], used = new Uint8Array(NU * NV);
  let left = n, kiosk: Spot | null = null, strict = true;
  while (left > 0 && runs.length < 16) {
    let b: Strip | null = null, bn = 0;
    for (const q of units) {
      const len = cells(q, runs.length ? 0.4 : KIOSK + 0.4), at = runs[0];
      const c = best(len, D, (s) => {
        if (at && strict && (s.street !== at.street || s.face !== at.face)) return false;
        for (let j = s.j; j < s.j + s.rows; j++) for (let i = s.i; i < s.i + s.len; i++) if (used[j * NU + i]) return false;
        return true;
      });
      if (c && (!b || c.cost < b.cost - 0.4)) { b = c; bn = q; }
    }
    // that side of the street is full: the rest goes wherever there is room
    if (!b) { if (!strict) break; strict = false; continue; }
    runs.push(b);
    // nor behind it: those bikes must get out
    const lane = b.street ? 0 : 3;
    for (let j = Math.max(0, b.j - (b.face > 0 ? lane : 0)); j < Math.min(NV, b.j + b.rows + (b.face < 0 ? lane : 0)); j++) used.fill(1, j * NU + b.i, j * NU + b.i + b.len);
    const v = post(b), u: number = b.i * C - HU + 0.2 + (kiosk ? 0 : KIOSK), take = Math.min(left, bn);
    row(list, u, v, take, b.face);
    kiosk ??= { ...world(u - KIOSK / 2, v - b.face * 0.1), heading: heading - (b.face * Math.PI) / 2 };
    left -= take;
  }
  if (kiosk && list.length >= Math.min(n, 6)) return done(list, kiosk, runs[0].street);

  row((list.length = 0, list), -(n * PITCH) / 2, 0, n, 1);
  return done(list, { ...world(-(n * PITCH + KIOSK) / 2, -0.1), heading: heading - Math.PI / 2 }, false, true);
}

/** tiles the survey reads */
export function tilesFor(x: number, z: number): string[] {
  const out: string[] = [], r = Math.hypot(HU, HV);
  for (let w = Math.floor((-z - r) / RIDE_TILE); w <= Math.floor((-z + r) / RIDE_TILE); w++) for (let u = Math.floor((x - r) / RIDE_TILE); u <= Math.floor((x + r) / RIDE_TILE); u++) out.push(tileKey(u, w));
  return out;
}
