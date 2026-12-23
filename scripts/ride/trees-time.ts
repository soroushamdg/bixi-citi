/** How long the tree builder takes on a sample of real tiles: npx tsx scripts/ride/trees-time.ts */
import { readFileSync, readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import type { RideTile } from "../../lib/ride/format";
import { decodeRideTerrain } from "../../lib/ride/terrain";
import { ground } from "../../ride/build/ground";
import { trees } from "../../ride/build/trees";
import { runBuilders, type Builder } from "../../ride/core/build";

const unzip = (f: string) => { const b = gunzipSync(readFileSync(f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const dir = "public/ride/tiles", terrain = decodeRideTerrain(unzip("public/ride/terrain.bin.gz")), names = readdirSync(dir).filter((_, i) => i % 17 === 0);
for (const lod of [0, 1] as const) {
  const ms: number[] = [];
  let odd = 0;
  for (const n of names) {
    const tile = JSON.parse(new TextDecoder().decode(unzip(`${dir}/${n}`))) as RideTile, runs: number[] = [];
    const timed: Builder = (b) => { const t = performance.now(); trees(b); runs.push(performance.now() - t); };
    const go = () => runBuilders(tile, terrain, lod, "autumn", [["ground", ground], ["trees", timed]]).inst.tree ?? new Float32Array(0);
    const a = go(), b = go();
    // the same tile must always give the same trees
    if (a.length !== b.length || a.some((v, i) => !Number.isFinite(v) || v !== b[i])) odd++;
    ms.push(Math.min(...runs));
  }
  ms.sort((p, q) => p - q);
  console.log(`LOD ${lod}, ${ms.length} tiles: median ${ms[ms.length >> 1].toFixed(1)} ms, 95 % ${ms[Math.floor(ms.length * 0.95)].toFixed(1)}, worst ${ms.at(-1)!.toFixed(1)}; ${odd} not repeatable`);
}
