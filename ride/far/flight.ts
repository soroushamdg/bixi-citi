/** The sums behind the map and its flights: pure, so they can be tested. */
import type { RideTerrain } from "@/lib/ride/terrain";
import { heightAt } from "@/lib/ride/terrain";

export interface Spot { x: number; z: number; /** radians, clockwise from north */ heading: number }
const TAU = Math.PI * 2;
export const wrap = (a: number) => a - Math.round(a / TAU) * TAU;
export const ease = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * k * (k * (k * 6 - 15) + 10); };

/**
 * A place on a street `at` metres along its line: on the right-hand side, facing the way bikes go (oneway 1 = along
 * the line, −1 = against it). On a two-way street `facing` picks the side; without it the line's own direction counts.
 */
export function standOn(line: ArrayLike<number>, at: number, oneway: number, width: number, facing?: number): Spot {
  let run = 0, i = 2;
  for (; i < line.length - 2; i += 2) { const d = Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]); if (run + d >= at) break; run += d; }
  const dx = line[i] - line[i - 2], dz = line[i + 1] - line[i - 1], L = Math.hypot(dx, dz) || 1, t = Math.max(0, Math.min(1, (at - run) / L));
  let s = oneway < 0 ? -1 : 1;
  if (!oneway && facing !== undefined && Math.abs(wrap(Math.atan2(dx, -dz) - facing)) > Math.PI / 2) s = -1;
  const ux = (dx / L) * s, uz = (dz / L) * s, side = Math.min(3, width / 4);
  return { x: line[i - 2] + dx * t - uz * side, z: line[i - 1] + dz * t + ux * side, heading: (Math.atan2(ux, -uz) + TAU) % TAU };
}

/** where a ray meets the ground, as a distance along it; `max` when it never does */
export function rayGround(t: RideTerrain, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max = 20000): number {
  const over = (s: number) => oy + dy * s - heightAt(t, ox + dx * s, -(oz + dz * s));
  let a = 0, step = Math.max(1, over(0) * 0.25);
  if (over(0) <= 0) return 0;
  for (let b = step; b < max; b += step) {
    const h = over(b);
    if (h <= 0) {
      let hi = b;
      for (let k = 0; k < 24; k++) { const m = (a + hi) / 2; if (over(m) > 0) a = m; else hi = m; }
      return hi;
    }
    a = b; step = Math.max(1, h * 0.35);
  }
  return max;
}

export interface Box { x: number; y: number; w: number; h: number }
/** earlier boxes win their place; returns which ones may show */
export function uncrowd(boxes: Array<Box | null>, out: boolean[]): boolean[] {
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    let free = !!b;
    for (let k = 0; k < i && free; k++) { const c = boxes[k]; if (b && c && out[k] && Math.abs(b.x - c.x) * 2 < b.w + c.w && Math.abs(b.y - c.y) * 2 < b.h + c.h) free = false; }
    out[i] = free;
  }
  return out;
}
