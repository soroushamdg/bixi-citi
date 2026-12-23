/**
 * Street graph at run time: polylines, lookups and routes. The file holds decimetres with y north;
 * everything here answers in metres, three.js x and z (= −north).
 */
import { BIKE, ROAD, type StreetGraphFile } from "@/lib/ride/format";
import type { Graph } from "./types";

/** a segment is filed under every cell its box touches */
const CELL = 50;
/** where edge records start their inner points */
const PTS = 10;
/** a change of street costs as much as this many metres: fewer zigzags through the grid */
const TURN = 14;
/** a route may start or end this far from a street */
const SNAP = 600;

/** what a metre feels like on a bike: below 1 is worth a detour */
const BIKE_COST: Record<number, number> = {
  [ROAD.motorway]: 0, [ROAD.primary]: 1.8, [ROAD.secondary]: 1.4, [ROAD.tertiary]: 1.12, [ROAD.residential]: 1, [ROAD.service]: 1.35,
  [ROAD.alley]: 1.4, [ROAD.bikeway]: 0.68, [ROAD.path]: 0.9, [ROAD.pedestrian]: 1.7, [ROAD.steps]: 9,
};
const INFRA: Record<number, number> = { [BIKE.none]: 1, [BIKE.shared]: 0.92, [BIKE.lane]: 0.78, [BIKE.track]: 0.68 };
const CAR_COST: Record<number, number> = { [ROAD.motorway]: 0.7, [ROAD.primary]: 0.8, [ROAD.secondary]: 0.85, [ROAD.tertiary]: 0.95, [ROAD.residential]: 1.25, [ROAD.service]: 2.5 };
const MIN_COST = 0.68;

export function createGraph(file: StreetGraphFile): Graph {
  const E = file.e, nE = E.length, nN = file.n.length / 2;
  const nx = new Float32Array(nN), nz = new Float32Array(nN);
  for (let i = 0; i < nN; i++) { nx[i] = file.n[i * 2] / 10; nz[i] = -file.n[i * 2 + 1] / 10; }

  /* polylines, one shared buffer; line() hands out views */
  let total = 0;
  for (const e of E) total += e.length - PTS + 4;
  const xz = new Float32Array(total), len = new Float32Array(nE), lines: Float32Array[] = new Array(nE);
  let o = 0;
  for (let i = 0; i < nE; i++) {
    const e = E[i], s = o;
    xz[o++] = nx[e[0]]; xz[o++] = nz[e[0]];
    for (let k = PTS; k < e.length; k += 2) { xz[o++] = e[k] / 10; xz[o++] = -e[k + 1] / 10; }
    xz[o++] = nx[e[1]]; xz[o++] = nz[e[1]];
    const l = (lines[i] = xz.subarray(s, o));
    let d = 0;
    for (let k = 2; k < l.length; k += 2) d += Math.hypot(l[k] - l[k - 2], l[k + 1] - l[k - 1]);
    len[i] = d;
  }

  /* edges at each node */
  const at = new Uint32Array(nN + 1);
  for (const e of E) { at[e[0] + 1]++; if (e[1] !== e[0]) at[e[1] + 1]++; }
  for (let i = 0; i < nN; i++) at[i + 1] += at[i];
  const adj = new Uint32Array(at[nN]), fill = at.slice(0, nN);
  for (let i = 0; i < nE; i++) { adj[fill[E[i][0]]++] = i; if (E[i][1] !== E[i][0]) adj[fill[E[i][1]]++] = i; }
  const outs: Uint32Array[] = new Array(nN);
  for (let i = 0; i < nN; i++) outs[i] = adj.subarray(at[i], at[i + 1]);

  /* spatial grid over segments: edge and the index of the segment's first point */
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < total; i += 2) { x0 = Math.min(x0, xz[i]); x1 = Math.max(x1, xz[i]); z0 = Math.min(z0, xz[i + 1]); z1 = Math.max(z1, xz[i + 1]); }
  if (!total) x0 = z0 = x1 = z1 = 0;
  const cols = Math.floor((x1 - x0) / CELL) + 1, rows = Math.floor((z1 - z0) / CELL) + 1;
  const start = new Uint32Array(cols * rows + 1);
  const cells = (l: Float32Array, k: number, f: (c: number) => void) => {
    const i0 = Math.floor((Math.min(l[k], l[k + 2]) - x0) / CELL), i1 = Math.floor((Math.max(l[k], l[k + 2]) - x0) / CELL);
    const j0 = Math.floor((Math.min(l[k + 1], l[k + 3]) - z0) / CELL), j1 = Math.floor((Math.max(l[k + 1], l[k + 3]) - z0) / CELL);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * cols + i);
  };
  for (const l of lines) for (let k = 0; k + 3 < l.length; k += 2) cells(l, k, (c) => { start[c + 1]++; });
  for (let i = 0; i < cols * rows; i++) start[i + 1] += start[i];
  const segE = new Uint32Array(start[cols * rows]), segK = new Uint16Array(segE.length), put = start.slice(0, cols * rows);
  for (let e = 0; e < nE; e++) { const l = lines[e]; for (let k = 0; k + 3 < l.length; k += 2) cells(l, k, (c) => { segE[put[c]] = e; segK[put[c]++] = k; }); }

  const nearest: Graph["nearest"] = (x, z, max = 100, accept) => {
    const ci = Math.floor((x - x0) / CELL), cj = Math.floor((z - z0) / CELL), R = Math.ceil(max / CELL) + 1;
    let bd = max * max, be = -1, bk = 0, bt = 0;
    // rings of cells outwards; stop once a ring lies wholly beyond the best
    for (let r = 0; r <= R; r++) {
      if (r > 1 && ((r - 1) * CELL) ** 2 > bd) break;
      for (let j = cj - r; j <= cj + r; j++) {
        if (j < 0 || j >= rows) continue;
        const step = Math.abs(j - cj) === r || r === 0 ? 1 : 2 * r;
        for (let i = ci - r; i <= ci + r; i += step) {
          if (i < 0 || i >= cols) continue;
          const c = j * cols + i;
          for (let s = start[c]; s < start[c + 1]; s++) {
            const e = segE[s], l = lines[e], k = segK[s], ax = l[k], az = l[k + 1], ex = l[k + 2] - ax, ez = l[k + 3] - az;
            const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
            const dx = ax + ex * t - x, dz = az + ez * t - z, d = dx * dx + dz * dz;
            if (d < bd && (!accept || accept(e))) { bd = d; be = e; bk = k; bt = t; }
          }
        }
      }
    }
    if (be < 0) return null;
    const l = lines[be];
    let along = 0;
    for (let k = 2; k <= bk; k += 2) along += Math.hypot(l[k] - l[k - 2], l[k + 1] - l[k - 1]);
    return { edge: be, at: along + bt * Math.hypot(l[bk + 2] - l[bk], l[bk + 3] - l[bk + 1]), d: Math.sqrt(bd) };
  };

  /* ---------- routes ---------- */
  interface Net { /** cost of a whole edge, ∞ when closed that way */ ab: Float32Array; ba: Float32Array; main: Uint8Array }
  const nets: { bike?: Net; car?: Net } = {};
  const net = (mode: "bike" | "car"): Net => {
    if (nets[mode]) return nets[mode];
    const ab = new Float32Array(nE).fill(Infinity), ba = new Float32Array(nE).fill(Infinity);
    for (let i = 0; i < nE; i++) {
      const e = E[i], k = mode === "bike" ? BIKE_COST[e[2]] * (e[2] === ROAD.bikeway ? 1 : INFRA[e[6]] ?? 1) : CAR_COST[e[2]], one = mode === "bike" ? e[5] : e[4];
      if (!k) continue;
      const c = Math.max(MIN_COST, k) * len[i];
      if (one >= 0) ab[i] = c;
      if (one <= 0) ba[i] = c;
    }
    return (nets[mode] = { ab, ba, main: mainPart(ab, ba) });
  };
  /** nodes that can reach, and be reached from, the bulk of the city: routes start and end only there */
  const mainPart = (ab: Float32Array, ba: Float32Array): Uint8Array => {
    // the biggest flood from a few seeds, then forwards ∩ backwards
    const flood = (seed: number, back: boolean) => {
      const seen = new Uint8Array(nN), q = [seed];
      seen[seed] = 1;
      while (q.length) {
        const n = q.pop()!;
        for (const e of outs[n]) {
          const fwd = E[e][0] === n, m = fwd ? E[e][1] : E[e][0];
          if (!seen[m] && (fwd !== back ? ab[e] : ba[e]) < Infinity) { seen[m] = 1; q.push(m); }
        }
      }
      return seen;
    };
    let best = new Uint8Array(nN), size = -1;
    for (let k = 0; k < 7 && nN; k++) {
      const s = Math.floor(((k + 0.5) / 7) * nN);
      if (best[s]) continue;
      const f = flood(s, false), b = flood(s, true);
      let c = 0;
      for (let i = 0; i < nN; i++) c += f[i] &= b[i];
      if (c > size) { size = c; best = f; }
      if (c > nN / 2) break;
    }
    return best;
  };

  const g = new Float32Array(nN), from = new Int32Array(nN), mark = new Uint32Array(nN), shut = new Uint32Array(nN);
  let run = 0, heapN = 0, heap = new Uint32Array(4096), key = new Float32Array(4096);
  const push = (n: number, k: number) => {
    if (heapN === heap.length) { const h = new Uint32Array(heapN * 2), kk = new Float32Array(heapN * 2); h.set(heap); kk.set(key); heap = h; key = kk; }
    let i = heapN++;
    while (i) { const p = (i - 1) >> 1; if (key[p] <= k) break; heap[i] = heap[p]; key[i] = key[p]; i = p; }
    heap[i] = n; key[i] = k;
  };
  const pop = () => {
    const top = heap[0], n = heap[--heapN], k = key[heapN];
    let i = 0;
    for (;;) { let c = i * 2 + 1; if (c >= heapN) break; if (c + 1 < heapN && key[c + 1] < key[c]) c++; if (key[c] >= k) break; heap[i] = heap[c]; key[i] = key[c]; i = c; }
    heap[i] = n; key[i] = k;
    return top;
  };
  /** points of an edge between two places along it, in travel order */
  const slice = (out: number[], e: number, s0: number, s1: number) => {
    const l = lines[e], lo = Math.min(s0, s1), hi = Math.max(s0, s1), part: number[] = [];
    let d = 0;
    for (let k = 0; k + 3 < l.length; k += 2) {
      const L = Math.hypot(l[k + 2] - l[k], l[k + 3] - l[k + 1]), a = Math.max(0, lo - d), b = Math.min(L, hi - d);
      if (b >= a && L > 0) {
        if (!part.length) part.push(l[k] + ((l[k + 2] - l[k]) * a) / L, l[k + 1] + ((l[k + 3] - l[k + 1]) * a) / L);
        part.push(l[k] + ((l[k + 2] - l[k]) * b) / L, l[k + 1] + ((l[k + 3] - l[k + 1]) * b) / L);
      }
      d += L;
    }
    const n = part.length / 2;
    for (let i = 0; i < n; i++) {
      const j = s0 <= s1 ? i : n - 1 - i, m = out.length;
      if (m && Math.hypot(out[m - 2] - part[j * 2], out[m - 1] - part[j * 2 + 1]) < 0.05) continue;
      out.push(part[j * 2], part[j * 2 + 1]);
    }
  };

  const route: Graph["route"] = (ax, az, bx, bz, mode = "bike") => {
    const { ab, ba, main } = net(mode), open = (e: number) => main[E[e][0]] === 1 && main[E[e][1]] === 1 && (ab[e] < Infinity || ba[e] < Infinity) && E[e][2] !== ROAD.steps;
    const s = nearest(ax, az, SNAP, open), t = nearest(bx, bz, SNAP, open);
    if (!s || !t) return null;
    const out: number[] = [], se = s.edge, te = t.edge;
    if (se === te && (t.at >= s.at ? ab[se] : ba[se]) < Infinity) { slice(out, se, s.at, t.at); return out.length >= 4 ? new Float32Array(out) : new Float32Array([ax, az, bx, bz]); }
    run++; heapN = 0;
    const [tx, tz] = [bx, bz], h = (n: number) => Math.max(0, Math.hypot(nx[n] - tx, nz[n] - tz) - t.d) * MIN_COST;
    const reach = (n: number, c: number, e: number) => { if (mark[n] !== run || c < g[n]) { mark[n] = run; g[n] = c; from[n] = e; push(n, c + h(n)); } };
    const [sa, sb] = E[se], [ta, tb] = E[te], SL = len[se] || 1, TL = len[te] || 1;
    if (ab[se] < Infinity) reach(sb, ab[se] * (1 - s.at / SL), -1);
    if (ba[se] < Infinity) reach(sa, ba[se] * (s.at / SL), -1);
    // the last stretch, from either end of the target's street
    let best = Infinity, end = -1;
    while (heapN) {
      if (key[0] >= best) break;
      const n = pop();
      if (shut[n] === run) continue;
      shut[n] = run;
      if (n === ta && g[n] + ab[te] * (t.at / TL) < best) { best = g[n] + ab[te] * (t.at / TL); end = n; }
      if (n === tb && g[n] + ba[te] * (1 - t.at / TL) < best) { best = g[n] + ba[te] * (1 - t.at / TL); end = n; }
      const came = E[from[n] < 0 ? se : from[n]][3], o = outs[n];
      for (let i = 0; i < o.length; i++) {
        const e = o[i], fwd = E[e][0] === n, m = fwd ? E[e][1] : E[e][0], c = fwd ? ab[e] : ba[e];
        if (c === Infinity || shut[m] === run) continue;
        reach(m, g[n] + c + (E[e][3] === came ? 0 : TURN), e);
      }
    }
    if (end < 0) return null;
    const back: number[] = [];
    let n = end;
    while (from[n] >= 0) { const e = from[n]; back.push(e); n = E[e][0] === n ? E[e][1] : E[e][0]; }
    slice(out, se, s.at, n === sb && ab[se] < Infinity ? len[se] : 0);
    for (let i = back.length - 1; i >= 0; i--) { const e = back[i], fwd = E[e][0] === n; slice(out, e, fwd ? 0 : len[e], fwd ? len[e] : 0); n = fwd ? E[e][1] : E[e][0]; }
    slice(out, te, end === ta ? 0 : len[te], t.at);
    return new Float32Array(out);
  };

  return { file, line: (e) => lines[e], length: (e) => len[e], out: (n) => outs[n], nodePos: (n) => [nx[n], nz[n]], nearest, route };
}
