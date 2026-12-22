import { describe, expect, it } from "vitest";
import { STYLE, SURF, PAVE } from "../../lib/ride/format";
import type { Ring } from "../city/geom";
import { areaOf, minus, polygons, simplify, stroke, toPath } from "./clip";
import { layShops, tidy } from "./houses";
import { along, splitLine } from "./marks";
import { Raster } from "./raster";
import { Roll } from "./roll";
import { sample, thin, toKerb } from "./streets";
import { heightOf, styleOf, type Facts } from "./style";
import { tileSurfaces, type Piece } from "./surfaces";

const rect = (x0: number, y0: number, x1: number, y1: number): Ring => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const piece = (s: Piece["s"], r: Ring): Piece => ({ s, p: PAVE.asphalt, paths: [toPath(r)], x0: r[0][0], y0: r[0][1], x1: r[2][0], y1: r[2][1] });
const flat = (r: number[]) => { let a = 0; for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; a += r[i] * r[j + 1] - r[j] * r[i + 1]; } return a / 2e4; };

describe("polygons", () => {
  it("winds outer rings one way and holes the other", () => {
    const [p] = polygons(minus([toPath(rect(0, 0, 10, 10))], [toPath(rect(4, 4, 6, 6))]));
    expect(areaOf(p[0])).toBeCloseTo(100, 3);
    expect(areaOf(p[1])).toBeCloseTo(-4, 3);
  });
  it("keeps corners on the tile frame when it simplifies", () => {
    const p = toPath([[0, 0], [5, 0.01], [10, 0], [10, 5.01], [10, 10], [5, 10.01], [0, 10]]);
    expect(simplify(p, 0.05).length).toBe(4);
    expect(simplify(p, 0.05, { x0: 0, y0: 0, x1: 10, y1: 200 }).some((q) => q.Y === 5010)).toBe(true);
  });
  it("cuts the ground of a tile without overlap or gap", () => {
    const out = tileSurfaces([piece(SURF.grass, rect(-50, -50, 250, 250)), piece(SURF.sidewalk, rect(-10, 80, 210, 120)), piece(SURF.road, rect(-10, 90, 210, 110))], 0, 0);
    const sum = (s: number) => out.filter((q) => q.s === s).reduce((a, q) => a + q.r.reduce((b, r) => b + flat(r), 0), 0);
    expect(sum(SURF.road)).toBeCloseTo(4000, 0);
    // a lower layer reaches 6 cm under its neighbour so no hairline of bare ground shows
    expect(Math.abs(sum(SURF.sidewalk) - 4000)).toBeLessThan(30);
    expect(sum(SURF.road) + sum(SURF.sidewalk) + sum(SURF.grass)).toBeCloseTo(40000, 0);
    for (const q of out) for (const r of q.r) for (const v of r) expect(v >= 0 && v <= 20000).toBe(true);
  });
  it("tidies a footprint", () => {
    const r = tidy([[0, 0], [0, 10], [4, 10.02], [8, 10], [8, 0], [0, 0]]);
    expect(r.length).toBe(4);
  });
});

describe("lines", () => {
  it("splits at tile borders", () => {
    const got: string[] = [];
    splitLine([[190, 10], [210, 10], [210, -10]], (u, w, q) => got.push(`${u}_${w}:${q.length}`));
    expect(got).toEqual(["0_0:2", "1_0:3", "1_-1:2"]);
  });
  it("offsets to the left", () => { const p = along([[0, 0], [10, 0]], 2, 8, 1); expect(p[0]).toEqual([2, 1]); expect(p[p.length - 1]).toEqual([8, 1]); });
  it("samples evenly and thins straight runs", () => { const s = sample([[0, 0], [3, 0], [10, 0]], 1); expect(s.length).toBe(11); expect(thin(s.map((q) => [q.x, q.y]), 0.05).length).toBe(2); });
  it("measures to the kerb", () => {
    const r = new Raster(0, 0, 50, 50);
    r.fill([rect(0, 20, 50, 30)], SURF.road);
    expect(toKerb(r, 25, 25, 0, 1)).toBeGreaterThan(4.4);
    expect(toKerb(r, 25, 25, 0, 1)).toBeLessThan(5.6);
    expect(toKerb(r, 25, 10, 0, 1)).toBe(-1);
  });
  it("gives a line width", () => expect(areaOf(stroke([[0, 0], [10, 0]], 2, false)[0])).toBeCloseTo(20, 2));
});

describe("buildings", () => {
  it("lays shops side by side", () => {
    const out = layShops([1, 2, 3, 9], 14);
    expect(out.length).toBe(4);
    out.slice(1).forEach((s, i) => expect(s.at).toBeGreaterThanOrEqual(out[i].at + out[i].w));
    expect(out[3].at + out[3].w).toBeLessThanOrEqual(14);
    expect(layShops([1, 1, 1, 1, 1], 6).length).toBe(2);
  });
  const f: Facts = { year: 1910, storeys: 3, use: 1000, units: 3, type: "yes", area: 140, height: 0, hood: "Le Plateau", frontage: 7.6, shops: false, alleyOnly: false, tags: {}, seed: 0.8 };
  it("chooses a style from the record", () => {
    expect(styleOf(f)).toBe(STYLE.plex);
    expect(styleOf({ ...f, year: 1962, units: 12, area: 400 })).toBe(STYLE.walkup);
    expect(styleOf({ ...f, year: 2015, storeys: 25, area: 900 })).toBe(STYLE.towerGlass);
    expect(styleOf({ ...f, year: 1870, hood: "Vieux-Montréal", use: 6000 })).toBe(STYLE.oldMontreal);
    expect(styleOf({ ...f, area: 30, storeys: 1, alleyOnly: true })).toBe(STYLE.shed);
    expect(styleOf({ ...f, type: "church" })).toBe(STYLE.church);
  });
  it("gives a triplex a triplex's height", () => { const h = heightOf(STYLE.plex, 3, 140, 0.5); expect(h).toBeGreaterThan(9.5); expect(h).toBeLessThan(12); });
  it("finds a lot by side of the street", () => {
    const r = new Roll();
    r.add("rue Drolet  (MTL)", { lo: 4100, hi: 4106, year: 1905, storeys: 3, use: 1000, units: 3, area: 300, condo: false });
    r.done();
    expect(r.find("drolet", 4104)?.year).toBe(1905);
    expect(r.find("drolet", 4103)).toBeNull();
  });
});
