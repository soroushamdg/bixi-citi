import { describe, expect, it } from "vitest";
import { mulberry } from "./build";
import { Grid } from "./grid";

const rng = mulberry(7), seg: number[] = [], cir: number[] = [];
for (let i = 0; i < 700; i++) { const x = rng() * 230 - 15, z = 15 - rng() * 230, a = rng() * 6.3, l = rng() * 24; seg.push(x, z, x + Math.cos(a) * l, z + Math.sin(a) * l, rng() * 12); }
for (let i = 0; i < 300; i++) cir.push(rng() * 210 - 5, 5 - rng() * 210, 0.05 + rng() * 2.6, rng() * 5);
const g = new Grid(new Float32Array(seg), new Float32Array(cir), 400, -600), S = new Float32Array(seg), C = new Float32Array(cir);

describe("grid", () => {
  it("finds exactly what asking everything finds", () => {
    let touched = 0;
    for (let n = 0; n < 1500; n++) {
      const x = rng() * 250 - 25, z = 25 - rng() * 250, r = 0.2 + rng() * 2, y = rng() * 4, want: number[] = [];
      for (let i = 0; i < S.length; i += 5) {
        const ex = S[i + 2] - S[i], ez = S[i + 3] - S[i + 1], k = Math.max(0, Math.min(1, ((x - S[i]) * ex + (z - S[i + 1]) * ez) / (ex * ex + ez * ez))), d = Math.hypot(x - S[i] - ex * k, z - S[i + 1] - ez * k);
        if (d < r && S[i + 4] >= y) want.push(r - d);
      }
      for (let i = 0; i < C.length; i += 4) { const d = Math.hypot(x - C[i], z - C[i + 1]); if (d < r + C[i + 2] && C[i + 3] >= y) want.push(r + C[i + 2] - d); }
      const got = g.touch(x + 400, z - 600, r, y, []).map((h) => h.depth).sort((a, b) => a - b);
      want.sort((a, b) => a - b); touched += want.length;
      expect(got.length).toBe(want.length);
      got.forEach((d, i) => expect(d).toBeCloseTo(want[i], 4));
    }
    expect(touched).toBeGreaterThan(300);
  });
  it("sees as far as asking every wall does", () => {
    for (let n = 0; n < 1500; n++) {
      const x = rng() * 240 - 20, z = 20 - rng() * 240, a = rng() * 6.3, dx = Math.cos(a), dz = Math.sin(a), max = 4 + rng() * 90;
      let best = max;
      for (let i = 0; i < S.length; i += 5) {
        const ex = S[i + 2] - S[i], ez = S[i + 3] - S[i + 1], den = dx * ez - dz * ex, t = ((S[i] - x) * ez - (S[i + 1] - z) * ex) / den, k = ((S[i] - x) * dz - (S[i + 1] - z) * dx) / den;
        if (t > 0 && t < best && k >= 0 && k <= 1) best = t;
      }
      expect(g.ray(x + 400, z - 600, dx, dz, max)).toBeCloseTo(best, 3);
    }
  });
});
