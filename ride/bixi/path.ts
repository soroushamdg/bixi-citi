/**
 * From a route on the street graph to a line somebody could have ridden: on the right-hand side, corners cut round,
 * and a timetable that takes exactly as long as the real ride did. The streets and the pace are our guess.
 */
import { ROAD } from "@/lib/ride/format";
import type { Graph } from "../core/types";
import { createTrack, type Track } from "../player/autopilot";

type Roads = Pick<Graph, "nearest" | "file">;

/** how far right of the middle a bike keeps: clear of parked cars, near the middle of a path */
export function keepRight(kind: number, width: number): number {
  if (kind === ROAD.alley || kind === ROAD.service || kind === ROAD.pedestrian) return 0.6;
  if (kind === ROAD.bikeway || kind === ROAD.path || kind === ROAD.steps) return Math.min(0.8, width / 4);
  return Math.min(5, Math.max(0.9, width / 2 - 3));
}

/** route (x, z pairs along the middle of streets) → where the wheels go; `start` and `end` are joined on */
export function lanePath(roads: Roads, route: ArrayLike<number>, start?: { x: number; z: number }, end?: { x: number; z: number }): Float32Array {
  const px: number[] = [], pz: number[] = [];
  for (let i = 0; i + 1 < route.length; i += 2) if (!px.length || Math.hypot(route[i] - px[px.length - 1], route[i + 1] - pz[pz.length - 1]) > 0.3) { px.push(route[i]); pz.push(route[i + 1]); }
  const n = px.length, out: number[] = [];
  if (start) out.push(start.x, start.z);
  if (n >= 2) {
    const E = roads.file.e, off: number[] = [], ux: number[] = [], uz: number[] = [];
    for (let i = 0; i + 1 < n; i++) {
      const dx = px[i + 1] - px[i], dz = pz[i + 1] - pz[i], l = Math.hypot(dx, dz), hit = roads.nearest((px[i] + px[i + 1]) / 2, (pz[i] + pz[i + 1]) / 2, 6), e = hit && E[hit.edge];
      ux.push(dx / l); uz.push(dz / l); off.push(e ? keepRight(e[2], e[8] / 10) : 0.8);
    }
    let lx = NaN, lz = NaN;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 2, i), nx = -uz[a] - uz[b], nz = ux[a] + ux[b], l = Math.hypot(nx, nz), o = (off[a] + off[b]) / 2;
      // where the two offset sides meet; a U-turn has no such point
      const k = l > 0.5 ? Math.min(2, 2 / l) * o / l : 0, x = px[i] + nx * k, z = pz[i] + nz * k;
      // short pieces inside a tight bend would run backwards
      if (i && (x - lx) * ux[a] + (z - lz) * uz[a] < 0.2) continue;
      // the first and last corners must not lead behind the dock
      if (i === 0 && start && n > 2 && (x - start.x) * ux[0] + (z - start.z) * uz[0] < -1) { lx = x; lz = z; continue; }
      if (i === n - 1 && end && n > 2 && (end.x - x) * ux[a] + (end.z - z) * uz[a] < -1) continue;
      out.push((lx = x), (lz = z));
    }
  }
  if (end) out.push(end.x, end.z);
  return new Float32Array(out);
}

export interface Timed { track: Track; seconds: number; /** metres ridden after `t` seconds */ metres(t: number): number }

const STEP = 2, FASTEST = 9.5, SLOWEST = 1.6, GO = 0.8;
/** a pace that covers the line in exactly `seconds`; null when nobody rides that fast or that slowly */
export function timed(path: ArrayLike<number>, seconds: number): Timed | null {
  const track = createTrack(path, FASTEST);
  if (!track) return null;
  const n = Math.max(2, Math.ceil(track.length / STEP) + 1), ds = track.length / (n - 1), lim = new Float32Array(n), at = new Float64Array(n);
  for (let i = 0; i < n; i++) lim[i] = track.limit(i * ds);
  const run = (cruise: number) => {
    let v = 0.9, t = 0;
    for (let i = 1; i < n; i++) {
      const w = Math.max(0.7, Math.min(cruise, lim[i], Math.sqrt(v * v + 2 * GO * ds)));
      t += (2 * ds) / (v + w); v = w; at[i] = t;
    }
    return t;
  };
  let a = SLOWEST, b = FASTEST;
  if (run(b) > seconds * 1.03 || run(a) < seconds) return null;
  for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (run(m) > seconds) a = m; else b = m; }
  const k = seconds / run(b);
  let h = 1;
  return {
    track, seconds,
    metres(t) {
      const u = t / k;
      if (u <= 0) return 0;
      if (u >= at[n - 1]) return track.length;
      while (h > 1 && at[h - 1] > u) h--;
      while (h < n - 1 && at[h] < u) h++;
      return (h - 1 + (u - at[h - 1]) / (at[h] - at[h - 1])) * ds;
    },
  };
}
