/** Fetches, decodes and builds one tile at a time. Several of these run side by side. */
import type { RideTile } from "@/lib/ride/format";
import type { RideTerrain } from "@/lib/ride/terrain";
import { BUILDERS } from "../build";
import { runBuilders, transfers, type BuildCtx } from "./build";

export interface TileJob { id: number; url: string; terrain: RideTerrain; lod: 0 | 1; season: BuildCtx["season"]; data?: RideTile }

const w = self as unknown as { onmessage: (e: MessageEvent<TileJob>) => void; postMessage(m: unknown, t: Transferable[]): void };
w.onmessage = async ({ data: j }) => {
  try {
    let tile = j.data;
    if (!tile) {
      const r = await fetch(j.url);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      // some hosts already decode .gz: look at the bytes
      const buf = new Uint8Array(await r.arrayBuffer());
      const text = buf[0] === 0x1f && buf[1] === 0x8b
        ? await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).text()
        : new TextDecoder().decode(buf);
      tile = JSON.parse(text) as RideTile;
    }
    const built = runBuilders(tile, j.terrain, j.lod, j.season, BUILDERS);
    w.postMessage({ id: j.id, tile: j.data ? null : tile, built }, transfers(built));
  } catch (e) {
    w.postMessage({ id: j.id, error: String(e) }, []);
  }
};
