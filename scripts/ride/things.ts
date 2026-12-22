/** Step 6: trees, street furniture, signs, fences. Real positions first; what is added is seeded and sparse. */
import { BARRIER, PROP, ROAD, STYLE, SURF, TREE, type PropKind, type RideTile, type TreeKind } from "../../lib/ride/format";
import { RIDE_TILE, type RIDE_BOUNDS } from "../../lib/ride/geo";
import { project } from "../../lib/geo";
import { pointInRing, type Pt, type Ring } from "../city/geom";
import { edgeOf, Grid, hash, seeded, type House } from "./houses";
import type { Hoods } from "./hoods";
import { kerbside, paint, pointAt, splitLine, type Block } from "./marks";
import { plate, treeKind } from "./names";
import type { Osm } from "./osm";
import { records } from "./records";
import { isStreet, lengthOf, sample, type Edge, type Streets } from "./streets";
import { isRoad, R_LANE, type Ground } from "./surfaces";

export interface Site {
  osm: Osm; ground: Ground; streets: Streets; houses: House[]; grid: Grid<House>; hoods: Hoods;
  tiles: Map<string, RideTile>; tileAt(x: number, y: number): RideTile | undefined;
  bounds: typeof RIDE_BOUNDS; stats: Record<string, number>; log(s: string): void;
  /** middle lines of protected lanes laid over surveyed roadway */
  guards: Ring[];
}
const cm = (v: number) => Math.round(v * 100);
const deg = (dx: number, dy: number) => Math.round(((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360);
const walkable = (c: number) => c === SURF.sidewalk || c === SURF.island || c === SURF.plaza;
/** nothing stands here: vehicles or bikes pass */
const driven = (c: number) => isRoad(c) || c === SURF.bikeway || c === SURF.alley || c === SURF.water || c === SURF.rail;
const TURN = Array.from({ length: 16 }, (_, i) => [Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8)] as const);

export async function furnish(site: Site) {
  const { osm, ground, streets, houses, grid, hoods, stats, log } = site, r = ground.raster, B = site.bounds;
  const count = (k: string, n = 1) => (stats[k] = (stats[k] ?? 0) + n);
  const inB = (x: number, y: number) => x >= B.x0 && x < B.x1 && y >= B.y0 && y < B.y1;
  const inHouse = (x: number, y: number) => { for (const h of grid.at(x, y)) if (pointInRing(x, y, h.r[0]) && !h.r.slice(1).some((q) => pointInRing(x, y, q))) return h; return null; };
  const { blocks, cross } = paint(site);
  log(`paint: ${blocks.size} street blocks`);

  /* ---- props ---- */
  const placed = new Grid<{ x: number; y: number; k: PropKind }>(6);
  /** nearest direction to a carriageway, and how far */
  const toRoad = (x: number, y: number, max = 9): { d: number; dx: number; dy: number } | null => {
    for (let d = 0.25; d < max; d += 0.5) for (const [dx, dy] of TURN) if (isRoad(r.at(x + dx * d, y + dy * d))) return { d, dx, dy };
    return null;
  };
  /** move a thing off the roadway onto the nearest kerb; null when there is none near */
  const settle = (x: number, y: number, max = 2.5): Pt | null => {
    if (driven(r.at(x, y))) {
      let hit: Pt | null = null;
      for (let d = 0.5; d <= max && !hit; d += 0.25) for (const [dx, dy] of TURN) { const c = r.at(x + dx * d, y + dy * d); if (!driven(c)) { hit = [x + dx * (d + 0.3), y + dy * (d + 0.3)]; break; } }
      if (!hit || driven(r.at(hit[0], hit[1]))) return null;
      [x, y] = hit;
    }
    return inHouse(x, y) ? null : [x, y];
  };
  const prop = (k: PropKind, x: number, y: number, heading: number, t?: string, gap = 0.5): boolean => {
    const tile = site.tileAt(x, y);
    if (!tile) return false;
    for (const o of placed.near(x, y, gap)) if (Math.hypot(o.x - x, o.y - y) < (o.k === k ? gap : Math.min(gap, 0.45))) return false;
    placed.put(x, y, x, y, { x, y, k });
    const p: [PropKind, number, number, number, string?] = [k, cm(x - tile.u * RIDE_TILE), cm(y - tile.w * RIDE_TILE), ((Math.round(heading) % 360) + 360) % 360];
    if (t) p.push(t);
    tile.prop.push(p);
    count(`prop ${NAMES[k]}`);
    return true;
  };

  // the city's poles
  const poles: Array<{ x: number; y: number; d: string; used: boolean }> = [], pg = new Grid<(typeof poles)[number]>(15);
  for await (const p of records("poles")) {
    const [x, y] = project(+p.LATITUDE!, +p.LONGITUDE!);
    if (!inB(x, y)) continue;
    const q = { x, y, d: /^(\d+)/.exec(p.DESCRIPTION_RTP ?? "")?.[1] ?? "", used: false };
    poles.push(q); pg.put(x, y, x, y, q);
  }
  count("city poles", poles.length);

  /* signals: one mast on the far right corner for each approach, on a real signal pole when the city has one there */
  const { nodes, edges } = streets, group = nodes.map((_, i) => i), find = (i: number): number => { while (group[i] !== i) i = group[i] = group[group[i]]; return i; };
  for (const e of edges) if (isStreet(e.cls) && nodes[e.a].sig && nodes[e.b].sig && lengthOf(e.p) < 30) group[find(e.a)] = find(e.b);
  const keep: Array<{ x: number; y: number; r: number }> = [];
  for (const [e, b] of blocks) for (const st of b.stops) {
    const q = pointAt(e.p, st.at), s = st.fwd ? 1 : -1, dx = q.dx * s, dy = q.dy * s, rx = dy, ry = -dx; // heading, and the driver's right
    const kerb = st.fwd ? b.right : b.left, face = deg(-dx, -dy);
    if (!st.sig) {
      const p = settle(q.x + rx * (kerb + 0.6), q.y + ry * (kerb + 0.6), 3);
      if (p && !isRoad(r.at(p[0], p[1])) && prop(PROP.stopSign, p[0], p[1], face, undefined, 4)) count("stop signs on record");
      continue;
    }
    const node = nodes[st.fwd ? e.b : e.a];
    if (e.a !== e.b && group.length && find(e.a) === find(e.b)) continue; // the short link inside a junction
    // walk straight on along the right-hand kerb, over the cross street, to the far corner
    let fx = 0, fy = 0, seen = false, ok = false;
    for (let d = 2; d < 48; d += 0.5) {
      const x = q.x + rx * (kerb + 0.7) + dx * d, y = q.y + ry * (kerb + 0.7) + dy * d;
      if (isRoad(r.at(x, y))) seen = true; else if (seen && !driven(r.at(x, y))) { fx = x + dx * 0.8; fy = y + dy * 0.8; ok = true; break; }
    }
    if (!ok) { fx = node.x + dx * 9 + rx * (kerb + 0.7); fy = node.y + dy * 9 + ry * (kerb + 0.7); }
    let best: (typeof poles)[number] | null = null, bd = 11;
    for (const p of pg.near(fx, fy, 11)) if (p.d === "10" || p.d === "11" || p.d === "20" || p.d === "3") { const d = Math.hypot(p.x - fx, p.y - fy) + (p.d === "3" ? 5 : 0); if (d < bd) { bd = d; best = p; } }
    const p = best ? settle(best.x, best.y) : settle(fx, fy);
    if (p) {
      if (best) { best.used = true; count("signals on a surveyed pole"); }
      let [x, y] = p;
      // two approaches may share a pole: stand the second head a little aside
      for (let k = 0; k < 4 && [...placed.near(x, y, 0.6)].some((o) => Math.hypot(o.x - x, o.y - y) < 0.55); k++) { x += rx * 0.6; y += ry * 0.6; }
      prop(PROP.signal, x, y, face, undefined, 0.3);
    }
  }

  // the posts that protect them, on the traffic side
  for (const p of site.guards) for (const q of sample(p, 9)) {
    const reach = (s: number) => { for (let d = 0.5; d < 5; d += 0.25) { const c = r.at(q.x - q.dy * d * s, q.y + q.dx * d * s); if (!isRoad(c)) return d; } return 9; };
    const side = reach(1) > reach(-1) ? 1 : -1;
    let d = 0.4;
    while (d < 2.5 && r.at(q.x - q.dy * d * side, q.y + q.dx * d * side) === R_LANE) d += 0.25;
    const x = q.x - q.dy * (d + 0.15) * side, y = q.y + q.dx * (d + 0.15) * side;
    if (r.at(x, y) === SURF.road) prop(PROP.bollard, x, y, deg(q.dx, q.dy));
  }

  /* corners: name plates, and stops where nothing is on record */
  const bearing = (e: Edge, n: number) => { const p = e.a === n ? e.p : e.p.slice().reverse(), q = pointAt(p, Math.min(12, lengthOf(p) * 0.6)); const L = Math.hypot(q.x - p[0][0], q.y - p[0][1]) || 1; return [(q.x - p[0][0]) / L, (q.y - p[0][1]) / L] as Pt; };
  const signed = new Set<string>();
  nodes.forEach((n, i) => {
    if (!inB(n.x, n.y)) return;
    const arms = n.edges.map((k) => edges[k]).filter((e) => isStreet(e.cls));
    const names = [...new Set(arms.map((e) => e.name).filter(Boolean))];
    if (arms.length < 3) return;
    if (names.length > 1) {
      const [A, C] = names, key = `${[A, C].sort().join("|")}|${Math.round(n.x / 45)}|${Math.round(n.y / 45)}`;
      if (!signed.has(key)) {
        signed.add(key);
        const main = arms.find((e) => e.name === A)!, dir = bearing(main, i), wide = arms.some((e) => e.cls <= ROAD.tertiary);
        const as = arms.map((e) => bearing(e, i)).map(([x, y]) => Math.atan2(y, x)).sort((a, b) => a - b);
        const corners: Pt[] = [];
        as.forEach((a, k) => {
          const gap = (as[(k + 1) % as.length] - a + Math.PI * 2) % (Math.PI * 2) || Math.PI * 2, m = a + gap / 2;
          if (gap > 2.6) return;
          for (let d = 3; d < 26; d += 0.5) { const x = n.x + Math.cos(m) * d, y = n.y + Math.sin(m) * d; if (walkable(r.at(x, y))) { corners.push([x + Math.cos(m) * 0.7, y + Math.sin(m) * 0.7]); return; } }
        });
        const start = hash(key) % Math.max(1, corners.length), pick = wide && corners.length > 2 ? [corners[start], corners[(start + 2) % corners.length]] : corners.length ? [corners[start]] : [];
        for (const c of pick) {
          let best: (typeof poles)[number] | null = null, bd = 5;
          for (const p of pg.near(c[0], c[1], 5)) if (!p.used && (p.d === "1" || p.d === "2" || p.d === "14")) { const d = Math.hypot(p.x - c[0], p.y - c[1]); if (d < bd) { bd = d; best = p; } }
          const p = best ? settle(best.x, best.y) : settle(c[0], c[1]);
          if (p && prop(PROP.streetSign, p[0], p[1], deg(dir[0], dir[1]), `${plate(A)}|${plate(C)}`, 3) && best) best.used = true;
        }
      }
    }
    // small junctions: stop signs where the map has none. The lesser street stops; equals all stop
    if (n.sig || n.stop || arms.some((e) => blocks.get(e)?.stops.some((s) => (s.fwd ? e.b : e.a) === i)) || arms.some((e) => e.cls <= ROAD.secondary && arms.length > 4)) return;
    const top = Math.min(...arms.map((e) => e.cls)), all = arms.every((e) => e.cls === top);
    for (const e of arms) {
      const b = blocks.get(e), fwd = e.b === i;
      if (!b || (!all && e.cls === top) || (fwd ? !b.fwd : !b.back) || lengthOf(e.p) < 25) continue;
      const q = pointAt(e.p, fwd ? b.s1 - 0.8 : b.s0 + 0.8), s = fwd ? 1 : -1, dx = q.dx * s, dy = q.dy * s, kerb = fwd ? b.right : b.left;
      const p = settle(q.x + dy * (kerb + 0.6), q.y - dx * (kerb + 0.6), 3);
      if (p && prop(PROP.stopSign, p[0], p[1], deg(-dx, -dy), undefined, 4)) { count("stop signs inferred"); b.stops.push({ at: fwd ? b.s1 - 0.8 : b.s0 + 0.8, fwd, sig: false }); }
    }
  });

  /* what OpenStreetMap has on the pavement */
  const stations = osm.nodes.filter((n) => (n.t.railway === "station" || n.t.public_transport === "station") && (n.t.station === "subway" || n.t.subway === "yes") && n.t.name);
  const faceRoad = (x: number, y: number, d = 0) => { const q = toRoad(x, y); return q ? deg(q.dx, q.dy) : d; };
  for (const n of osm.nodes) {
    const t = n.t;
    if (!inB(n.x, n.y)) continue;
    let k: PropKind | null = null, name: string | undefined, move = 2.5, gap = 1;
    if (t.emergency === "fire_hydrant") { k = PROP.hydrant; }
    else if (t.highway === "bus_stop") { k = t.shelter === "yes" ? PROP.busShelter : PROP.busStop; move = 4; gap = 5; name = t.name; }
    else if (t.amenity === "bench") k = PROP.bench;
    else if (t.amenity === "waste_basket" || t.amenity === "recycling") k = PROP.bin;
    else if (t.amenity === "bicycle_parking" && t.indoor !== "yes" && !/underground|building|shed/.test(t.location ?? t.bicycle_parking ?? "")) k = PROP.bikeRack;
    else if (t.railway === "subway_entrance") { k = PROP.metro; gap = 6; move = 5; let bd = 260; for (const s of stations) { const d = Math.hypot(s.x - n.x, s.y - n.y); if (d < bd) { bd = d; name = s.t.name; } } name ??= t.name && !/sortie|entr|édicule/i.test(t.name) ? t.name : undefined; }
    else if (t.barrier === "planter" || t.man_made === "planter") k = PROP.planter;
    else if (t.barrier === "bollard") k = PROP.bollard;
    else if (t.amenity === "post_box") k = PROP.mailbox;
    else if (t.amenity === "vending_machine" && t.vending === "parking_tickets") k = PROP.parkingMeter;
    else if (t.amenity === "fountain") k = PROP.fountain;
    else if (t.leisure === "picnic_table") { k = PROP.picnic; gap = 1.8; }
    else if (t.man_made === "flagpole") k = PROP.flag;
    else if (/^(statue|sculpture|bust|installation)$/.test(t.artwork_type ?? "") || (t.historic === "monument") || /^(statue|bust|sculpture|war_memorial|obelisk)$/.test(t.memorial ?? "")) { k = PROP.statue; name = t.name; gap = 3; }
    else if (t.leisure === "playground") { k = PROP.playground; gap = 8; }
    else if (t.highway === "street_lamp" || t.man_made === "utility_pole") continue;
    if (k == null) continue;
    let p: Pt | null = k === PROP.bollard ? [n.x, n.y] : settle(n.x, n.y, move);
    // a stop drawn inside a wall belongs on the pavement in front of it
    if (!p && (k === PROP.metro || k === PROP.busStop || k === PROP.busShelter)) for (let d = 1; d < 14 && !p; d++) for (const [dx, dy] of TURN) if (walkable(r.at(n.x + dx * d, n.y + dy * d)) && !inHouse(n.x + dx * d, n.y + dy * d)) { p = [n.x + dx * d, n.y + dy * d]; break; }
    if (!p) continue;
    const face = parseFloat(t.direction ?? "");
    if (prop(k, p[0], p[1], Number.isFinite(face) ? face : faceRoad(p[0], p[1], hash(String(n.id)) % 360), name, gap)) {
      if (k === PROP.hydrant) keep.push({ x: p[0], y: p[1], r: 5 });
      if (k === PROP.busStop || k === PROP.busShelter) keep.push({ x: p[0], y: p[1], r: 13 });
    }
  }
  for (const n of osm.nodes) if (n.t.entrance === "garage") keep.push({ x: n.x, y: n.y, r: 6 });
  for (const a of osm.areas) {
    const [k, name]: [PropKind | null, string?] = a.t.leisure === "playground" ? [PROP.playground] : a.t.amenity === "fountain" ? [PROP.fountain] : a.t.artwork_type === "statue" || a.t.artwork_type === "sculpture" || a.t.historic === "monument" ? [PROP.statue, a.t.name] : [null];
    if (k == null) continue;
    let x = 0, y = 0; for (const p of a.outer[0]) { x += p[0] / a.outer[0].length; y += p[1] / a.outer[0].length; }
    if (inB(x, y) && !inHouse(x, y)) prop(k, x, y, hash(a.id) % 360, name, 8);
  }

  /* lamps, wooden poles and sign posts stand where the city says */
  const oldTown = (x: number, y: number) => /Vieux-Montréal|Quartier chinois/.test(hoods.at(x, y));
  for (const p of poles) {
    if (p.used) continue;
    const q = settle(p.x, p.y);
    if (!q) { count("poles left out (in a wall or the roadway)"); continue; }
    const near = toRoad(q[0], q[1], 7), h = near ? deg(near.dx, near.dy) : hash(`${cm(p.x)}`) % 360;
    if (p.d === "3" || p.d === "10" || p.d === "20") prop(near && near.d < 5 && !oldTown(q[0], q[1]) ? PROP.lampCobra : PROP.lampGlobe, q[0], q[1], h, undefined, 3);
    else if (p.d === "4" || p.d === "11") prop(PROP.utilityPole, q[0], q[1], h, undefined, 3);
    else if ((p.d === "1" || p.d === "2") && near && near.d < 3.2) prop(PROP.noParking, q[0], q[1], h, undefined, 3);
  }
  for (const n of osm.nodes) if (n.t.highway === "street_lamp" && inB(n.x, n.y)) { const q = settle(n.x, n.y); if (q && ![...placed.near(q[0], q[1], 9)].some((o) => o.k <= PROP.lampGlobe && Math.hypot(o.x - q[0], o.y - q[1]) < 9)) { const near = toRoad(q[0], q[1], 7); prop(near && near.d < 4 ? PROP.lampCobra : PROP.lampGlobe, q[0], q[1], faceRoad(q[0], q[1]), undefined, 6); } }
  // wires need poles: alleys the survey has none for get one every 34 m or so, behind the edge
  for (const e of edges) {
    if (e.cls !== ROAD.alley) continue;
    const L = lengthOf(e.p), side = hash(e.name + cm(e.p[0][0])) % 2 ? 1 : -1;
    for (let s = 17; s < L; s += 34) {
      const q = pointAt(e.p, s); let d = 0;
      while (d < 6 && driven(r.at(q.x - q.dy * d * side, q.y + q.dx * d * side))) d += 0.25;
      const x = q.x - q.dy * (d + 0.35) * side, y = q.y + q.dx * (d + 0.35) * side;
      if (d >= 6 || !inB(x, y) || inHouse(x, y) || [...placed.near(x, y, 22)].some((o) => o.k === PROP.utilityPole && Math.hypot(o.x - x, o.y - y) < 22)) continue;
      if (prop(PROP.utilityPole, x, y, deg(q.dy * side, -q.dx * side))) count("utility poles inferred");
    }
  }

  /* walls with real murals */
  for await (const m of records("murals")) {
    const [x, y] = project(+m.latitude!, +m.longitude!);
    if (!inB(x, y)) continue;
    let best: { h: House; k: number } | null = null, bs = -Infinity;
    for (const h of grid.near(x, y, 40)) {
      if (h.area < 50 || h.lm) continue;
      for (let k = 0; k < h.r[0].length; k++) {
        if (h.p.includes(k)) continue;
        const e = edgeOf(h.r[0], k), mx = (e.a[0] + e.b[0]) / 2, my = (e.a[1] + e.b[1]) / 2, d = Math.hypot(mx - x, my - y), front = h.f.some((f) => f.k === k);
        // the big blind side of a building, near the address
        const s = Math.min(e.L, 16) * (front ? 0.6 : 1.3) - d * 0.5 - (inHouse(mx + e.nx * 2.5, my + e.ny * 2.5) ? 30 : 0);
        if (e.L > 5 && s > bs) { bs = s; best = { h, k }; }
      }
    }
    if (!best) continue;
    const e = edgeOf(best.h.r[0], best.k);
    if (prop(PROP.mural, (e.a[0] + e.b[0]) / 2 + e.nx * 0.05, (e.a[1] + e.b[1]) / 2 + e.ny * 0.05, deg(e.nx, e.ny), `${(m.artiste ?? "").trim()}|${m.annee ?? ""}|${cm(e.L)}|${cm(best.h.h)}`, 1)) count("murals");
  }

  /* café fronts */
  for (const h of houses) for (const s of h.sh) {
    if (!/^(cafe|restaurant|bar|bakery|icecream|bagel)$/.test(s.trade)) { if (s.trade === "florist" || seeded(hash(s.name) + 3) < 0.05) front(h, s, PROP.planter, 0.5, 1); continue; }
    const q = seeded(hash(s.name + h.id));
    if (q < 0.4) front(h, s, PROP.table, 0.95, q < 0.2 ? 2 : 1);
    if (q > 0.3 && q < 0.6) front(h, s, PROP.planter, 0.45, 2);
  }
  function front(h: House, s: House["sh"][number], k: PropKind, out: number, n: number) {
    const e = edgeOf(h.r[0], s.k);
    for (let i = 0; i < n; i++) {
      const at = s.at + (s.w * (i + 0.5)) / n + (n === 1 ? s.w * 0.22 : 0), x = e.a[0] + e.dx * at + e.nx * out, y = e.a[1] + e.dy * at + e.ny * out;
      // leave a way past between the table and the kerb
      const pass = r.at(x + e.nx * 2.2, y + e.ny * 2.2);
      if (!driven(pass) && !driven(r.at(x, y)) && !inHouse(x, y)) prop(k, x, y, deg(e.nx, e.ny), undefined, 1.2);
    }
  }

  /* roadworks, sparingly */
  let works = 0;
  for (const [e, b] of blocks) {
    const q = seeded(hash(`${e.name}/${cm(e.p[0][0])}/works`));
    if (q > 0.03 || b.s1 - b.s0 < 40) continue;
    works++;
    const side = q < 0.015 ? 1 : -1, kerb = side > 0 ? b.left : b.right, s0 = b.s0 + 12 + q * 400, n = 3 + (hash(e.name) % 4);
    for (let i = 0; i < n; i++) {
      const p = pointAt(e.p, s0 + i * 3.2), off = (kerb - (i === 0 ? 0.6 : 1.9)) * side, x = p.x - p.dy * off, y = p.y + p.dx * off;
      if (s0 + i * 3.2 < b.s1 - 8 && isRoad(r.at(x, y))) { prop(PROP.cone, x, y, 0); keep.push({ x, y, r: 3 }); }
    }
    const p = pointAt(e.p, s0 + 5), off = (kerb - 0.9) * side, x = p.x - p.dy * off, y = p.y + p.dx * off;
    if (isRoad(r.at(x, y))) { prop(PROP.barrier, x, y, deg(p.dx, p.dy)); keep.push({ x, y, r: 3.5 }); }
  }
  // and the lone cone nobody has come back for
  for (const p of poles) if (hash(`${cm(p.x)}cone`) % 260 === 0 && p.d === "1") { const q = settle(p.x + 0.7, p.y + 0.3); if (q) prop(PROP.cone, q[0], q[1], 0); }
  count("roadworks", works);
  log("props placed");

  kerbside(site, blocks, cross, keep);
  fences(site, inHouse);
  await trees(site, inHouse, placed, blocks);
}
const NAMES = Object.fromEntries(Object.entries(PROP).map(([a, b]) => [b, a]));

function fences(site: Site, inHouse: (x: number, y: number) => House | null) {
  const { osm, houses, stats } = site, r = site.ground.raster;
  const count = (k: string, n = 1) => (stats[k] = (stats[k] ?? 0) + n);
  const put = (k: number, h: number, p: Ring) => splitLine(p, (u, w, q) => { const t = site.tiles.get(`${u}_${w}`); if (t && lengthOf(q) > 0.2) t.bar.push({ k: k as 0, h: cm(h), p: q.flatMap(([x, y]) => [cm(x - u * RIDE_TILE), cm(y - w * RIDE_TILE)]) }); });
  for (const w of osm.ways) {
    const t = w.t, b = t.barrier;
    if (!b || !/^(fence|wall|hedge|retaining_wall|guard_rail|city_wall|jersey_barrier|chain|handrail)$/.test(b) || +(t.layer ?? 0) < 0 || t.indoor === "yes") continue;
    const kind = b === "hedge" ? BARRIER.hedge : /wall|jersey/.test(b) ? BARRIER.wall : b === "guard_rail" || t.fence_type === "railing" ? BARRIER.railing : /wood/.test(t.fence_type ?? t.material ?? "") ? BARRIER.wood : /chain/.test(`${t.fence_type} ${b}`) ? BARRIER.chain : /metal|bars|wrought/.test(t.fence_type ?? t.material ?? "") ? BARRIER.iron : BARRIER.chain;
    const h = parseFloat(t.height ?? "") || (b === "hedge" ? 1.2 : b === "retaining_wall" ? 0.8 : b === "wall" || b === "city_wall" ? 1.4 : b === "jersey_barrier" ? 0.8 : kind === BARRIER.railing ? 1.05 : 1.5);
    // never across a street or a path
    let run: Ring = [];
    const flush = () => { if (run.length > 1) { put(kind, h, [run[0], ...run.slice(1, -1).filter((_, i) => i % 3 === 0 || w.p.length > 2), run[run.length - 1]]); count("mapped fences and walls"); } run = []; };
    for (let i = 0; i + 1 < w.p.length; i++) {
      const S = sample([w.p[i], w.p[i + 1]], 1);
      let from = -1;
      S.forEach((q, j) => {
        const c = r.at(q.x, q.y), open = !(isRoad(c) || c === SURF.path || c === SURF.bikeway || c === SURF.sidewalk || c === SURF.alley);
        if (open && from < 0) { from = j; if (!run.length) run.push([q.x, q.y]); }
        if (!open) { if (from >= 0 && j - 1 > from) run.push([S[j - 1].x, S[j - 1].y]); from = -1; flush(); }
        else if (j === S.length - 1) run.push([q.x, q.y]);
      });
    }
    flush();
  }

  const yard = (x: number, y: number) => { const c = r.at(x, y); return (c === SURF.none || c === SURF.grass) && !inHouse(x, y); };
  for (const h of houses) {
    if (h.part || h.lm || h.area < 45) continue;
    const q = seeded(h.id + 11);
    const home = h.s === STYLE.plex || h.s === STYLE.greystone || h.s === STYLE.brickRow || h.s === STYLE.walkup || h.s === STYLE.modernLow;
    if (home && !h.sh.length) {
      const f = h.f.filter((o) => o.L > 4 && o.d > 1.4 && o.d < 9).sort((a, b) => b.L - a.L)[0];
      const kind = q < 0.32 ? BARRIER.iron : q < 0.46 ? BARRIER.hedge : q < 0.52 ? BARRIER.wood : null;
      if (f && kind != null) {
        const e = edgeOf(h.r[0], f.k), reach = (s: number) => { let d = 0.3; while (d < 10 && yard(e.a[0] + e.dx * s + e.nx * d, e.a[1] + e.dy * s + e.ny * d)) d += 0.25; return d; };
        const d0 = reach(0.4), d1 = reach(e.L - 0.4), at = (s: number, d: number): Pt => [e.a[0] + e.dx * s + e.nx * d, e.a[1] + e.dy * s + e.ny * d];
        if (d0 > 1.3 && d1 > 1.3 && d0 < 9.5 && d1 < 9.5 && Math.abs(d0 - d1) < 1.5) {
          const back = kind === BARRIER.hedge ? 0.5 : 0.25, D = (s: number) => d0 + ((d1 - d0) * s) / e.L - back, g0 = e.L / 2 - 0.9, g1 = e.L / 2 + 0.9, H = kind === BARRIER.hedge ? 0.9 + q : 0.95;
          put(kind, H, [at(0.05, 0.1), at(0.05, D(0)), at(g0, D(g0))]);
          put(kind, H, [at(g1, D(g1)), at(e.L - 0.05, D(e.L))]);
          count("front fences and hedges (inferred)", 1);
        }
      }
    }
    // back yards close on the alley
    const a = h.a.map((k) => ({ k, e: edgeOf(h.r[0], k) })).sort((x, y) => y.e.L - x.e.L)[0];
    if (home && a && a.e.L > 3 && seeded(h.id + 5) < 0.62) {
      const e = a.e, reach = (s: number) => { let d = 0.3; while (d < 22 && yard(e.a[0] + e.dx * s + e.nx * d, e.a[1] + e.dy * s + e.ny * d)) d += 0.25; return d; };
      const ends = [0.2, e.L - 0.2].map((s) => ({ s, d: reach(s) })), hit = ends.every((o) => { const c = r.at(e.a[0] + e.dx * o.s + e.nx * (o.d + 0.3), e.a[1] + e.dy * o.s + e.ny * (o.d + 0.3)); return c === SURF.alley || c === SURF.greenAlley; });
      if (hit && ends[0].d > 3 && ends[1].d > 3 && Math.abs(ends[0].d - ends[1].d) < 4) {
        const at = (s: number, d: number): Pt => [e.a[0] + e.dx * s + e.nx * d, e.a[1] + e.dy * s + e.ny * d], k = seeded(h.id + 9) < 0.6 ? BARRIER.wood : BARRIER.chain;
        const D = (s: number) => ends[0].d + ((ends[1].d - ends[0].d) * s) / e.L - 0.3;
        put(k, k === BARRIER.wood ? 1.75 : 1.3, [at(0, 0.1), at(0, D(0)), at(e.L * 0.68, D(e.L * 0.68))]);
        count("back-yard fences (inferred)");
      }
    }
  }
}

async function trees(site: Site, inHouse: (x: number, y: number) => House | null, placed: Grid<{ x: number; y: number; k: PropKind }>, blocks: Map<Edge, Block>) {
  const { osm, stats } = site, r = site.ground.raster, B = site.bounds;
  void blocks;
  const count = (k: string, n = 1) => (stats[k] = (stats[k] ?? 0) + n);
  const inB = (x: number, y: number) => x >= B.x0 && x < B.x1 && y >= B.y0 && y < B.y1;
  const g = new Grid<Pt>(8);
  const near = (x: number, y: number, d: number) => { for (const p of g.near(x, y, d)) if (Math.hypot(p[0] - x, p[1] - y) < d) return true; return false; };
  const add = (k: TreeKind, x: number, y: number, dbh: number) => {
    const t = site.tileAt(x, y);
    if (!t) return;
    g.put(x, y, x, y, [x, y]);
    t.tree.push([k, cm(x - t.u * RIDE_TILE), cm(y - t.w * RIDE_TILE), Math.max(3, Math.min(150, Math.round(dbh)))]);
  };
  /** out of the roadway and off the walls */
  const stand = (x: number, y: number): Pt | null => {
    if (driven(r.at(x, y))) {
      for (let d = 0.5; d <= 2; d += 0.5) for (const [dx, dy] of TURN) if (!driven(r.at(x + dx * d, y + dy * d))) return inHouse(x + dx * d, y + dy * d) ? null : [x + dx * d, y + dy * d];
      return null;
    }
    return inHouse(x, y) ? null : [x, y];
  };
  for await (const t of records("trees")) {
    const [x, y] = project(+t.Latitude!, +t.Longitude!);
    if (!inB(x, y)) continue;
    const p = stand(x, y);
    if (!p || near(p[0], p[1], 0.8)) { count("inventory trees left out"); continue; }
    add(treeKind(t.Essence_latin ?? "", t.Essence_fr ?? ""), p[0], p[1], parseFloat(t.DHP ?? "") || 12);
    count("trees from the city inventory");
  }
  for (const n of osm.nodes) {
    if (n.t.natural !== "tree" || !inB(n.x, n.y) || near(n.x, n.y, 3.5)) continue;
    const p = stand(n.x, n.y);
    if (!p) continue;
    const s = seeded(n.id % 2147483647), sp = n.t.species ?? n.t.taxon ?? n.t.genus ?? "", k = sp || n.t["species:fr"] ? treeKind(sp, n.t["species:fr"] ?? n.t["species:en"] ?? "") : n.t.leaf_type === "needleleaved" ? TREE.spruce : yardKind(s);
    add(k, p[0], p[1], (parseFloat(n.t.circumference ?? "") * 100) / Math.PI || 12 + s * 30);
    count("trees from OpenStreetMap");
  }
  for (const w of osm.ways) if (w.t.natural === "tree_row") for (const q of sample(w.p, 7)) if (inB(q.x, q.y) && !near(q.x, q.y, 4)) { const p = stand(q.x, q.y); if (p) { add(treeKind(w.t.species ?? w.t.genus ?? ""), p[0], p[1], 25); count("trees from OpenStreetMap"); } }

  const graves = osm.areas.filter((a) => a.t.landuse === "cemetery" || a.t.amenity === "grave_yard").flatMap((a) => a.outer);
  // forest: what no inventory counts one by one
  const S = 6.2;
  for (let y = B.y0; y < B.y1; y += S) for (let x = B.x0; x < B.x1; x += S) {
    const h = hash(`${Math.round(x * 10)},${Math.round(y * 10)}`), a = seeded(h), b = seeded(h + 1), c = seeded(h + 2), px = x + a * S, py = y + b * S, k = r.at(px, py);
    if (k === SURF.wood) {
      if (c < 0.86 && !near(px, py, 3.4) && !inHouse(px, py)) { add(c < 0.33 ? TREE.maple : c < 0.53 ? TREE.oak : c < 0.61 ? TREE.birch : c < 0.68 ? TREE.ash : c < 0.74 ? TREE.linden : c < 0.79 ? TREE.poplar : c < 0.82 ? TREE.pine : TREE.other, px, py, 12 + seeded(h + 3) ** 2 * 48); count("forest trees (inferred)"); }
    } else if (k === SURF.grass && c < 0.3 && graves.length && !near(px, py, 6) && graves.some((q) => pointInRing(px, py, q)) && !inHouse(px, py)) {
      add(c < 0.12 ? TREE.maple : c < 0.17 ? TREE.oak : c < 0.22 ? TREE.spruce : c < 0.26 ? TREE.linden : TREE.crabapple, px, py, 18 + seeded(h + 3) * 45); count("cemetery trees (inferred)");
    } else if (k === SURF.none && c < 0.11) {
      // a yard: soil on every side, clear of walls, fences, poles and other trees
      if (near(px, py, 6.5) || inHouse(px, py)) continue;
      if (TURN.some(([dx, dy], i) => i % 2 === 0 && (inHouse(px + dx * 1.7, py + dy * 1.7) || r.at(px + dx * 1.2, py + dy * 1.2) !== SURF.none))) continue;
      // big unmapped surfaces are lots and docks, not gardens: a house must be close
      if (!TURN.some(([dx, dy]) => inHouse(px + dx * 7, py + dy * 7)) || [...placed.near(px, py, 1.5)].length) continue;
      add(yardKind(seeded(h + 4)), px, py, 8 + seeded(h + 5) ** 1.5 * 34); count("yard trees (inferred)");
    }
  }
}
const yardKind = (s: number): TreeKind => (s < 0.3 ? TREE.maple : s < 0.42 ? TREE.crabapple : s < 0.52 ? TREE.lilac : s < 0.62 ? TREE.ash : s < 0.7 ? TREE.elm : s < 0.77 ? TREE.spruce : s < 0.84 ? TREE.linden : s < 0.9 ? TREE.silverMaple : TREE.other);
