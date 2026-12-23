/** Step 5: paint on the road, fitted to the surveyed kerbs, and the kerbside where cars may stand. */
import { BIKE, MARK, ROAD, SURF, type MarkKind } from "../../lib/ride/format";
import { RIDE_TILE } from "../../lib/ride/geo";
import type { Pt, Ring } from "../city/geom";
import { Grid, hash, seeded } from "./houses";
import { fromPath, stroke } from "./clip";
import type { OsmWay } from "./osm";
import type { Raster } from "./raster";
import { isStreet, lengthOf, sample, thin, toKerb, type Edge } from "./streets";
import { isRoad, R_CROSS, R_LANE, type Lane } from "./surfaces";
import type { Site } from "./things";

/** cut a line at tile borders; f gets each piece with its tile */
export function splitLine(p: Ring, f: (u: number, w: number, q: Ring) => void) {
  const T = RIDE_TILE;
  let run: Ring = [p[0]], u = NaN, w = NaN;
  const flush = () => { if (run.length > 1) f(u, w, run); };
  for (let i = 0; i + 1 < p.length; i++) {
    const [ax, ay] = p[i], [bx, by] = p[i + 1], ts = [0, 1];
    for (const [a, b] of [[ax, bx], [ay, by]]) for (let k = Math.ceil(Math.min(a, b) / T); k * T < Math.max(a, b); k++) if (k * T > Math.min(a, b)) ts.push((k * T - a) / (b - a));
    ts.sort((a, b) => a - b);
    for (let k = 0; k + 1 < ts.length; k++) {
      if (ts[k + 1] - ts[k] < 1e-9) continue;
      const at = (t: number): Pt => [ax + (bx - ax) * t, ay + (by - ay) * t], m = at((ts[k] + ts[k + 1]) / 2), cu = Math.floor(m[0] / T), cw = Math.floor(m[1] / T);
      if (cu !== u || cw !== w) { flush(); run = [at(ts[k])]; u = cu; w = cw; }
      run.push(at(ts[k + 1]));
    }
  }
  flush();
}
/** part of a line between two distances, moved sideways (left positive) */
export function along(p: Ring, s0: number, s1: number, off = 0): Ring {
  if (s1 - s0 < 0.2) return [];
  const L = lengthOf(p), out: Ring = [];
  for (const q of sample(p, 2)) if (q.at > s0 && q.at < s1) out.push([q.x - q.dy * off, q.y + q.dx * off]);
  const end = (s: number): Pt => { const q = pointAt(p, Math.max(0, Math.min(L, s))); return [q.x - q.dy * off, q.y + q.dx * off]; };
  return thin([end(s0), ...out, end(s1)], 0.04);
}
export function pointAt(p: Ring, s: number) {
  let b = 0;
  for (let i = 0; i + 1 < p.length; i++) {
    const l = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]);
    if (b + l >= s || i === p.length - 2) { const f = l ? (s - b) / l : 0, dx = l ? (p[i + 1][0] - p[i][0]) / l : 1, dy = l ? (p[i + 1][1] - p[i][1]) / l : 0; return { x: p[i][0] + (p[i + 1][0] - p[i][0]) * f, y: p[i][1] + (p[i + 1][1] - p[i][1]) * f, dx, dy }; }
    b += l;
  }
  return { x: p[0][0], y: p[0][1], dx: 1, dy: 0 };
}

export interface Crossing { a: Pt; b: Pt; kind: MarkKind; w: number }
/** what the later steps need to know about each street edge */
export interface Block {
  /** clear roadway between the two intersections, metres from node a */
  s0: number; s1: number;
  /** kerb distances to the left and right, travel lanes along and against, width of parked rows */
  left: number; right: number; fwd: number; back: number; parkL: boolean; parkR: boolean;
  /** parked cars stand this far off the kerb, beyond a bike lane */
  baseL: number; baseR: number;
  /** approach ends that must stop, and where the stop line is */
  stops: Array<{ at: number; fwd: boolean; sig: boolean }>;
}
const mid = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1];

/** Crosswalks as drawn by OpenStreetMap, cut to the real carriageway. */
export function crossings(ways: OsmWay[], r: Raster): Crossing[] {
  const out: Crossing[] = [];
  const pick = ways.filter((w) => w.t.footway === "crossing" || w.t.cycleway === "crossing" || w.t.path === "crossing");
  // a crosswalk drawn in two halves is one crosswalk
  const by = new Map<number, OsmWay[]>(), used = new Set<OsmWay>();
  for (const w of pick) for (const e of [w.refs[0], w.refs[w.refs.length - 1]]) { const l = by.get(e); if (l) l.push(w); else by.set(e, [w]); }
  for (const w0 of pick) {
    if (used.has(w0)) continue;
    used.add(w0);
    let p = w0.p.slice(), refs = w0.refs.slice();
    for (let more = true; more; ) {
      more = false;
      for (const side of [0, 1]) {
        if (side) { p.reverse(); refs.reverse(); }
        const end = refs[refs.length - 1], n = p.length, d0 = Math.atan2(p[n - 1][1] - p[n - 2][1], p[n - 1][0] - p[n - 2][0]);
        for (const q of by.get(end) ?? []) {
          if (used.has(q)) continue;
          const f = q.refs[0] === end, qp = f ? q.p : q.p.slice().reverse(), d1 = Math.atan2(qp[1][1] - qp[0][1], qp[1][0] - qp[0][0]);
          if (Math.cos(d1 - d0) < 0.93) continue;
          used.add(q); p = p.concat(qp.slice(1)); refs = refs.concat((f ? q.refs : q.refs.slice().reverse()).slice(1)); more = true;
          break;
        }
        if (side) { p.reverse(); refs.reverse(); }
      }
    }
    const t = w0.t, m = t["crossing:markings"] ?? "", bike = t.cycleway === "crossing";
    if (m === "no" || t.crossing === "unmarked" || t.crossing === "no" || lengthOf(p) < 2) continue;
    const kind = bike ? MARK.bikeCross : /zebra|ladder/.test(m) || (m === "" && t.crossing !== "traffic_signals") ? MARK.zebra : /surface/.test(m) ? null : MARK.crossLines;
    if (kind == null) continue;
    let a: Pt | null = null, last: Pt | null = null;
    const flush = () => { if (a && last && Math.hypot(last[0] - a[0], last[1] - a[1]) > 2) out.push({ a, b: last, kind, w: bike ? Math.min(4, parseFloat(t.width ?? "") || 2.6) : kind === MARK.zebra ? 3 : 2.6 }); a = last = null; };
    let miss = 0;
    for (const q of sample(p, 0.25)) {
      if (isRoad(r.at(q.x, q.y))) { a ??= [q.x, q.y]; last = [q.x, q.y]; miss = 0; } else if (++miss > 2) flush();
    }
    flush();
  }
  return out;
}

export function lanesOf(e: Edge): { fwd: number; back: number } {
  if (e.oneway) return e.oneway > 0 ? { fwd: e.lanes, back: 0 } : { fwd: 0, back: e.lanes };
  const f = parseInt(e.t["lanes:forward"] ?? "", 10), b = parseInt(e.t["lanes:backward"] ?? "", 10);
  if (f > 0 && b > 0) return { fwd: f, back: b };
  const n = Math.max(2, e.lanes);
  return { fwd: Math.ceil(n / 2), back: Math.floor(n / 2) };
}

export function paint(site: Site): { blocks: Map<Edge, Block>; cross: Crossing[] } {
  const { streets, ground, tiles, stats } = site, r = ground.raster;
  const count = (k: string, n = 1) => (stats[k] = (stats[k] ?? 0) + n);
  const cm = (v: number) => Math.round(v * 100);
  const put = (k: MarkKind, w: number, p: Ring) => {
    if (p.length < 2) return;
    splitLine(p, (u, v, q) => { const t = tiles.get(`${u}_${v}`); if (t && lengthOf(q) > 0.15) t.mark.push({ k, w: cm(w), p: q.flatMap(([x, y]) => [cm(x - u * RIDE_TILE), cm(y - v * RIDE_TILE)]) }); });
  };
  /** marks that must stay whole go to the tile of their middle */
  const whole = (k: MarkKind, w: number, p: Ring) => {
    const m: Pt = [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2], t = site.tileAt(m[0], m[1]);
    if (t) t.mark.push({ k, w: cm(w), p: p.flatMap(([x, y]) => [cm(x - t.u * RIDE_TILE), cm(y - t.w * RIDE_TILE)]) });
  };
  const cross = crossings(site.osm.ways, r), cg = new Grid<Crossing>(20);
  for (const c of cross) {
    whole(c.kind, c.w, [c.a, c.b]); count(c.kind === MARK.zebra ? "zebra crossings" : c.kind === MARK.bikeCross ? "bike crossings" : "lined crossings");
    cg.put(Math.min(c.a[0], c.b[0]), Math.min(c.a[1], c.b[1]), Math.max(c.a[0], c.b[0]), Math.max(c.a[1], c.b[1]), c);
  }

  // protected lanes newer than the survey: OpenStreetMap draws them, the survey still shows plain roadway
  for (const e of streets.edges) {
    if (e.cls !== ROAD.bikeway || e.t.cycleway === "crossing") continue;
    const w = Math.max(1.5, Math.min(3.2, e.width)), S = sample(e.p, 2);
    let run: Ring = [];
    const flush = () => {
      if (run.length > 4) {
        const p = thin(run, 0.1), rings = stroke(p, w, false).map(fromPath);
        // straddling the kerb is a drawing error of a few decimetres; the raster only takes what is roadway
        r.swap(rings, SURF.road, R_LANE);
        ground.lanes.push({ rings }); count("bike lanes added from OpenStreetMap");
        site.guards.push(p);
      }
      run = [];
    };
    for (const q of S) if (r.at(q.x, q.y) === SURF.road) run.push([q.x, q.y]); else flush();
    flush();
  }

  const blocks = new Map<Edge, Block>();
  for (const e of streets.edges) {
    if (!isStreet(e.cls)) continue;
    const S = sample(e.p, 1), L = S[S.length - 1].at;
    if (L < 6 || !S.some((q) => site.tileAt(q.x, q.y))) continue;
    // where the intersections end
    const clear = S.map((q) => { const c = r.at(q.x, q.y); return c === SURF.road || c === R_LANE; });
    let i0 = 0, i1 = S.length - 1;
    while (i0 < S.length && !(clear[i0] && clear[i0 + 1] !== false)) i0++;
    while (i1 > i0 && !(clear[i1] && clear[i1 - 1])) i1--;
    if (i1 - i0 < 4) continue;
    const b: Block = { s0: S[i0].at, s1: S[i1].at, left: 0, right: 0, ...lanesOf(e), parkL: false, parkR: false, baseL: 0, baseR: 0, stops: [] };
    const ls: number[] = [], rs: number[] = [];
    for (let i = i0 + 2; i < i1 - 1; i += 2) { const q = S[i], l = toKerb(r, q.x, q.y, -q.dy, q.dx), t = toKerb(r, q.x, q.y, q.dy, -q.dx); if (l > 0 && t > 0 && l + t < 26) { ls.push(l); rs.push(t); } }
    if (!ls.length) continue;
    b.left = mid(ls); b.right = mid(rs);
    blocks.set(e, b);

    /* stop lines: before the crosswalk if there is one, else at the mouth of the intersection */
    const end = (fwd: boolean, at: number | null) => {
      let s = at ?? (fwd ? b.s1 : b.s0);
      const look = S.filter((q) => (fwd ? q.at > (at ?? b.s1) - 9 && q.at > L / 2 : q.at < (at ?? b.s0) + 9 && q.at < L / 2));
      for (const q of look) for (const c of cg.near(q.x, q.y, 1)) {
        const dx = c.b[0] - c.a[0], dy = c.b[1] - c.a[1], l = Math.hypot(dx, dy), t = ((q.x - c.a[0]) * dx + (q.y - c.a[1]) * dy) / (l * l), d = Math.abs((q.x - c.a[0]) * dy - (q.y - c.a[1]) * dx) / l;
        if (t < -0.05 || t > 1.05 || d > 0.8 || Math.abs((q.dx * dx + q.dy * dy) / l) > 0.6) continue;
        s = fwd ? Math.min(s, q.at - c.w / 2 - 1.1) : Math.max(s, q.at + c.w / 2 + 1.1);
      }
      return Math.max(1, Math.min(L - 1, s));
    };
    const A = streets.nodes[e.a], N = streets.nodes[e.b];
    const goF = b.fwd > 0, goB = b.back > 0;
    if (goF) { const st = e.stops.find((q) => q.fwd && q.at > L / 2); if (N.sig) b.stops.push({ fwd: true, sig: true, at: end(true, null) }); else if (st) b.stops.push({ fwd: true, sig: false, at: end(true, Math.min(st.at + 1, b.s1)) }); }
    if (goB) { const st = e.stops.find((q) => !q.fwd && q.at < L / 2); if (A.sig) b.stops.push({ fwd: false, sig: true, at: end(false, null) }); else if (st) b.stops.push({ fwd: false, sig: false, at: end(false, Math.max(st.at - 1, b.s0)) }); }
    const f1 = b.stops.find((q) => q.fwd), f0 = b.stops.find((q) => !q.fwd);
    const a1 = f1 ? f1.at : goB || goF ? end(true, null) : b.s1, a0 = f0 ? f0.at : end(false, null);

    /* what stands along the kerbs */
    const W = b.left + b.right, travel = (b.fwd + b.back) * (e.cls <= ROAD.secondary ? 3.1 : e.oneway && b.fwd + b.back === 1 ? 3.2 : 2.7);
    const laneAt = (side: 1 | -1, d: number) => { let n = 0, c = 0; for (let i = i0 + 3; i < i1 - 2; i += 3) { const q = S[i], k = (side > 0 ? b.left : b.right) - d; n++; if (r.at(q.x - q.dy * k * side, q.y + q.dx * k * side) === R_LANE) c++; } return n > 0 && c / n > 0.5; };
    const bikeL = [0.5, 1, 1.5, 2.5, 3, 3.5].filter((d) => laneAt(1, d)), bikeR = [0.5, 1, 1.5, 2.5, 3, 3.5].filter((d) => laneAt(-1, d));
    const spare = W - travel - (bikeL.length ? 1.7 : 0) - (bikeR.length ? 1.7 : 0);
    const tag = (side: string) => { const v = e.t[`parking:${side}`] ?? e.t["parking:both"] ?? e.t["parking:lane:both"] ?? e.t[`parking:lane:${side}`]; const no = /no_parking|no_stopping/.test(e.t[`parking:${side}:restriction`] ?? e.t["parking:both:restriction"] ?? ""); return v == null ? 0 : v === "no" || no ? -1 : 1; };
    if (bikeL.some((d) => d < 2)) b.baseL = Math.max(...bikeL) + 0.75;
    if (bikeR.some((d) => d < 2)) b.baseR = Math.max(...bikeR) + 0.75;
    const okL = tag("left") >= 0, okR = tag("right") >= 0;
    let sides = spare >= 3.6 ? 2 : spare >= 1.8 ? 1 : 0;
    if (e.t["busway:right"] === "lane" && e.cls === ROAD.primary) sides = Math.min(sides, 1);
    // nobody parks where there is no pavement to step onto (the mountain road, ramps)
    const paved = (side: number) => { let n = 0, c = 0; for (let i = i0 + 2; i < i1 - 1; i += 4) { const q = S[i], k = toKerb(r, q.x, q.y, -q.dy * side, q.dx * side) + 0.7, v = r.at(q.x - q.dy * k * side, q.y + q.dx * k * side); n++; if (v === SURF.sidewalk || v === SURF.island || v === SURF.plaza || v === SURF.bikeway) c++; } return c > n * 0.45; };
    if (/link/.test(e.t.highway) || e.t.junction || (!paved(1) && !paved(-1))) sides = 0;
    if (tag("left") > 0 && okL) b.parkL = true;
    if (tag("right") > 0 && okR) b.parkR = true;
    if (sides === 2) { b.parkL ||= okL; b.parkR ||= okR; } else if (sides === 1 && !b.parkL && !b.parkR) { if (okR && (!okL || hash(e.name || "x") % 2)) b.parkR = true; else if (okL) b.parkL = true; }

    if (e.t.lane_markings === "no" && e.cls >= ROAD.residential) continue;
    // room taken at each side by parked cars and the bike lane, whichever is outermost
    const edge = (bikes: number[], base: number, park: boolean) => (base ? base - 0.3 + (park ? 2.3 : 0) : Math.max(park ? 2.1 : 0, bikes.length ? Math.max(...bikes) + 0.35 : 0));
    const inL = b.left - edge(bikeL, b.baseL, b.parkL), inR = b.right - edge(bikeR, b.baseR, b.parkR);
    // travel lanes share what is left, from the right-hand kerb to the left-hand one
    const n = b.fwd + b.back, lw = (inL + inR) / n, m0 = a0 + 0.3, m1 = a1 - 0.3;
    if (lw > 2.2 && m1 - m0 > 4) {
      const line = (off: number, k: MarkKind, w: number, s0 = m0, s1 = m1) => {
        // a painted line needs roadway under it all along: keep the runs that have it
        let from = -1;
        for (const q of S) {
          const on = q.at >= s0 && q.at <= s1 && isRoad(r.at(q.x - q.dy * off, q.y + q.dx * off)) && r.at(q.x - q.dy * off, q.y + q.dx * off) !== R_CROSS;
          if (on && from < 0) from = q.at;
          if ((!on || q === S[S.length - 1]) && from >= 0) { if (q.at - from > 5) put(k, w, along(e.p, from, on ? Math.min(q.at, s1) : q.at - 1, off)); from = -1; }
        }
      };
      if (b.fwd && b.back && e.cls <= ROAD.tertiary) {
        const off = -inR + lw * b.fwd, near = 14;
        if (e.cls <= ROAD.secondary) line(off, MARK.centre, 0.12);
        else { if (m1 - m0 > near * 3) { line(off, MARK.centre, 0.12, m0, m0 + near); line(off, MARK.centreDash, 0.12, m0 + near, m1 - near); line(off, MARK.centre, 0.12, m1 - near, m1); } else line(off, MARK.centre, 0.12); }
        count("centre lines");
      }
      if (e.cls <= ROAD.tertiary) for (let k = 1; k < n; k++) if (k !== b.fwd || !b.back) line(-inR + lw * k, MARK.lane, 0.12);
      if (b.parkR && e.cls <= ROAD.secondary && !e.name.includes("Autoroute")) count("streets with parking lanes");
      // paint in the lanes
      const spot = (s: number, off: number, fwd: boolean, k: MarkKind, w: number, turn = 0) => {
        const q = pointAt(e.p, s), d = fwd ? 1 : -1, x = q.x - q.dy * off, y = q.y + q.dx * off;
        if (r.at(x, y) !== SURF.road && r.at(x, y) !== R_LANE) return;
        const p: Ring = [[x, y], [x + q.dx * d * 1.5, y + q.dy * d * 1.5]];
        if (turn) p.push([x + q.dx * d * 1.5 - q.dy * d * turn, y + q.dy * d * 1.5 + q.dx * d * turn]);
        whole(k, w, p);
      };
      const every = (gap: number, f: (s: number) => void) => { const len = m1 - m0 - 16, c = Math.max(len > 0 ? 1 : 0, Math.floor(len / gap)); for (let k = 0; k < c; k++) f(m0 + 8 + ((k + 0.5) * len) / c); };
      if (e.bike === BIKE.shared) every(45, (s) => { if (b.fwd) { spot(s, -inR + Math.min(1.6, lw / 2), true, MARK.sharrow, 1); count("sharrows"); } if (b.back || (!e.bikeOneway && e.oneway > 0)) { spot(s, inL - Math.min(1.6, lw / 2), false, MARK.sharrow, 1); count("sharrows"); } });
      const bikeMid = (d: number[]) => (Math.min(...d) + Math.max(...d)) / 2;
      if (bikeR.length) every(45, (s) => { spot(s, -(b.right - bikeMid(bikeR)), e.oneway >= 0, MARK.bikeSymbol, 1); count("bike symbols"); });
      if (bikeL.length) every(45, (s) => { spot(s, b.left - bikeMid(bikeL), e.oneway > 0 ? e.bikeOneway !== 0 : false, MARK.bikeSymbol, 1); count("bike symbols"); });
      if (e.t["busway:right"] === "lane" || e.t["lanes:bus"] || e.t["lanes:psv"]) every(50, (s) => { if (b.fwd) spot(s, -inR + lw / 2, true, MARK.diamond, 1); count("reserved-lane diamonds"); });
      const arrows = (turns: string | undefined, fwd: boolean, c: number) => {
        const l = turns?.split("|");
        if (!l || l.length !== c || m1 - m0 < 25) return;
        l.forEach((t, k) => {
          const off = fwd ? -inR + lw * (c - 1 - k + 0.5) : inL - lw * (c - 1 - k + 0.5), s = fwd ? m1 - 7 : m0 + 7;
          for (const d of t.split(";")) { if (/left/.test(d)) spot(s, off, fwd, MARK.arrow, 1, 1); else if (/right/.test(d)) spot(s, off, fwd, MARK.arrow, 1, -1); else if (/through/.test(d)) spot(s, off, fwd, MARK.arrow, 1); else continue; count("arrows"); }
        });
      };
      arrows(e.t["turn:lanes"] ?? e.t["turn:lanes:forward"], true, b.fwd);
      arrows(e.t["turn:lanes:backward"], false, b.back);
    }
    for (const st of b.stops) {
      const q = pointAt(e.p, st.at), split = b.fwd && b.back ? -inR + lw * b.fwd : null;
      // from the middle of the street (or the far kerb of a one-way) to the kerb on the driver's right
      const kl = toKerb(r, q.x, q.y, -q.dy, q.dx), kr = toKerb(r, q.x, q.y, q.dy, -q.dx);
      if (kl < 0 || kr < 0 || r.at(q.x, q.y) === R_CROSS && st.sig === false && kl + kr > W + 8) continue;
      const L0 = Math.min(kl, b.left + 0.6) - 0.1, R0 = Math.min(kr, b.right + 0.6) - 0.1;
      const from = st.fwd ? split ?? L0 : split ?? -R0, to = st.fwd ? -R0 : L0;
      if (Math.abs(to - from) > 1.5) { whole(MARK.stop, st.sig ? 0.45 : 0.4, [[q.x - q.dy * from, q.y + q.dx * from], [q.x - q.dy * to, q.y + q.dx * to]]); count("stop lines"); }
    }
  }

  bikePaint(ground.lanes, r, put, count);
  // two-way tracks have a dashed yellow middle and a bike each way
  for (const e of streets.edges) {
    if (e.cls !== ROAD.bikeway) continue;
    const S = sample(e.p, 1.5);
    if (!S.some((q) => site.tileAt(q.x, q.y))) continue;
    let run: typeof S = [];
    const flush = () => {
      if (run.length > 4) {
        const wide = mid(run.map((q) => reach(q.x, q.y, -q.dy, q.dx) + reach(q.x, q.y, q.dy, -q.dx)));
        const line: Ring = run.map((q) => { const o = (reach(q.x, q.y, -q.dy, q.dx) - reach(q.x, q.y, q.dy, -q.dx)) / 2; return [q.x - q.dy * o, q.y + q.dx * o]; });
        const two = e.oneway === 0 && wide > 2.2, smooth = thin(line.map((p, i) => (i && i < line.length - 1 ? [(line[i - 1][0] + p[0] + line[i + 1][0]) / 3, (line[i - 1][1] + p[1] + line[i + 1][1]) / 3] as Pt : p)), 0.1);
        if (two) { put(MARK.centreDash, 0.1, smooth); count("track centre lines"); }
        const L = lengthOf(smooth);
        for (let s = 9; s < L - 4; s += 55) {
          const q = pointAt(smooth, s);
          for (const d of two ? [1, -1] : [e.oneway < 0 ? -1 : 1]) { const o = two ? -d * wide * 0.25 : 0, x = q.x - q.dy * o, y = q.y + q.dx * o; whole(MARK.bikeSymbol, 0.9, [[x, y], [x + q.dx * d * 1.5, y + q.dy * d * 1.5]]); count("bike symbols"); }
        }
      }
      run = [];
    };
    const reach = (x: number, y: number, dx: number, dy: number) => { let d = 0; while (d < 4 && r.at(x + dx * d, y + dy * d) === SURF.bikeway) d += 0.25; return d; };
    for (const q of S) if (r.at(q.x, q.y) === SURF.bikeway) run.push(q); else flush();
    flush();
  }
  return { blocks, cross };
}

/** The long sides of surveyed bike lanes that touch other roadway become white lines. */
function bikePaint(lanes: Lane[], r: Raster, put: (k: MarkKind, w: number, p: Ring) => void, count: (k: string, n?: number) => void) {
  for (const l of lanes) for (const ring of l.rings) {
    // long axis of the lane, from its farthest pair of corners
    let ax = 1, ay = 0, best = 0;
    for (const p of ring) { const d = Math.hypot(p[0] - ring[0][0], p[1] - ring[0][1]); if (d > best) { best = d; ax = (p[0] - ring[0][0]) / d; ay = (p[1] - ring[0][1]) / d; } }
    let run: Ring = [];
    const flush = () => { if (run.length > 1 && lengthOf(run) > 3) { put(MARK.bikeEdge, 0.12, thin(run, 0.05)); count("bike lane lines"); } run = []; };
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const a = ring[i], b = ring[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.01) continue;
      const dx = (b[0] - a[0]) / L, dy = (b[1] - a[1]) / L, k = Math.max(1, Math.round(L / 2));
      const straight = Math.abs(dx * ax + dy * ay) > 0.75 || (L < 2 && run.length > 0);
      for (let j = 0; j < k; j++) {
        const s = ((j + 0.5) / k) * L, x = a[0] + dx * s, y = a[1] + dy * s;
        const c1 = r.at(x - dy * 0.8, y + dx * 0.8), c2 = r.at(x + dy * 0.8, y - dx * 0.8);
        const open = (c1 === R_LANE && c2 === SURF.road) || (c2 === R_LANE && c1 === SURF.road);
        if (straight && open) { if (!run.length) run.push([a[0] + dx * ((j * L) / k), a[1] + dy * ((j * L) / k)]); run.push([a[0] + dx * (((j + 1) * L) / k), a[1] + dy * (((j + 1) * L) / k)]); } else flush();
      }
    }
    flush();
  }
}

/** Places to park, 5 m from corners and hydrants, clear of driveways, bus stops and crosswalks. */
export function kerbside(site: Site, blocks: Map<Edge, Block>, cross: Crossing[], keep: Array<{ x: number; y: number; r: number }>) {
  const { ground, stats } = site, r = ground.raster, g = new Grid<{ x: number; y: number; r: number }>(20);
  for (const k of keep) g.put(k.x, k.y, k.x, k.y, k);
  for (const c of cross) for (const [x, y] of [c.a, c.b]) g.put(x, y, x, y, { x, y, r: 5.5 });
  const cm = (v: number) => Math.round(v * 100);
  let total = 0;
  const taken = new Grid<Pt>(8);
  for (const [e, b] of blocks) {
    if (e.t.bridge === "yes" || e.t.tunnel === "yes") continue;
    const LEN = 5.9;
    for (const side of [1, -1] as const) {
      if (!(side > 0 ? b.parkL : b.parkR)) continue;
      const a0 = Math.max(b.s0, ...b.stops.filter((q) => !q.fwd).map((q) => q.at)) + 5, a1 = Math.min(b.s1, ...b.stops.filter((q) => q.fwd).map((q) => q.at)) - 5;
      // a car stands with its right side to the kerb, except on a one-way street's left
      const fwd = side < 0 ? e.oneway >= 0 : e.oneway > 0;
      for (let s = a0; s + LEN <= a1; ) {
        const q = pointAt(e.p, s + LEN / 2), nx = -q.dy * side, ny = q.dx * side;
        const at = (t: number) => { const c = pointAt(e.p, s + LEN / 2 + t); return toKerb(r, c.x, c.y, nx, ny); };
        const k0 = at(-LEN / 2 + 0.6), k1 = at(LEN / 2 - 0.6), k = Math.min(k0, k1);
        const base = side > 0 ? b.baseL : b.baseR, x = q.x + nx * (k - base - 1.1), y = q.y + ny * (k - base - 1.1);
        let ok = k0 > 1.4 && k1 > 1.4 && Math.abs(k0 - k1) < 0.7 && k < 13 && Math.abs(k - (side > 0 ? b.left : b.right)) < 2.2 && r.at(x, y) === SURF.road;
        if (ok) for (const t of [-2.4, -1.2, 0, 1.2, 2.4]) { // a lane or driveway opens here
          for (const o of [0.8, 2.6, 4]) { const c = r.at(q.x + q.dx * t + nx * (k + o), q.y + q.dy * t + ny * (k + o)); if (c === SURF.alley || c === SURF.greenAlley || c === SURF.parking || c === R_CROSS) ok = false; }
        }
        if (ok) for (const o of g.near(x, y, 14)) if (Math.hypot(o.x - x, o.y - y) < o.r + 1.4) { ok = false; break; }
        if (ok) for (const o of taken.near(x, y, 5)) if (Math.hypot(o[0] - x, o[1] - y) < 4) { ok = false; break; }
        if (!ok) { s += 1.5; continue; }
        const t = site.tileAt(x, y);
        if (t) {
          const d = fwd ? 1 : -1;
          t.park.push([cm(x - t.u * RIDE_TILE), cm(y - t.w * RIDE_TILE), Math.round(((Math.atan2(q.dx * d, q.dy * d) * 180) / Math.PI + 360) % 360), cm(LEN - 0.4)]);
          taken.put(x, y, x, y, [x, y]);
          total++;
          if (e.cls <= ROAD.secondary || (e.cls === ROAD.tertiary && seeded(hash(e.name)) < 0.5)) {
            const p = pointAt(e.p, s), z: Ring = [[p.x + nx * (k - base - 0.1), p.y + ny * (k - base - 0.1)], [p.x + nx * (k - base - 2.1), p.y + ny * (k - base - 2.1)]];
            if (r.at(z[1][0], z[1][1]) === SURF.road) t.mark.push({ k: MARK.parkingT, w: 10, p: z.flatMap(([a, c]) => [cm(a - t.u * RIDE_TILE), cm(c - t.w * RIDE_TILE)]) });
          }
        }
        s += LEN;
      }
    }
  }
  stats["parking slots"] = total;
}
