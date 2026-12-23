/** How loud, how fast, how bright: every mixing decision as a pure function, so it can be tested without a sound card. */
import { PAVE, SURF, type Surf } from "../../lib/ride/format";
import type { Season } from "../../lib/ride/store";

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const ramp = (x: number, a: number, b: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** the slider feels even when loudness follows its square */
export const volumeGain = (sound: boolean, volume: number) => (sound ? clamp01(volume) ** 2 : 0);
/** what is left while the game is paused */
export const DUCK = 0.16;

/* ---------- tyres ---------- */
export const TYRES = ["asphalt", "concrete", "cobble", "gravel", "grass", "forest"] as const;
export type Tyre = (typeof TYRES)[number];
const BY_SURF: Record<Surf, Tyre> = {
  [SURF.none]: "gravel", [SURF.road]: "asphalt", [SURF.sidewalk]: "concrete", [SURF.island]: "concrete", [SURF.alley]: "asphalt",
  [SURF.greenAlley]: "gravel", [SURF.bikeway]: "asphalt", [SURF.path]: "gravel", [SURF.plaza]: "concrete", [SURF.grass]: "grass",
  [SURF.parking]: "asphalt", [SURF.water]: "grass", [SURF.wood]: "forest", [SURF.sand]: "gravel", [SURF.pitch]: "grass", [SURF.rail]: "gravel",
};
/** `pave` is the recorded paving under the wheel, or −1 when the records do not name it */
export function tyreFor(s: Surf, pave: number): Tyre {
  if (pave === PAVE.cobble || pave === PAVE.stone) return "cobble";
  if (pave === PAVE.gravel) return "gravel";
  if (pave === PAVE.asphalt) return "asphalt";
  if (pave === PAVE.concrete || pave === PAVE.paver || pave === PAVE.brick) return "concrete";
  return BY_SURF[s];
}
const RAISED: ReadonlySet<number> = new Set([SURF.none, SURF.sidewalk, SURF.island, SURF.plaza, SURF.grass, SURF.path, SURF.wood, SURF.sand, SURF.pitch]);
export const isRaised = (s: Surf) => RAISED.has(s);

const LOUD: Record<Tyre, number> = { asphalt: 0.3, concrete: 0.34, cobble: 1.05, gravel: 0.62, grass: 0.36, forest: 0.46 };
export const tyreGain = (t: Tyre, v: number) => LOUD[t] * clamp01(v / 11) ** 1.15 * ramp(v, 0.05, 0.8);
/** loops were made at 5 m/s; pitch follows speed only partly, or a sprint sounds like a tape machine */
export const tyreRate = (v: number) => Math.min(1.7, Math.max(0.5, (Math.max(v, 0.2) / 5) ** 0.55));
/** cobbles are knocks at a fixed spacing: here the rate is the speed */
export const knockRate = (v: number) => Math.min(2.4, Math.max(0.25, v / 5));
/** fallen leaves on top of the surface: thick at the kerb and on paths, thin on the road */
export function leafCover(season: Season, s: Surf, trees: number): number {
  if (season !== "autumn") return 0;
  const k = s === SURF.wood ? 1 : s === SURF.grass || s === SURF.path || s === SURF.none ? 0.8 : s === SURF.sidewalk || s === SURF.greenAlley || s === SURF.bikeway ? 0.55 : s === SURF.water ? 0 : 0.22;
  return k * clamp01(trees);
}
export function snowCover(season: Season, s: Surf): number {
  if (season !== "winter" || s === SURF.water) return 0;
  return s === SURF.road || s === SURF.bikeway ? 0.35 : s === SURF.sidewalk || s === SURF.plaza || s === SURF.parking ? 0.65 : 1;
}

/* ---------- the machine ---------- */
export const WHEEL = 2.07; // metres a turn, 26 inches
const PAWLS = 18;
/** clicks a second while coasting; 0 when the chain drives the wheel or it hardly turns */
export const freewheelHz = (v: number, cadence: number) => (cadence > 0.4 || v < 0.25 ? 0 : (v / WHEEL) * PAWLS);
export const freewheelGain = (v: number) => 0.16 * (0.55 + 0.45 * ramp(v, 0, 6));
/** the motor helps up to 32 km/h, the legal limit, and only when you pedal */
export const motorGain = (ebike: boolean, v: number, cadence: number) => (ebike && cadence > 0.4 ? 0.13 * ramp(v, 0.3, 2.5) * (1 - ramp(v, 8.4, 9.2)) : 0);
export const motorRate = (v: number) => 0.45 + (v / 8.9) * 0.95;
export const chainGain = (cadence: number) => 0.16 * ramp(cadence, 0.4, 7);
export const windGain = (v: number) => 0.95 * clamp01((v - 1.5) / 13) ** 1.6;
export const windCut = (v: number) => 260 + 110 * Math.max(0, v);
/** brakes complain when they work hard, most of all just before the stop */
export const squealGain = (decel: number, v: number) => 0.17 * ramp(decel, 2.4, 5) * ramp(v, 0.15, 0.8) * (1 - 0.6 * ramp(v, 3, 9));
/** which of the seven gears the hub would sit in, with a little slack so it does not hunt */
export function gearFor(v: number, now: number): number {
  const g = 1 + v / 1.35;
  return g > now + 1.15 ? Math.min(7, now + 1) : g < now - 0.15 ? Math.max(1, now - 1) : now;
}

/* ---------- the city ---------- */
/** what is around the rider, each 0…1 unless noted; filled in by places.ts */
export interface Place {
  /** a main road close by */ road: number;
  trees: number;
  /** lawn, forest or yards underfoot and around */ green: number;
  /** metres above sea level */ height: number;
  /** open water close by */ water: number;
}
export const day = (m: number) => ramp(m, 330, 450) * (1 - ramp(m, 1130, 1260));
/** how busy the streets are over a day: two rush hours, quiet at four in the morning, never silent */
export const bustle = (m: number) => {
  const bump = (at: number, w: number) => Math.exp(-(((((m - at + 2160) % 1440) - 720) / w) ** 2));
  return Math.min(1, 0.22 + 0.4 * bump(780, 330) + 0.36 * bump(495, 95) + 0.42 * bump(1040, 120) + 0.16 * bump(1290, 150));
};
export type Bed = "traffic" | "leaves" | "wind" | "crickets" | "hush" | "water";
export const BEDS: readonly Bed[] = ["traffic", "leaves", "wind", "crickets", "hush", "water"];
/** Bed levels for a place, an hour and a season, written into `out`. */
export function bedLevels(p: Place, m: number, season: Season, out: Record<Bed, number>): Record<Bed, number> {
  const up = ramp(p.height, 95, 190), snow = season === "winter" ? 1 : 0;
  out.traffic = 0.4 * bustle(m) * (0.32 + 0.68 * p.road) * (1 - 0.6 * up) * (1 - 0.35 * snow) * (1 - 0.3 * p.green);
  out.leaves = (season === "autumn" ? 0.17 : season === "summer" ? 0.12 : 0) * p.trees;
  out.wind = 0.05 + 0.3 * up + 0.08 * p.water + 0.05 * snow;
  out.crickets = season === "summer" ? 0.15 * (1 - day(m)) * clamp01(0.12 + p.trees * 0.5 + p.green * 0.6) * (1 - 0.4 * p.road) : 0;
  out.hush = 0.12 * snow * (1 - 0.5 * p.road);
  out.water = 0.22 * p.water * p.water;
  return out;
}
/** birdsong a minute, before choosing who sings */
export function birdsPerMinute(p: Place, m: number, season: Season): number {
  const dawn = Math.exp(-(((m - 345) / 70) ** 2));
  return (day(m) + dawn) * (season === "summer" ? 13 : season === "autumn" ? 6 : 2.5) * clamp01(0.15 + p.trees + p.green * 0.4) * (1 - 0.45 * p.road);
}
/** what each fixed source is worth at this hour */
export const cafeHours = (m: number, season: Season) => (season === "winter" ? 0 : season === "autumn" ? 0.7 : 1) * ramp(m, 440, 560) * (1 - ramp(m, 1320, 1400));
export const barHours = (m: number) => Math.max(ramp(m, 1170, 1290), 1 - ramp(m, 165, 190));
export const worksHours = (m: number) => (m >= 420 && m < 720) || (m >= 750 && m < 990) ? 1 : 0;
export const metroHours = (m: number) => (m >= 330 || m < 60 ? 1 : 0);
/** Strokes to ring when the clock moves from a to b, 0 for none. A dragged slider is not an hour passing. */
export function strokes(a: number, b: number): number {
  const d = (b - a + 1440) % 1440;
  if (d === 0 || d > 2) return 0;
  const h = Math.floor(b / 60) % 24;
  return Math.floor(a / 60) % 24 !== h && h >= 8 && h <= 21 ? h % 12 || 12 : 0;
}

/* ---------- space ---------- */
const SOUND = 343;
/** Pitch factor for a source; `closing` is how fast the gap shrinks, m/s. */
export const doppler = (closing: number) => SOUND / (SOUND - Math.min(60, Math.max(-60, closing)));
/** Reverb send from four distances to walls (ahead, right, behind, left): an alley rings, an underpass more, a park not at all. */
export function wetness(f: number, r: number, b: number, l: number): number {
  const across = 1 / (1 + ((r + l) / 13) ** 2), along = 1 / (1 + ((f + b) / 20) ** 2);
  return Math.min(0.55, 0.02 + 0.42 * Math.max(across, along * 0.6) + 0.16 * Math.min(across, along));
}

export const KINDS = ["car", "ev", "bus", "truck", "moto"] as const;
export type CarKind = (typeof KINDS)[number];
const MOTOR: Record<CarKind, [gain: number, rate: number, tyres: number]> = { car: [0.3, 1, 0.5], ev: [0.12, 1, 0.5], bus: [0.75, 1, 0.75], truck: [0.8, 0.85, 0.8], moto: [0.6, 1.7, 0.25] };
export const carEngineGain = (k: CarKind, v: number) => MOTOR[k][0] * (0.55 + 0.45 * ramp(v, 0, 10));
export const carTyreGain = (k: CarKind, v: number) => MOTOR[k][2] * clamp01(v / 14) ** 1.3;
/** revs climb and drop back through the gears; an electric motor only climbs */
export function carEngineRate(k: CarKind, v: number): number {
  if (k === "ev") return 0.7 + v / 16;
  const g = v / 5.2, i = Math.min(3, Math.floor(g));
  return MOTOR[k][1] * (0.55 + (i === 0 ? 0.75 * g : 0.35 + 0.4 * (g - i)));
}
