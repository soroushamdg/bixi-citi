/** What lies where, on a half-metre grid over the whole region: cheap answers for everything placed after the ground. */
import type { Ring } from "../city/geom";

export const RC = 0.5;
export class Raster {
  readonly nx: number; readonly ny: number; readonly d: Uint8Array;
  constructor(readonly x0: number, readonly y0: number, x1: number, y1: number) {
    this.nx = Math.ceil((x1 - x0) / RC); this.ny = Math.ceil((y1 - y0) / RC);
    this.d = new Uint8Array(this.nx * this.ny);
  }
  at(x: number, y: number): number {
    const i = Math.floor((x - this.x0) / RC), j = Math.floor((y - this.y0) / RC);
    return i >= 0 && j >= 0 && i < this.nx && j < this.ny ? this.d[j * this.nx + i] : 0;
  }
  /** even-odd fill; `only` limits it to cells that hold 0 */
  fill(rings: Ring[], v: number, only = false) { this.scan(rings, (k) => { if (!only || !this.d[k]) this.d[k] = v; }); }
  /** even-odd fill of the cells that hold `from` */
  swap(rings: Ring[], from: number, to: number) { this.scan(rings, (k) => { if (this.d[k] === from) this.d[k] = to; }); }
  private scan(rings: Ring[], f: (k: number) => void) {
    let lo = Infinity, hi = -Infinity;
    for (const r of rings) for (const p of r) { if (p[1] < lo) lo = p[1]; if (p[1] > hi) hi = p[1]; }
    const j0 = Math.max(0, Math.floor((lo - this.y0) / RC)), j1 = Math.min(this.ny - 1, Math.floor((hi - this.y0) / RC));
    const xs: number[] = [];
    for (let j = j0; j <= j1; j++) {
      const y = this.y0 + (j + 0.5) * RC;
      xs.length = 0;
      for (const r of rings)
        for (let i = 0, k = r.length - 1; i < r.length; k = i++) {
          const a = r[k], b = r[i];
          if (a[1] > y !== b[1] > y) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
        }
      xs.sort((a, b) => a - b);
      for (let q = 0; q + 1 < xs.length; q += 2) {
        const i0 = Math.max(0, Math.ceil((xs[q] - this.x0) / RC - 0.5)), i1 = Math.min(this.nx - 1, Math.floor((xs[q + 1] - this.x0) / RC - 0.5));
        for (let k = j * this.nx + i0, e = j * this.nx + i1; k <= e; k++) f(k);
      }
    }
  }
}
