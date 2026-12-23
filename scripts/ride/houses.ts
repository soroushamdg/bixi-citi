/** Step 4: buildings. Footprints from OpenStreetMap, facts from the property roll, shops from the city's survey. */
import { SURF, STYLE, type RideBuilding, type Trade } from "../../lib/ride/format";
import { RIDE_BOUNDS } from "../../lib/ride/geo";
import { project } from "../../lib/geo";
import { LANDMARKS } from "../../lib/landmarks";
import { centroid, cleanRing, pointInRing, ringArea, simplifyRing, type Pt, type Ring } from "../city/geom";
import { both, fromPath, toPath, areaOf } from "./clip";
import type { Osm, OsmArea, Tags } from "./osm";
import type { Raster } from "./raster";
import { isRoad } from "./surfaces";
import { mergeLots, type Lot, type Roll } from "./roll";
import { shopName, streetKey, tradeOf } from "./names";
import { heightOf, storeysFor, styleOf } from "./style";
import { records } from "./records";

export interface Address { num: number; key: string; street: string; x: number; y: number; lot: Lot | null }
export interface House {
  id: number; r: Ring[]; t: Tags; cx: number; cy: number; area: number;
  h: number; m: number; l: number; y: number; s: number;
  adr: Address[]; lot: Lot | null; real: boolean;
  f: Array<{ k: number; d: number; civic: number; L: number }>;
  p: number[]; a: number[];
  sh: Array<{ k: number; at: number; w: number; trade: Trade; name: string }>;
  lm?: string; part: boolean; storeysKnown: boolean; heightKnown: boolean;
}

export const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return (h ^ (h >>> 15)) >>> 1; };
export const seeded = (n: number) => { let t = Math.imul(n ^ (n >>> 15), 1 | n) + 0x6d2b79f5; t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** Buckets of things by position. */
export class Grid<T> {
  private m = new Map<number, T[]>();
  constructor(readonly c: number) {}
  private k(i: number, j: number) { return (i + 5000) * 10000 + j + 5000; }
  put(x0: number, y0: number, x1: number, y1: number, v: T) {
    for (let i = Math.floor(x0 / this.c); i <= Math.floor(x1 / this.c); i++) for (let j = Math.floor(y0 / this.c); j <= Math.floor(y1 / this.c); j++) { const k = this.k(i, j), a = this.m.get(k); if (a) a.push(v); else this.m.set(k, [v]); }
  }
  at(x: number, y: number): readonly T[] { return this.m.get(this.k(Math.floor(x / this.c), Math.floor(y / this.c))) ?? []; }
  near(x: number, y: number, r: number): Set<T> {
    const s = new Set<T>();
    for (let i = Math.floor((x - r) / this.c); i <= Math.floor((x + r) / this.c); i++) for (let j = Math.floor((y - r) / this.c); j <= Math.floor((y + r) / this.c); j++) for (const v of this.m.get(this.k(i, j)) ?? []) s.add(v);
    return s;
  }
}
const segDist = (x: number, y: number, a: Pt, b: Pt) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L)) : 0;
  return { d: Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy), at: t * Math.sqrt(L) };
};
const ringDist = (x: number, y: number, r: Ring) => { let d = Infinity; for (let i = 0; i < r.length; i++) d = Math.min(d, segDist(x, y, r[i], r[(i + 1) % r.length]).d); return d; };
export const boxOf = (r: Ring) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of r) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return { x0, y0, x1, y1 }; };

/** Tidy footprint: no doubled points, no 10 cm jogs, nearly straight corners removed, counter-clockwise. */
export function tidy(r: Ring): Ring {
  let q = simplifyRing(cleanRing(r, 0.05), 0.12);
  for (let pass = 0; pass < 2; pass++) q = q.filter((p, i) => {
    if (q.length <= 4) return true;
    const a = q[(i + q.length - 1) % q.length], b = q[(i + 1) % q.length];
    return Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1) > 0.1;
  });
  return ringArea(q) < 0 ? q.reverse() : q;
}
/** edge k of a counter-clockwise ring, its length and outward normal */
export function edgeOf(r: Ring, k: number) {
  const a = r[k], b = r[(k + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, dx = (b[0] - a[0]) / L, dy = (b[1] - a[1]) / L;
  return { a, b, L, dx, dy, nx: dy, ny: -dx };
}

const metres = (s: string | undefined) => { const v = parseFloat((s ?? "").replace(",", ".")); return v > 0 ? (/'|ft/.test(s!) ? v * 0.3048 : v) : 0; };
const NOT = /^(roof|demolished|construction|bridge|tent|no|collapsed|ruins|canopy|walkway|proposed)$/;

export async function buildHouses(osm: Osm, raster: Raster, roll: Roll, hoodAt: (x: number, y: number) => string, B: typeof RIDE_BOUNDS, log: (s: string) => void): Promise<{ houses: House[]; grid: Grid<House>; stats: Record<string, number> }> {
  const stats: Record<string, number> = {}, count = (k: string, n = 1) => (stats[k] = (stats[k] ?? 0) + n);
  const inB = (x: number, y: number) => x >= B.x0 && x < B.x1 && y >= B.y0 && y < B.y1;
  let H: House[] = [];
  const make = (a: OsmArea, outer: Ring, inner: Ring[], n: number): House | null => {
    const r = tidy(outer);
    if (r.length < 3) return null;
    const area = Math.abs(ringArea(r));
    if (area < 7) return null;
    const [cx, cy] = areaCentre(r);
    if (!inB(cx, cy)) return null;
    const holes = inner.filter((h) => pointInRing(h[0][0], h[0][1], outer) && Math.abs(ringArea(h)) > 6).map((h) => tidy(h).reverse());
    return { id: hash(a.id + (n ? "/" + n : "")), r: [r, ...holes], t: a.t, cx, cy, area, h: metres(a.t.height), m: metres(a.t.min_height), l: Math.min(70, Math.round(parseFloat(a.t["building:levels"] ?? "") || 0)), y: 0, s: 0, adr: [], lot: null, real: false, f: [], p: [], a: [], sh: [], part: false, storeysKnown: false, heightKnown: false };
  };
  const parts: House[] = [];
  for (const a of osm.areas) {
    const t = a.t, part = t["building:part"] && t["building:part"] !== "no" && !t.building;
    if ((!t.building && !part) || NOT.test(t.building ?? t["building:part"]) || +(t.layer ?? 0) < 0 || t.location === "underground") continue;
    a.outer.forEach((o, n) => { const h = make(a, o, a.inner, n); if (h) { h.part = !!part; (part ? parts : H).push(h); } });
  }
  log(`footprints: ${H.length} buildings, ${parts.length} parts`);

  // parts stand in for their building where they describe it whole; otherwise they rise from it
  const pg = new Grid<House>(40);
  for (const h of H) { const b = boxOf(h.r[0]); pg.put(b.x0, b.y0, b.x1, b.y1, h); }
  const own = new Map<House, House[]>();
  for (const p of parts) {
    if (!p.h && !p.l) continue;
    const base = [...pg.at(p.cx, p.cy)].find((h) => pointInRing(p.cx, p.cy, h.r[0]));
    if (!base) continue;
    const l = own.get(base); if (l) l.push(p); else own.set(base, [p]);
  }
  const gone = new Set<House>();
  for (const [h, ps] of own) {
    if (ps.filter((p) => !p.m).reduce((s, p) => s + p.area, 0) > h.area * 0.8) gone.add(h);
    for (const p of ps) { p.t = { ...h.t, ...p.t, building: h.t.building }; H.push(p); }
  }
  H = H.filter((h) => !gone.has(h));
  // drawings laid on top of each other: keep the larger, unless it is a part
  {
    const g = new Grid<House>(20), drop = new Set<House>();
    for (const h of [...H].sort((a, b) => b.area - a.area)) {
      if (!h.part && [...g.at(h.cx, h.cy)].some((o) => !o.part && pointInRing(h.cx, h.cy, o.r[0]) && !o.r.slice(1).some((q) => pointInRing(h.cx, h.cy, q)))) { drop.add(h); continue; }
      const b = boxOf(h.r[0]); g.put(b.x0, b.y0, b.x1, b.y1, h);
    }
    H = H.filter((h) => !drop.has(h));
    count("overlapping footprints dropped", drop.size);
  }

  /* ---- addresses ---- */
  let grid = new Grid<House>(15);
  const index = () => { grid = new Grid<House>(15); for (const h of H) { const b = boxOf(h.r[0]); grid.put(b.x0, b.y0, b.x1, b.y1, h); } };
  index();
  let lots = 0, adrs = 0;
  const give = (num: string, street: string, x: number, y: number, h: House | null) => {
    const n = parseInt(num, 10);
    if (!n) return;
    if (!h) {
      let best = 9;
      for (const o of grid.near(x, y, 9)) { if (o.part && o.m > 0) continue; const d = pointInRing(x, y, o.r[0]) ? 0 : ringDist(x, y, o.r[0]) + (o.area < 45 ? 4 : 0); if (d < best) { best = d; h = o; } }
    }
    if (!h) return;
    const key = streetKey(street), lot = roll.find(key, n);
    adrs++; if (lot) lots++;
    h.adr.push({ num: n, key, street, x, y, lot });
  };
  for (const h of H) if (h.t["addr:housenumber"] && h.t["addr:street"]) give(h.t["addr:housenumber"], h.t["addr:street"], h.cx, h.cy, h);
  for (const n of osm.nodes) if (n.t["addr:housenumber"] && n.t["addr:street"]) give(n.t["addr:housenumber"], n.t["addr:street"], n.x, n.y, null);
  log(`addresses on buildings: ${adrs}, ${((100 * lots) / adrs).toFixed(1)}% found in the roll`);

  /* ---- what each wall faces ---- */
  const inOther = (h: House, x: number, y: number) => { for (const o of grid.at(x, y)) if (o !== h && !(o.part && o.m > 0) && pointInRing(x, y, o.r[0])) return o; return null; };
  const face = (h: House) => {
    h.f = []; h.p = []; h.a = [];
    const r = h.r[0], cand: House["f"] = [];
    if (h.part && h.m > 0) return;
    for (let k = 0; k < r.length; k++) {
      const e = edgeOf(r, k);
      if (e.L < 0.4) continue;
      const n = Math.max(3, Math.min(9, Math.round(e.L / 4)));
      let party = 0, alley = 0; const front: number[] = [];
      for (let q = 0; q < n; q++) {
        const s = ((q + 0.5) / n) * e.L, x = e.a[0] + e.dx * s, y = e.a[1] + e.dy * s;
        if (inOther(h, x + e.nx * 0.35, y + e.ny * 0.35) || inOther(h, x + e.nx * 0.9, y + e.ny * 0.9)) { party++; continue; }
        for (let d = 0.3; d < 30; d += 0.5) {
          const px = x + e.nx * d, py = y + e.ny * d, c = raster.at(px, py);
          if (c === SURF.alley || c === SURF.greenAlley) { alley++; break; }
          if (c === SURF.sidewalk || c === SURF.island || c === SURF.bikeway || c === SURF.plaza || isRoad(c)) { front.push(d); break; }
          if (d > 1 && inOther(h, px, py)) break;
        }
      }
      if (party > n / 2) { h.p.push(k); continue; }
      if (alley > front.length && alley >= n / 3) h.a.push(k);
      else if (front.length >= Math.max(1, n / 2) || (front.length && e.L > 25)) cand.push({ k, d: front.sort((a, b) => a - b)[front.length >> 1], civic: 0, L: e.L });
    }
    if (!cand.length) return;
    // a rear wall that glimpses the next street over a lawn is not a front
    const near = Math.min(...cand.filter((c) => c.L > 1.5).map((c) => c.d), 30);
    h.f = cand.filter((c) => c.d <= Math.max(near + 5, near * 1.6));
  };
  H.forEach(face);

  /* ---- rows drawn as one block become separate houses ---- */
  const cutRow = (h: House): House[] => {
    if (h.part || h.r.length > 1 || h.lm) return [h];
    const main = h.f.filter((f) => f.L > 9).sort((a, b) => b.L - a.L)[0];
    if (!main) return [h];
    const e = edgeOf(h.r[0], main.k), depth = h.area / e.L;
    if (depth < 5 || depth > 26) return [h];
    const on = h.adr.filter((a) => segDist(a.x, a.y, e.a, e.b).d < 9 && a.lot && !a.lot.condo && a.lot.use < 2000 && a.lot.storeys <= 4);
    const groups = new Map<Lot, { s: number; n: number }>();
    const same = new Map<string, Lot>();
    for (const a of on) {
      const key = `${a.key}/${a.lot!.lo}`, lot = same.get(key) ?? a.lot!;
      same.set(key, lot);
      const at = segDist(a.x, a.y, e.a, e.b).at, g = groups.get(lot);
      if (g) { g.s += at; g.n++; } else groups.set(lot, { s: at, n: 1 });
    }
    const mids = [...groups.values()].map((g) => g.s / g.n).sort((a, b) => a - b).filter((v, i, a) => i === 0 || v - a[i - 1] > 3.2);
    const cuts: number[] = [];
    if (mids.length >= 2 && e.L / mids.length >= 4 && e.L / mids.length <= 14) for (let i = 1; i < mids.length; i++) cuts.push((mids[i] + mids[i - 1]) / 2);
    else {
      // no numbers to go by: old, low, residential and long means a row of lots about 7.6 m wide
      const lot = h.adr.find((a) => a.lot)?.lot;
      if (h.l > 3 || (lot && (lot.condo || lot.year > 1935 || lot.use >= 2000 || lot.units > 7 || lot.storeys > 3)) || !/^(yes|house|terrace|residential|duplex)$/.test(h.t.building ?? "") || h.t.name || h.t.amenity || e.L < 13.5 || e.L > 90 || depth > 18 || (!lot && h.t.building !== "terrace" && h.t.building !== "residential")) return [h];
      const n = Math.round(e.L / 7.6);
      for (let i = 1; i < n; i++) cuts.push((e.L * i) / n);
    }
    if (!cuts.length) return [h];
    const out: House[] = [], R = [toPath(h.r[0])], far = 200;
    const edges = [-far, ...cuts, e.L + far];
    for (let i = 0; i + 1 < edges.length; i++) {
      const c = (s: number, d: number): Pt => [e.a[0] + e.dx * s + e.nx * d, e.a[1] + e.dy * s + e.ny * d];
      for (const p of both(R, [toPath([c(edges[i], -far), c(edges[i + 1], -far), c(edges[i + 1], far), c(edges[i], far)])])) {
        if (Math.abs(areaOf(p)) < 12) continue;
        const ring = tidy(fromPath(p)), [cx, cy] = areaCentre(ring);
        out.push({ ...h, id: hash(`${h.id}/${i}/${out.length}`), r: [ring], cx, cy, area: Math.abs(ringArea(ring)), adr: [], f: [], p: [], a: [], sh: [] });
      }
    }
    if (out.length < 2) return [h];
    for (const a of h.adr) { let best: House | null = null, bd = Infinity; for (const o of out) { const d = pointInRing(a.x, a.y, o.r[0]) ? 0 : ringDist(a.x, a.y, o.r[0]); if (d < bd) { bd = d; best = o; } } best!.adr.push(a); }
    count("rows split"); count("houses made from rows", out.length);
    return out;
  };
  const before = H;
  H = H.flatMap(cutRow);
  index();
  if (H.length !== before.length) H.forEach(face);

  /* ---- facts ---- */
  for (const h of H) {
    const seen = new Map<string, Lot>();
    for (const a of h.adr) if (a.lot) seen.set(`${a.key}/${a.lot.lo}/${a.lot.hi}`, a.lot);
    if (seen.size) {
      const all = [...seen.values()];
      h.lot = mergeLots(all); h.real = h.lot.year > 0; h.y = h.lot.year;
      if (!h.l && h.lot.storeys && !(h.lot.condo && h.lot.storeys === 1)) h.l = h.lot.storeys;
      else if (h.l && h.lot.storeys > h.l + 1 && h.l <= 1 && !h.lot.condo) h.l = h.lot.storeys;
    }
    const m = /^(1[6-9]\d\d|20[0-2]\d)/.exec(h.t.start_date ?? "");
    if (m && !h.y) { h.y = +m[1]; h.real = true; }
    h.storeysKnown = h.l > 0; h.heightKnown = h.h > 0;
  }
  // no record: judge by the nearest houses that have one
  const known = new Grid<House>(60);
  for (const h of H) if (h.real && h.area > 40) known.put(h.cx, h.cy, h.cx, h.cy, h);
  const guess = new Map<House, { year: number; storeys: number }>();
  for (const h of H) {
    if (h.real && h.storeysKnown) continue;
    const n = [...known.near(h.cx, h.cy, 60)].filter((o) => o !== h).map((o) => ({ o, d: Math.hypot(o.cx - h.cx, o.cy - h.cy) + Math.abs(Math.log(o.area / h.area)) * 15 })).sort((a, b) => a.d - b.d).slice(0, 5);
    const ys = n.map((q) => q.o.y).sort((a, b) => a - b), ls = n.filter((q) => q.o.l).map((q) => q.o.l).sort((a, b) => a - b);
    guess.set(h, { year: ys[ys.length >> 1] ?? 0, storeys: ls[ls.length >> 1] ?? 0 });
  }

  /* ---- shops ---- */
  type Shop = { x: number; y: number; name: string; trade: Trade; key: string; civic: number };
  const shops: Shop[] = [];
  for await (const s of records("shops")) {
    if (s.T_COMMERCE !== "Commerce rue" || s.ETAGE === "Sous-sol") continue;
    const [x, y] = project(+s.LAT!, +s.LONG!);
    if (!inB(x, y)) continue;
    const vacant = s.USAGE1 === "VACANT" || s.VACANT_A_LOUER === "Oui";
    shops.push({ x, y, name: vacant ? "" : shopName(s.NOM_ETAB ?? ""), trade: vacant ? "vacant" : tradeOf(s.USAGE1 ?? "", s.USAGE2 ?? "", s.USAGE3 ?? "", s.NOM_ETAB ?? ""), key: streetKey(s.NOM_VOIE ?? ""), civic: parseInt(s.CIVIQUE ?? "", 10) || 0 });
  }
  count("shops surveyed", shops.length);
  const loose = (k: string) => k.replace(/ (est|ouest|nord|sud)$/, "");
  const want = new Map<House, Map<number, Array<{ s: Shop; at: number }>>>();
  for (const s of shops) {
    let best: { h: House; k: number; at: number } | null = null, bd = Infinity;
    for (const h of grid.near(s.x, s.y, 22)) {
      if ((h.part && h.m > 0) || h.area < 25) continue;
      const inside = pointInRing(s.x, s.y, h.r[0]), adr = h.adr.some((a) => a.num === s.civic && loose(a.key) === loose(s.key));
      for (const f of h.f) {
        if (f.L < 2.6 || f.d > 14) continue;
        const e = edgeOf(h.r[0], f.k), q = segDist(s.x, s.y, e.a, e.b);
        // the right street matters on corners: prefer the edge whose nearest numbers are on it
        const onStreet = h.adr.some((a) => loose(a.key) === loose(s.key) && segDist(a.x, a.y, e.a, e.b).d < 3);
        const d = q.d - (inside ? 8 : 0) - (adr ? 14 : 0) - (onStreet ? 5 : 0) + f.d * 0.3 - Math.min(3, f.L * 0.2);
        if (d < bd && q.d < 24) { bd = d; best = { h, k: f.k, at: q.at }; }
      }
    }
    if (!best || bd > 14) { count("shops with no wall to hang on"); continue; }
    let m = want.get(best.h); if (!m) want.set(best.h, (m = new Map()));
    const l = m.get(best.k); if (l) l.push({ s, at: best.at }); else m.set(best.k, [{ s, at: best.at }]);
  }
  for (const [h, m] of want) for (const [k, list] of m) for (const q of layShops(list.map((v) => v.at), edgeOf(h.r[0], k).L)) { const s = list[q.i].s; h.sh.push({ k, at: q.at, w: q.w, trade: s.trade, name: s.name }); count("shops placed"); }

  /* ---- landmarks, civic numbers, style, height ---- */
  const marks = LANDMARKS.filter((l) => l.exclude).map((l) => { const [x, y] = project(l.lat, l.lon), b = (l.axis * Math.PI) / 180; return { l, x, y, ux: Math.sin(b), uy: Math.cos(b) }; });
  const taken = new Set<string>();
  for (const h of H) for (const m of marks) { const dx = h.cx - m.x, dy = h.cy - m.y; if (Math.abs(dx * m.ux + dy * m.uy) < m.l.exclude!.L / 2 && Math.abs(dx * m.uy - dy * m.ux) < m.l.exclude!.W / 2) { h.lm = m.l.key; taken.add(m.l.key); } }
  // a small shop's box may miss the middle of the drawing it stands for
  for (const m of marks) if (!taken.has(m.l.key)) { const h = [...grid.at(m.x, m.y)].find((q) => q.area < 600 && pointInRing(m.x, m.y, q.r[0])); if (h) h.lm = m.l.key; }
  for (const h of H) {
    for (const a of h.adr) {
      let best = -1, bd = 12;
      h.f.forEach((f, i) => { if (f.L < 1.5) return; const e = edgeOf(h.r[0], f.k), d = segDist(a.x, a.y, e.a, e.b).d - Math.min(4, f.L * 0.3); if (d < bd) { bd = d; best = i; } });
      if (best >= 0) { const f = h.f[best]; f.civic = f.civic ? Math.min(f.civic, a.num) : a.num; }
    }
    const g = guess.get(h), hood = hoodAt(h.cx, h.cy), seed = seeded(h.id), t = h.t;
    const year = h.y || g?.year || 0, alleyOnly = !h.f.length;
    if (!h.l) h.l = h.h ? Math.max(1, Math.round((h.h - 1) / 3.3)) : h.area < 60 && alleyOnly ? 1 : /^(garage|garages|shed|kiosk|carport|service)$/.test(t.building ?? "") ? 1 : Math.min(g?.storeys || 2, h.area > 1500 && h.lot && h.lot.use >= 2000 ? 2 : 6);
    const s = styleOf({ year, storeys: h.l, use: h.lot?.use ?? 0, units: h.lot?.units ?? 0, type: t.building ?? "yes", area: h.area, height: h.h, hood, frontage: Math.max(0, ...h.f.map((f) => f.L)), shops: h.sh.length > 0, alleyOnly, tags: t, seed });
    h.s = s;
    if (!h.h) h.h = Math.max(2.4, heightOf(s, h.l, h.area, seed)); else if (!h.storeysKnown) h.l = storeysFor(s, h.h);
    if (h.m >= h.h) h.m = 0;
    if (s === STYLE.shed) { h.f = h.sh.length ? h.f : h.f.filter((f) => f.d < 4); }
  }
  count("buildings", H.length); count("with a year on record", H.filter((h) => h.real).length); count("larger than 60 m2", H.filter((h) => h.area > 60).length); count("larger than 60 m2 with a year on record", H.filter((h) => h.real && h.area > 60).length);
  count("storeys on record", H.filter((h) => h.storeysKnown).length);
  return { houses: H, grid, stats };
}

export function areaCentre(r: Ring): Pt {
  let a = 0, x = 0, y = 0; const [ox, oy] = r[0];
  for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length], c = (p[0] - ox) * (q[1] - oy) - (q[0] - ox) * (p[1] - oy); a += c; x += (p[0] + q[0] - 2 * ox) * c; y += (p[1] + q[1] - 2 * oy) * c; }
  return Math.abs(a) < 1e-6 ? centroid(r) : [ox + x / (3 * a), oy + y / (3 * a)];
}

/** Share a wall between the shops that want a place on it: in order, no overlap, none narrower than 2.6 m. */
export function layShops(at: number[], L: number): Array<{ i: number; at: number; w: number }> {
  const room = L - 0.4, fit = Math.max(1, Math.floor(room / 2.6));
  let ix = at.map((_, i) => i).sort((a, b) => at[a] - at[b]);
  if (room < 2) return [];
  if (ix.length > fit) { const step = ix.length / fit; ix = Array.from({ length: fit }, (_, k) => ix[Math.floor(k * step)]); }
  const w = Math.min(9.5, room / ix.length), out: Array<{ i: number; at: number; w: number }> = [];
  let edge = 0.2;
  ix.forEach((i, k) => {
    const left = ix.length - 1 - k, s = Math.max(edge, Math.min(at[i] - w / 2, L - 0.2 - w * (left + 1)));
    out.push({ i, at: s, w: w - 0.1 });
    edge = s + w;
  });
  return out;
}

export function toRide(h: House, x0: number, y0: number): RideBuilding {
  const cm = (v: number) => Math.round(v * 100);
  const b: RideBuilding = { i: h.id, r: h.r.map((r) => r.flatMap(([x, y]) => [cm(x - x0), cm(y - y0)])), h: cm(h.h), l: h.l, y: h.y, s: h.s as RideBuilding["s"], f: h.f.map((f) => [f.k, cm(f.d), f.civic]) };
  if (h.m > 0) b.m = cm(h.m);
  if (h.p.length) b.p = h.p;
  if (h.a.length) b.a = h.a;
  if (h.sh.length) b.sh = h.sh.map((s) => [s.k, cm(s.at), cm(s.w), s.trade, s.name]);
  if (h.t.name && (h.area > 300 || h.t.wikidata || h.t.amenity || h.t.tourism)) b.n = h.t.name;
  if (h.lm) b.lm = h.lm;
  return b;
}
