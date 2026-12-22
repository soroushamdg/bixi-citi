import { describe, expect, it } from "vitest";
import { createTrack, leanFor, pace } from "./autopilot";

/** 100 m north, then 100 m east */
const CORNER = Float32Array.from([0, 0, 0, -100, 100, -100]);
const ride = (t: NonNullable<ReturnType<typeof createTrack>>, f: (p: { x: number; z: number; heading: number; curve: number }, v: number) => void = () => {}) => {
  let v = 0, m = 0, time = 0;
  const p = { x: 0, z: 0, heading: 0, curve: 0 };
  while (m < t.length - 0.15 && time < 600) { v = Math.max(0.35, pace(v, t.limit(m), 1 / 120)); m += v / 120; time += 1 / 120; t.at(m, p); f(p, v); }
  return { v, m, time };
};

describe("autopilot", () => {
  it("rounds a corner without leaning too far and stops at the end", () => {
    const t = createTrack(CORNER, 6)!;
    let lean = 0, off = 0, last = 0, jerk = 0;
    const end = ride(t, (p, v) => {
      lean = Math.max(lean, Math.abs(leanFor(v, p.curve)));
      off = Math.max(off, Math.min(Math.hypot(p.x, 0), Math.hypot(p.z + 100, 0)));
      jerk = Math.max(jerk, Math.abs(p.heading - last)); last = p.heading;
    });
    expect(end.time).toBeLessThan(60);
    expect(end.v).toBeLessThan(1);
    expect(lean).toBeLessThan(0.3);
    expect(off).toBeLessThan(2.5);
    expect(jerk).toBeLessThan(0.03);
    expect(last).toBeCloseTo(Math.PI / 2, 1);
  });
  it("follows a speed profile by point and by distance", () => {
    const a = createTrack(CORNER, [3, 3, 3])!, b = createTrack(CORNER, (m) => (m < 50 ? 2 : 4))!;
    expect(a.limit(30)).toBeCloseTo(3, 3);
    expect(b.limit(20)).toBeCloseTo(2, 1);
    expect(b.limit(60)).toBeCloseTo(4, 1);
  });
  it("turns through a U without a jump in heading", () => {
    const t = createTrack([0, 0, 0, -40, 8, -40, 8, 0], 5)!;
    let last = 0, max = 0;
    ride(t, (p) => { max = Math.max(max, Math.abs(p.heading - last)); last = p.heading; });
    expect(max).toBeLessThan(0.05);
    expect(last).toBeGreaterThan(3);
  });
  it("refuses what is not a path", () => {
    expect(createTrack([])).toBeNull();
    expect(createTrack([1, 1, 1, 1])).toBeNull();
    expect(createTrack([NaN, 0, NaN, 1])).toBeNull();
  });
});
