import { describe, expect, it } from "vitest";
import { SURF, type Surf } from "../../lib/ride/format";
import type { Hit } from "../core/types";
import { createPhysics, NO_CONTROLS, STEP, type Controls, type Ground } from "./physics";

type Wall = [ax: number, az: number, bx: number, bz: number];
/** the city, minus the city: a plane or a ramp, and walls that collide like core/world.ts does */
function flat(o: { slope?: number; walls?: Wall[]; surf?: Surf; height?: (x: number, z: number) => number } = {}): Ground {
  return {
    surfaceAt: (x, z) => ({ y: o.height?.(x, z) ?? -z * (o.slope ?? 0), s: o.surf ?? SURF.road }),
    collide(x, z, r) {
      const hits: Hit[] = [];
      for (const [ax, az, bx, bz] of o.walls ?? []) {
        const ex = bx - ax, ez = bz - az, k = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
        const dx = x - ax - ex * k, dz = z - az - ez * k, d = Math.hypot(dx, dz);
        if (d < r) hits.push({ depth: r - d, nx: d > 1e-4 ? dx / d : 1, nz: d > 1e-4 ? dz / d : 0, kind: "wall" });
      }
      return hits.sort((a, b) => b.depth - a.depth);
    },
  };
}
const ride = (g: Ground, o: { ebike?: boolean; season?: "summer" | "winter" } = {}) => {
  const log: Array<[string, unknown]> = [], p = createPhysics(g, (k, e) => log.push([k, e]));
  p.configure({ season: "summer", ...o }); p.place(0, 0, 0);
  return { p, log, go(seconds: number, c: Partial<Controls>) { for (let i = 0; i < Math.round(seconds / STEP); i++) p.step({ ...NO_CONTROLS, ...c }); return p.s; } };
};
const kmh = (v: number) => v * 3.6;

describe("speeds", () => {
  it("cruises, sprints and is helped to 32 km/h", () => {
    const a = kmh(ride(flat()).go(60, { pedal: 1 }).v), b = kmh(ride(flat()).go(60, { pedal: 1, sprint: true }).v), e = kmh(ride(flat(), { ebike: true }).go(60, { pedal: 1 }).v);
    console.log(`flat: ${a.toFixed(1)} · sprint ${b.toFixed(1)} · e-bike ${e.toFixed(1)} km/h`);
    expect(a).toBeGreaterThan(24); expect(a).toBeLessThan(30);
    expect(b).toBeGreaterThan(34); expect(b).toBeLessThan(42);
    expect(e).toBeGreaterThan(30); expect(e).toBeLessThan(33.5);
  });
  it("makes the mountain cost and pays it back", () => {
    const up = kmh(ride(flat({ slope: 0.07 })).go(60, { pedal: 1 }).v), upE = kmh(ride(flat({ slope: 0.07 }), { ebike: true }).go(60, { pedal: 1 }).v), d = ride(flat({ slope: -0.08 })); d.p.s.v = 2; const down = kmh(d.go(60, {}).v);
    console.log(`7 % climb: ${up.toFixed(1)}, e-bike ${upE.toFixed(1)} · 8 % descent ${down.toFixed(1)} km/h`);
    expect(up).toBeLessThan(12); expect(up).toBeGreaterThan(6); expect(upE).toBeGreaterThan(up * 1.6); expect(down).toBeGreaterThan(48); expect(down).toBeLessThan(62);
  });
  it("gets going briskly and slows on grass and snow", () => {
    const r = ride(flat()); let t = 0; while (kmh(r.p.s.v) < 20 && t < 30) { r.go(0.1, { pedal: 1 }); t += 0.1; }
    console.log(`0–20 km/h in ${t.toFixed(1)} s`);
    expect(t).toBeLessThan(6);
    expect(ride(flat({ surf: SURF.grass })).go(40, { pedal: 1 }).v).toBeLessThan(ride(flat()).go(40, { pedal: 1 }).v * 0.75);
  });
});

describe("brakes and grip", () => {
  it("stops in a few metres, further on snow", () => {
    const r = ride(flat()); r.p.s.v = 25 / 3.6; let t = 0; while (r.p.s.v > 0.05 && t < 10) { r.go(STEP, { brake: 1 }); t += STEP; }
    const dry = -r.p.s.z, w = ride(flat(), { season: "winter" }); w.p.s.v = 25 / 3.6; t = 0; while (w.p.s.v > 0.05 && t < 10) { w.go(STEP, { brake: 1 }); t += STEP; }
    const snow = -w.p.s.z;
    console.log(`25 → 0 km/h: ${dry.toFixed(1)} m dry, ${snow.toFixed(1)} m snow`);
    expect(dry).toBeGreaterThan(3.5); expect(dry).toBeLessThan(7); expect(snow).toBeGreaterThan(dry * 1.15);
  });
  it("turns tight when slow and wide when fast", () => {
    const radius = (v: number) => { const r = ride(flat()); r.p.s.v = v; let d = 0; const h: number[] = []; for (let i = 0; i < 240; i++) { r.p.s.v = v; r.go(STEP, { steer: 1 }); if (i > 160) { h.push(r.p.s.heading); d += v * STEP; } } let a = 0; for (let i = 1; i < h.length; i++) a += Math.atan2(Math.sin(h[i] - h[i - 1]), Math.cos(h[i] - h[i - 1])); return d / a; };
    const r5 = radius(5 / 3.6), r20 = radius(20 / 3.6), r40 = radius(40 / 3.6);
    console.log(`turn radius: ${r5.toFixed(1)} m at 5, ${r20.toFixed(1)} m at 20, ${r40.toFixed(1)} m at 40 km/h`);
    expect(r5).toBeLessThan(2.2); expect(r20).toBeGreaterThan(4); expect(r20).toBeLessThan(8); expect(r40).toBeGreaterThan(15);
  });
  it("leans into the turn and first steers the other way", () => {
    const r = ride(flat()); r.p.s.v = 7; r.go(0.05, { steer: 1 }); const first = r.p.s.steer; r.go(1, { steer: 1, pedal: 1 });
    expect(first).toBeLessThan(0); expect(r.p.s.lean).toBeGreaterThan(0.3);
  });
});

describe("walls", () => {
  it("never lets a wheel through at 60 km/h, from any angle", () => {
    for (let k = -8; k <= 8; k++) {
      const a = (k / 9) * 1.5, r = ride(flat({ walls: [[-200, -30, 200, -30]] })); r.p.place(0, -14, a);
      for (let i = 0; i < 700; i++) { if (i < 200 && r.p.s.stagger === 0) r.p.s.v = Math.max(r.p.s.v, 60 / 3.6); r.p.step({ ...NO_CONTROLS, pedal: 1, sprint: true }); expect(r.p.s.z).toBeGreaterThan(-30); }
    }
  });
  it("slides along a glancing wall and recovers from a crash", () => {
    const r = ride(flat({ walls: [[2, -200, 2, 50]] })); r.p.place(0, 0, 0.35); r.p.s.v = 7; r.go(3, { pedal: 1 });
    expect(r.p.s.v).toBeGreaterThan(3); expect(Math.abs(r.p.s.heading)).toBeLessThan(0.12);
    const h = ride(flat({ walls: [[-50, -10, 50, -10]] })); h.p.s.v = 9; h.go(4, {});
    expect(h.log.some(([e]) => e === "crash")).toBe(true); expect(h.p.s.stagger).toBe(0);
    h.go(2, { brake: 1 }); expect(h.p.s.v).toBeLessThan(-0.5); // and can back away
  });
  it("gets out of a corner without trembling", () => {
    const r = ride(flat({ walls: [[-3, -5, 3, -5], [3, -5, 3, 5]] })); r.p.place(0, 0, 0.6); r.go(6, { pedal: 1, sprint: true });
    expect(r.p.s.z).toBeGreaterThan(-5); expect(r.p.s.x).toBeLessThan(3);
  });
});

describe("tricks", () => {
  it("hops, higher when held", () => {
    const top = (hold: number) => { const r = ride(flat()); r.p.s.v = 6; r.go(hold, { hop: true, pedal: 1 }); let m = 0; for (let i = 0; i < 120; i++) { r.go(STEP, {}); m = Math.max(m, r.p.s.y); } return [m, r.log] as const; };
    const [a] = top(0.05), [b, log] = top(0.6);
    console.log(`hop ${a.toFixed(2)} m, charged ${b.toFixed(2)} m`);
    expect(a).toBeGreaterThan(0.15); expect(b).toBeGreaterThan(0.45); expect(log.map(([e]) => e)).toEqual(expect.arrayContaining(["hop", "land", "trick"]));
  });
  it("holds a wheelie if you feather it and drops you gently if you do not", () => {
    const r = ride(flat()); r.p.s.v = 5; for (let i = 0; i < 600; i++) r.go(STEP, { pedal: 1, wheelie: r.p.s.wheelie < 0.6 && r.p.s.wheelieV < 0.5 }); expect(r.p.s.wheelie).toBeGreaterThan(0.25); r.go(1.5, { pedal: 1 });
    expect(r.log.some(([e, x]) => e === "trick" && (x as { name: string }).name === "Wheelie")).toBe(true); expect(r.p.s.wheelie).toBe(0);
    const o = ride(flat()); o.p.s.v = 5; o.go(3, { pedal: 1, wheelie: true }); expect(o.log.some(([e]) => e === "crash")).toBe(true); o.go(2, { pedal: 1 }); expect(o.p.s.wheelie).toBe(0);
  });
  it("lifts the rear wheel, skids sideways, stands still, rides without hands", () => {
    const a = ride(flat()); a.p.s.v = 9; a.go(0.6, { wheelie: true, brake: 1 }); expect(a.p.s.wheelie).toBeLessThan(-0.2);
    const b = ride(flat()); b.p.s.v = 9; b.go(1.2, { skid: true, steer: 1 }); expect(Math.abs(b.p.s.slip)).toBeGreaterThan(0.6); b.go(2, { pedal: 1 }); expect(Math.abs(b.p.s.slip)).toBeLessThan(0.02); expect(b.log.some(([e]) => e === "trick")).toBe(true);
    const c = ride(flat()); c.go(4, { wheelie: true }); expect(c.p.s.foot).toBeLessThan(0.1); c.go(0.2, {}); expect(c.log.some(([, x]) => (x as { name?: string }).name === "Track stand")).toBe(true);
    const d = ride(flat()); d.p.s.v = 6; d.go(3, { noHands: true, pedal: 1 }); expect(d.p.s.noHands).toBeGreaterThan(0.95);
  });
  it("climbs and drops a kerb without flying", () => {
    const r = ride(flat({ height: (_, z) => (z < -10 && z > -20 ? 0.15 : z < -9.5 && z > -10 ? (-9.5 - z) * 0.3 : 0) })); r.p.s.v = 7; let top = 0, dip = 0; for (let i = 0; i < 500; i++) { r.go(STEP, { pedal: 1 }); top = Math.max(top, r.p.s.y); dip = Math.max(dip, r.p.s.dip); }
    expect(top).toBeLessThan(0.24); expect(dip).toBeGreaterThan(0.005); expect(r.p.s.v).toBeGreaterThan(5); expect(r.p.s.y).toBeCloseTo(0, 2);
  });
});

it("never produces a NaN, whatever the hands do", () => {
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const r = ride(flat({ height: (x, z) => Math.sin(x * 0.2) * 1.5 + Math.cos(z * 0.15) * 1.2, walls: [[-60, -60, 60, -60], [60, -60, 60, 60], [60, 60, -60, 60], [-60, 60, -60, -60], [-5, -10, 9, -14]] }));
  for (let k = 0; k < 900; k++) {
    r.go(0.1 + rnd() * 0.4, { pedal: +(rnd() > 0.3), steer: rnd() * 2 - 1, brake: +(rnd() > 0.8), sprint: rnd() > 0.5, hop: rnd() > 0.7, skid: rnd() > 0.85, wheelie: rnd() > 0.7, noHands: rnd() > 0.8 });
    for (const v of Object.values(r.p.s)) if (typeof v === "number") expect(Number.isFinite(v)).toBe(true);
    expect(Math.abs(r.p.s.x)).toBeLessThan(60); expect(Math.abs(r.p.s.z)).toBeLessThan(60);
  }
});
