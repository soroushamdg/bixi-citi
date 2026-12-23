import { describe, expect, it } from "vitest";
import { SURF, type RideTile } from "@/lib/ride/format";
import { SURF_CELL, SURF_N } from "../core/build";
import { PITCH, placeStation, REACH, type Ground } from "./place";

/** a street running north along x = 100: lanes 96…104, parking to 106.5, sidewalk to 109, water beyond (and mirrored) */
function street(extra: (x: number, z: number) => number | undefined = () => undefined): Ground {
  const at = (x: number, z: number) => { const d = Math.abs(x - 100); return extra(x, z) ?? (d < 4 ? SURF.road : d < 6.5 ? SURF.parking : d < 9 ? SURF.sidewalk : SURF.water); };
  const surf = new Uint8Array(SURF_N * SURF_N);
  for (let j = 0; j < SURF_N; j++) for (let i = 0; i < SURF_N; i++) surf[j * SURF_N + i] = at((i + 0.5) * SURF_CELL, -(j + 0.5) * SURF_CELL);
  const data = { park: [], tree: [], prop: [], bld: [] } as unknown as RideTile;
  return { tile: (u, w) => (u === 0 && w === 0 ? { data, surf } : undefined) };
}
const X = (l: { docks: Array<{ x: number; heading: number }> }) => l.docks.map((d) => d.x);

describe("placing a station", () => {
  it("keeps every dock and bike off the lanes and out of what is closed", () => {
    const l = placeStation(street(), 104, -100, 15, 0, 0);
    expect(l.forced).toBe(false);
    expect(l.docks).toHaveLength(15);
    for (const d of l.docks) for (const m of [0, REACH]) {
      const off = Math.abs(d.x - Math.sin(d.heading) * m - 100);
      expect(off).toBeGreaterThan(3.9); expect(off).toBeLessThan(9.1);
    }
    expect(l.moved).toBeLessThan(6);
  });
  it("stays on the side of the street it is recorded on", () => {
    expect(Math.min(...X(placeStation(street(), 106, -100, 11, 0, 0)))).toBeGreaterThan(100);
    expect(Math.max(...X(placeStation(street(), 94, -100, 11, 0, 0)))).toBeLessThan(100);
  });
  it("spaces docks evenly along the kerb", () => {
    const { docks } = placeStation(street(), 106, -100, 9, 0, 0);
    for (let i = 1; i < docks.length; i++) expect(Math.hypot(docks[i].x - docks[i - 1].x, docks[i].z - docks[i - 1].z)).toBeCloseTo(PITCH, 1);
  });
  it("slides along when the point itself is closed", () => {
    const l = placeStation(street((x, z) => (x > 104 && z > -104 && z < -96 ? SURF.water : undefined)), 106, -100, 9, 0, 0);
    expect(l.forced).toBe(false);
    expect(l.docks.filter((d) => d.x > 104.2 && d.z > -103.8 && d.z < -96.2)).toEqual([]);
  });
  it("stands on the recorded point, and says so, when nothing fits", () => {
    const l = placeStation({ tile: () => undefined }, 500, -500, 7, 0, 0);
    expect(l.forced).toBe(true); expect(l.docks).toHaveLength(7);
    expect(Math.hypot(l.x - 500, l.z + 500)).toBeLessThan(3);
  });
});
