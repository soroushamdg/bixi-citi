/** Step 3: the street network, split at junctions, with carriageway widths measured between the real kerbs. */
import { BIKE, ROAD, type RoadClass, type StreetGraphFile } from "../../lib/ride/format";
import { RIDE_BOUNDS } from "../../lib/ride/geo";
import type { Pt, Ring } from "../city/geom";
import type { Osm, OsmWay, Tags } from "./osm";
import type { Raster } from "./raster";
import { HIGH_BRIDGE, isRoad, ROAD_WIDTH } from "./surfaces";
import { records, type Rec } from "./records";
import { project } from "../../lib/geo";

export interface Junction { x: number; y: number; sig: boolean; stop: boolean; edges: number[] }
export interface Edge {
  a: number; b: number; cls: RoadClass; name: string; oneway: number; bikeOneway: number; bike: number;
  lanes: number; width: number; kmh: number; p: Ring; t: Tags;
  /** stop signs on record along the line: metres from a, and whether they face traffic going a→b */
  stops: Array<{ at: number; fwd: boolean }>;
}
export interface Streets { nodes: Junction[]; edges: Edge[] }

const CLASS: Record<string, RoadClass> = {
  trunk: ROAD.primary, primary: ROAD.primary, secondary: ROAD.secondary, tertiary: ROAD.tertiary, unclassified: ROAD.residential,
  residential: ROAD.residential, living_street: ROAD.residential, busway: ROAD.service,
  trunk_link: ROAD.primary, primary_link: ROAD.primary, secondary_link: ROAD.secondary, tertiary_link: ROAD.tertiary, cycleway: ROAD.bikeway,
};
export const isStreet = (c: number) => c >= ROAD.primary && c <= ROAD.residential;

export function classOf(t: Tags): RoadClass | null {
  const h = t.highway ?? "", closed = t.bicycle === "no" || t.bicycle === "dismount" || t.access === "private" || t.access === "no";
  if (t.area === "yes" || t.indoor === "yes") return null;
  if (h in CLASS) return closed && h !== "cycleway" && t.access ? null : CLASS[h];
  if (h === "service") return closed ? null : t.service === "alley" ? ROAD.alley : t.service === "driveway" || t.service === "parking_aisle" || t.service === "drive-through" || t.service === "yard" ? null : ROAD.service;
  if (h === "pedestrian") return closed ? null : ROAD.pedestrian;
  if (h === "path" || h === "track") return closed ? null : ROAD.path;
  if (h === "footway") return /^(yes|designated|permissive)$/.test(t.bicycle ?? "") && t.footway !== "sidewalk" && t.footway !== "crossing" ? ROAD.path : null;
  return null;
}
/** 1 along the way, -1 against it, 0 both */
export function onewayOf(t: Tags): number {
  if (t.oneway === "-1" || t.oneway === "reverse") return -1;
  return /^(yes|true|1)$/.test(t.oneway ?? "") || t.junction === "roundabout" ? 1 : 0;
}
export function bikeOf(t: Tags): { bike: number; oneway: number } {
  const one = onewayOf(t);
  if (t.highway === "cycleway") return { bike: BIKE.track, oneway: one };
  const v = [t.cycleway, t["cycleway:both"], t["cycleway:right"], t["cycleway:left"]].filter((x): x is string => !!x);
  const bike = v.some((x) => /track/.test(x)) ? BIKE.track : v.some((x) => /^(lane|opposite_lane|share_busway)$/.test(x)) ? BIKE.lane : v.some((x) => /shared|cyclestreet/.test(x)) || t.bicycle === "designated" || t.cyclestreet === "yes" ? BIKE.shared : BIKE.none;
  const contra = t["oneway:bicycle"] === "no" || /opposite/.test(v.join()) || t["cycleway:left:oneway"] === "-1" || t["cycleway:left:oneway"] === "no" || t["cycleway:right:oneway"] === "no";
  return { bike, oneway: contra ? 0 : one };
}
export function speedOf(t: Tags, cls: RoadClass): number {
  const m = parseInt(t.maxspeed ?? "", 10);
  if (m >= 5 && m <= 100) return /mph/.test(t.maxspeed) ? Math.round((m * 1.6) / 10) * 10 : m;
  return cls === ROAD.primary ? 50 : cls === ROAD.secondary ? 40 : cls === ROAD.tertiary ? 40 : cls <= ROAD.residential ? 30 : cls === ROAD.bikeway || cls === ROAD.path ? 20 : 20;
}

export const lengthOf = (p: Ring) => { let s = 0; for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return s; };
/** points every `step` metres with the unit direction there */
export function sample(p: Ring, step: number): Array<{ x: number; y: number; dx: number; dy: number; at: number }> {
  const L = lengthOf(p), n = Math.max(1, Math.round(L / step)), out: Array<{ x: number; y: number; dx: number; dy: number; at: number }> = [];
  let i = 0, base = 0;
  for (let k = 0; k <= n; k++) {
    const s = (L * k) / n;
    let l = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]);
    while (i < p.length - 2 && base + l < s) { base += l; i++; l = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]); }
    const f = l ? Math.min(1, (s - base) / l) : 0, dx = l ? (p[i + 1][0] - p[i][0]) / l : 1, dy = l ? (p[i + 1][1] - p[i][1]) / l : 0;
    out.push({ x: p[i][0] + (p[i + 1][0] - p[i][0]) * f, y: p[i][1] + (p[i + 1][1] - p[i][1]) * f, dx, dy, at: s });
  }
  return out;
}
/** distance from a point to the kerb along a direction; -1 when the point is not on a carriageway */
export function toKerb(r: Raster, x: number, y: number, dx: number, dy: number, max = 14): number {
  if (!isRoad(r.at(x, y))) return -1;
  for (let d = 0.25; d < max; d += 0.25) if (!isRoad(r.at(x + dx * d, y + dy * d)) && !isRoad(r.at(x + dx * (d + 0.4), y + dy * (d + 0.4)))) return d;
  return max;
}
const median = (a: number[]) => { a.sort((x, y) => x - y); return a.length ? a[a.length >> 1] : NaN; };
export function thin(p: Ring, tol: number): Ring {
  const keep = new Uint8Array(p.length);
  keep[0] = keep[p.length - 1] = 1;
  const cut = (a: number, b: number) => {
    const [ax, ay] = p[a], dx = p[b][0] - ax, dy = p[b][1] - ay, L = dx * dx + dy * dy;
    let m = tol * tol, k = -1;
    for (let i = a + 1; i < b; i++) {
      const t = L ? Math.max(0, Math.min(1, ((p[i][0] - ax) * dx + (p[i][1] - ay) * dy) / L)) : 0, d = (p[i][0] - ax - t * dx) ** 2 + (p[i][1] - ay - t * dy) ** 2;
      if (d > m) { m = d; k = i; }
    }
    if (k > 0) { keep[k] = 1; cut(a, k); cut(k, b); }
  };
  cut(0, p.length - 1);
  return p.filter((_, i) => keep[i]);
}

export async function buildStreets(osm: Osm, raster: Raster, log: (s: string) => void): Promise<Streets> {
  const B = RIDE_BOUNDS, inB = ([x, y]: Pt) => x > B.x0 - 60 && x < B.x1 + 60 && y > B.y0 - 60 && y < B.y1 + 60;
  const kept: Array<[OsmWay, RoadClass]> = [], uses = new Map<number, number>();
  for (const w of osm.ways) {
    const cls = classOf(w.t);
    if (cls == null || w.refs.length < 2) continue;
    if ((w.t.tunnel === "yes" || +(w.t.layer ?? 0) < 0) && (lengthOf(w.p) > 260 || w.t.highway === "service" || w.t.highway === "pedestrian")) continue;
    if (w.t.bridge && HIGH_BRIDGE.test(w.t.name ?? "")) continue;
    kept.push([w, cls]);
    w.refs.forEach((r, i) => uses.set(r, (uses.get(r) ?? 0) + (i === 0 || i === w.refs.length - 1 ? 2 : 1)));
  }
  const sigNodes = new Set<number>(), stopNodes = new Map<number, string>();
  for (const n of osm.nodes) if (n.t.highway === "traffic_signals") sigNodes.add(n.id); else if (n.t.highway === "stop") stopNodes.set(n.id, n.t.direction ?? "");

  const index = new Map<number, number>(), nodes: Junction[] = [], edges: Edge[] = [];
  const node = (id: number, p: Pt) => { let k = index.get(id); if (k == null) { index.set(id, (k = nodes.length)); nodes.push({ x: p[0], y: p[1], sig: sigNodes.has(id), stop: false, edges: [] }); } return k; };
  const pending: Array<{ p: Pt; sig: boolean }> = [];
  for (const [w, cls] of kept) {
    let i0 = 0;
    for (let i = 1; i < w.refs.length; i++) {
      if (uses.get(w.refs[i])! < 2 && i < w.refs.length - 1) continue;
      const p = w.p.slice(i0, i + 1);
      const ids = w.refs.slice(i0, i + 1);
      i0 = i;
      if (!inB(p[0]) || !inB(p[p.length - 1]) || lengthOf(p) < 0.3) continue;
      const a = node(ids[0], p[0]), b = node(ids[ids.length - 1], p[p.length - 1]);
      for (let k = 1; k < ids.length - 1; k++) if (sigNodes.has(ids[k]) || stopNodes.has(ids[k])) pending.push({ p: p[k], sig: sigNodes.has(ids[k]) });
      const { bike, oneway: bikeOneway } = bikeOf(w.t), oneway = onewayOf(w.t);
      const lanes = Math.max(1, Math.min(8, parseInt(w.t.lanes ?? "", 10) || (cls === ROAD.primary ? 4 : cls === ROAD.secondary ? (oneway ? 2 : 4) : cls <= ROAD.residential ? (oneway ? 1 : 2) : 1)));
      const stops: Edge["stops"] = [];
      if (cls <= ROAD.service) for (let k = 0, d = 0, L = lengthOf(p); k < ids.length; k++) {
        if (k) d += Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]);
        const s = stopNodes.get(ids[k]);
        // a stop tagged without a direction faces whoever is closer to the junction ahead
        if (s != null && k > 0 && k < ids.length - 1) stops.push({ at: d, fwd: oneway ? oneway > 0 : s === "forward" ? true : s === "backward" ? false : d > L / 2 });
      }
      edges.push({ a, b, cls, name: w.t.name ?? "", oneway, bikeOneway, bike, lanes, width: 0, kmh: speedOf(w.t, cls), p, t: w.t, stops });
    }
  }
  // the largest connected part only
  const up = nodes.map((_, i) => i), find = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (const e of edges) up[find(e.a)] = find(e.b);
  const size = new Map<number, number>();
  for (const e of edges) size.set(find(e.a), (size.get(find(e.a)) ?? 0) + 1);
  const best = [...size].sort((x, y) => y[1] - x[1])[0]?.[0];
  const map = new Int32Array(nodes.length).fill(-1), N: Junction[] = [], E: Edge[] = [];
  for (const e of edges) {
    if (find(e.a) !== best) continue;
    for (const k of ["a", "b"] as const) { const i = e[k]; if (map[i] < 0) { map[i] = N.length; N.push(nodes[i]); } e[k] = map[i]; }
    N[e.a].edges.push(E.length); if (e.b !== e.a) N[e.b].edges.push(E.length);
    E.push(e);
  }

  // signals and stops stand on the approach or in the city's list: give them to the junctions they govern
  const cell = new Map<string, number[]>(), key = (x: number, y: number) => `${Math.floor(x / 40)}_${Math.floor(y / 40)}`;
  const arms = (n: Junction) => n.edges.filter((e) => E[e].cls <= ROAD.residential).length;
  N.forEach((n, i) => { if (arms(n) >= 3) { const k = key(n.x, n.y); const l = cell.get(k); if (l) l.push(i); else cell.set(k, [i]); } });
  const around = (x: number, y: number, r: number) => {
    const out: Array<[number, number]> = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const k of cell.get(key(x + i * 40, y + j * 40)) ?? []) { const d = Math.hypot(N[k].x - x, N[k].y - y); if (d < r) out.push([d, k]); }
    return out.sort((a, b) => a[0] - b[0]);
  };
  for (const q of pending) { const k = around(q.p[0], q.p[1], q.sig ? 32 : 26)[0]; if (k) { if (q.sig) N[k[1]].sig = true; else N[k[1]].stop = true; } }
  for (const n of osm.nodes) if (n.t.highway === "stop" || n.t.highway === "traffic_signals") { const k = around(n.x, n.y, 14)[0]; if (k) { if (n.t.highway === "stop") N[k[1]].stop = true; else N[k[1]].sig = true; } }
  for await (const r of records("signals") as AsyncGenerator<Rec>) { const [x, y] = project(+r.Latitude!, +r.Longitude!); for (const [, k] of around(x, y, 20)) N[k].sig = true; }
  // a signal in mid-block (pedestrian crossing) stays where it is, on a plain node

  /* widths, and lines moved to the middle of the real carriageway */
  const shift = new Map<Edge, number[]>(), pull = N.map(() => ({ xx: 0.15, xy: 0, yy: 0.15, x: 0, y: 0 }));
  for (const e of E) {
    if (e.cls === ROAD.bikeway || e.cls === ROAD.path || e.cls === ROAD.pedestrian) { e.width = parseFloat(e.t.width ?? "") || (e.cls === ROAD.pedestrian ? 8 : e.oneway ? 1.8 : 3); continue; }
    if (e.cls >= ROAD.service) { e.width = parseFloat(e.t.width ?? "") || 4; continue; }
    const s = sample(e.p, 6), wide: number[] = [], off: number[] = [];
    for (const q of s) {
      const l = toKerb(raster, q.x, q.y, -q.dy, q.dx), r = toKerb(raster, q.x, q.y, q.dy, -q.dx);
      const ok = l >= 0 && r >= 0 && l < 14 && r < 14 && l + r > 3;
      off.push(ok ? (l - r) / 2 : NaN);
      if (ok) wide.push(l + r);
    }
    const m = median(wide.slice());
    e.width = Number.isFinite(m) ? m : (ROAD_WIDTH[e.t.highway] ?? 8);
    // "lanes=2" on a quiet one-way usually counts the parked cars: keep what fits between them
    if (e.cls === ROAD.residential && e.oneway && e.lanes > 1 && Number.isFinite(m)) e.lanes = Math.max(1, Math.min(e.lanes, Math.floor((m - 4) / 2.8)));
    const mid = median(off.filter((v) => Number.isFinite(v)));
    if (!Number.isFinite(mid) || Math.abs(mid) > 3.5 || s.length < 4) continue;
    // follow slow drift, ignore bump-outs and bays
    shift.set(e, off.map((_, i) => { const w = off.slice(Math.max(0, i - 5), i + 6).filter((v) => Math.abs(v - mid) < 0.7); return w.length > 3 ? median(w) : mid; }));
    for (const [n, q] of [[e.a, s[0]], [e.b, s[s.length - 1]]] as const) {
      const nx = -q.dy, ny = q.dx, t = pull[n], w = Math.min(4, e.width / 4);
      t.xx += w * nx * nx; t.xy += w * nx * ny; t.yy += w * ny * ny; t.x += w * nx * mid; t.y += w * ny * mid;
    }
  }
  // junctions move with their streets, so a line runs straight through them
  const by = N.map((n, i) => {
    const t = pull[i], D = t.xx * t.yy - t.xy * t.xy;
    let x = (t.x * t.yy - t.y * t.xy) / D, y = (t.y * t.xx - t.x * t.xy) / D;
    const L = Math.hypot(x, y);
    if (L > 3) { x *= 3 / L; y *= 3 / L; }
    n.x += x; n.y += y;
    return [x, y] as Pt;
  });
  for (const e of E) {
    const off = shift.get(e), a = by[e.a], b = by[e.b];
    if (off) {
      const s = sample(e.p, 6), L = s[s.length - 1].at;
      e.p = thin(s.map((q, i): Pt => {
        const f = Math.max(0, 1 - q.at / 14), g = Math.max(0, 1 - (L - q.at) / 14), k = 1 - f - g;
        return [q.x - q.dy * off[i] * k + a[0] * f + b[0] * g, q.y + q.dx * off[i] * k + a[1] * f + b[1] * g];
      }), 0.1);
    }
    e.p[0] = [N[e.a].x, N[e.a].y]; e.p[e.p.length - 1] = [N[e.b].x, N[e.b].y];
  }
  log(`streets: ${N.length} nodes, ${E.length} edges, ${N.filter((n) => n.sig).length} with signals (dropped ${edges.length - E.length} loose edges)`);
  return { nodes: N, edges: E };
}

export function graphFile(s: Streets): StreetGraphFile {
  const names: string[] = [], ix = new Map<string, number>(), dm = (v: number) => Math.round(v * 10);
  const name = (n: string) => { if (!n) return -1; let k = ix.get(n); if (k == null) { ix.set(n, (k = names.length)); names.push(n); } return k; };
  return {
    v: 1,
    n: s.nodes.flatMap((n) => [dm(n.x), dm(n.y)]),
    sig: s.nodes.flatMap((n, i) => (n.sig ? [i] : [])),
    e: s.edges.map((e) => [e.a, e.b, e.cls, name(e.name), e.oneway, e.bikeOneway, e.bike, e.lanes, dm(e.width), e.kmh, ...e.p.slice(1, -1).flatMap(([x, y]) => [dm(x), dm(y)])]),
    names,
  };
}
