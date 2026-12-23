import { describe, expect, it } from "vitest";
import { bays, fitFlight, flightAt, mirrorUnit, plexUnit, splitUnits, STAIR_W, storeysFor, type PlexUnit } from "./layout";

const check = (u: PlexUnit, room: number) => {
  for (const row of u.floors) {
    const s = [...row].sort((a, b) => a.l0 - b.l0);
    s.forEach((o, i) => {
      expect(o.l1 - o.l0).toBeGreaterThan(0.45);
      expect(o.l0).toBeGreaterThanOrEqual(0.1); expect(o.l1).toBeLessThanOrEqual(u.w - 0.1);
      if (i) expect(o.l0 - s[i - 1].l1).toBeGreaterThan(0.05);
    });
  }
  // a door above ground always opens on a balcony
  u.floors.forEach((row, f) => { if (f) for (const d of row) if (d.t === "door") expect(u.balconies.some((b) => b.floor === f && b.l0 <= d.l0 && b.l1 >= d.l1)).toBe(true); });
  for (const b of u.balconies) expect(b.depth).toBeLessThanOrEqual(room);
  if (u.flight) {
    const run = u.flight.steps * u.flight.tread;
    for (let s = 0; s <= run + 1e-6; s += run / 40) {
      const [l, d, tl, td] = flightAt(u.flight, s);
      expect(Math.hypot(tl, td)).toBeCloseTo(1, 5);
      for (const k of [-1, 1]) {
        expect(d + tl * k * (STAIR_W / 2)).toBeLessThanOrEqual(room);
        expect(d + tl * k * (STAIR_W / 2)).toBeGreaterThan(0);
        expect(l - td * k * (STAIR_W / 2)).toBeGreaterThan(0);
        expect(l - td * k * (STAIR_W / 2)).toBeLessThan(u.w);
      }
    }
  }
};

describe("frontage layout", () => {
  it("splits rows into house-wide units", () => {
    expect(splitUnits(7.6, 7.6)).toEqual([7.6]);
    expect(splitUnits(23, 7.6)).toHaveLength(3);
    expect(splitUnits(3, 7.6)).toEqual([3]);
  });
  it("keeps bays inside and apart", () => {
    const b = bays(0.4, 9.6, 1.9, 1.1);
    expect(b).toHaveLength(5);
    b.forEach((s, i) => { if (i) expect(s.l0).toBeGreaterThan(b[i - 1].l1 + 0.3); });
  });
  it("fits every plausible plex, both ways round", () => {
    for (let w = 3.2; w < 11; w += 0.37)
      for (const room of [0, 0.6, 1.1, 1.6, 2.2, 3, 4.5, 6.5])
        for (const n of [1, 2, 3, 4])
          for (const prefer of [0.1, 0.5, 0.9]) {
            const u = plexUnit({ w, room, prefer, wide: prefer > 0.4, floorY: Array.from({ length: n }, (_, i) => 0.7 + i * 3.2) });
            check(u, room);
            check(mirrorUnit(u), room);
          }
  }, 30_000);
  it("puts the stairs outside only when the yard has room", () => {
    const u = (room: number) => plexUnit({ w: 7.6, room, prefer: 0, wide: false, floorY: [0.7, 3.9, 7.1] });
    expect(u(0.8).flight).toBeNull();
    expect(u(0.8).floors[0].filter((s) => s.t === "door")).toHaveLength(3);
    expect(u(3).flight).not.toBeNull();
  });
  it("lands the flight on the ground", () => {
    const f = fitFlight({ b1: 3, depth: 1.3, w: 7.6, room: 3, drop: 3.9, prefer: 0 })!;
    expect(f.steps * f.rise).toBeCloseTo(3.9);
    expect(f.pieces.reduce((s, p) => s + p.len, 0)).toBeCloseTo(f.steps * f.tread, 5);
  });
  it("corrects impossible storey counts", () => {
    expect(storeysFor(10.5, 3, 0.7, 0.5).n).toBe(3);
    expect(storeysFor(10.5, 1, 0.7, 0.5).n).toBe(3);
    expect(storeysFor(4, 3, 0.3, 0.3).n).toBe(1);
  });
});
