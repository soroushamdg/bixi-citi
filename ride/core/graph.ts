/** Street graph at run time: lookups and cycling routes. Placeholder until the pipeline fills it. */
import type { StreetGraphFile } from "@/lib/ride/format";
import type { Graph } from "./types";

export function createGraph(file: StreetGraphFile): Graph {
  return {
    file,
    line: () => new Float32Array(0), length: () => 0, out: () => [], nodePos: () => [0, 0],
    nearest: () => null, route: () => null,
  };
}
