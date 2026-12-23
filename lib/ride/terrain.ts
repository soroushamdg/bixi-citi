/**
 * Ground heights for the ride: one smoothed 12 m grid over the whole area
 * plus a margin (public/ride/terrain.bin.gz). Sampling is a quadratic
 * B-spline, so slopes are continuous and a rolling wheel never feels a crease.
 *
 *   Int32 magic 'RDTR', nx, ny, 0 · Float32 x0, y0, dx, waterLevel · Int16 height cm [nx*ny], south → north
 */
export const RIDE_TERRAIN_MAGIC = 0x52544452;

export interface RideTerrain {
  nx: number; ny: number;
  /** world position of sample (0, 0) and the spacing, metres */
  x0: number; y0: number; dx: number;
  /** typical river level beside the Old Port, metres */
  water: number;
  h: Float32Array;
}

export function encodeRideTerrain(t: RideTerrain): Uint8Array {
  const buf = new ArrayBuffer(32 + t.nx * t.ny * 2);
  new Int32Array(buf, 0, 4).set([RIDE_TERRAIN_MAGIC, t.nx, t.ny, 0]);
  new Float32Array(buf, 16, 4).set([t.x0, t.y0, t.dx, t.water]);
  const q = new Int16Array(buf, 32);
  for (let i = 0; i < q.length; i++) q[i] = Math.round(t.h[i] * 100);
  return new Uint8Array(buf);
}

export function decodeRideTerrain(buf: ArrayBuffer): RideTerrain {
  const [magic, nx, ny] = new Int32Array(buf, 0, 3);
  if (magic !== RIDE_TERRAIN_MAGIC) throw new Error("not a ride terrain file");
  const [x0, y0, dx, water] = new Float32Array(buf, 16, 4);
  return { nx, ny, x0, y0, dx, water, h: Float32Array.from(new Int16Array(buf, 32, nx * ny), (v) => v / 100) };
}

/** Ground elevation (m) at world (x east, y north), before kerbs. Pure: safe in workers. */
export function heightAt(t: RideTerrain, x: number, y: number): number {
  const fx = (x - t.x0) / t.dx, fy = (y - t.y0) / t.dx;
  const i = Math.max(1, Math.min(t.nx - 2, Math.round(fx))), j = Math.max(1, Math.min(t.ny - 2, Math.round(fy)));
  const a = Math.max(-0.5, Math.min(0.5, fx - i)), b = Math.max(-0.5, Math.min(0.5, fy - j));
  const ax = 0.5 * (0.5 - a) * (0.5 - a), bx = 0.75 - a * a, cx = 0.5 * (0.5 + a) * (0.5 + a);
  const ay = 0.5 * (0.5 - b) * (0.5 - b), by = 0.75 - b * b, cy = 0.5 * (0.5 + b) * (0.5 + b);
  const h = t.h, n = t.nx, k = j * n + i;
  return (
    ay * (ax * h[k - n - 1] + bx * h[k - n] + cx * h[k - n + 1]) +
    by * (ax * h[k - 1] + bx * h[k] + cx * h[k + 1]) +
    cy * (ax * h[k + n - 1] + bx * h[k + n] + cx * h[k + n + 1])
  );
}

/** The part of the grid that covers a rectangle, small enough to post to a worker with each tile. */
export function terrainPatch(t: RideTerrain, x0: number, y0: number, x1: number, y1: number): RideTerrain {
  const i0 = Math.max(0, Math.floor((x0 - t.x0) / t.dx) - 2), i1 = Math.min(t.nx - 1, Math.ceil((x1 - t.x0) / t.dx) + 2);
  const j0 = Math.max(0, Math.floor((y0 - t.y0) / t.dx) - 2), j1 = Math.min(t.ny - 1, Math.ceil((y1 - t.y0) / t.dx) + 2);
  const nx = i1 - i0 + 1, ny = j1 - j0 + 1, h = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) h.set(t.h.subarray((j0 + j) * t.nx + i0, (j0 + j) * t.nx + i1 + 1), j * nx);
  return { nx, ny, x0: t.x0 + i0 * t.dx, y0: t.y0 + j0 * t.dx, dx: t.dx, water: t.water, h };
}
