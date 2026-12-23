import { describe, expect, it } from "vitest";
import { shape } from "./body";
import { KINDS, SPECS } from "./spec";

describe("vehicle shapes", () => {
  it.each([[true, 6000], [false, 500]] as const)("share one index, near=%s", (near, max) => {
    const all = SPECS.map((p) => shape(p, near));
    expect(all.length).toBe(KINDS);
    expect(all[0].index.length / 3).toBeLessThanOrEqual(max);
    for (const [k, m] of all.entries()) {
      expect(m.verts).toBe(all[0].verts);
      expect(m.index).toEqual(all[0].index);
      let x = 0, y = 0;
      for (let i = 0; i < m.data.length; i += 8) { expect(Number.isFinite(m.data[i] + m.data[i + 1] + m.data[i + 2] + m.data[i + 3])).toBe(true); x = Math.max(x, Math.abs(m.data[i])); y = Math.max(y, m.data[i + 1]); }
      expect(x).toBeLessThan(SPECS[k].W / 2 + 0.65);
      expect(y).toBeLessThan(SPECS[k].H + 0.7);
    }
  });
  it("has its skin facing out", () => {
    for (const near of [true, false]) for (const p of SPECS) {
      const m = shape(p, near), at = (i: number) => m.data.subarray(i * 8, i * 8 + 5);
      let out = 0, all = 0;
      for (let i = 0; i < m.index.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => at(m.index[i + k]));
        if (a[4] !== 0) continue;
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const w = Math.hypot(...n);
        if (w < 1e-4) continue;
        const e = Math.floor(a[3] / 1024) / 1023 * 2 - 1, f = (a[3] % 1024) / 1023 * 2 - 1; let q = [e, 1 - Math.abs(e) - Math.abs(f), f];
        if (q[1] < 0) q = [(1 - Math.abs(f)) * (e < 0 ? -1 : 1), q[1], (1 - Math.abs(e)) * (f < 0 ? -1 : 1)];
        all++; if (n[0] * q[0] + n[1] * q[1] + n[2] * q[2] > 0) out++;
      }
      expect(out / all).toBeGreaterThan(0.93);
    }
  });
});
