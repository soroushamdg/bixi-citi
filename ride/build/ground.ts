/**
 * The ground of a tile: streets, kerbs, pavements, paint, yards and parks,
 * draped on the terrain. Geometry goes to one mesh, "ground:ns". Also fills
 * the SurfaceGrid, which decides what a wheel feels and how high it stands.
 *
 * extra.water     triangles x, y, z of open water, flat, tile-local (the far module gives it a material)
 * extra.potholes  x, z, radius, depth of every hole, tile-local
 */
import { SURF } from "@/lib/ride/format";
import { RIDE_TILE } from "@/lib/ride/geo";
import { SURF_CELL, SURF_N, type Builder } from "../core/build";
import { MAT, type MeshWriter } from "../core/mesh";
import { distant, skirt } from "./street/distant";
import { covers, cutHoles, findHoles, leaves, potholes, repairs, water } from "./street/details";
import { marks } from "./street/marks";
import { m, Plan } from "./street/plan";
import { fill } from "./street/raster";
import { findRamps, kerbs, plates, shade, surfaces } from "./street/surfaces";
import { winter } from "./street/winter";
import { yards } from "./street/yards";

/** LOD 0 plan of the tile being built, for the props builder that runs right after */
export const plans = new WeakMap<object, Plan>();

export const ground: Builder = (b) => {
  const w = b.mesh("ground:ns"), t = b.tile;
  const grid = (b.surf = new Uint8Array(SURF_N * SURF_N));
  for (const q of t.surf) fill(grid, SURF_N, SURF_CELL, q.r.map(m), q.s);

  if (b.lod === 1) {
    skirt(w, distant(b, w));
    if (t.surf.some((q) => q.s === SURF.water)) water(b, new Plan(t, b.h), w);
    return;
  }

  const P = new Plan(t, b.h), rng = b.rng((t.u * 73856093) ^ (t.w * 19349663));
  plans.set(b, P);
  P.findKerbs();
  P.index();
  findRamps(P);
  const holes = findHoles(P, rng);
  cutHoles(P, holes);

  surfaces(P, w);
  kerbs(P, w, b.season);
  plates(P, w);
  yards(P, w);
  potholes(P, w, holes);
  repairs(P, w, rng, holes);
  covers(P, w, rng, holes);
  marks(P, w);
  if (b.season === "autumn") leaves(P, w, rng);
  if (b.season === "winter") winter(P, w);
  water(b, P, w);
  under(P, w);
  skirt(w, P.D);

  if (holes.length) b.extra.potholes = new Float32Array(holes.flatMap((h) => [h.x, -h.y, h.r, 0.03 + Math.min(0.05, h.r * 0.13)]));
  // wheels meet the ramp half a metre later than the kerb line, which is where the slope reaches kerb height
  for (const r of P.ramps) {
    const c = (a: number, s: number) => [r.x + r.tx * a + r.nx * s, r.y + r.ty * a + r.ny * s];
    fill(grid, SURF_N, SURF_CELL, [[...c(-r.w - 0.1, -0.3), ...c(r.w + 0.1, -0.3), ...c(r.w + 0.1, r.d * 0.5), ...c(-r.w - 0.1, r.d * 0.5)]], SURF.road);
  }
};

/** A dark sheet below: the survey leaves hairlines between slabs, and daylight must not come through them. Coarse, and under the lowest ground around each corner. */
function under(P: Plan, w: MeshWriter) {
  const n = 32, c = RIDE_TILE / n, m = n + 1, wet = new Uint8Array(n * n), H = new Float32Array(m * m).fill(Infinity), k = 4;
  if (P.polys.some((q) => q.s === SURF.water)) {
    const fine = new Uint8Array(RIDE_TILE * RIDE_TILE);
    for (const q of P.polys) if (q.s === SURF.water) fill(fine, RIDE_TILE, 1, q.rings, 1);
    fine.forEach((v, i) => { if (v) wet[Math.floor(Math.floor(i / RIDE_TILE) / c) * n + Math.floor((i % RIDE_TILE) / c)] = 1; });
  }
  for (let j = 0; j <= n * k; j++) for (let i = 0; i <= n * k; i++) {
    const h = P.D.h((i * c) / k, (j * c) / k) - 0.06;
    for (let b = Math.floor(j / k); b * k < j + k && b <= n; b++) for (let a = Math.floor(i / k); a * k < i + k && a <= n; a++) if (h < H[b * m + a]) H[b * m + a] = h;
  }
  shade(w, MAT.asphalt, [120, 118, 114], 1, 0.6);
  const v = w.n;
  for (let j = 0, q = 0; j <= n; j++) for (let i = 0; i <= n; i++, q++) w.vert(i * c, H[q], -j * c, 0, 1, 0, i * c, j * c);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (!wet[j * n + i]) { const a = v + j * m + i; w.tri(a, a + 1, a + m + 1).tri(a, a + m + 1, a + m); }
}
