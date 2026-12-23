import { describe, expect, it } from "vitest";
import { PAVE, SURF, type Surf } from "../../lib/ride/format";
import { peak, rms } from "./dsp";
import * as M from "./mix";
import { LOOPS, RATE, RECIPES, render } from "./synth";

const plateau: M.Place = { road: 0.4, trees: 0.8, green: 0.1, height: 55, water: 0 };
const levels = (p: M.Place, m: number, s: "summer" | "autumn" | "winter") => M.bedLevels(p, m, s, {} as Record<M.Bed, number>);

describe("tyres and machine", () => {
  it("has a tyre for every surface, and paving wins", () => {
    for (const s of Object.values(SURF)) expect(M.TYRES).toContain(M.tyreFor(s as Surf, -1));
    expect(M.tyreFor(SURF.road, PAVE.cobble)).toBe("cobble");
    expect(M.tyreFor(SURF.plaza, PAVE.gravel)).toBe("gravel");
  });
  it("is silent at rest and grows with speed", () => {
    for (const t of M.TYRES) {
      expect(M.tyreGain(t, 0)).toBe(0);
      for (let v = 1; v < 11; v++) expect(M.tyreGain(t, v + 1)).toBeGreaterThan(M.tyreGain(t, v));
      expect(M.tyreGain(t, 30)).toBeLessThanOrEqual(1.1);
    }
    expect(M.windGain(1)).toBe(0);
    expect(M.windGain(10)).toBeGreaterThan(M.windGain(5) * 2);
  });
  it("ticks 18 times a wheel turn, only while coasting", () => {
    expect(M.freewheelHz(2.07, 0)).toBeCloseTo(18);
    expect(M.freewheelHz(6, 5)).toBe(0);
    expect(M.freewheelHz(0, 0)).toBe(0);
  });
  it("cuts the motor at 32 km/h and without pedalling", () => {
    expect(M.motorGain(true, 5, 6)).toBeGreaterThan(0.1);
    expect(M.motorGain(true, 9.3, 6)).toBe(0);
    expect(M.motorGain(true, 5, 0)).toBe(0);
    expect(M.motorGain(false, 5, 6)).toBe(0);
  });
  it("squeals under hard braking only", () => {
    expect(M.squealGain(1.5, 3)).toBe(0);
    expect(M.squealGain(5, 2)).toBeGreaterThan(0.1);
    expect(M.squealGain(5, 0)).toBe(0);
  });
  it("shifts one gear at a time and does not hunt", () => {
    let g = 1, n = 0;
    for (let i = 0; i < 600; i++) { const k = M.gearFor(5 + Math.sin(i / 5) * 0.08, g); if (k !== g) n++; expect(Math.abs(k - g)).toBeLessThanOrEqual(1); g = k; }
    expect(n).toBeLessThan(6);
  });
});

describe("the city", () => {
  it("follows the day", () => {
    expect(M.bustle(240)).toBeLessThan(0.35);
    expect(M.bustle(1040)).toBeGreaterThan(0.75);
    expect(M.bustle(0)).toBeCloseTo(M.bustle(1440));
    expect(M.birdsPerMinute(plateau, 60, "summer")).toBeLessThan(0.1);
    expect(M.birdsPerMinute(plateau, 600, "summer")).toBeGreaterThan(M.birdsPerMinute(plateau, 600, "winter") * 3);
  });
  it("keeps crickets to summer nights, leaves out of winter, hush in it", () => {
    expect(levels(plateau, 1380, "summer").crickets).toBeGreaterThan(0.05);
    expect(levels(plateau, 800, "summer").crickets).toBeLessThan(0.001);
    expect(levels(plateau, 1380, "autumn").crickets).toBe(0);
    expect(levels(plateau, 800, "winter").leaves).toBe(0);
    expect(levels(plateau, 800, "winter").hush).toBeGreaterThan(0);
  });
  it("gives the mountain wind and takes traffic away", () => {
    const top = levels({ road: 0, trees: 1, green: 1, height: 220, water: 0 }, 800, "autumn"), down = levels({ ...plateau, road: 1 }, 800, "autumn");
    expect(top.wind).toBeGreaterThan(down.wind * 3);
    expect(top.traffic).toBeLessThan(down.traffic / 4);
  });
  it("rings the hour once, never for a dragged slider or at night", () => {
    expect(M.strokes(899.99, 900.01)).toBe(3);
    expect(M.strokes(900.01, 900.03)).toBe(0);
    expect(M.strokes(719.9, 720)).toBe(12);
    expect(M.strokes(500, 900)).toBe(0);
    expect(M.strokes(179.9, 180.1)).toBe(0);
    expect(M.strokes(900, 900)).toBe(0);
  });
  it("opens and closes at sensible hours", () => {
    expect(M.barHours(720)).toBe(0); expect(M.barHours(1380)).toBe(1); expect(M.barHours(60)).toBe(1); expect(M.barHours(300)).toBe(0);
    expect(M.cafeHours(900, "winter")).toBe(0);
    expect(M.worksHours(600)).toBe(1); expect(M.worksHours(1200)).toBe(0);
  });
});

describe("space", () => {
  it("bends pitch the right way", () => {
    expect(M.doppler(14)).toBeGreaterThan(1.03);
    expect(M.doppler(-14)).toBeLessThan(0.97);
    expect(M.doppler(1e6)).toBeLessThan(1.3);
  });
  it("is wetter in an alley than a street, and driest in a park", () => {
    const alley = M.wetness(60, 3, 60, 3), street = M.wetness(60, 11, 60, 11), park = M.wetness(60, 60, 60, 60);
    expect(alley).toBeGreaterThan(street * 2);
    expect(street).toBeGreaterThan(park * 2);
    expect(M.wetness(3, 3, 3, 3)).toBeLessThanOrEqual(0.55);
  });
  it("mutes, and follows the slider", () => {
    expect(M.volumeGain(false, 1)).toBe(0);
    expect(M.volumeGain(true, 2)).toBe(1);
    expect(M.volumeGain(true, 0.5)).toBe(0.25);
  });
});

describe("synthesis", () => {
  it("makes every sound finite, level and without a seam", () => {
    for (const name of Object.keys(RECIPES)) {
      const x = render(name);
      expect(Number.isFinite(rms(x)), name).toBe(true);
      expect(peak(x), name).toBeLessThan(1);
      if (LOOPS.includes(name)) {
        expect(20 * Math.log10(rms(x)), name).toBeCloseTo(-20, 0);
        // the step across the loop point is no bigger than steps elsewhere
        let big = 0;
        for (let i = 1; i < x.length; i++) big = Math.max(big, Math.abs(x[i] - x[i - 1]));
        expect(Math.abs(x[0] - x[x.length - 1]), name).toBeLessThanOrEqual(big);
      } else {
        expect(Math.abs(x[x.length - 1]), name).toBeLessThan(0.01);
        expect(x.length / RATE, name).toBeLessThan(7);
      }
    }
  }, 30_000);
  it("is the same every time", () => { expect(render("bell")).toEqual(render("bell")); });
});
