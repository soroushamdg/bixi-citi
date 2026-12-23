/** Step 1: every piece of ground, from the city's survey first and OpenStreetMap where it is silent. */
import { PAVE, SURF, type Pave, type Surf, type Surface } from "../../lib/ride/format";
import { RIDE_TILE } from "../../lib/ride/geo";
import { project } from "../../lib/geo";
import { pointInRing, type Ring } from "../city/geom";
import { areaOf, both, evenOdd, grow, minus, polygons, rectPath, simplify, stroke, toPath, union, fromPath, type Paths } from "./clip";
import type { Osm, OsmWay, Tags } from "./osm";
import { Raster } from "./raster";
import { records, wkt } from "./records";

/** raster codes: SURF values, and these */
export const R_CROSS = 16; // roadway inside an intersection
export const R_LANE = 17;  // painted bike lane in the roadway
export const isRoad = (c: number) => c === SURF.road || c === R_CROSS || c === R_LANE;

/** drawing order: the first to claim a spot keeps it */
export const ORDER: Surf[] = [SURF.road, SURF.bikeway, SURF.alley, SURF.greenAlley, SURF.island, SURF.sidewalk, SURF.path, SURF.water, SURF.pitch, SURF.sand, SURF.plaza, SURF.parking, SURF.rail, SURF.wood, SURF.grass];
const RANK = new Map(ORDER.map((s, i) => [s, i]));

export interface Piece { s: Surf; p: Pave; paths: Paths; x0: number; y0: number; x1: number; y1: number; z?: number }
export interface Lane { rings: Ring[] }
export interface Ground { pieces: Piece[]; raster: Raster; lanes: Lane[]; crossZones: Ring[] }

export const paveOf = (m: string): Pave => {
  if (/^Pav/.test(m)) return PAVE.paver;
  if (/^Béton/.test(m)) return PAVE.concrete;
  if (/^Pierre concass|^Poussi/.test(m)) return PAVE.gravel;
  return PAVE.asphalt;
};
export const paveOsm = (t: Tags, d: Pave): Pave => {
  const s = t.surface ?? "";
  if (/asphalt/.test(s)) return PAVE.asphalt;
  if (/concrete/.test(s)) return PAVE.concrete;
  if (/paving_stones/.test(s)) return PAVE.paver;
  if (/sett|cobble/.test(s)) return PAVE.cobble;
  if (/brick/.test(s)) return PAVE.brick;
  if (/gravel|compacted|dirt|ground|unpaved|earth|woodchips|pebble/.test(s)) return PAVE.gravel;
  return d;
};

export const ROAD_WIDTH: Record<string, number> = {
  motorway: 11, trunk: 11, primary: 13, secondary: 12, tertiary: 10, unclassified: 9, residential: 8.5, living_street: 7, busway: 7,
  motorway_link: 6, trunk_link: 6, primary_link: 6, secondary_link: 6, tertiary_link: 6, service: 5,
};
const underground = (t: Tags) => t.tunnel === "yes" || t.tunnel === "building_passage" || t.indoor === "yes" || +(t.layer ?? 0) < 0 || t.location === "underground";

/** High bridges start as viaducts over the city; on one ground level they would only be walls of asphalt. The far view draws them. */
export const HIGH_BRIDGE = /^(Pont|Tunnel) (Jacques-Cartier|Victoria|Samuel|Champlain|Louis)|Autoroute/;
/** the old town, where paved streets are stone setts */
const OLD_TOWN: Ring = [[45.5015, -73.5607], [45.5128, -73.5558], [45.5112, -73.5495], [45.4988, -73.5533]].map(([a, b]) => project(a, b));

export async function readGround(osm: Osm, B: { x0: number; y0: number; x1: number; y1: number }, log: (s: string) => void): Promise<Ground> {
  const raster = new Raster(B.x0 - 100, B.y0 - 100, B.x1 + 100, B.y1 + 100);
  const pieces: Piece[] = [], lanes: Lane[] = [], crossZones: Ring[] = [];
  const add = (s: Surf, p: Pave, rings: Ring[], code: number = s, z?: number): boolean => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of rings) for (const [x, y] of r) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    if (x1 < B.x0 || x0 > B.x1 || y1 < B.y0 || y0 > B.y1) return false;
    pieces.push({ s, p, paths: rings.map(toPath), x0, y0, x1, y1, z });
    raster.fill(rings, code, true);
    return true;
  };

  /* ---- the survey ---- */
  type V = { s: Surf; p: Pave; code: number; rings: Ring[]; pos: number };
  const v: V[] = [];
  const high = new Set<string>(), cell = (x: number, y: number) => `${Math.floor(x / 14)}_${Math.floor(y / 14)}`;
  for (const w of osm.ways) if (w.t.bridge && w.t.highway && HIGH_BRIDGE.test(w.t.name ?? "")) for (let i = 0; i + 1 < w.p.length; i++) {
    const [a, b] = [w.p[i], w.p[i + 1]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6);
    for (let k = 0; k <= n; k++) for (const dx of [-11, 0, 11]) for (const dy of [-11, 0, 11]) high.add(cell(a[0] + ((b[0] - a[0]) * k) / n + dx, a[1] + ((b[1] - a[1]) * k) / n + dy));
  }
  const near = (l: string) => {
    const m = /\(\((-?\d+\.\d+) (\d+\.\d+)/.exec(l);
    return !!m && +m[1] > -73.65 && +m[1] < -73.515 && +m[2] > 45.475 && +m[2] < 45.575;
  };
  for await (const r of records("voirie", near)) {
    const kind = r.ACTIF_VOIRIE!, pos = +(/\((\d)\)/.exec(r.POSITION_REF ?? "")?.[1] ?? 5), bike = r.TYPEUSAGECYCLABLE_REF ?? "";
    if (pos >= 7 || kind.startsWith("VOI_ZONE")) continue; // tunnels; block interiors
    if (pos <= 3 && /^(Autoroute|Bretelle)/.test(r.CATEGORIECHAUSSEE_REF ?? "")) continue;
    const rings = wkt(r.GEOMETRY!);
    if (pos <= 3 && rings[0].filter(([x, y]) => high.has(cell(x, y))).length > rings[0].length * 0.6) continue;
    let s: Surf, p: Pave, code: number;
    if (kind.startsWith("VOI_INTER")) { s = SURF.road; p = paveOf(r.MATERIAUINTER_REF!); code = R_CROSS; }
    else if (kind.startsWith("VOI_CHAUSSEE")) {
      p = paveOf(r.MATERIAUCHAUSSEE_REF!);
      s = SURF.road;
      if (/^Ruelle/.test(r.CATEGORIECHAUSSEE_REF!)) s = r.UTILISATION_REF === "Ruelle verte" ? SURF.greenAlley : SURF.alley;
      else if (/Piste cyclable/.test(bike)) s = SURF.bikeway;
      code = s;
      if (/Bande cyclable/.test(bike)) { code = R_LANE; lanes.push({ rings }); }
    } else if (kind.startsWith("VOI_ILOT")) {
      const m = r.MATERIAUILOT_REF!;
      s = /Gazon|paysager/.test(m) ? SURF.grass : SURF.island;
      p = m === "Inconnu" ? PAVE.concrete : paveOf(m); code = s;
    } else {
      s = /exclusif/.test(bike) ? SURF.bikeway : SURF.sidewalk;
      const m = r.MATERIAUTROTTOIR_REF!;
      p = /^Pav/.test(m) ? PAVE.paver : /Asphalte/.test(m) ? PAVE.asphalt : /Pierre/.test(m) ? PAVE.gravel : PAVE.concrete;
      code = s;
    }
    if (s === SURF.road && p === PAVE.paver && pointInRing(rings[0][0][0], rings[0][0][1], OLD_TOWN)) p = PAVE.cobble;
    v.push({ s, p, code, rings, pos });
  }
  // the street on the ground beats the viaduct over it; one ground level is all a tile has
  v.sort((a, b) => +(a.pos <= 3) - +(b.pos <= 3) || RANK.get(a.s)! - RANK.get(b.s)!);
  let n = 0;
  for (const a of v) if (add(a.s, a.p, a.rings, a.code)) { n++; if (a.code === R_CROSS) crossZones.push(a.rings[0]); }
  log(`survey: ${n} polygons`);

  /* ---- streets the survey does not know (Westmount, private roads) ---- */
  const silent = (w: OsmWay, width: number, s: Surf, p: Pave, code: number = s, min = 6) => {
    // keep only the runs of the line that cross unsurveyed ground
    let run: Ring = [], len = 0;
    const flush = () => { if (len >= min && run.length > 1) add(s, p, stroke(run, width).map(fromPath), code); run = []; len = 0; };
    for (let i = 0; i + 1 < w.p.length; i++) {
      const [ax, ay] = w.p[i], [bx, by] = w.p[i + 1], L = Math.hypot(bx - ax, by - ay), k = Math.max(1, Math.ceil(L / 4));
      for (let j = 0; j < k; j++) {
        const q0: [number, number] = [ax + ((bx - ax) * j) / k, ay + ((by - ay) * j) / k], q1: [number, number] = [ax + ((bx - ax) * (j + 1)) / k, ay + ((by - ay) * (j + 1)) / k];
        const c = raster.at((q0[0] + q1[0]) / 2, (q0[1] + q1[1]) / 2);
        if (c && c !== s && RANK.get(isRoad(c) ? SURF.road : (c as Surf))! < RANK.get(s)!) { flush(); continue; }
        if (!run.length) run.push(q0);
        run.push(q1); len += L / k;
      }
    }
    flush();
  };
  const width = (t: Tags, d: number) => { const m = parseFloat(t.width ?? ""); return m > 0.8 && m < 30 ? m : d; };
  // streets first, all judged against the survey alone
  const streets: Array<[OsmWay, number]> = [], walks: OsmWay[] = [], tracks: OsmWay[] = [], drives: OsmWay[] = [], paths: OsmWay[] = [];
  for (const w of osm.ways) {
    const t = w.t, h = t.highway;
    if (!h || underground(t) || t.area === "yes") continue;
    if ((t.bridge === "yes" && (/^(motorway|trunk)/.test(h) || HIGH_BRIDGE.test(t.name ?? "")))) continue;
    if (h !== "service" && ROAD_WIDTH[h]) streets.push([w, width(t, t.lanes ? Math.max(+t.lanes * 3.3 + (/link|motorway|trunk/.test(h) ? 1 : 3), 6) : ROAD_WIDTH[h])]);
    else if (h === "service") drives.push(w);
    else if (h === "cycleway") tracks.push(w);
    else if (t.footway === "sidewalk") walks.push(w);
    else if (/^(footway|path|track|pedestrian|steps)$/.test(h) && t.footway !== "crossing" && t.footway !== "link" && t.footway !== "access_aisle") paths.push(w);
  }
  const free = (w: OsmWay) => { let k = 0; for (const [x, y] of w.p) if (!raster.at(x, y)) k++; return k / w.p.length > 0.6; };
  for (const [w, d] of streets.filter(([w]) => free(w))) silent(w, d, SURF.road, paveOsm(w.t, PAVE.asphalt), SURF.road, 12);
  for (const w of drives) if (w.t.service === "alley") silent(w, width(w.t, 4), SURF.alley, paveOsm(w.t, PAVE.asphalt));
  for (const w of tracks) silent(w, width(w.t, w.t.oneway === "yes" ? 1.8 : 3), SURF.bikeway, paveOsm(w.t, PAVE.asphalt));
  for (const w of walks) if (free(w)) silent(w, width(w.t, 1.8), SURF.sidewalk, paveOsm(w.t, PAVE.concrete));
  for (const w of paths) {
    const h = w.t.highway;
    if (/private/.test(w.t.access ?? "") && h !== "pedestrian") continue;
    if (h === "pedestrian") silent(w, width(w.t, 6), SURF.plaza, paveOsm(w.t, PAVE.paver));
    else silent(w, width(w.t, h === "track" ? 5 : h === "steps" ? 2.4 : w.t.bicycle === "designated" ? 3 : 2), SURF.path, paveOsm(w.t, h === "footway" || h === "steps" ? PAVE.concrete : PAVE.gravel), SURF.path, 3);
  }

  /* ---- areas ---- */
  const kind = (t: Tags): [Surf, Pave, number?] | null => {
    if (underground(t)) return null;
    if (t.natural === "water" || t.waterway === "riverbank" || t.waterway === "dock" || t.landuse === "basin" || (t.leisure === "swimming_pool" && t.indoor !== "yes") || (t.amenity === "fountain")) return [SURF.water, PAVE.asphalt];
    if (t.leisure === "pitch") return /sand|clay/.test(t.surface ?? "") ? [SURF.sand, PAVE.gravel] : [SURF.pitch, /asphalt|concrete|tartan|acrylic/.test(t.surface ?? "") || /tennis|basketball|hockey|skateboard|pickleball|handball/.test(t.sport ?? "") ? PAVE.asphalt : PAVE.gravel];
    if (t.leisure === "playground" || t.natural === "sand" || t.leisure === "dog_park") return [SURF.sand, PAVE.gravel];
    if (t.highway === "pedestrian" || t.place === "square" || t.amenity === "marketplace" || (t.highway === "footway" && t.area === "yes")) return [SURF.plaza, paveOsm(t, PAVE.paver)];
    if (t.man_made === "pier" || t.man_made === "quay") return [SURF.plaza, paveOsm(t, PAVE.concrete)];
    if (t.amenity === "parking" && !/underground|multi-storey|rooftop|street_side|lane/.test(t.parking ?? "") && !t.building) return [SURF.parking, paveOsm(t, PAVE.asphalt)];
    if (t.landuse === "railway") return [SURF.rail, PAVE.gravel];
    if (t.natural === "wood" || t.landuse === "forest") return [SURF.wood, PAVE.gravel];
    if (/^(park|garden|golf_course|nature_reserve|common)$/.test(t.leisure ?? "") || /^(grass|recreation_ground|cemetery|meadow|village_green|flowerbed|greenfield)$/.test(t.landuse ?? "") || /^(scrub|grassland|heath|shrubbery|wetland)$/.test(t.natural ?? "")) return [SURF.grass, PAVE.asphalt];
    return null;
  };
  const areas = osm.areas.map((a) => ({ a, k: kind(a.t) })).filter((q) => q.k).sort((p, q) => RANK.get(p.k![0])! - RANK.get(q.k![0])!);
  for (const { a, k } of areas) add(k![0], k![1], [...a.outer, ...a.inner]);
  for (const w of drives) if (w.t.service !== "alley" && free(w)) silent(w, width(w.t, w.t.service === "parking_aisle" ? 6 : 3.4), SURF.parking, paveOsm(w.t, PAVE.asphalt));
  for (const w of osm.ways) if (/^(rail|light_rail)$/.test(w.t.railway ?? "") && !underground(w.t) && w.t.bridge !== "yes") silent(w, 4, SURF.rail, PAVE.gravel);
  log(`ground: ${pieces.length} pieces`);
  return { pieces, raster, lanes, crossZones };
}

/** Cut the pieces of one tile against each other and into the tile, in cm from its corner. */
export function tileSurfaces(near: Piece[], u: number, w: number): Surface[] {
  const x0 = u * RIDE_TILE, y0 = w * RIDE_TILE, x1 = x0 + RIDE_TILE, y1 = y0 + RIDE_TILE, frame = { x0, y0, x1, y1 };
  const box = [rectPath(x0, y0, x1, y1)], wide = [rectPath(x0 - 4, y0 - 4, x1 + 4, y1 + 4)];
  const groups = new Map<string, { s: Surf; p: Pave; z?: number; list: Piece[] }>();
  for (const q of near) {
    const k = `${q.s}_${q.p}_${q.z ?? ""}`;
    const g = groups.get(k);
    if (g) g.list.push(q); else groups.set(k, { s: q.s, p: q.p, z: q.z, list: [q] });
  }
  const sorted = [...groups.values()].sort((a, b) => RANK.get(a.s)! - RANK.get(b.s)! || b.list.length - a.list.length);
  const out: Surface[] = [];
  let taken: Paths = [];
  for (const g of sorted) {
    // each piece may carry holes, so each is resolved alone before they are joined
    let a: Paths = [];
    for (const q of g.list) a.push(...(q.paths.length > 1 ? both(evenOdd(q.paths), wide) : both(union(q.paths), wide)));
    if (!a.length) continue;
    // close the hairlines between surveyed slabs, then reach a little under what is already laid
    a = grow(grow(a, 0.12), -0.12 + (taken.length ? 0.06 : 0));
    a = both(minus(a, taken), box);
    // drop slivers thinner than ~10 cm
    a = both(grow(grow(a, -0.05), 0.06), a);
    if (!a.length) continue;
    const laid: Paths = [];
    for (const rs of polygons(a)) {
      if (areaOf(rs[0]) < 0.25) continue;
      const rings = rs.map((r) => simplify(r, 0.05, frame)).filter((r, i) => i === 0 || Math.abs(areaOf(r)) > 0.08);
      if (rings[0].length < 3) continue;
      laid.push(...rings);
      out.push({ s: g.s, p: g.p, r: rings.map((r) => r.flatMap((q) => [Math.round(q.X / 10) - x0 * 100, Math.round(q.Y / 10) - y0 * 100])), ...(g.z != null ? { z: g.z } : {}) });
    }
    taken = union([...taken, ...laid]);
  }
  return out;
}
