"use client";
/** One search over streets, neighbourhoods, places and BIXI stations. Built once, when the map first opens. */
import { project, toLat, toLon } from "@/lib/geo";
import type { StationInfo } from "@/lib/gbfs";
import { LANDMARKS } from "@/lib/landmarks";
import { ROAD, type RidePlace } from "@/lib/ride/format";
import type { RideHandle } from "@/ride/core/game";
import { inRideArea } from "./start";

export interface Hit { kind: "Place" | "Neighbourhood" | "Street" | "Station"; name: string; sub: string; lat: number; lon: number; heading?: number; key?: string }
export interface Entry extends Hit { words: string[]; /** how many of the words are the name; the rest say where it is */ own: number; weight: number }

/** "Boul. Saint-Joseph" is found by "st joseph" */
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[’'\-./(),]/g, " ").replace(/\bsaint(e?)\b/g, "st$1").replace(/\s+/g, " ").trim();

export async function startPlaces(): Promise<RidePlace[]> {
  try {
    // written by the city build; the map works without it
    const m = (await import(/* turbopackOptional: true */ "@/lib/ride/places")) as { PLACES?: RidePlace[] };
    return m.PLACES ?? [];
  } catch { return []; }
}

export function entry(h: Hit, weight: number): Entry {
  const name = plain(h.name).split(" "), where = h.kind === "Street" || !h.sub ? [] : plain(h.sub).split(" ");
  return { ...h, words: [...name, ...where], own: name.length, weight };
}
export function searchIn(all: readonly Entry[], q: string): Hit[] {
  const want = plain(q).split(" ").filter(Boolean);
  if (!want.length) return [];
  const out: Array<{ e: Entry; s: number }> = [];
  for (const e of all) {
    let s = e.weight, ok = true;
    for (const w of want) {
      const i = e.words.findIndex((x) => x.startsWith(w));
      if (i < 0) { ok = false; break; }
      // found by where it is, not by what it is called: after everything of that name
      s += i >= e.own ? -3 : (e.words[i] === w ? 2 : 1) + (i === 0 ? 0.6 : 0);
    }
    if (ok) out.push({ e, s: s - e.words.length * 0.05 });
  }
  return out.sort((a, b) => b.s - a.s || a.e.name.localeCompare(b.e.name, "fr")).slice(0, 8).map((o) => o.e);
}

export async function buildSearch(ride: RideHandle): Promise<(q: string) => Hit[]> {
  const all: Entry[] = [];
  const add = (h: Hit, weight: number) => all.push(entry(h, weight));
  const hoodAt = (lat: number, lon: number) => { const [x, y] = project(lat, lon); return ride.ctx.world.hoodAt(x, -y); };

  const places = await startPlaces(), known = new Set(places.map((p) => plain(p.name)));
  for (const p of places) add({ kind: "Place", name: p.name, sub: p.hood, lat: p.lat, lon: p.lon, heading: p.heading, key: p.key }, 4);
  for (const l of LANDMARKS) if (!known.has(plain(l.name)) && inRideArea(l.lat, l.lon)) add({ kind: "Place", name: l.name, sub: hoodAt(l.lat, l.lon), lat: l.lat, lon: l.lon }, 3);

  for (const h of ride.ctx.world.index.hoods) {
    const r = h.r[0];
    if (!r?.length) continue;
    let x = 0, y = 0;
    for (let i = 0; i < r.length; i += 2) { x += r[i]; y += r[i + 1]; }
    const lat = toLat((2 * y) / r.length), lon = toLon((2 * x) / r.length);
    if (inRideArea(lat, lon)) add({ kind: "Neighbourhood", name: h.name, sub: "", lat, lon }, 3);
  }

  // a street is entered at its middle: the piece nearest the mean of all its pieces
  const f = ride.ctx.graph.file, by = new Map<number, Array<[number, number, number]>>();
  for (const e of f.e) {
    if (e[3] < 0 || e[2] === ROAD.motorway || e[2] === ROAD.alley || e[2] === ROAD.service || e[2] === ROAD.steps) continue;
    const ax = f.n[e[0] * 2] / 10, ay = f.n[e[0] * 2 + 1] / 10, bx = f.n[e[1] * 2] / 10, by_ = f.n[e[1] * 2 + 1] / 10, p: [number, number, number] = [(ax + bx) / 2, (ay + by_) / 2, Math.hypot(bx - ax, by_ - ay)];
    const l = by.get(e[3]);
    if (l) l.push(p); else by.set(e[3], [p]);
  }
  for (const [n, ps] of by) {
    let len = 0, x = 0, y = 0;
    for (const p of ps) { len += p[2]; x += p[0] * p[2]; y += p[1] * p[2]; }
    if (len < 40) continue;
    x /= len; y /= len;
    const m = ps.reduce((a, b) => (Math.hypot(b[0] - x, b[1] - y) < Math.hypot(a[0] - x, a[1] - y) ? b : a)), lat = toLat(m[1]), lon = toLon(m[0]);
    if (inRideArea(lat, lon)) add({ kind: "Street", name: f.names[n], sub: len > 950 ? `${(len / 1000).toFixed(1)} km` : `${Math.round(len / 10) * 10} m`, lat, lon }, 1 + Math.min(1, len / 6000));
  }

  const st = await fetch("/api/gbfs/stations").then((r) => (r.ok ? (r.json() as Promise<StationInfo>) : null)).catch(() => null);
  st?.ids.forEach((_, i) => { if (inRideArea(st.lat[i], st.lon[i])) add({ kind: "Station", name: st.name[i], sub: `${st.cap[i]} docks`, lat: st.lat[i], lon: st.lon[i] }, 0.5); });

  return (q) => searchIn(all, q);
}
