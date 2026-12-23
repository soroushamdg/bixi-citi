/**
 * Every tree of the ride as one point: node_modules/.bin/tsx ride/far/bake-trees.mts   (two minutes, after bake.mts)
 * The street's own builders plant them, so the ones far away stand where the near ones will, in the same colours.
 *
 *   trees.bin.gz  Uint32 count, then per tree Int16 x, y in 0.25 m from tile corner packed below, see `FarTrees`
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import type { RideTile } from "@/lib/ride/format";
import { RIDE_TILE } from "@/lib/ride/geo";
import { decodeRideTerrain } from "@/lib/ride/terrain";
import { INST, runBuilders } from "../core/build";
import { BUILDERS } from "../build";
import { SPECIES } from "../trees/species";
import { encodeTrees, type FarTree } from "./format";

const gz = (p: string) => { const b = gunzipSync(readFileSync(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const terrain = decodeRideTerrain(gz("public/ride/terrain.bin.gz")), out: FarTree[] = [], need = BUILDERS.filter(([n]) => n === "ground" || n === "trees");
for (const f of readdirSync("public/ride/tiles")) {
  const t = JSON.parse(gunzipSync(readFileSync(`public/ride/tiles/${f}`)).toString()) as RideTile, T = runBuilders(t, terrain, 1, "summer", need).inst.tree;
  for (let i = 0; T && i < T.length; i += INST) {
    const kind = T[i + 5] & 31, s = SPECIES[kind], g = Math.min(1.1, Math.max(0.35, (T[i + 4] / s.dbh) ** 0.6)), r = s.r * g, h = s.h * g;
    if (r < 1) continue;
    out.push({ x: t.u * RIDE_TILE + T[i], y: t.w * RIDE_TILE - T[i + 2], z: T[i + 1] + h * (1 + s.base) * 0.5, r, seed: T[i + 6], kind });
  }
}
const z = gzipSync(encodeTrees(out), { level: 9 });
writeFileSync("public/ride/far/trees.bin.gz", z);
console.log(`${out.length} trees, ${(z.length / 1024).toFixed(0)} kB`);
