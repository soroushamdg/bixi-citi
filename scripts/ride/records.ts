/** The city's records from .cache/mtl, one at a time. */
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";
import { project } from "../../lib/geo";
import type { Ring } from "../city/geom";

export type Rec = Record<string, string | null>;
export async function* records(layer: string, keepLine?: (l: string) => boolean): AsyncGenerator<Rec> {
  const rl = createInterface({ input: createReadStream(`.cache/mtl/${layer}.ndjson.gz`).pipe(createGunzip({ chunkSize: 1 << 20 })), crlfDelay: Infinity });
  for await (const l of rl) if (l && (!keepLine || keepLine(l))) yield JSON.parse(l) as Rec;
}

/** "POLYGON((lon lat,…),(…))" → rings in metres, not closed */
export function wkt(s: string): Ring[] {
  return s.slice(s.indexOf("((") + 2, s.lastIndexOf("))")).split(/\)\s*,\s*\(/).map((r) => {
    const out = r.split(",").map((p) => { const [a, b] = p.trim().split(" "); return project(+b, +a); });
    const a = out[0], b = out[out.length - 1];
    if (out.length > 3 && a[0] === b[0] && a[1] === b[1]) out.pop();
    return out;
  });
}
