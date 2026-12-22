/**
 * Drapes flat shapes over the terrain. The visible ground is one continuous
 * sheet of planar triangles: a square grid with corner heights from the
 * terrain, each square halved from south-west to north-east. Every shape is
 * cut along that grid, so anything laid on anything else stays exactly
 * parallel to it: no cracks between neighbours, no paint sinking into a hill.
 */
import { RIDE_TILE } from "@/lib/ride/geo";
import type { MeshWriter } from "../../core/mesh";
import { split, triangulate, type Ring } from "./geom";

export type Lift = number | ((x: number, y: number) => number);

export class Drape {
  readonly n: number; readonly c: number;
  private H: Float32Array; private NX: Float32Array; private NZ: Float32Array;
  /** squares flat enough to skip the diagonal */
  private flat: Uint8Array;

  constructor(h: (x: number, y: number) => number, coarse: number) {
    // the finest grid that keeps the sheet within a centimetre or so of the terrain
    let bend = 0;
    for (let j = 0; j <= 10; j++) for (let i = 0; i <= 10; i++) {
      const x = i * 20, y = j * 20, a = h(x, y) * 2;
      bend = Math.max(bend, Math.abs(h(x + 6, y) + h(x - 6, y) - a) / 36, Math.abs(h(x, y + 6) + h(x, y - 6) - a) / 36);
    }
    const n = (this.n = coarse * (bend > 0.03 ? 4 : bend > 0.003 ? 2 : 1)), c = (this.c = RIDE_TILE / n), m = n + 1;
    this.H = new Float32Array(m * m); this.NX = new Float32Array(m * m); this.NZ = new Float32Array(m * m); this.flat = new Uint8Array(n * n);
    for (let j = 0, k = 0; j <= n; j++) for (let i = 0; i <= n; i++, k++) {
      const x = i * c, y = j * c;
      this.H[k] = h(x, y);
      const sx = (h(x + 2, y) - h(x - 2, y)) / 4, sy = (h(x, y + 2) - h(x, y - 2)) / 4, l = 1 / Math.hypot(sx, 1, sy);
      this.NX[k] = -sx * l; this.NZ[k] = sy * l;
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * m + i;
      this.flat[j * n + i] = Math.abs(this.H[k] + this.H[k + m + 1] - this.H[k + 1] - this.H[k + m]) < 0.003 ? 1 : 0;
    }
  }
  /** height of the sheet; within a cell given by its index when a point sits on the line between two */
  h(x: number, y: number): number {
    const n = this.n, m = n + 1, i = Math.max(0, Math.min(n - 1, Math.floor(x / this.c))), j = Math.max(0, Math.min(n - 1, Math.floor(y / this.c)));
    const k = j * m + i, fx = x / this.c - i, fy = y / this.c - j, H = this.H, a = H[k], d = H[k + m + 1];
    return fx >= fy ? a + (H[k + 1] - a) * fx + (d - H[k + 1]) * fy : a + (d - H[k + m]) * fx + (H[k + m] - a) * fy;
  }
  /** terrain normal, interpolated (three.js axes) */
  normal(x: number, y: number): readonly [number, number, number] {
    const n = this.n, m = n + 1, i = Math.max(0, Math.min(n - 1, Math.floor(x / this.c))), j = Math.max(0, Math.min(n - 1, Math.floor(y / this.c)));
    const k = j * m + i, u = x / this.c - i, v = y / this.c - j;
    const f = (A: Float32Array) => (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + m] * (1 - u) + A[k + m + 1] * u) * v;
    const nx = f(this.NX), nz = f(this.NZ);
    return [nx, Math.sqrt(Math.max(0, 1 - nx * nx - nz * nz)), nz];
  }
  /** cut a region along the grid and hand over each planar piece */
  pieces(rings: Ring[], out: (r: Ring[]) => void) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of rings) for (let i = 0; i < r.length; i += 2) {
      if (r[i] < x0) x0 = r[i]; if (r[i] > x1) x1 = r[i];
      if (r[i + 1] < y0) y0 = r[i + 1]; if (r[i + 1] > y1) y1 = r[i + 1];
    }
    if (!(x1 > x0)) return;
    const c = this.c, n = this.n, e = 1e-6, cl = (v: number) => Math.max(0, Math.min(n - 1, v));
    this.rec(rings, cl(Math.floor(x0 / c + e)), cl(Math.floor(y0 / c + e)), cl(Math.ceil(x1 / c - e) - 1) + 1, cl(Math.ceil(y1 / c - e) - 1) + 1, out);
  }
  private rec(rings: Ring[], i0: number, j0: number, i1: number, j1: number, out: (r: Ring[]) => void) {
    if (!rings.length) return;
    const w = i1 - i0, d = j1 - j0;
    if (w <= 1 && d <= 1) {
      if (this.flat[j0 * this.n + i0]) return out(rings);
      const [lo, hi] = split(rings, -1, 1, (j0 - i0) * this.c);
      if (lo.length) out(lo);
      if (hi.length) out(hi);
      return;
    }
    if (w >= d) {
      const m = i0 + (w >> 1), [lo, hi] = split(rings, 1, 0, m * this.c);
      this.rec(lo, i0, j0, m, j1, out); this.rec(hi, m, j0, i1, j1, out);
    } else {
      const m = j0 + (d >> 1), [lo, hi] = split(rings, 0, 1, m * this.c);
      this.rec(lo, i0, j0, i1, m, out); this.rec(hi, i0, m, i1, j1, out);
    }
  }
  /** a region as triangles with the writer's current style; uv = tile metres */
  region(m: MeshWriter, rings: Ring[], lift: Lift = 0) {
    this.pieces(rings, (r) => this.face(m, r, lift));
  }
  face(m: MeshWriter, rings: Ring[], lift: Lift) {
    triangulate(rings, (p, idx) => {
      const base = m.n;
      for (let i = 0; i < p.length; i += 2) {
        const x = p[i], y = p[i + 1], N = this.normal(x, y);
        m.vert(x, this.h(x, y) + (typeof lift === "number" ? lift : lift(x, y)), -y, N[0], N[1], N[2], x, y);
      }
      for (let i = 0; i < idx.length; i += 3) m.tri(base + idx[i], base + idx[i + 1], base + idx[i + 2]);
    });
  }
  /** a small convex shape: ring of x, y; clipped to the tile */
  patch(m: MeshWriter, ring: Ring, lift: Lift) {
    let r: Ring[] = [ring];
    for (let i = 0; i < ring.length; i += 2)
      if (ring[i] < 0 || ring[i + 1] < 0 || ring[i] > RIDE_TILE || ring[i + 1] > RIDE_TILE) {
        r = split(split(split(split(r, 1, 0, 0)[1], 1, 0, RIDE_TILE)[0], 0, 1, 0)[1], 0, 1, RIDE_TILE)[0];
        break;
      }
    this.region(m, r, lift);
  }
  /** parameters 0…1 where the segment crosses the grid, ends included */
  cuts(x0: number, y0: number, x1: number, y1: number): number[] {
    const t = [0, 1], c = this.c;
    const line = (a: number, b: number) => {
      if (Math.abs(a - b) < 1e-9) return;
      const lo = Math.min(a, b), hi = Math.max(a, b);
      for (let k = Math.floor(lo / c) + 1; k * c < hi; k++) t.push((k * c - a) / (b - a));
    };
    line(x0, x1); line(y0, y1); line(x0 - y0, x1 - y1);
    const L = Math.hypot(x1 - x0, y1 - y0);
    t.sort((a, b) => a - b);
    return t.filter((v, i) => i === 0 || (v - t[i - 1]) * L > 1e-3 || i === t.length - 1);
  }
}
