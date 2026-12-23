/**
 * Decides which finds a moment earns. Pure: the module hands it a snapshot a few times a second and
 * tells it about bells, tricks and docks; tests drive it the same way. Metres, x east, z = −north.
 */
import { project } from "@/lib/geo";
import type { Season } from "@/lib/ride/store";
import type { AnyId, Find, When } from "./list";

/** one reading of the ride, overwritten in place */
export interface Moment {
  /** seconds since the last reading */
  dt: number;
  x: number; z: number;
  speed: number; heading: number; airborne: boolean;
  /** where the eyes are and the direction they look (unit) */
  ex: number; ey: number; ez: number; dx: number; dy: number; dz: number;
  /** minutes after midnight, lamps 0…1, snow 0…1 */
  minute: number; night: number; snow: number;
  season: Season;
  surface: "alley" | "greenAlley" | "other";
  /** metres to the nearest cat, raccoon and métro entrance; true while stopped facing a red light */
  cat: number; raccoon: number; metro: number; redLight: boolean;
  hoods: number; docks: number; metres: number; finds: number;
}
export const moment = (): Moment => ({
  dt: 0.2, x: 0, z: 0, speed: 0, heading: 0, airborne: false, ex: 0, ey: 1.6, ez: 0, dx: 0, dy: 0, dz: -1, minute: 900, night: 0, snow: 0, season: "autumn",
  surface: "other", cat: Infinity, raccoon: Infinity, metro: Infinity, redLight: false, hoods: 0, docks: 0, metres: 0, finds: 0,
});

const STILL = 0.5, GAZE = Math.cos((13 * Math.PI) / 180), GAZE_S = 0.6;
/** a street has to be followed: this far beside the line between two gates and it starts over */
const STRAY = 95;
const SEASONS: Record<Season, number> = { summer: 1, autumn: 2, winter: 4 };
/** the grid's "north", radians; the same way the setting midsummer sun is */
const LOCAL_NORTH = (302 * Math.PI) / 180;

export function allowed(w: When | undefined, m: Moment): boolean {
  if (!w) return true;
  if (w.season && w.season !== m.season) return false;
  if (w.light === "night" ? m.night < 0.45 : w.light === "day" && m.night > 0.35) return false;
  if (w.hours) { const h = m.minute / 60, [a, b] = w.hours; if (a < b ? h < a || h >= b : h < a && h >= b) return false; }
  return true;
}

/** `ground` gives the height of the land at x, z: how high a thing to look up at really is */
export function createJudge(finds: readonly Find[], ground: (x: number, z: number) => number = () => 0) {
  const N = finds.length;
  /* flat arrays: read five times a second for every find */
  const X = new Float64Array(N), Z = new Float64Array(N), R2 = new Float64Array(N), LX = new Float64Array(N), LY = new Float64Array(N).fill(NaN), LZ = new Float64Array(N);
  const held = new Float32Array(N), gate = new Int16Array(N).fill(-1), dir = new Int8Array(N), far = new Float64Array(N);
  const gates: Array<Float64Array | null> = [], byId = new Map<AnyId, number>(), ways: number[] = [], spots: number[] = [], counts: number[] = [];
  finds.forEach((f, i) => {
    const t = f.trigger; gates[i] = null;
    if (t.do === "any") byId.set(t.id, i);
    else if (t.do === "count") counts.push(i);
    else if (t.do === "street") { const g = (gates[i] = new Float64Array(t.gates.length * 2)); t.gates.forEach((p, k) => { const [x, y] = project(p[0], p[1]); g[k * 2] = x; g[k * 2 + 1] = -y; }); R2[i] = t.r * t.r; far[i] = (t.stray ?? STRAY) ** 2; ways.push(i); }
    else { const [x, y] = project(t.at[0], t.at[1]); X[i] = x; Z[i] = -y; R2[i] = t.r * t.r; spots.push(i); if (t.do === "look") { const [a, b] = project(t.to[0], t.to[1]); LX[i] = a; LZ[i] = -b; } }
  });

  /* what "anywhere" needs to remember */
  const hold = { snow: 0, quiet: 0, alley: 0, green: 0, red: 0, cat: 0, metro: 0, north: 0, seasons: 0, seasonM: 0, season: "" as string, minute: -1 };
  const keep = (now: boolean, k: "snow" | "quiet" | "alley" | "green" | "red" | "cat" | "metro" | "north", by: number, reset = true) => { hold[k] = now ? hold[k] + by : reset ? 0 : hold[k]; return hold[k]; };

  const inside = (i: number, x: number, z: number) => { const a = x - X[i], b = z - Z[i]; return a * a + b * b < R2[i]; };
  /** squared distance to gate k of street i */
  const toGate = (g: Float64Array, k: number, m: Moment) => (m.x - g[k * 2]) ** 2 + (m.z - g[k * 2 + 1]) ** 2;

  function follow(i: number, m: Moment): boolean {
    const g = gates[i]!, last = g.length / 2 - 1;
    // either end always starts the street afresh, except the end being ridden to
    if (toGate(g, 0, m) < R2[i] && !(dir[i] < 0 && gate[i] === 1)) { gate[i] = 0; dir[i] = 1; return false; }
    if (toGate(g, last, m) < R2[i] && !(dir[i] > 0 && gate[i] === last - 1)) { gate[i] = last; dir[i] = -1; return false; }
    const at = gate[i];
    if (at < 0) return false;
    const next = at + dir[i];
    if (toGate(g, next, m) < R2[i]) { gate[i] = next; if (next === 0 || next === last) { gate[i] = -1; return true; } return false; }
    const ax = g[at * 2], az = g[at * 2 + 1], bx = g[next * 2] - ax, bz = g[next * 2 + 1] - az, t = Math.max(0, Math.min(1, ((m.x - ax) * bx + (m.z - az) * bz) / (bx * bx + bz * bz)));
    if ((m.x - ax - bx * t) ** 2 + (m.z - az - bz * t) ** 2 > far[i]) gate[i] = -1;
    return false;
  }
  function gazes(i: number, up: number, m: Moment): boolean {
    if (Number.isNaN(LY[i])) LY[i] = ground(LX[i], LZ[i]) + up;
    const a = LX[i] - m.ex, b = LY[i] - m.ey, c = LZ[i] - m.ez, l = Math.hypot(a, b, c) || 1;
    return (a * m.dx + b * m.dy + c * m.dz) / l > GAZE;
  }

  let openNow: (i: number) => boolean, gotNow: (i: number) => void;
  const any = (id: AnyId, yes: boolean) => { if (!yes) return; const i = byId.get(id); if (i !== undefined && openNow(i)) gotNow(i); };

  return {
    /** one reading; calls `got` with the index of each find earned that `open` still has */
    read(m: Moment, open: (i: number) => boolean, got: (i: number) => void) {
      for (const i of spots) {
        const f = finds[i], t = f.trigger as Extract<Find["trigger"], { at: unknown }>;
        if (t.do !== "pass" && t.do !== "stop" && t.do !== "look") continue;
        if (!inside(i, m.x, m.z) || !allowed(t.when, m) || !open(i)) { held[i] = 0; continue; }
        if (t.do === "pass") { got(i); continue; }
        const on = t.do === "stop" ? Math.abs(m.speed) < STILL && !m.airborne : gazes(i, t.up, m);
        held[i] = on ? held[i] + m.dt : 0;
        if (held[i] >= (t.do === "stop" ? t.s ?? 1.5 : GAZE_S)) { held[i] = 0; got(i); }
      }
      for (const i of ways) if (open(i) && follow(i, m)) got(i);
      for (const i of counts) {
        const t = finds[i].trigger as Extract<Find["trigger"], { do: "count" }>;
        const have = t.of === "hoods" ? m.hoods : t.of === "docks" ? m.docks : t.of === "km" ? m.metres / 1000 : m.finds;
        // n = 0 asks for every find but this one
        if (have >= (t.n || N - 1) && open(i)) got(i);
      }
      openNow = open; gotNow = got;
      const v = Math.abs(m.speed), still = v < STILL && !m.airborne, step = v * m.dt;
      any("snow", keep(m.snow > 0.3, "snow", step) > 1000);
      any("winter-night", keep(still && m.season === "winter" && m.night > 0.6 && (m.minute >= 1380 || m.minute < 300), "quiet", m.dt) > 8);
      // the clock has to pass midnight under the rider: a jump of the slider does not count
      any("midnight", hold.minute > 1430 && m.minute < 10 && v > 1); hold.minute = m.minute;
      any("fast", m.speed > 50 / 3.6 && !m.airborne);
      any("alley", keep(m.surface !== "other", "alley", step) > 150);
      any("green-alley", keep(m.surface === "greenAlley", "green", step) > 40);
      any("red-light", keep(m.redLight && still, "red", m.dt) > 3);
      any("cat", keep(still && m.cat < 7, "cat", m.dt) > 4);
      any("raccoon", m.raccoon < 12 && m.night > 0.45);
      any("metro", keep(still && m.metro < 16, "metro", m.dt) > 4);
      any("north", keep(v > 2 && m.minute > 900 && m.night > 0.02 && m.night < 0.9 && Math.cos(m.heading - LOCAL_NORTH) > 0.93, "north", step) > 120);
      if (hold.season !== m.season) { hold.season = m.season; hold.seasonM = 0; }
      if ((hold.seasonM += step) > 60) hold.seasons |= SEASONS[m.season];
      any("seasons", hold.seasons === 7);
    },
    /** something was done here: rang, landed a trick, docked */
    event(what: "bell" | "trick" | "dock", x: number, z: number, m: Moment, open: (i: number) => boolean, got: (i: number) => void) {
      for (const i of spots) {
        const t = finds[i].trigger as Extract<Find["trigger"], { at: unknown }>;
        if (t.do === what && inside(i, x, z) && allowed(t.when, m) && open(i)) got(i);
      }
    },
    /** one of the "anywhere" finds, for things the module sees itself */
    any(id: AnyId, open: (i: number) => boolean, got: (i: number) => void) { const i = byId.get(id); if (i !== undefined && open(i)) got(i); },
    /** a jump across town: nothing half done survives it */
    moved() { held.fill(0); gate.fill(-1); },
    /** nearest spot still open within `r` metres whose hour it is; −1 when there is none. For the "warmer" cue */
    warm(m: Moment, r: number, open: (i: number) => boolean): number {
      let best = -1, d = Infinity;
      for (const i of spots) { const a = m.x - X[i], b = m.z - Z[i], q = Math.sqrt(a * a + b * b) - Math.sqrt(R2[i]); if (q < r && q < d && allowed((finds[i].trigger as { when?: When }).when, m) && open(i)) { d = q; best = i; } }
      return best;
    },
    x: X, z: Z,
  };
}
export type Judge = ReturnType<typeof createJudge>;
