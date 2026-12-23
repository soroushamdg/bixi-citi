/**
 * One mesh per tile. Everything the builders wrote goes into one set of buffers, and the triangles are put in an order that
 * lets the main thread draw just what counts (ride/core/cells.ts):
 *
 *   entry    one square of the tile (CELL metres) × casts a shadow or not; has its own box
 *   class    inside an entry, parts run from large to small, so "nothing smaller than x" is a shorter count
 *
 * A part is whatever shares vertices: a quad, a bar, a whole pavement. Its size is that of a compact patch it covers on
 * screen: a long thin bar counts for less than its length and for more than its width.
 */
import { RIDE_TILE } from "@/lib/ride/geo";
import type { MeshWriter, MeshData } from "./mesh";

/** upper sizes (m) of the classes, largest class first in the buffers; the last bound is open */
export const SIZES = [0.03, 0.05, 0.08, 0.12, 0.18, 0.27, 0.42, 0.7, 1.2] as const;
export const CLASSES = SIZES.length + 1;
/** floats per entry: start, box min, box max, casts, then CLASSES running counts: [k] = indices of parts in class ≥ CLASSES − 1 − k */
export const ENTRY = 8 + CLASSES;

export interface TileMesh extends Omit<MeshData, "index"> {
  index: Uint32Array | Uint16Array;
  entries: Float32Array;
  /** builder meshes in the order their vertices lie, for the profiler: name and first vertex */
  parts: Array<{ name: string; from: number }>;
}

/** scratch that lives as long as the worker */
let gStart = new Uint32Array(0), gCount = new Uint32Array(0), gKey = new Uint16Array(0), src = new Uint32Array(0);
const need = (n: number, idx: number) => {
  if (gStart.length < n) { const m = Math.ceil(n * 1.3); gStart = new Uint32Array(m); gCount = new Uint32Array(m); gKey = new Uint16Array(m); }
  if (src.length < idx) src = new Uint32Array(Math.ceil(idx * 1.3));
};
const classOf = (e: number) => { let k = 0; while (k < SIZES.length && e >= SIZES[k]) k++; return k; };

export function pack(list: Array<[string, MeshWriter]>, cell: number): TileMesh | null {
  let nv = 0, ni = 0;
  for (const [, w] of list) { nv += w.n; ni += w.ni; }
  if (!ni) return null;
  const position = new Float32Array(nv * 3), normal = new Int8Array(nv * 4), uv = new Float32Array(nv * 2), color = new Uint8Array(nv * 4), mat = new Uint8Array(nv * 4);
  need(ni / 3, ni);
  const N = Math.ceil(RIDE_TILE / cell), keys = N * N * 2 * CLASSES, sum = new Uint32Array(keys + 1), parts: TileMesh["parts"] = [];
  let v0 = 0, i0 = 0, ng = 0;
  const P = position, square = (x: number, z: number) => Math.max(0, Math.min(N - 1, Math.floor(-z / cell))) * N + Math.max(0, Math.min(N - 1, Math.floor(x / cell)));
  for (const [name, w] of list) {
    const r = w.raw, cast = name.endsWith(":ns") ? 0 : 1;
    parts.push({ name: name.replace(":ns", ""), from: v0 });
    position.set(r.position.subarray(0, w.n * 3), v0 * 3); normal.set(r.normal.subarray(0, w.n * 4), v0 * 4); uv.set(r.uv.subarray(0, w.n * 2), v0 * 2);
    color.set(r.color.subarray(0, w.n * 4), v0 * 4); mat.set(r.mat.subarray(0, w.n * 4), v0 * 4);
    for (let i = 0; i < w.ni; i++) src[i0 + i] = r.index[i] + v0;
    const end = i0 + w.ni;
    for (let t = i0; t < end; ) {
      /* a part: triangles written one after the other that keep using vertices seen so far */
      let hi = -1, e = t, area = 0, x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      do {
        const a = src[e], b = src[e + 1], c = src[e + 2];
        if (hi >= 0 && a > hi && b > hi && c > hi) break;
        if (a > hi) hi = a; if (b > hi) hi = b; if (c > hi) hi = c;
        const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], bx = P[b * 3], by = P[b * 3 + 1], bz = P[b * 3 + 2], cx = P[c * 3], cy = P[c * 3 + 1], cz = P[c * 3 + 2];
        const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az, nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        area += Math.sqrt(nx * nx + ny * ny + nz * nz) * 0.5;
        if (ax < x0) x0 = ax; if (ax > x1) x1 = ax; if (bx < x0) x0 = bx; if (bx > x1) x1 = bx; if (cx < x0) x0 = cx; if (cx > x1) x1 = cx;
        if (ay < y0) y0 = ay; if (ay > y1) y1 = ay; if (by < y0) y0 = by; if (by > y1) y1 = by; if (cy < y0) y0 = cy; if (cy > y1) y1 = cy;
        if (az < z0) z0 = az; if (az > z1) z1 = az; if (bz < z0) z0 = bz; if (bz > z1) z1 = bz; if (cz < z0) z0 = cz; if (cz > z1) z1 = cz;
        e += 3;
      } while (e < end);
      const long = Math.sqrt((x1 - x0) ** 2 + (y1 - y0) ** 2 + (z1 - z0) ** 2) || 1e-6, wide = area / long, k = CLASSES - 1 - classOf(Math.sqrt(wide * Math.min(long, wide * 6)));
      if (x1 - x0 <= cell && z1 - z0 <= cell) {
        const key = (square((x0 + x1) / 2, (z0 + z1) / 2) * 2 + cast) * CLASSES + k;
        gStart[ng] = t; gCount[ng] = e - t; gKey[ng] = key; ng++; sum[key + 1] += e - t;
      } else for (; t < e; t += 3) {
        const a = src[t] * 3, b = src[t + 1] * 3, c = src[t + 2] * 3, key = (square((P[a] + P[b] + P[c]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3) * 2 + cast) * CLASSES + k;
        gStart[ng] = t; gCount[ng] = 3; gKey[ng] = key; ng++; sum[key + 1] += 3;
      }
      t = e;
    }
    v0 += w.n; i0 = end;
  }
  for (let k = 0; k < keys; k++) sum[k + 1] += sum[k];
  const at = sum.slice(0, keys), index = nv < 65536 ? new Uint16Array(ni) : new Uint32Array(ni);
  for (let g = 0; g < ng; g++) { const s = gStart[g], n = gCount[g], o = at[gKey[g]]; for (let i = 0; i < n; i++) index[o + i] = src[s + i]; at[gKey[g]] = o + n; }
  /* boxes around what really lies in each entry */
  const out: number[] = [];
  for (let e = 0; e < N * N * 2; e++) {
    const s = sum[e * CLASSES], n = sum[(e + 1) * CLASSES];
    if (s === n) continue;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = s; i < n; i++) {
      const v = index[i] * 3, x = P[v], y = P[v + 1], z = P[v + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    out.push(s, x0, y0, z0, x1, y1, z1, e & 1);
    for (let k = 1; k <= CLASSES; k++) out.push(sum[e * CLASSES + k] - s);
  }
  return { position, normal, uv, color, mat, index, entries: new Float32Array(out), parts };
}
