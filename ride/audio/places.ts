/** Finds what makes sound around the rider in the tile data: terraces, bars, work sites, crossings, stations, churches, trees and water. */
import { PAVE, PROP, ROAD, STYLE, SURF, type Flat, type RideTile } from "../../lib/ride/format";
import { RIDE_TILE } from "../../lib/ride/geo";
import type { RideCtx, TileState } from "../core/types";
import { clamp01, type Place } from "./mix";

export const SPOTS = ["cafe", "bar", "works", "metro", "signal", "church"] as const;
export type SpotKind = (typeof SPOTS)[number];
/** x, y (above ground), z */
type Points = Record<SpotKind, number[]>;
interface Heard { spots: Points; trees: Float32Array; /** surfaces whose paving is audible */ pave: Array<{ p: number; r: Flat[]; x0: number; y0: number; x1: number; y1: number }>; water: number }


function area(r: Flat) { let a = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += r[j] * r[i + 1] - r[i] * r[j + 1]; return Math.abs(a) / 2; }

export function listen(d: RideTile): Heard {
  const X = (cx: number) => d.u * RIDE_TILE + cx / 100, Z = (cy: number) => -(d.w * RIDE_TILE + cy / 100);
  const spots: Points = { cafe: [], bar: [], works: [], metro: [], signal: [], church: [] };
  const cones: number[] = [], tables: number[] = [];
  for (const [k, x, y] of d.prop) {
    if (k === PROP.cone) cones.push(X(x), Z(y));
    else if (k === PROP.table) tables.push(X(x), Z(y));
    else if (k === PROP.metro) spots.metro.push(X(x), 1.5, Z(y));
    // about one crossing in three has an audible signal
    else if (k === PROP.signal && Math.abs(Math.round(X(x) / 25) * 7 + Math.round(Z(y) / 25) * 13) % 3 === 0) spots.signal.push(X(x), 3, Z(y));
  }
  // one source per group: terraces within 12 m share a murmur, cones within 25 m a work site
  const group = (from: number[], to: number[], gap: number, h: number, least: number) => {
    const used = new Uint8Array(from.length / 2);
    for (let i = 0; i < used.length; i++) {
      if (used[i]) continue;
      let n = 0, x = 0, z = 0;
      for (let j = i; j < used.length; j++) if (!used[j] && Math.hypot(from[j * 2] - from[i * 2], from[j * 2 + 1] - from[i * 2 + 1]) < gap) { used[j] = 1; n++; x += from[j * 2]; z += from[j * 2 + 1]; }
      if (n >= least) to.push(x / n, h, z / n);
    }
  };
  group(tables, spots.cafe, 12, 1.1, 1);
  group(cones, spots.works, 25, 1, 3);
  for (const b of d.bld) {
    const r = b.r[0], n = r.length / 2;
    if (b.s === STYLE.church) spots.church.push(X(r[0]), Math.max(12, b.h / 100), Z(r[1]));
    for (const [e, at, width, trade] of b.sh ?? []) {
      if (trade !== "bar") continue;
      const i = e % n, j = (e + 1) % n, dx = r[j * 2] - r[i * 2], dy = r[j * 2 + 1] - r[i * 2 + 1], L = Math.hypot(dx, dy) || 1, t = at + width / 2;
      // a metre out of the door; the outer ring runs counter-clockwise, so outside is to the right
      spots.bar.push(X(r[i * 2] + (dx * t + dy * 100) / L), 1.6, Z(r[i * 2 + 1] + (dy * t - dx * 100) / L));
    }
  }
  const trees = new Float32Array(d.tree.length * 2);
  d.tree.forEach(([, x, y], i) => { trees[i * 2] = X(x); trees[i * 2 + 1] = Z(y); });
  let water = 0;
  const pave: Heard["pave"] = [];
  for (const s of d.surf) {
    if (s.s === SURF.water) water += area(s.r[0]) / 1e4;
    if (s.p === PAVE.asphalt || (s.p === PAVE.concrete && s.s !== SURF.path)) continue;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const o = s.r[0];
    for (let i = 0; i < o.length; i += 2) { x0 = Math.min(x0, o[i]); x1 = Math.max(x1, o[i]); y0 = Math.min(y0, o[i + 1]); y1 = Math.max(y1, o[i + 1]); }
    pave.push({ p: s.p, r: s.r, x0, y0, x1, y1 });
  }
  return { spots, trees, pave, water };
}
const inside = (rings: Flat[], x: number, y: number) => {
  let c = false;
  for (const r of rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > y !== r[j + 1] > y && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c;
  return c;
};

export interface Near { x: number; y: number; z: number; d: number }
export function createPlaces(ctx: RideCtx) {
  const tiles = new Map<string, Heard>();
  const place: Place = { road: 0.4, trees: 0, green: 0, height: 50, water: 0 };
  const near = Object.fromEntries(SPOTS.map((k) => [k, { x: 0, y: 0, z: 0, d: Infinity }])) as Record<SpotKind, Near>;
  const tree = { x: 0, z: 0, ok: false };
  const big = (e: number) => { const c = ctx.graph.file.e[e]?.[2]; return c === ROAD.motorway || c === ROAD.primary || c === ROAD.secondary; };
  return {
    place, near,
    /** a tree to sing from, chosen anew at every look */
    tree,
    onTile(t: TileState) { if (t.data) tiles.set(t.key, listen(t.data)); },
    offTile(t: TileState) { tiles.delete(t.key); },
    /** a few times a second */
    look(x: number, z: number) {
      for (const k of SPOTS) near[k].d = Infinity;
      let count = 0, water = 0, seen = 0;
      tree.ok = false;
      for (const h of tiles.values()) {
        for (const k of SPOTS) {
          const a = h.spots[k], n = near[k];
          for (let i = 0; i < a.length; i += 3) { const d = Math.hypot(a[i] - x, a[i + 2] - z); if (d < n.d) { n.d = d; n.x = a[i]; n.y = a[i + 1]; n.z = a[i + 2]; } }
        }
        for (let i = 0; i < h.trees.length; i += 2) {
          const d = Math.hypot(h.trees[i] - x, h.trees[i + 1] - z);
          if (d > 45) continue;
          count += 1 - d / 60;
          if (d > 6 && Math.random() * ++seen < 1) { tree.x = h.trees[i]; tree.z = h.trees[i + 1]; tree.ok = true; }
        }
      }
      const u = Math.floor(x / RIDE_TILE), w = Math.floor(-z / RIDE_TILE);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) water += tiles.get(`${u + i}_${w + j}`)?.water ?? 0;
      // a pond is a few hundred square metres, the river fills tiles
      place.water = clamp01((water - 1500) / 25_000);
      place.trees = clamp01(count / 16);
      let green = 0;
      for (let k = 0; k < 8; k++) { const s = ctx.world.surfaceAt(x + Math.sin(k * 0.785) * 18, z - Math.cos(k * 0.785) * 18).s; if (s === SURF.grass || s === SURF.wood || s === SURF.path) green += 0.17; }
      place.green = clamp01(green);
      place.height = ctx.world.groundY(x, z);
      const e = ctx.graph.nearest(x, z, 260, big);
      place.road = e ? clamp01(1 - (e.d - 12) / 250) : 0;
    },
    /** recorded paving at a point, or −1 */
    paveAt(x: number, z: number): number {
      const u = Math.floor(x / RIDE_TILE), w = Math.floor(-z / RIDE_TILE), h = tiles.get(`${u}_${w}`);
      if (!h) return -1;
      const cx = (x - u * RIDE_TILE) * 100, cy = (-z - w * RIDE_TILE) * 100;
      for (const s of h.pave) if (cx >= s.x0 && cx <= s.x1 && cy >= s.y0 && cy <= s.y1 && inside(s.r, cx, cy)) return s.p;
      return -1;
    },
    clear() { tiles.clear(); },
  };
}
export type Places = ReturnType<typeof createPlaces>;
