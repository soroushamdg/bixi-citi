import type { Builder } from "../core/build";
import { SURF_N } from "../core/build";
import { MAT } from "../core/mesh";
import { RIDE_TILE } from "@/lib/ride/geo";

/** Placeholder: a plain asphalt sheet that follows the terrain. */
export const ground: Builder = (b) => {
  const m = b.mesh("ground:ns").style(MAT.asphalt), S = 10, N = RIDE_TILE / S;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const p = (a: number, c: number) => [a * S, b.h(a * S, c * S), -c * S] as const;
      m.quad(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1));
    }
  b.surf = new Uint8Array(SURF_N * SURF_N).fill(1);
};
