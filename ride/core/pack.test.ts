import { describe, expect, it } from "vitest";
import { MeshWriter } from "./mesh";
import { CLASSES, ENTRY, pack } from "./pack";

const quad = (w: MeshWriter, x: number, z: number, s: number) => {
  const v = w.n;
  for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) w.vert(x + a * s, 0, z - b * s, 0, 1, 0, a, b);
  w.tri(v, v + 1, v + 2).tri(v, v + 2, v + 3);
};
const tile = () => {
  const a = new MeshWriter(), b = new MeshWriter();
  quad(a, 5, -5, 4); quad(a, 6, -6, 0.04); quad(a, 130, -130, 4); quad(b, 7, -7, 0.3);
  return pack([["wall", a], ["trim:ns", b]], 25)!;
};
const triangles = (m: ReturnType<typeof tile>) => {
  const out: string[] = [];
  for (let i = 0; i < m.index.length; i += 3) out.push([0, 1, 2].map((k) => m.position.slice(m.index[i + k] * 3, m.index[i + k] * 3 + 3).join()).join("|"));
  return out;
};

describe("pack", () => {
  it("keeps every triangle once", () => {
    const t = triangles(tile());
    expect(t).toHaveLength(8);
    expect(new Set(t).size).toBe(8);
  });
  it("puts squares and shadow casters apart, each with its own box", () => {
    const { entries: E } = tile(), n = E.length / ENTRY;
    expect(n).toBe(3);
    for (let e = 0; e < n; e++) {
      const o = e * ENTRY;
      expect(E[o + 4] - E[o + 1]).toBeLessThanOrEqual(25);
      expect(E[o + 1]).toBeGreaterThanOrEqual(5);
    }
    expect([...Array(n)].map((_, e) => E[e * ENTRY + 7]).sort()).toEqual([0, 1, 1]);
  });
  it("sorts large before small, so that a shorter count drops the detail", () => {
    const m = tile(), E = m.entries, o = [0, 1, 2].map((e) => e * ENTRY).find((k) => E[k + 7] === 1 && E[k + 1] < 10)!;
    const counts = Array.from(E.slice(o + 8, o + 8 + CLASSES));
    expect(counts.at(-1)).toBe(12);
    expect(counts).toContain(6);
    for (let k = 1; k < CLASSES; k++) expect(counts[k]).toBeGreaterThanOrEqual(counts[k - 1]);
    const first = m.index[E[o]];
    expect(m.position[first * 3]).toBe(5);
  });
});
