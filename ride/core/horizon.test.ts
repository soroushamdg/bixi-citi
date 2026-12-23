import { describe, expect, it } from "vitest";
import { Horizon } from "./horizon";

/** a street along x: house rows at z = ±8, ten metres high, from −60 to 60, with a gap at x = 20…23 on the north side */
const street = () => {
  const h = new Horizon();
  h.begin(0, 1.5, 0);
  h.wall(-60, -8, 20, -8, 10); h.wall(23, -8, 60, -8, 10);
  for (let x = -60; x < 60; x += 6) h.wall(x, 8, x + 6, 8, 10);
  h.end();
  return h;
};
describe("horizon", () => {
  const h = street();
  it("hides back yards, not the street", () => {
    expect(h.hides(-20, -30, -5, -20, 6)).toBe(true);
    expect(h.hides(-20, 20, -5, 30, 6)).toBe(true);
    expect(h.hides(40, -7, 50, 7, 3)).toBe(false);
  });
  it("shows what stands taller than the row", () => { expect(h.hides(-20, -30, -5, -18, 40)).toBe(false); });
  it("shows what lies behind a gap", () => { expect(h.hides(30, -16, 36, -12.5, 6)).toBe(false); });
  it("never hides what is in front of a wall or around the eye", () => {
    expect(h.hides(-10, -8.2, 10, -7, 9)).toBe(false);
    expect(h.hides(-25, -25, 25, 25, 2)).toBe(false);
  });
  it("walls joined at their ends leave no slit", () => { for (let x = -40; x < 30; x += 7) expect(h.hides(x, 20, x + 7, 27, 6)).toBe(true); });
  it("works across the seam at −x", () => {
    const g = new Horizon(); g.begin(0, 1.5, 0); g.wall(-20, -30, -20, 30, 12); g.end();
    expect(g.hides(-50, -5, -40, 5, 8)).toBe(true);
    expect(g.hides(40, -5, 50, 5, 8)).toBe(false);
  });
  it("from above the roofs, low things behind them come into view", () => {
    const g = new Horizon(); g.begin(0, 60, 0); g.wall(-60, -8, 60, -8, 10); g.end();
    expect(g.hides(-5, -60, 5, -50, 3)).toBe(false);
  });
});
