/**
 * One real day of BIXI rides (open data): who is on the road at a given second, and which rides are worth doing again.
 * The data says when and between which stations; the way they took is not in it.
 */
import { project } from "@/lib/geo";
import { DAY_CHUNKS, decodeDay, type DayTrips } from "@/lib/formats/history";
import { fetchGz } from "@/lib/load";
import type { HistStations } from "@/lib/store";
import type { HistoryMeta } from "@/lib/story";
import { RIDE_BOUNDS } from "@/lib/ride/geo";
import type { Station } from "./feed";

export interface Day extends DayTrips {
  /** 2026-08-26 */
  date: string;
  meta: HistoryMeta;
  hist: HistStations;
  /** stations of the day in ride metres, and whether they lie in the part you can ride */
  x: Float32Array; z: Float32Array; here: Uint8Array;
  /** rides begun in each hour, whole city */
  byHour: number[];
}
export interface Trip {
  i: number; id: string;
  /** seconds after midnight, seconds */
  start: number; dur: number;
  from: number; to: number; fromName: string; toName: string;
  /** straight line, metres */
  direct: number;
}

/** longest ride looked for on the road; the open data drops anything much longer */
const LONGEST = 7200;
/** a street route is about this much longer than the straight line */
export const DETOUR = 1.28;

export function makeDay(meta: HistoryMeta, hist: HistStations, chunks: DayTrips[]): Day {
  const n = chunks.reduce((a, c) => a + c.start.length, 0), start = new Uint32Array(n), dur = new Uint16Array(n), from = new Uint16Array(n), to = new Uint16Array(n);
  let o = 0;
  for (const c of chunks) { start.set(c.start, o); dur.set(c.dur, o); from.set(c.from, o); to.set(c.to, o); o += c.start.length; }
  const k = hist.name.length, x = new Float32Array(k), z = new Float32Array(k), here = new Uint8Array(k), byHour = new Array<number>(24).fill(0), m = 60;
  for (let i = 0; i < k; i++) {
    const [px, py] = project(hist.lat[i], hist.lon[i]);
    x[i] = px; z[i] = -py;
    here[i] = +(px > RIDE_BOUNDS.x0 + m && px < RIDE_BOUNDS.x1 - m && py > RIDE_BOUNDS.y0 + m && py < RIDE_BOUNDS.y1 - m);
  }
  for (let i = 0; i < n; i++) byHour[Math.min(23, Math.floor(start[i] / 3600))]++;
  return { date: meta.storyDay.date, meta, hist, start, dur, from, to, x, z, here, byHour };
}

let loading: Promise<Day> | null = null;
export function loadDay(): Promise<Day> {
  const get = async <T,>(f: string): Promise<T> => { const r = await fetch(`/data/history/${f}`); if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`); return r.json() as Promise<T>; };
  loading ??= Promise.all([
    get<HistoryMeta>("meta.json"), get<HistStations>("stations.json"),
    Promise.all(Array.from({ length: DAY_CHUNKS }, async (_, k) => decodeDay(await fetchGz(`/data/history/day/${k}.bin.gz`)))),
  ]).then(([meta, hist, c]) => makeDay(meta, hist, c));
  // a failed load may be tried again
  loading.catch(() => { loading = null; });
  return loading;
}

/** FNV-1a */
const hash = (s: string) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return h >>> 0; };
/** the same ride keeps its id when the files are built again: day, second, and what else is known of it, not its row */
export const idOf = (d: Day, i: number) => `${d.date.slice(2).replaceAll("-", "")}-${d.start[i].toString(36)}-${hash(`${d.hist.name[d.from[i]]}|${d.hist.name[d.to[i]]}|${d.dur[i]}`).toString(36)}`;

/** first row at or after `sec` */
export function since(d: Day, sec: number): number {
  let a = 0, b = d.start.length;
  while (a < b) { const m = (a + b) >> 1; if (d.start[m] < sec) a = m + 1; else b = m; }
  return a;
}
export function trip(d: Day, i: number): Trip {
  const f = d.from[i], t = d.to[i];
  return { i, id: idOf(d, i), start: d.start[i], dur: d.dur[i], from: f, to: t, fromName: d.hist.name[f], toName: d.hist.name[t], direct: Math.hypot(d.x[f] - d.x[t], d.z[f] - d.z[t]) };
}
export function find(d: Day, id: string): Trip | null {
  const p = id.split("-"), sec = parseInt(p[1] ?? "", 36);
  if (!Number.isFinite(sec)) return null;
  for (let i = since(d, sec); i < d.start.length && d.start[i] === sec; i++) if (idOf(d, i) === id) return trip(d, i);
  return null;
}
/** calls back for every ride on the road at `sec`; returns how many there are, in the whole city */
export function running(d: Day, sec: number, f?: (i: number) => void): number {
  let n = 0;
  for (let i = since(d, sec - LONGEST), e = since(d, sec + 1); i < e; i++) if (d.start[i] + d.dur[i] > sec) { n++; f?.(i); }
  return n;
}
/** could somebody have ridden it straight there? 8 to 28 km/h along the streets; slower ones stopped or wandered on the way */
export const steady = (d: Day, i: number) => {
  const a = d.from[i], b = d.to[i], v = (Math.hypot(d.x[a] - d.x[b], d.z[a] - d.z[b]) * DETOUR) / d.dur[i];
  return v > 2.25 && v < 7.6;
};

/** station of the day → station standing now, within 60 m (same place, maybe renamed) */
export function matchNow(d: Day, now: readonly Station[]): Array<Station | null> {
  const out: Array<Station | null> = d.hist.name.map(() => null);
  for (const s of now) {
    let b = -1, bd = 60;
    for (let i = 0; i < out.length; i++) { const e = Math.hypot(d.x[i] - s.x, d.z[i] - s.z); if (e < bd) { bd = e; b = i; } }
    if (b >= 0) { const was = out[b]; if (!was || Math.hypot(d.x[b] - was.x, d.z[b] - was.z) > bd) out[b] = s; }
  }
  return out;
}

const KM = [1000, 6000];
/** a ride you can do again: both ends stand today, 1 to 6 km apart, ridden in one go */
export const ridable = (d: Day, i: number, now: Array<Station | null>) => {
  const a = d.from[i], b = d.to[i];
  if (a === b || !d.here[a] || !d.here[b] || !now[a] || !now[b]) return false;
  const m = Math.hypot(d.x[a] - d.x[b], d.z[a] - d.z[b]) * DETOUR;
  return m >= KM[0] && m <= KM[1] && steady(d, i);
};

/** rides that left this station, nearest in time to the clock first */
export function fromStation(d: Day, id: string, now: Array<Station | null>, sec: number, n: number): Trip[] {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < d.start.length; i++) if (now[d.from[i]]?.id === id && ridable(d, i, now)) out.push([Math.abs(d.start[i] - sec), i]);
  return out.sort((a, b) => a[0] - b[0]).slice(0, n).map(([, i]) => trip(d, i));
}

export interface Notable { trip: Trip; why: string }
/** the day's records among the rides you can do again, each with the number that makes it one */
export function notable(d: Day, now: Array<Station | null>): Notable[] {
  const pick = (score: (i: number) => number) => { let b = -1, s = -Infinity; for (const i of ok) { const v = score(i); if (v > s) { s = v; b = i; } } return b; };
  const ok: number[] = [], pairs = new Map<number, number[]>(), up = (i: number) => d.hist.elev[d.to[i]] - d.hist.elev[d.from[i]], m = (i: number) => Math.hypot(d.x[d.from[i]] - d.x[d.to[i]], d.z[d.from[i]] - d.z[d.to[i]]);
  for (let i = 0; i < d.start.length; i++) if (ridable(d, i, now)) { ok.push(i); const k = d.from[i] * 65536 + d.to[i], l = pairs.get(k); if (l) l.push(i); else pairs.set(k, [i]); }
  if (!ok.length) return [];
  const out: Notable[] = [], used = new Set<number>(), add = (i: number, why: string) => { if (i >= 0 && !used.has(i)) { used.add(i); out.push({ trip: trip(d, i), why }); } };
  const top = [...pairs.values()].sort((a, b) => b.length - a.length)[0], fast = pick((i) => m(i) / d.dur[i]), down = pick((i) => -up(i)), climb = pick(up), long = pick(m), early = pick((i) => (d.start[i] >= 5 * 3600 ? -d.start[i] : -Infinity)), late = pick((i) => d.start[i]);
  add(top[top.length >> 1], `Ridden ${top.length} times that day, more than any other in this area`);
  add(down, `The biggest drop: ${Math.round(-up(down))} m lower at the end`);
  add(climb, `The biggest climb: ${Math.round(up(climb))} m higher at the end`);
  add(fast, `The quickest: ${((m(fast) / d.dur[fast]) * 3.6).toFixed(0)} km/h as the crow flies`);
  add(long, `The farthest: ${(m(long) / 1000).toFixed(1)} km in a straight line`);
  add(early, "The first after five in the morning");
  add(late, "The last to set off before midnight");
  return out;
}
