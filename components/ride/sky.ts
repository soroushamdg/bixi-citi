/** Time of day in words and colours, from the sun's real path over Montréal. */
import type { Season } from "@/lib/ride/store";
import { montrealMs, sunPos } from "@/lib/sun";

/** the day each season is set on: the same as DATE in ride/modules/light.ts */
const DAY: Record<Season, string> = { summer: "2026-07-10", autumn: "2026-10-24", winter: "2027-01-20" };
const STOPS: Array<[alt: number, rgb: [number, number, number]]> = [
  [-18, [22, 28, 52]], [-10, [38, 47, 86]], [-5, [92, 82, 130]], [-1, [205, 122, 98]], [4, [238, 178, 112]], [12, [196, 206, 205]], [26, [134, 184, 222]], [70, [112, 170, 222]],
];
const mix = (alt: number) => {
  let i = 1;
  while (i < STOPS.length - 1 && STOPS[i][0] < alt) i++;
  const [a, ca] = STOPS[i - 1], [b, cb] = STOPS[i], t = Math.min(1, Math.max(0, (alt - a) / (b - a)));
  return `rgb(${ca.map((c, k) => Math.round(c + (cb[k] - c) * t)).join(" ")})`;
};

export interface SkyDay { gradient: string; rise: number; set: number; alt: (minute: number) => number }
const cache = new Map<Season, SkyDay>();
export function skyDay(season: Season): SkyDay {
  const hit = cache.get(season);
  if (hit) return hit;
  const base = montrealMs(DAY[season], 0);
  const alt = (m: number) => (sunPos(base + m * 60000).alt * 180) / Math.PI;
  let rise = 0, set = 0;
  for (let m = 1; m < 1440; m++) {
    const a = alt(m - 1) >= -0.833, b = alt(m) >= -0.833;
    if (!a && b) rise = m;
    if (a && !b) set = m;
  }
  const gradient = `linear-gradient(90deg,${Array.from({ length: 73 }, (_, i) => `${mix(alt(i * 20))} ${((i / 72) * 100).toFixed(1)}%`).join(",")})`;
  const day = { gradient, rise, set, alt };
  cache.set(season, day);
  return day;
}

export const clock = (minute: number) => {
  // 24 hours, like the dashboard and the trip data beside it
  const m = Math.floor(minute + 1e-6) % 1440;
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
};
export function partOfDay(season: Season, minute: number): string {
  const { alt } = skyDay(season), a = alt(minute), rising = minute < 780;
  if (a < -12) return minute > 780 && minute < 1380 ? "Evening, dark" : "Night";
  if (a < -0.833) return rising ? "Dawn" : "Dusk";
  if (a < 7) return rising ? "Sunrise light" : "Golden hour";
  return minute < 660 ? "Morning" : minute < 840 ? "Midday" : "Afternoon";
}
export const SEASON_NAME: Record<Season, string> = { summer: "July", autumn: "Late October", winter: "Late January" };
