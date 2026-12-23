/**
 * Rides a line on its own: corners rounded, slower in turns, no harder on pedals and brakes than a calm rider.
 * Pure, like the physics.
 */
import { G, WHEELBASE } from "./physics";

/** metres per second: one number, one per point of the path, or by metres from the start */
export type SpeedProfile = number | ArrayLike<number> | ((metres: number) => number);

export interface Track {
  length: number;
  /** how fast the line can be ridden at `m`, m/s, corners and end included */
  limit(m: number): number;
  /** fills `out` with the place, heading (0 = north, clockwise) and curvature (1/m, right positive) at `m` */
  at(m: number, out: TrackPoint): TrackPoint;
}
export interface TrackPoint { x: number; z: number; heading: number; curve: number }

/** comfortable: sideways, pulling away, slowing down (m/s²) */
const SIDE = 2.1, GO = 0.95, STOP = 1.3;

export function createTrack(path: ArrayLike<number>, speed: SpeedProfile = 5.6): Track | null {
  /* clean points: no repeats */
  const px: number[] = [], pz: number[] = [], ps: number[] = [], v0: number[] = [];
  const own = typeof speed === "object" ? speed : null;
  for (let i = 0; i + 1 < path.length; i += 2) {
    const n = px.length, d = n ? Math.hypot(path[i] - px[n - 1], path[i + 1] - pz[n - 1]) : 1;
    if (!(d > 0.05)) continue;
    px.push(path[i]); pz.push(path[i + 1]); ps.push(n ? ps[n - 1] + d : 0); v0.push(own ? own[Math.min(own.length - 1, i >> 1)] : 0);
  }
  const L0 = ps[ps.length - 1] ?? 0;
  if (px.length < 2 || L0 < 1) return null;

  /* even steps of about a metre, then three soft passes that turn corners into bends */
  const N = Math.max(4, Math.round(L0)), n = N + 1, x = new Float64Array(n), z = new Float64Array(n), want = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++) {
    const s = (i / N) * L0;
    while (j < ps.length - 2 && ps[j + 1] < s) j++;
    const t = Math.min(1, (s - ps[j]) / (ps[j + 1] - ps[j]));
    x[i] = px[j] + (px[j + 1] - px[j]) * t; z[i] = pz[j] + (pz[j + 1] - pz[j]) * t;
    want[i] = typeof speed === "function" ? speed(s) : own ? v0[j] + (v0[j + 1] - v0[j]) * t : (speed as number);
  }
  const soften = (a: Float64Array) => {
    const b = new Float64Array(n);
    for (let i = 0; i < n; i++) { const r = Math.min(3, i, n - 1 - i); let s = 0; for (let k = -r; k <= r; k++) s += a[i + k]; b[i] = s / (2 * r + 1); }
    a.set(b);
  };
  for (let k = 0; k < 3; k++) { soften(x); soften(z); }

  const s = new Float64Array(n), h = new Float64Array(n), c = new Float64Array(n);
  for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]);
  // headings unrolled, so they can be blended
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), r = Math.atan2(x[b] - x[a], z[a] - z[b]);
    h[i] = i ? r + Math.round((h[i - 1] - r) / (2 * Math.PI)) * 2 * Math.PI : r;
  }
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); c[i] = (h[b] - h[a]) / Math.max(0.2, s[b] - s[a]); }
  soften(c);

  const lim = new Float32Array(n);
  for (let i = 0; i < n; i++) lim[i] = Math.min(Math.max(0.8, want[i] || 0.8), Math.sqrt(SIDE / Math.max(1e-4, Math.abs(c[i]))));
  lim[n - 1] = 0;
  for (let i = n - 2; i >= 0; i--) lim[i] = Math.min(lim[i], Math.sqrt(lim[i + 1] ** 2 + 2 * STOP * (s[i + 1] - s[i])));

  const length = s[n - 1];
  let at = 0;
  const find = (m: number) => { while (at > 0 && s[at] > m) at--; while (at < n - 2 && s[at + 1] < m) at++; return Math.min(1, Math.max(0, (m - s[at]) / Math.max(1e-6, s[at + 1] - s[at]))); };
  return {
    length,
    limit(m) { const t = find(m); return lim[at] + (lim[at + 1] - lim[at]) * t; },
    at(m, o) {
      const t = find(m), i = at;
      o.x = x[i] + (x[i + 1] - x[i]) * t; o.z = z[i] + (z[i + 1] - z[i]) * t;
      o.heading = h[i] + (h[i + 1] - h[i]) * t; o.curve = c[i] + (c[i + 1] - c[i]) * t;
      return o;
    },
  };
}

/** speed one step later on the way to `limit` */
export const pace = (v: number, limit: number, dt: number) => (v < limit ? Math.min(limit, v + GO * dt) : Math.max(limit, v - STOP * 1.6 * dt));
export const leanFor = (v: number, curve: number) => Math.atan((v * v * curve) / G);
export const steerFor = (curve: number) => Math.atan(WHEELBASE * curve);

/** something within reach of the front wheel: does it stand still for good, and how far to the right it wants the bike (metres, negative is left) */
export interface InTheWay { still: boolean; push: number }
/** seconds before a rider stops waiting and goes round */
const PATIENCE = 7;
/**
 * Manners of the bike that rides by itself. It waits for people and moving cars, passes what will never move (a parked car
 * beside the track), and after a while goes round anything: nobody waits behind a queue for ever.
 */
export function createManners() {
  let waited = 0, clear = 0;
  const m = {
    blocked: false,
    /** metres right of the line */
    side: 0,
    read(list: readonly InTheWay[], dt: number) {
      let push = 0;
      m.blocked = false;
      for (const h of list) {
        if (h.still || waited > PATIENCE) { if (Math.abs(h.push) > Math.abs(push)) push = h.push; } else m.blocked = true;
      }
      if (m.blocked) waited += dt;
      clear = list.length ? 0 : clear + dt;
      if (clear > 1.5) waited = 0;
      if (push) m.side = Math.max(-2.2, Math.min(2.2, m.side + Math.sign(push) * Math.min(Math.abs(push), 1.8 * dt)));
      else m.side -= Math.sign(m.side) * Math.min(Math.abs(m.side), 0.4 * dt);
    },
  };
  return m;
}
