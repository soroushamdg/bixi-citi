/**
 * The roads as drivers see them: links between junctions, each with a direction and lanes, made from the
 * street graph. Mid-block points are merged away and the little squares where divided roads cross become one
 * junction, so a car plans "along this street, then left" and never stops inside a crossing.
 *
 * Space: three.js x, z. A lateral offset is positive to the right of travel.
 */
import { ROAD } from "@/lib/ride/format";
import { axisOf, phaseAt, type SignalState } from "../build/street/signals";
import type { Graph } from "../core/types";

export interface Link {
  id: number; from: Junction; to: Junction;
  /** x, z pairs in the direction of travel, distance to each point, and a smoothed unit tangent there */
  p: Float32Array; at: Float32Array; t: Float32Array; length: number;
  cls: number; name: number; /** m/s */ limit: number; width: number; oneway: boolean; bike: number;
  /** lanes this way, and in the whole carriageway */
  n: number; all: number;
  /** centre of each lane, 0 = rightmost */
  off: Float32Array;
  /** room to the sides of the middle line that moving traffic may use */
  inR: number; inL: number; kerbR: number; kerbL: number;
  /** measured so far: inner edge of parked cars, and of a painted bike lane; ∞ when there is none */
  parkR: number; parkL: number; bikeR: number; bikeL: number;
  /** where traffic enters and where it stops */
  s0: number; s1: number;
  /** drives the other way on the same road */
  twin: Link | null;
  /** a stop sign, or a smaller street meeting a bigger one */
  stop: boolean;
  heading1: number; heading0: number;
  /** graph edges it was made from */
  edges: number[];
  tuned: boolean;
}
export interface Junction { id: number; x: number; z: number; in: Link[]; out: Link[]; signal: boolean; /** node whose clock it runs on */ node: number; ref: number; r: number }
/** the way across a junction from a lane to a lane */
export interface Conn { id: number; a: Link; la: number; b: Link; lb: number; p: Float32Array; at: Float32Array; length: number; /** −1 left, 0 ahead, 1 right, 2 back */ turn: number; vmax: number }

interface Chain { a: number; b: number; p: number[]; len: number; one: number; cls: number; name: number; kmh: number; width: number; lanes: number; bike: number; edges: number[] }

const N = 13;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const lenOf = (p: ArrayLike<number>) => { let d = 0; for (let i = 2; i < p.length; i += 2) d += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return d; };

export class Net {
  readonly links: Link[] = [];
  readonly junctions: Junction[] = [];
  /** graph edge → links along it, or an empty list */
  readonly byEdge: Link[][];
  /** traffic-light node → junction */
  readonly byNode = new Map<number, Junction>();
  private conns = new Map<number, Conn>(); private clash = new Map<number, boolean>(); private nConn = 0;

  constructor(readonly graph: Graph, inside?: (x: number, z: number) => boolean) {
    const f = graph.file, nN = f.n.length / 2, sig = new Uint8Array(nN);
    for (const s of f.sig) sig[s] = 1;
    let chains: Chain[] = [];
    f.e.forEach((e, i) => {
      if (e[2] < ROAD.primary || e[2] > ROAD.residential || e[0] === e[1]) return;
      const l = graph.line(i);
      if (inside && !inside(l[0], l[1])) return;
      // some recorded widths are only the part between parked cars
      chains.push({ a: e[0], b: e[1], p: Array.from(l), len: graph.length(i), one: e[4], cls: e[2], name: e[3], kmh: e[9], width: Math.max(e[8] / 10, e[4] ? 5 : 7.4), lanes: e[7], bike: e[6], edges: [i] });
    });
    // nodes gather in clusters
    const up = Int32Array.from({ length: nN }, (_, i) => i), find = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    const box = new Map<number, [number, number, number, number]>(), boxOf = (n: number) => { let b = box.get(n); if (!b) { const [x, z] = graph.nodePos(n); box.set(n, (b = [x, z, x, z])); } return b; };
    const straighten = () => {
      const at = new Map<number, Chain[]>();
      const add = (n: number, c: Chain) => { const l = at.get(n); if (l) l.push(c); else at.set(n, [c]); };
      for (const c of chains) { c.a = find(c.a); c.b = find(c.b); }
      chains = chains.filter((c) => c.a !== c.b || c.len > 70);
      for (const c of chains) { add(c.a, c); if (c.b !== c.a) add(c.b, c); }
      const gone = new Set<Chain>();
      for (const [n, l] of at) {
        if (l.length !== 2 || sig[n]) continue;
        const [c, d] = l;
        if (c === d || c.a === c.b || d.a === d.b || gone.has(c) || gone.has(d)) continue;
        // turn both so that they run c → n → d
        const flow = (x: Chain, end: boolean) => ((end ? x.b === n : x.a === n) ? x.one : -x.one);
        if (flow(c, true) !== flow(d, false)) continue;
        const cp = c.b === n ? c.p : flip(c.p), dp = d.a === n ? d.p : flip(d.p), big = c.len >= d.len ? c : d;
        const m: Chain = { ...big, a: c.b === n ? c.a : c.b, b: d.a === n ? d.b : d.a, p: join(cp, dp), len: 0, one: flow(c, true), edges: [...c.edges, ...d.edges], lanes: Math.min(c.lanes, d.lanes), width: Math.min(c.width, d.width) };
        m.len = lenOf(m.p);
        gone.add(c); gone.add(d);
        for (const e of [m.a, m.b]) { const q = at.get(e)!; for (const o of [c, d]) { const k = q.indexOf(o); if (k >= 0) q.splice(k, 1); } q.push(m); }
        chains.push(m);
      }
      if (gone.size) chains = chains.filter((c) => !gone.has(c));
    };
    straighten();
    for (let pass = 0; pass < 3; pass++) {
      const short = chains.filter((c) => c.a !== c.b).sort((p, q) => p.len - q.len);
      for (const c of short) {
        const a = find(c.a), b = find(c.b);
        if (a === b) continue;
        const lit = sig[a] && sig[b];
        if (c.len > (lit ? 34 : 15)) continue;
        const A = boxOf(a), B = boxOf(b), m: [number, number, number, number] = [Math.min(A[0], B[0]), Math.min(A[1], B[1]), Math.max(A[2], B[2]), Math.max(A[3], B[3])];
        if (Math.hypot(m[2] - m[0], m[3] - m[1]) > 46) continue;
        up[b] = a; sig[a] |= sig[b]; box.set(a, m);
      }
      straighten();
    }

    /* junctions and links */
    const js = new Map<number, Junction>();
    const jOf = (n: number) => {
      let j = js.get(n);
      if (!j) { const b = boxOf(n); js.set(n, (j = { id: this.junctions.length, x: (b[0] + b[2]) / 2, z: (b[1] + b[3]) / 2, in: [], out: [], signal: !!sig[n], node: n, ref: 0, r: 0 })); this.junctions.push(j); }
      return j;
    };
    this.byEdge = Array.from({ length: f.e.length }, () => []);
    const make = (c: Chain, back: boolean): Link => {
      const p = new Float32Array(back ? flip(c.p) : c.p), n = p.length / 2, at = new Float32Array(n), t = new Float32Array(n * 2);
      for (let i = 1; i < n; i++) at[i] = at[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]);
      for (let i = 0; i < n; i++) {
        let x = 0, z = 0;
        for (const k of [i, i + 1]) { if (k < 1 || k >= n) continue; const dx = p[k * 2] - p[k * 2 - 2], dz = p[k * 2 + 1] - p[k * 2 - 1], d = Math.hypot(dx, dz) || 1; x += dx / d; z += dz / d; }
        const d = Math.hypot(x, z) || 1; t[i * 2] = x / d; t[i * 2 + 1] = z / d;
      }
      const oneway = c.one !== 0, all = oneway ? Math.max(1, c.lanes) : Math.max(2, c.lanes), mine = oneway ? all : Math.max(1, Math.floor(all / 2));
      const l: Link = {
        id: this.links.length, from: jOf(back ? c.b : c.a), to: jOf(back ? c.a : c.b), p, at, t, length: at[n - 1], cls: c.cls, name: c.name, limit: Math.min(c.kmh || 40, 50) / 3.6, width: c.width, oneway, bike: c.bike,
        n: Math.min(mine, 4), all, off: new Float32Array(Math.min(mine, 4)), inR: 0, inL: 0, kerbR: c.width / 2, kerbL: c.width / 2, parkR: Infinity, parkL: Infinity, bikeR: Infinity, bikeL: Infinity,
        s0: 0, s1: at[n - 1], twin: null, stop: false, heading0: Math.atan2(t[0], -t[1]), heading1: Math.atan2(t[n * 2 - 2], -t[n * 2 - 1]), edges: c.edges, tuned: false,
      };
      this.links.push(l); l.from.out.push(l); l.to.in.push(l);
      for (const e of c.edges) this.byEdge[e].push(l);
      return l;
    };
    for (const c of chains) {
      if (c.p.length < 4 || c.len < 4) continue;
      const a = c.one >= 0 ? make(c, false) : null, b = c.one <= 0 ? make(c, true) : null;
      if (a && b) { a.twin = b; b.twin = a; }
    }
    for (const l of this.links) this.lanes(l, l.cls >= ROAD.tertiary && l.width > 7);
    for (const j of this.junctions) this.shape(j);
    for (const s of f.sig) { const j = js.get(find(s)); if (j) this.byNode.set(s, j); }
  }

  /** share the carriageway out; `park` guesses rows of parked cars until they are measured */
  lanes(l: Link, park = false) {
    const guess = !park ? 0.35 : l.oneway || l.width > 10.4 ? 2.15 : l.width > 8.6 ? 1.2 : 0.35;
    const side = (kerb: number, p: number, b: number) => Math.max(1.35, Math.min(p < Infinity ? p - 0.15 : kerb - guess, b < Infinity ? b - 0.1 : Infinity));
    l.inR = side(l.kerbR, l.parkR, l.bikeR);
    l.inL = side(l.kerbL, l.parkL, l.bikeL);
    const w = (l.inL + l.inR) / l.all, fit = w >= 2.45 ? l.n : Math.max(1, Math.min(l.n, Math.floor(l.oneway ? (l.inL + l.inR) / 2.45 : l.inR / 2.45))), lw = Math.min(w, 3.7);
    for (let k = 0; k < l.n; k++) {
      if (fit === l.n) l.off[k] = l.all === 1 ? (l.inR - l.inL) / 2 : l.inR - w * k - Math.max(w / 2, Math.min(lw / 2, w / 2));
      else l.off[k] = l.oneway ? (l.inR - l.inL) / 2 : Math.max(l.inR - 1.35, 0.95);
    }
    // a narrow two-way street: keep right of the middle at least by half a car
    if (!l.oneway && l.n === 1) l.off[0] = Math.max(l.off[0], Math.min(1.3, Math.max(1.02, l.inR - 0.95)));
    // fewer lanes than recorded fit between the parked cars
    if (fit < l.n) { l.n = fit; l.off = l.off.slice(0, fit); if (l.oneway && fit > 1) for (let k = 0; k < fit; k++) l.off[k] = l.inR - ((l.inL + l.inR) / fit) * (k + 0.5); }
  }

  private shape(j: Junction) {
    const all = [...j.in, ...j.out], streets = new Set(all.map((l) => (l.twin ? Math.min(l.id, l.twin.id) : l.id)));
    let best: Link | null = null;
    for (const l of all) if (!best || l.cls < best.cls || (l.cls === best.cls && l.width > best.width)) best = l;
    if (!best) return;
    j.ref = best.to === j ? best.heading1 : best.heading0;
    const minCls = best.cls;
    for (const l of all) {
      const into = l.to === j, h = into ? l.heading1 : l.heading0;
      // half the widest street that crosses, measured from the junction's middle, plus the crosswalk
      let w = 0;
      for (const o of all) { const a = Math.abs(Math.sin((o.to === j ? o.heading1 : o.heading0) - h)); if (a > 0.45) w = Math.max(w, Math.min(o.width / 2, 11)); }
      if (streets.size < 2 || !w) w = streets.size > 2 ? 3 : 0.5;
      const n = l.p.length, ex = into ? l.p[n - 2] : l.p[0], ez = into ? l.p[n - 1] : l.p[1], tx = into ? l.t[n - 2] : -l.t[0], tz = into ? l.t[n - 1] : -l.t[1];
      const past = (j.x - ex) * tx + (j.z - ez) * tz; // how far the middle lies beyond the end of the line
      const cut = Math.max(0.5, Math.min(l.length * 0.42, w + (streets.size > 2 || j.signal ? 4.6 : 0) - Math.max(-3, past)));
      if (into) l.s1 = l.length - cut; else l.s0 = Math.min(cut, l.length * 0.42);
      j.r = Math.max(j.r, w + 4);
      if (into) l.stop = !j.signal && streets.size > 2 && (l.cls > minCls || minCls >= ROAD.residential);
    }
  }

  /** what a light shows drivers arriving on `heading` */
  phase(j: Junction, heading: number, t: number): SignalState { return phaseAt(j.node, axisOf(heading, j.ref), t); }

  /** position, heading at s along a link, `off` metres right of its middle; result in `out` as x, z, tx, tz */
  place(l: Link, s: number, off: number, out: Float32Array | number[]) {
    const at = l.at, n = at.length;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at[m] <= s) lo = m; else hi = m; }
    const d = at[hi] - at[lo] || 1, k = (s - at[lo]) / d, kk = Math.max(0, Math.min(1, k));
    let tx = l.t[lo * 2] + (l.t[hi * 2] - l.t[lo * 2]) * kk, tz = l.t[lo * 2 + 1] + (l.t[hi * 2 + 1] - l.t[lo * 2 + 1]) * kk;
    const q = Math.hypot(tx, tz) || 1; tx /= q; tz /= q;
    // right of travel is (−tz, tx) with z south
    out[0] = l.p[lo * 2] + (l.p[hi * 2] - l.p[lo * 2]) * k - tz * off;
    out[1] = l.p[lo * 2 + 1] + (l.p[hi * 2 + 1] - l.p[lo * 2 + 1]) * k + tx * off;
    out[2] = tx; out[3] = tz;
  }
  along(c: Conn, s: number, out: Float32Array | number[]) {
    const at = c.at;
    let i = 1;
    while (i < N - 1 && at[i] < s) i++;
    const k = (s - at[i - 1]) / (at[i] - at[i - 1] || 1), p = c.p, x = p[i * 2] - p[i * 2 - 2], z = p[i * 2 + 1] - p[i * 2 - 1], d = Math.hypot(x, z) || 1;
    out[0] = p[i * 2 - 2] + x * k; out[1] = p[i * 2 - 1] + z * k; out[2] = x / d; out[3] = z / d;
  }

  conn(a: Link, la: number, b: Link, lb: number): Conn {
    const key = (a.id * 4 + la) * 262144 + b.id * 4 + lb;
    let c = this.conns.get(key);
    if (c) return c;
    const A = [0, 0, 0, 0], B = [0, 0, 0, 0];
    this.place(a, a.s1, a.off[la], A); this.place(b, b.s0, b.off[lb], B);
    const d = Math.hypot(B[0] - A[0], B[1] - A[1]), dh = wrap(Math.atan2(B[2], -B[3]) - Math.atan2(A[2], -A[3])), back = b === a.twin || Math.abs(dh) > 2.7;
    const k = back ? Math.max(4, d * 1.2) : d * (0.36 + 0.06 * Math.min(1, Math.abs(dh))), p = new Float32Array(N * 2), at = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1), u = 1 - t, w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t;
      p[i * 2] = A[0] * w0 + (A[0] + A[2] * k) * w1 + (B[0] - B[2] * k) * w2 + B[0] * w3;
      p[i * 2 + 1] = A[1] * w0 + (A[1] + A[3] * k) * w1 + (B[1] - B[3] * k) * w2 + B[1] * w3;
      if (i) at[i] = at[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]);
    }
    let bend = 0;
    for (let i = 2; i < N; i++) {
      const h = Math.abs(wrap(Math.atan2(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]) - Math.atan2(p[i * 2 - 2] - p[i * 2 - 4], p[i * 2 - 1] - p[i * 2 - 3])));
      bend = Math.max(bend, h / Math.max(0.3, (at[i] - at[i - 2]) / 2));
    }
    c = { id: this.nConn++, a, la, b, lb, p, at, length: at[N - 1], turn: back ? 2 : dh > 0.5 ? 1 : dh < -0.5 ? -1 : 0, vmax: Math.max(2.2, Math.min(14, Math.sqrt(2.3 / Math.max(bend, 1e-3)))) };
    this.conns.set(key, c);
    return c;
  }
  /** do two ways across a junction touch? Cars from one lane follow each other instead */
  clashes(c: Conn, d: Conn): boolean {
    if (c === d || (c.a === d.a && c.la === d.la)) return false;
    const key = c.id < d.id ? c.id * 1048576 + d.id : d.id * 1048576 + c.id;
    let r = this.clash.get(key);
    if (r === undefined) {
      r = false;
      for (let i = 0; i < N && !r; i++) for (let j = 0; j < N - 1; j++) {
        const ax = d.p[j * 2], az = d.p[j * 2 + 1], ex = d.p[j * 2 + 2] - ax, ez = d.p[j * 2 + 3] - az, t = Math.max(0, Math.min(1, ((c.p[i * 2] - ax) * ex + (c.p[i * 2 + 1] - az) * ez) / (ex * ex + ez * ez || 1)));
        if (Math.hypot(ax + ex * t - c.p[i * 2], az + ez * t - c.p[i * 2 + 1]) < 2.5) { r = true; break; }
      }
      this.clash.set(key, r);
    }
    return r;
  }
  /** lane positions changed: forget what was worked out from them */
  forget(l: Link) { for (const [k, c] of this.conns) if (c.a === l || c.b === l) this.conns.delete(k); }

  /** where a place lies on a link: distance along, and to the right */
  project(l: Link, x: number, z: number): { s: number; off: number } {
    let bd = Infinity, s = 0, off = 0;
    for (let i = 1; i < l.at.length; i++) {
      const ax = l.p[i * 2 - 2], az = l.p[i * 2 - 1], ex = l.p[i * 2] - ax, ez = l.p[i * 2 + 1] - az, L = l.at[i] - l.at[i - 1] || 1, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (L * L)));
      const dx = x - ax - ex * t, dz = z - az - ez * t, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; s = l.at[i - 1] + L * t; off = (-dx * ez + dz * ex) / L; }
    }
    return { s, off };
  }
}
const flip = (p: number[]) => { const o: number[] = []; for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i], p[i + 1]); return o; };
const join = (a: number[], b: number[]) => { const n = a.length; return Math.hypot(a[n - 2] - b[0], a[n - 1] - b[1]) < 0.1 ? [...a, ...b.slice(2)] : [...a, ...b]; };
