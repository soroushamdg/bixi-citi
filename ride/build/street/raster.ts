/** Polygons to cells. Row 0 is the south edge; a cell belongs to a polygon when its centre does. */
import type { Ring } from "./geom";

const xs = new Float64Array(4096);
export function fill(out: Uint8Array | Uint16Array, n: number, cell: number, rings: Ring[], put: number, only = -1) {
  let lo = Infinity, hi = -Infinity;
  for (const r of rings) for (let i = 1; i < r.length; i += 2) { if (r[i] < lo) lo = r[i]; if (r[i] > hi) hi = r[i]; }
  const j0 = Math.max(0, Math.ceil(lo / cell - 0.5)), j1 = Math.min(n - 1, Math.ceil(hi / cell - 0.5) - 1);
  if (j1 < j0) return;
  // edges in buckets by the first row they cross, as linked lists
  const head = new Int32Array(j1 - j0 + 1).fill(-1), next: number[] = [], E: number[] = [];
  for (const r of rings)
    for (let i = 0, k = r.length - 2; i < r.length; k = i, i += 2) {
      let ax = r[k], ay = r[k + 1], bx = r[i], by = r[i + 1];
      if (ay === by) continue;
      if (ay > by) { [ax, bx] = [bx, ax]; [ay, by] = [by, ay]; }
      const a = Math.max(j0, Math.ceil(ay / cell - 0.5)), b = Math.min(j1, Math.ceil(by / cell - 0.5) - 1);
      if (b < a) continue;
      const s = (bx - ax) / (by - ay);
      next.push(head[a - j0]); head[a - j0] = next.length - 1;
      E.push(b, ax + ((a + 0.5) * cell - ay) * s, s * cell);
    }
  let live: number[] = [];
  for (let j = j0; j <= j1; j++) {
    for (let e = head[j - j0]; e >= 0; e = next[e]) live.push(e);
    let m = 0, dead = false;
    for (const e of live) {
      // insertion sort: a handful of crossings per row, nearly sorted
      const x = E[e * 3 + 1];
      let k = m++;
      while (k > 0 && xs[k - 1] > x) { xs[k] = xs[k - 1]; k--; }
      xs[k] = x;
      E[e * 3 + 1] = x + E[e * 3 + 2];
      if (E[e * 3] === j) dead = true;
    }
    for (let k = 0; k + 1 < m; k += 2) {
      const a = Math.max(0, Math.ceil(xs[k] / cell - 0.5)), b = Math.min(n - 1, Math.ceil(xs[k + 1] / cell - 0.5) - 1);
      if (b < a) continue;
      if (only < 0) out.fill(put, j * n + a, j * n + b + 1);
      else for (let i = j * n + a, e = j * n + b; i <= e; i++) if (out[i] === only) out[i] = put;
    }
    if (dead) live = live.filter((e) => E[e * 3] > j);
  }
}
