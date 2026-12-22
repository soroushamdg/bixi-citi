import type { Builder } from "../core/build";
import { MAT } from "../core/mesh";

/** Placeholder: plain extrusions. */
export const buildings: Builder = (b) => {
  for (const g of b.tile.bld) {
    if (g.lm) continue;
    const r = g.r[0], n = r.length / 2, rnd = b.rng(g.i);
    let base = Infinity;
    for (let k = 0; k < n; k++) base = Math.min(base, b.h(r[k * 2] / 100, r[k * 2 + 1] / 100));
    const top = base + g.h / 100, m = b.mesh("bld").style(MAT.brickRed, [200 + rnd() * 55, 200, 190]);
    for (let k = 0; k < n; k++) {
      const x0 = r[k * 2] / 100, y0 = r[k * 2 + 1] / 100, q = ((k + 1) % n) * 2, x1 = r[q] / 100, y1 = r[q + 1] / 100;
      m.quad([x0, base - 1, -y0], [x1, base - 1, -y1], [x1, top, -y1], [x0, top, -y0]);
      b.seg(x0, -y0, x1, -y1, top);
    }
  }
};
