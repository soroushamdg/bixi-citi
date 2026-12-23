import { describe, expect, it, vi } from "vitest";
import { SURF, type RideTile } from "../../../lib/ride/format";
import { KERB, mulberry, SURF_CELL, SURF_N, type BuildCtx } from "../../core/build";
import { MeshWriter } from "../../core/mesh";
import { ground } from "../ground";
import { Drape } from "./drape";
import { area, inside, outlines, split, triangulate, type Ring } from "./geom";
import { fill } from "./raster";
import { axisOf, CYCLE, phaseAt } from "./signals";

// vitest has no "@/" alias here
vi.mock("@/lib/ride/format", () => import("../../../lib/ride/format"));
vi.mock("@/lib/ride/geo", () => import("../../../lib/ride/geo"));
vi.mock("@/lib/ride/terrain", () => import("../../../lib/ride/terrain"));

const box = (x0: number, y0: number, x1: number, y1: number): Ring => [x0, y0, x1, y0, x1, y1, x0, y1];
const cm = (r: Ring) => r.map((v) => Math.round(v * 100));
const sum = (rs: Ring[]) => rs.reduce((a, r) => a + area(r), 0);
/** area on the map, and the lowest upward normal, of a mesh's triangles that face up */
const flatArea = (w: { position: Float32Array; index: Uint32Array }) => {
  let a = 0;
  const p = w.position;
  for (let i = 0; i < w.index.length; i += 3) {
    const [q, r, s] = [w.index[i] * 3, w.index[i + 1] * 3, w.index[i + 2] * 3];
    a += -((p[r] - p[q]) * (p[s + 2] - p[q + 2]) - (p[s] - p[q]) * (p[r + 2] - p[q + 2])) / 2;
  }
  return a;
};
const hill = (x: number, y: number) => 20 + 6 * Math.sin(x / 31) + 4 * Math.cos(y / 23) + x * 0.03;

describe("raster", () => {
  it("fills cells whose middle lies inside, row 0 in the south", () => {
    const g = new Uint8Array(100);
    fill(g, 10, 1, [box(2, 0, 5, 3)], 7);
    expect(g[0 * 10 + 2]).toBe(7); expect(g[2 * 10 + 4]).toBe(7); expect(g[3 * 10 + 2]).toBe(0); expect(g[5]).toBe(0);
    expect(g.filter((v) => v === 7).length).toBe(9);
  });
  it("agrees with the point test on slanted rings with holes that leave the grid", () => {
    const rng = mulberry(4), n = 60, outer: Ring = [], hole: Ring = [];
    for (let k = 0; k < 11; k++) { const a = (k / 11) * 6.283, r = 18 + rng() * 22; outer.push(30 + Math.cos(a) * r, 30 + Math.sin(a) * r); }
    for (let k = 6; k > 0; k--) { const a = k * 1.047; hole.push(30 + Math.cos(a) * 9, 30 + Math.sin(a) * 9); }
    const g = new Uint8Array(n * n); fill(g, n, 1, [outer, hole], 1);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) expect(g[j * n + i]).toBe(+(inside(outer, i + 0.5, j + 0.5) && !inside(hole, i + 0.5, j + 0.5)));
  });
});

describe("cutting", () => {
  it("splits a concave region with a hole without losing area", () => {
    const u: Ring = [0, 0, 10, 0, 10, 10, 7, 10, 7, 3, 3, 3, 3, 10, 0, 10], hole: Ring = [1, 1, 1, 2, 9, 2, 9, 1];
    const [lo, hi] = split([u, hole], 0, 1, 5);
    expect(hi.length).toBe(2);
    expect(sum(lo) + sum(hi)).toBeCloseTo(area(u) + area(hole), 6);
    const [l2, h2] = split(lo, 1, 0, 5);
    let t = 0;
    for (const part of [l2, h2]) triangulate(part, (p, idx) => { for (let i = 0; i < idx.length; i += 3) t += area([0, 1, 2].flatMap((k) => [p[idx[i + k] * 2], p[idx[i + k] * 2 + 1]])); });
    expect(t).toBeCloseTo(sum(lo), 6);
  });
  it("outlines cover the raster they came from", () => {
    const n = 40, lab = new Uint8Array(n * n);
    fill(lab, n, 1, [box(5, 5, 30, 20)], 1); fill(lab, n, 1, [box(10, 8, 20, 30)], 2);
    const { rings } = outlines(lab, n, 1, 0.01);
    for (const l of [1, 2]) expect(sum(rings.get(l)!)).toBeCloseTo(lab.filter((v) => v === l).length, 5);
  });
});

describe("drape", () => {
  const D = new Drape(hill, 32);
  it("follows the hill within a few centimetres", () => {
    let e = 0;
    for (let i = 0; i < 2000; i++) { const x = (i * 7.31) % 200, y = (i * 3.77) % 200; e = Math.max(e, Math.abs(D.h(x, y) - hill(x, y))); }
    expect(e).toBeLessThan(0.05);
  });
  it("keeps every point of a shape on one sheet, whatever shape it belongs to", () => {
    const w = new MeshWriter(); D.region(w, [[3, 4, 88, 12, 71, 93, 20, 60]], 0.1);
    const m = w.finish(), p = m.position;
    expect(flatArea(m)).toBeCloseTo(area([3, 4, 88, 12, 71, 93, 20, 60]), 2);
    // the middle of every triangle, not only its corners
    for (let i = 0; i < m.index.length; i += 3) {
      const c = [0, 1, 2].map((k) => (p[m.index[i] * 3 + k] + p[m.index[i + 1] * 3 + k] + p[m.index[i + 2] * 3 + k]) / 3);
      expect(Math.abs(c[1] - D.h(c[0], -c[2]) - 0.1)).toBeLessThan(0.004);
    }
  });
  it("meets the next tile along the border", () => {
    const E = new Drape((x, y) => hill(x + 200, y), 32);
    if (E.n === D.n) for (let y = 0; y <= 200; y += 1.7) expect(D.h(200, y)).toBeCloseTo(E.h(0, y), 3);
  });
});

describe("ground", () => {
  const surf = (s: number, r: Ring) => ({ s, p: 0, r: [cm(r)] });
  const tile = { v: 1, u: 0, w: 0, surf: [surf(SURF.road, box(0, 90, 200, 100)), surf(SURF.sidewalk, box(0, 87, 200, 90)), surf(SURF.sidewalk, box(0, 100, 200, 103)), surf(SURF.grass, box(0, 103, 200, 200))], bld: [], tree: [], prop: [], mark: [], bar: [], park: [] } as unknown as RideTile;
  const run = (lod: 0 | 1) => {
    const w = new MeshWriter(), b = { tile, lod, season: "summer", surf: null, extra: {}, h: hill, rng: mulberry, mesh: () => w, inst() {}, seg() {}, cir() {}, lamp() {}, surfAt: () => 0 } as unknown as BuildCtx;
    ground(b);
    return { b, m: w.finish() };
  };
  it("fills the grid and lays pavement a kerb above it", () => {
    const { b, m } = run(0), g = b.surf!, D = new Drape(hill, 32), at = (x: number, y: number) => g[Math.floor(y / SURF_CELL) * SURF_N + Math.floor(x / SURF_CELL)];
    expect([at(50, 95), at(50, 88), at(50, 101), at(50, 150), at(50, 10)]).toEqual([SURF.road, SURF.sidewalk, SURF.sidewalk, SURF.grass, SURF.none]);
    let walk = 0;
    for (let i = 0; i < m.position.length; i += 3) {
      const x = m.position[i], y = -m.position[i + 2], lift = m.position[i + 1] - D.h(Math.min(200, Math.max(0, x)), y);
      if (y > 87.4 && y < 89.6 && x > 1 && x < 199 && lift > -0.04) { walk++; expect(Math.abs(lift - KERB)).toBeLessThan(0.02); }
    }
    expect(walk).toBeGreaterThan(10);
  });
  it("covers the whole tile at both levels", () => {
    for (const lod of [0, 1] as const) expect(flatArea(run(lod).m)).toBeGreaterThan(39900);
  });
});

describe("signals", () => {
  it("never gives crossing streets green together, and shows every colour", () => {
    const seen = new Set<string>();
    for (let t = 0; t < CYCLE; t += 0.25) {
      const a = phaseAt(3, 0, t), b = phaseAt(3, 1, t);
      seen.add(a.main); expect(a.main === "red" || b.main === "red").toBe(true);
      if (a.ped === "walk") expect(b.main).toBe("red");
    }
    expect(seen.size).toBeGreaterThanOrEqual(3);
    expect(axisOf(0.1, 0)).toBe(axisOf(0.1 + Math.PI, 0)); expect(axisOf(1.6, 0)).not.toBe(axisOf(0, 0));
  });
});
