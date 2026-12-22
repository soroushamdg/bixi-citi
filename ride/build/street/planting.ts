/** What neighbours grow along an alley: shrubs, tall grasses and flowers in the strip behind the edge. Dense in a ruelle verte. */
import { SURF } from "@/lib/ride/format";
import { RIDE_TILE } from "@/lib/ride/geo";
import { type BuildCtx, KERB } from "../../core/build";
import { KIND, MAT, type MeshWriter, type RGB } from "../../core/mesh";
import { noise, type Plan } from "./plan";
import { fill } from "./raster";
import { bush } from "./shapes";

const LEAF: Record<BuildCtx["season"], RGB[]> = {
  summer: [[132, 166, 92], [112, 150, 84], [150, 172, 100]],
  autumn: [[196, 150, 74], [176, 96, 60], [150, 150, 86], [204, 176, 84]], winter: [[150, 128, 104], [128, 108, 92]],
};
const FLOWER: RGB[] = [[214, 92, 128], [240, 236, 228], [236, 184, 64], [138, 104, 184], [208, 76, 60]];

/** a tuft of bent blades */
function tuft(w: MeshWriter, x: number, y: number, z: number, h: number, c: RGB, rng: () => number) {
  w.style(MAT.plain, c, { kind: KIND.solid, ao: 0.8, rand: rng() });
  for (let i = 0; i < 9; i++) {
    const a = rng() * 6.283, s = Math.sin(a), q = Math.cos(a), k = h * (0.65 + rng() * 0.5), o = 0.05 * rng(), l = k * (0.25 + rng() * 0.4), t = 0.014;
    const v = w.vert(x + q * o - s * t, y, z + s * o + q * t, q * 0.3, 0.9, s * 0.3, 0, 0);
    w.vert(x + q * o + s * t, y, z + s * o - q * t, q * 0.3, 0.9, s * 0.3, 0, 0);
    w.vert(x + q * l * 0.4 + s * t, y + k * 0.7, z + s * l * 0.4 - q * t, q * 0.3, 0.9, s * 0.3, 0, 0); w.vert(x + q * l * 0.4 - s * t, y + k * 0.7, z + s * l * 0.4 + q * t, q * 0.3, 0.9, s * 0.3, 0, 0);
    w.vert(x + q * l, y + k, z + s * l, q * 0.3, 0.9, s * 0.3, 0, 0);
    w.tri(v, v + 1, v + 2).tri(v, v + 2, v + 3).tri(v + 3, v + 2, v + 4).tri(v, v + 2, v + 1).tri(v, v + 3, v + 2).tri(v + 3, v + 4, v + 2);
  }
}

export function planting(b: BuildCtx, P: Plan, w: MeshWriter) {
  const T = RIDE_TILE, n = 400, built = new Uint8Array(n * n), rng = b.rng((P.tile.u * 7919) ^ (P.tile.w * 104729)), leaf = LEAF[b.season];
  for (const h of P.tile.bld) fill(built, n, 0.5, h.r.map((r) => r.map((v) => v / 100)), 1);
  let left = 230;
  const lanes = P.kerbs.filter((k) => k.high === SURF.none && (k.low === SURF.alley || k.low === SURF.greenAlley)).sort((p, q) => +(q.low === SURF.greenAlley) - +(p.low === SURF.greenAlley));
  for (const k of lanes) {
    const green = k.low === SURF.greenAlley;
    let run = 0;
    for (let i = 0; i + 3 < k.p.length && left > 0; i += 2) {
      const ex = k.p[i + 2] - k.p[i], ey = k.p[i + 3] - k.p[i + 1], L = Math.hypot(ex, ey);
      if (L < 0.05) continue;
      const dx = ex / L, dy = ey / L;
      for (; run < L && left > 0; run += (green ? 0.42 : 0.55) + rng() * 0.5) {
        const back = 0.3 + rng() * 0.25, x = k.p[i] + dx * run - dy * back, y = k.p[i + 1] + dy * run + dx * back;
        // beds come in stretches, with garage doors and gates between them
        if (noise((x + P.ox) / 5, (y + P.oy) / 5) < (green ? 0.3 : 0.62) || x < 1 || y < 1 || x > T - 1 || y > T - 1 || P.at(x, y) >= 0) continue;
        if (built[Math.floor((y + dx * 0.25) * 2) * n + Math.floor((x - dy * 0.25) * 2)]) continue;
        const g = P.D.h(x, y) + KERB - 0.03, q = rng(), c = leaf[Math.floor(rng() * leaf.length)];
        left--;
        if (q < 0.45) {
          const r = 0.2 + rng() * 0.18, h = (b.season === "winter" ? 0.22 : 0.4) + rng() * 0.45;
          w.style(MAT.leaves, c, { kind: KIND.solid, rand: rng() });
          bush(w, x, g, -y, r, h, r, q * 90, 6);
        } else tuft(w, x, g, -y, 0.3 + rng() * 0.45, b.season === "summer" ? [104, 142, 62] : b.season === "winter" ? [172, 148, 104] : [168, 156, 84], rng);
        if (q > 0.72 && b.season !== "winter") {
          const f = FLOWER[Math.floor(rng() * FLOWER.length)];
          w.style(MAT.plain, f, { kind: KIND.solid, rand: rng() });
          for (let s = 0; s < 6; s++) { const a = rng() * 6.283, r = 0.05 + rng() * 0.16, X = x + Math.cos(a) * r, Z = -y + Math.sin(a) * r, Y = g + 0.3 + rng() * 0.22, e = 0.035; const v = w.vert(X, Y + 0.03, Z, 0, 1, 0, 0, 0); for (let u = 0; u < 5; u++) w.vert(X + Math.cos(u * 1.2566) * e, Y, Z + Math.sin(u * 1.2566) * e, 0, 1, 0, 0, 0); for (let u = 0; u < 5; u++) w.tri(v, v + 1 + ((u + 1) % 5), v + 1 + u); }
        }
      }
      run -= L;
    }
  }
}
