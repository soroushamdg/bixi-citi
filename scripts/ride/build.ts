/**
 * Step 2 of the ride build: the city as the game reads it (lib/ride/format.ts).
 *
 *   npm run ride:build                 # everything, about ten minutes
 *   npm run ride:build -- --sample     # 1.4 km around Rachel and Saint-Denis
 *   npm run ride:build -- --at lat,lon # the same size elsewhere, without index, graph or terrain
 *
 * Files are written beside their final name and renamed, so a running game never reads half a tile.
 */
import { mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { project } from "../../lib/geo";
import { RIDE_BOUNDS, RIDE_TILE, RIDE_TILES, tileKey } from "../../lib/ride/geo";
import { encodeRideTerrain } from "../../lib/ride/terrain";
import type { RideIndex, RideTile } from "../../lib/ride/format";
import { buildTerrain } from "./ground";
import { buildHouses, Grid, toRide } from "./houses";
import { hoodRings, makeHoods } from "./hoods";
import { loadOsm } from "./osm";
import { readRoll } from "./roll";
import { buildStreets, graphFile } from "./streets";
import { readGround, tileSurfaces, type Piece } from "./surfaces";
import { furnish } from "./things";

const OUT = "public/ride", t0 = Date.now();
const log = (s: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1).padStart(6)} s ${(process.memoryUsage().rss / 1e9).toFixed(1)} GB] ${s}`);
const save = (path: string, data: string | Uint8Array) => { writeFileSync(`${path}.part`, data); renameSync(`${path}.part`, path); };
const zip = (o: unknown) => gzipSync(JSON.stringify(o), { level: 9 });

async function main() {
  const arg = (n: string) => { const i = process.argv.indexOf(n); return i < 0 ? null : (process.argv[i + 1] ?? ""); };
  const at = arg("--at"), sample = process.argv.includes("--sample") || at != null, whole = !sample;
  let { u0, w0, u1, w1 } = RIDE_TILES as { u0: number; w0: number; u1: number; w1: number };
  if (sample) {
    const [la, lo] = at ? at.split(",").map(Number) : [45.5227, -73.5765], [x, y] = project(la, lo), u = Math.round(x / RIDE_TILE), w = Math.round(y / RIDE_TILE);
    const n = parseInt(arg("--size") ?? "", 10) || 4;
    u0 = Math.max(u0, u - n); u1 = Math.min(u1, u + n - 1); w0 = Math.max(w0, w - n + 1); w1 = Math.min(w1, w + n);
  }
  const B = { x0: u0 * RIDE_TILE, y0: w0 * RIDE_TILE, x1: u1 * RIDE_TILE, y1: w1 * RIDE_TILE } as unknown as typeof RIDE_BOUNDS;
  mkdirSync(`${OUT}/tiles`, { recursive: true });

  const osm = loadOsm();
  log(`OpenStreetMap: ${osm.nodes.length} nodes, ${osm.ways.length} ways, ${osm.areas.length} areas`);
  const ground = await readGround(osm, B, log);
  const terrain = await buildTerrain(ground.pieces, ground.raster);
  log(`terrain ${terrain.nx}×${terrain.ny}, river at ${terrain.water.toFixed(1)} m`);
  const streets = await buildStreets(osm, ground.raster, log);
  const hoods = makeHoods(streets, log);
  const roll = await readRoll();
  log(`property roll: ${roll.size} records`);
  const { houses, grid, stats } = await buildHouses(osm, ground.raster, roll, hoods.at, B, log);
  log(`buildings: ${houses.length}`);

  const tiles = new Map<string, RideTile>();
  for (let u = u0; u < u1; u++) for (let w = w0; w < w1; w++) tiles.set(tileKey(u, w), { v: 1, u, w, surf: [], bld: [], tree: [], prop: [], mark: [], bar: [], park: [] });
  const tileAt = (x: number, y: number) => tiles.get(tileKey(Math.floor(x / RIDE_TILE), Math.floor(y / RIDE_TILE)));
  for (const h of houses) { const t = tileAt(h.cx, h.cy); if (t) t.bld.push(toRide(h, t.u * RIDE_TILE, t.w * RIDE_TILE)); }
  await furnish({ osm, ground, streets, houses, grid, hoods, tiles, tileAt, bounds: B, stats, log, guards: [] });

  const pieces = new Grid<Piece>(RIDE_TILE);
  for (const p of ground.pieces) pieces.put(Math.max(p.x0, B.x0) - 3, Math.max(p.y0, B.y0) - 3, Math.min(p.x1, B.x1) + 3, Math.min(p.y1, B.y1) + 3, p);
  const index: RideIndex = { v: 1, builtAt: new Date().toISOString(), tile: RIDE_TILE, tiles: {}, hoods: hoodRings(hoods), counts: {} };
  let n = 0, bytes = 0, big = 0;
  for (const [key, t] of tiles) {
    t.surf = tileSurfaces([...pieces.at(t.u * RIDE_TILE + 1, t.w * RIDE_TILE + 1)], t.u, t.w);
    stats["surfaces"] = (stats["surfaces"] ?? 0) + t.surf.length;
    if (!t.surf.length && !t.bld.length && !t.tree.length) continue;
    const z = zip(t);
    save(`${OUT}/tiles/${key}.json.gz`, z);
    index.tiles[key] = z.length; bytes += z.length; big = Math.max(big, z.length);
    if (++n % 200 === 0) log(`${n} tiles, ${(bytes / 1e6).toFixed(1)} MB`);
  }
  stats["tiles"] = n;
  for (const [k, v] of Object.entries(stats)) index.counts[k] = v;
  if (at == null) {
    save(`${OUT}/terrain.bin.gz`, gzipSync(encodeRideTerrain(terrain), { level: 9 }));
    save(`${OUT}/graph.json.gz`, zip(graphFile(streets)));
    save(`${OUT}/index.json`, JSON.stringify(index));
  }
  if (whole) for (const f of readdirSync(`${OUT}/tiles`)) if (!(f.replace(".json.gz", "") in index.tiles)) rmSync(`${OUT}/tiles/${f}`);
  log(`done: ${n} tiles, ${(bytes / 1e6).toFixed(1)} MB, largest ${(big / 1e3).toFixed(0)} kB`);
  console.log(index.counts);
}
main().catch((e) => { console.error(e); process.exit(1); });
