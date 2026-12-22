import { describe, expect, it } from "vitest";
import { bixiInstanced } from "./bixi";

describe("crowd bikes", () => {
  it("stay inside their triangle budgets", () => {
    const { near, far } = bixiInstanced();
    expect(near.index!.count / 3).toBeLessThanOrEqual(1500);
    expect(far.index!.count / 3).toBeLessThanOrEqual(300);
    for (const g of [near, far]) expect(Array.from(g.attributes.position.array).every(Number.isFinite)).toBe(true);
  });
});
