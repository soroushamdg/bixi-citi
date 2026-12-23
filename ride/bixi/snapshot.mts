/**
 * Writes public/ride/bixi/stations.json: station codes (the live proxy drops them), and the list the ride falls back to when
 * BIXI's feed cannot be reached. Run again when the summer network opens: npx tsx ride/bixi/snapshot.mts
 */
import { mkdirSync, writeFileSync } from "node:fs";

const res = await fetch("https://gbfs.velobixi.com/gbfs/2-2/en/station_information.json", { headers: { "User-Agent": "ride-build" } });
if (!res.ok) throw new Error(`station_information: HTTP ${res.status}`);
const raw = (await res.json()) as { last_updated: number; data: { stations: Array<{ station_id: string; name: string; short_name: string; lat: number; lon: number; capacity: number }> } };
const s = raw.data.stations.filter((x) => x.lat > 45.2 && x.lat < 45.9 && x.lon > -74.2 && x.lon < -73.2);
mkdirSync("public/ride/bixi", { recursive: true });
writeFileSync("public/ride/bixi/stations.json", JSON.stringify({
  t: raw.last_updated, ids: s.map((x) => x.station_id), code: s.map((x) => x.short_name), name: s.map((x) => x.name.trim()),
  lat: s.map((x) => +x.lat.toFixed(6)), lon: s.map((x) => +x.lon.toFixed(6)), cap: s.map((x) => x.capacity | 0),
}));
console.log(`${s.length} stations`);
