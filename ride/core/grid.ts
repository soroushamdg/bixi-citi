/** The walls and posts of one tile in 10 m squares, so that a wheel asks about the few beside it, not about all of them. */
import { RIDE_TILE } from "@/lib/ride/geo";
import type { Hit } from "./types";

const CELL = 10, N = RIDE_TILE / CELL;
/** things past the edge live in the outermost squares; questions from out there look in the same place */
const cl = (v: number) => (v < 0 ? 0 : v >= N ? N - 1 : v | 0);

export class Grid {
  /** first item of every square, and the items: wall number, or −1 − post number */
  private from = new Uint32Array(N * N + 1); private items: Int16Array;
  private asked: Uint32Array; private turn = 0;

  /** seg: x0, z0, x1, z1, top; cir: x, z, radius, top; ox, oz: where the tile's corner is in the world */
  constructor(private seg: Float32Array, private cir: Float32Array, private ox: number, private oz: number) {
    const ns = seg.length / 5, nc = cir.length / 4;
    this.asked = new Uint32Array(ns);
    const each = (f: (cell: number, item: number) => void) => {
      for (let i = 0; i < ns; i++) {
        const o = i * 5, i0 = cl(Math.min(seg[o], seg[o + 2]) / CELL), i1 = cl(Math.max(seg[o], seg[o + 2]) / CELL), j0 = cl(-Math.max(seg[o + 1], seg[o + 3]) / CELL), j1 = cl(-Math.min(seg[o + 1], seg[o + 3]) / CELL);
        for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) f(j * N + k, i);
      }
      for (let i = 0; i < nc; i++) f(cl(-cir[i * 4 + 1] / CELL) * N + cl(cir[i * 4] / CELL), -1 - i);
    };
    each((c) => { this.from[c + 1]++; });
    for (let i = 0; i < N * N; i++) this.from[i + 1] += this.from[i];
    this.items = new Int16Array(this.from[N * N]);
    const at = this.from.slice();
    each((c, i) => { this.items[at[c]++] = i; });
  }

  /** adds what a circle in world x, z touches to `hits`; makes a new list for the first */
  touch(x: number, z: number, r: number, y: number, hits: Hit[]): Hit[] {
    const lx = x - this.ox, lz = z - this.oz, S = this.seg, C = this.cir;
    // posts are filed by their centre: reach a little further for thick ones
    const R = r + 3, i0 = cl((lx - R) / CELL), i1 = cl((lx + R) / CELL), j0 = cl((-lz - R) / CELL), j1 = cl((-lz + R) / CELL), turn = ++this.turn;
    for (let j = j0; j <= j1; j++) for (let c = j * N + i0, e = j * N + i1; c <= e; c++) for (let q = this.from[c]; q < this.from[c + 1]; q++) {
      const it = this.items[q];
      let px: number, pz: number, rr = r;
      if (it >= 0) {
        if (this.asked[it] === turn) continue;
        this.asked[it] = turn;
        const o = it * 5, ax = S[o], az = S[o + 1], ex = S[o + 2] - ax, ez = S[o + 3] - az;
        if (S[o + 4] < y) continue;
        const k = Math.max(0, Math.min(1, ((lx - ax) * ex + (lz - az) * ez) / (ex * ex + ez * ez || 1)));
        px = ax + ex * k; pz = az + ez * k;
      } else {
        const o = (-1 - it) * 4;
        if (C[o + 3] < y) continue;
        px = C[o]; pz = C[o + 1]; rr = r + C[o + 2];
      }
      const dx = lx - px, dz = lz - pz, d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr) continue;
      const d = Math.sqrt(d2), hit: Hit = { depth: rr - d, nx: d > 1e-4 ? dx / d : 1, nz: d > 1e-4 ? dz / d : 0, kind: it >= 0 ? "wall" : "prop", ref: undefined };
      if (hits.length) hits.push(hit); else hits = [hit];
    }
    return hits;
  }

  /** distance to the first wall along a ray, or `best` */
  ray(x: number, z: number, dx: number, dz: number, best: number): number {
    const ox = x - this.ox, oz = z - this.oz, S = this.seg, bx = ox + dx * best, bz = oz + dz * best, turn = ++this.turn;
    const i0 = cl(Math.min(ox, bx) / CELL), i1 = cl(Math.max(ox, bx) / CELL), j0 = cl(-Math.max(oz, bz) / CELL), j1 = cl(-Math.min(oz, bz) / CELL);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      // inner squares the ray misses need no look; the outer ones stand for more than their size
      if (i > 0 && j > 0 && i < N - 1 && j < N - 1) { const cx = (i + 0.5) * CELL - ox, cz = -(j + 0.5) * CELL - oz; if (Math.abs(cx * dz - cz * dx) > CELL * 0.71) continue; }
      for (let q = this.from[j * N + i]; q < this.from[j * N + i + 1]; q++) {
        const it = this.items[q];
        if (it < 0 || this.asked[it] === turn) continue;
        this.asked[it] = turn;
        const o = it * 5, ex = S[o + 2] - S[o], ez = S[o + 3] - S[o + 1], den = dx * ez - dz * ex;
        if (den < 1e-9 && den > -1e-9) continue;
        const t = ((S[o] - ox) * ez - (S[o + 1] - oz) * ex) / den, k = ((S[o] - ox) * dz - (S[o + 1] - oz) * dx) / den;
        if (t > 0 && t < best && k >= 0 && k <= 1) best = t;
      }
    }
    return best;
  }
}
