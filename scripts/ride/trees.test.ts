import { describe, expect, it } from "vitest";
import { grow } from "../../ride/trees/grow";
import { SPECIES, STAGES } from "../../ride/trees/species";

describe("trees", () => {
  it("grows every species at every age, the same each time", () => {
    for (let k = 0; k < SPECIES.length; k++) for (let s = 0; s < STAGES.length; s++) {
      const g = grow(k, s);
      expect(g.sprays.length, `${SPECIES[k].name} ${s}`).toBeGreaterThan(20);
      expect(g.chains.every((c) => c.p.every(Number.isFinite))).toBe(true);
      expect(g.sprays.every((q) => Number.isFinite(q.x + q.y + q.z + q.size) && q.y > 0)).toBe(true);
    }
    expect(grow(0, 2)).toEqual(grow(0, 2));
  });
});
