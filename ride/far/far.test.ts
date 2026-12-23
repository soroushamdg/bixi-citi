import { describe, expect, it } from "vitest";
import { project } from "@/lib/geo";
import { mulberry } from "../core/build";
import { fovOf } from "../modules/photo";
import { ease, rayGround, standOn, uncrowd, wrap } from "./flight";
import { CHUNK, decodeCity, LONE, decodeLand, decodeTrees, encodeCity, encodeLand, encodeTrees, maskOf, NU, NW, type Prism } from "./format";
import * as modern from "./lm/modern";
import * as old from "./lm/old";
import type { LmPart } from "./lm/kit";
import { EXTRA, insideExtra, SITES, toLocal } from "./places";
import { buildChunk } from "./prism";
import { rtin } from "./rtin";
import { RIDE_TILES } from "@/lib/ride/geo";

const buf = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

describe("files", () => {
  it("keeps buildings to a quarter metre", () => {
    const r = mulberry(3), list: Prism[] = Array.from({ length: 60 }, () => { const x = (r() - 0.5) * 9000, y = (r() - 0.5) * 9000; return { r: [x, y, x + 20, y, x + 20, y + 11, x, y + 11], base: r() * 80, foot: 2, h: 5 + r() * 100, mat: 3, rgb: [10, 20, 30] as const, extra: 37, n: 4, rand: 9, roof: 1, tile: 5 }; });
    const back = decodeCity(buf(encodeCity(list))), all = back.flatMap((c) => c.list);
    expect(all.length).toBe(60);
    for (const c of back) for (const p of c.list) {
      expect(Math.floor((p.r[0] + 0.13) / CHUNK) === c.u || Math.floor((p.r[0] - 0.13) / CHUNK) === c.u).toBe(true);
      const o = list.find((q) => Math.abs(q.r[0] - p.r[0]) < 0.13 && Math.abs(q.r[1] - p.r[1]) < 0.13)!;
      expect(p.h).toBeCloseTo(o.h, 0); expect(p.rgb).toEqual([10, 20, 30]); expect(p.tile).toBe(5);
    }
  });
  it("tells a building of its own from a row, and measures roofs along the front", () => {
    const p = (roof: number): Prism => ({ r: [10, 20, 40, 20, 40, 32, 10, 32], base: 5, foot: 1, h: 9, mat: 0, rgb: [255, 255, 255], extra: 0, n: 3, rand: 9, roof, tile: 7 });
    const row = buildChunk([p(0)], true), lone = buildChunk([p(LONE)], true);
    expect(row.tile[0]).toBe(7); expect(lone.tile[0]).toBe(-8); expect(lone.tile[1]).toBe(50);
    const uv = row.mesh.uv.slice(-8); expect(Math.max(...uv)).toBeCloseTo(30); expect(Math.min(...uv)).toBeCloseTo(0);
  });
  it("keeps land and trees", () => {
    const l = { pos: new Float32Array([1, 2, 3, 4, 5, 6, 7, 8, 9]), idx: new Uint32Array([0, 1, 2]), chunks: new Int32Array([1]) };
    expect(decodeLand(buf(encodeLand(l)))).toEqual(l);
    const t = decodeTrees(buf(encodeTrees([{ x: -12.5, y: 900, z: 44.25, r: 3.4, seed: 0.5, kind: 7 }])));
    expect([t.n, t.x[0] / 2, t.y[0] / 2, t.z[0] / 4, t.r[0] / 10, t.kind[0]]).toEqual([1, -12.5, 900, 44.25, 3.4, 7]);
  });
  it("numbers every tile once", () => {
    const s = new Set<number>();
    for (let w = RIDE_TILES.w0; w < RIDE_TILES.w1; w++) for (let u = RIDE_TILES.u0; u < RIDE_TILES.u1; u++) s.add(maskOf(u, w));
    expect(s.size).toBe(NU * NW); expect(s.has(0)).toBe(false); expect(maskOf(RIDE_TILES.u1, 0)).toBe(0);
  });
});

describe("land", () => {
  it("spends no triangles on a plain and stays within the allowance on a hill", () => {
    const n = 33, flat = rtin(new Float32Array(n * n), n, () => 1);
    expect(flat.idx.length / 3).toBe(2);
    const h = new Float32Array(n * n).map((_, i) => 40 * Math.exp(-(((i % n) - 16) ** 2 + (Math.floor(i / n) - 16) ** 2) / 60)), t = rtin(h, n, () => 0.5);
    let area = 0;
    for (let i = 0; i < t.idx.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => t.at[t.idx[i + k]]), x = (v: number) => v % n, y = (v: number) => Math.floor(v / n); area += Math.abs((x(b) - x(a)) * (y(c) - y(a)) - (x(c) - x(a)) * (y(b) - y(a))) / 2; }
    expect(area).toBe(32 * 32); expect(t.idx.length / 3).toBeLessThan(900);
  });
});

describe("landmarks", () => {
  it("measures from the front door", () => {
    const s = EXTRA[1], [x, y] = project(s.lat, s.lon), a = (s.axis * Math.PI) / 180;
    const [p, q] = toLocal(s, x + 10 * Math.sin(a), y + 10 * Math.cos(a)); expect(p).toBeCloseTo(10); expect(q).toBeCloseTo(0);
    expect(insideExtra(x, y)).toBe(true); expect(insideExtra(x - 300, y)).toBe(false);
  });
  it("builds every one: sound numbers, inside its plot, as high as it should be", () => {
    const all = { ...old, ...modern } as unknown as Record<string, () => LmPart>;
    for (const s of SITES) {
      const p = all[s.key](), P = p.mesh.position; let top = 0, bad = 0;
      for (let i = 0; i < P.length; i += 3) { if (!Number.isFinite(P[i] + P[i + 1] + P[i + 2])) bad++; top = Math.max(top, P[i + 1]); }
      expect(bad, s.key).toBe(0); expect(p.flood.length, s.key).toBe((P.length / 3) * 4); expect(top, s.key).toBeGreaterThan((s.key === "wheel" ? s.H - modern.WHEEL.r - 2 : s.H) * 0.8);
    }
  });
});

describe("flights", () => {
  it("eases from rest to rest and takes the short way round", () => { expect([ease(-1), ease(0), ease(0.5), ease(1), ease(2)]).toEqual([0, 0, 0.5, 1, 1]); expect(wrap(6)).toBeCloseTo(6 - Math.PI * 2); });
  it("lands on the right-hand side, facing the traffic's way", () => {
    const north = [0, 0, 0, -100];
    const a = standOn(north, 40, 0, 12, 0.3); expect(a.z).toBeCloseTo(-40); expect(a.x).toBeCloseTo(3); expect(a.heading).toBeCloseTo(0);
    const b = standOn(north, 40, 0, 12, Math.PI); expect(b.x).toBeCloseTo(-3); expect(b.heading).toBeCloseTo(Math.PI);
    expect(standOn(north, 40, -1, 12, 0).heading).toBeCloseTo(Math.PI);
  });
  it("finds the ground under a slanting ray", async () => {
    const { decodeRideTerrain, heightAt } = await import("@/lib/ride/terrain"), { readFileSync } = await import("node:fs"), { gunzipSync } = await import("node:zlib");
    const t = decodeRideTerrain(buf(gunzipSync(readFileSync("public/ride/terrain.bin.gz")))), s = rayGround(t, 0, 400, 0, 0.6, -0.64, 0.48);
    expect(400 - 0.64 * s).toBeCloseTo(heightAt(t, 0.6 * s, -0.48 * s), 1); expect(rayGround(t, 0, 400, 0, 0, 1, 0)).toBe(20000);
  });
  it("lets earlier labels win", () => { const b = { x: 0, y: 0, w: 50, h: 20 }; expect(uncrowd([b, { ...b, x: 30 }, { ...b, x: 60 }, null], [])).toEqual([true, false, true, false]); });
  it("knows a normal lens", () => { expect(fovOf(50)).toBeCloseTo(27, 0); expect(fovOf(14)).toBeGreaterThan(80); });
});
