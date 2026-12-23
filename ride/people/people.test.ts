import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { project } from "@/lib/geo";
import { SURF, type StreetGraphFile } from "@/lib/ride/format";
import type { TileState, World } from "../core/types";
import { createGraph } from "../core/graph";
import { parseRider } from "../models/rider";
import { Net, type Link } from "../traffic/net";
import { Sim } from "../traffic/sim";
import { bake, CLIP, FRAMES, START, STRIDE, TOTAL } from "./body";
import { fits, LINES } from "./lines";
import { canon, Walks } from "./walks";
import { Cyclists } from "./wheels";

const graph = createGraph(JSON.parse(gunzipSync(readFileSync("public/ride/graph.json.gz")).toString()) as StreetGraphFile);
const rnd = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647;

describe("people", () => {
  let net: Net, cx = 0, cz = 0;
  /** a flat town: every street of the net has a kerb and three metres of pavement */
  const kerb = (x: number, z: number) => { let d = Infinity; for (const l of near) { const p = net.project(l, x, z); if (p.s > 0.01 && p.s < l.length - 0.01) d = Math.min(d, Math.abs(p.off) - l.kerbR); } return d; };
  let near: Link[] = [];
  const world = { surfaceAt: (x: number, z: number) => { const d = kerb(x, z); return { y: 0, s: d <= 0 ? SURF.road : d < 3 ? SURF.sidewalk : SURF.grass }; }, tile: () => ({ data: { mark: [] } }) as unknown as TileState, collide: () => [] } as Pick<World, "surfaceAt" | "tile" | "collide">;
  beforeAll(() => { const [x, y] = project(45.5235, -73.5815); cx = x; cz = -y; net = new Net(graph, (a, b) => Math.hypot(a - cx, b - cz) < 420); near = net.links.filter((l) => canon(l) === l); });

  it("keeps to the pavement and crosses with the walking man", () => {
    const sim = new Sim(net), w = new Walks(net, sim, world, rnd(3)), r = rnd(8);
    for (let k = 0; k < 400 && w.list.length < 30; k++) { const l = near[Math.floor(r() * near.length)], side = r() < 0.5 ? 1 : -1; if (l.length > 40 && w.strip(l, side)) w.spawn(l, side, r() < 0.5 ? 1 : -1, l.length * (0.3 + 0.4 * r()), 0, 0, -1, 1.3); }
    expect(w.list.length).toBe(30);
    const mode = w.list.map(() => 0); let crossed = 0, against = 0, road = 0, checks = 0;
    for (let k = 0; k < 240 * 10; k++) {
      sim.step(0.1, k * 0.1); w.step(0.1, k * 0.1, 1e6, 1e6, 0, 0);
      w.list.forEach((p, i) => {
        if (p.mode === 3 && mode[i] === 2) { crossed++; if (p.j!.signal && [0, 1].every((a) => net.phase(p.j!, p.j!.ref + (a * Math.PI) / 2, k * 0.1).ped !== "walk")) against++; }
        mode[i] = p.mode;
        if (p.mode === 0 && k % 10 === 0) { checks++; if (kerb(p.x, p.z) < -0.3) road++; }
      });
    }
    expect(crossed).toBeGreaterThan(20);
    expect(against).toBe(0);
    expect(road / checks).toBeLessThan(0.02);
    for (const p of w.list) expect(p.gone).toBeGreaterThan(70);
  }, 60_000);

  it("rides along bike streets and stops at red", () => {
    const sim = new Sim(net), c = new Cyclists(graph, net, sim, rnd(5));
    c.around(cx, cz);
    // towards a traffic light, one at a time and starting at every point of its cycle
    const e = graph.file.e.findIndex((q, i) => graph.length(i) > 60 && c.like(i) > 0 && q[5] >= 0 && net.byNode.get(q[1])?.signal && Math.hypot(graph.nodePos(q[1])[0] - cx, graph.nodePos(q[1])[1] - cz) < 250);
    const j = net.byNode.get(graph.file.e[e][1])!;
    let far = 0, still = 0, ran = 0;
    for (let t0 = 0; t0 < 60; t0 += 5) {
      c.list.length = 0;
      const q = c.spawn(e, 1, 5, 0)!, x0 = q.x, z0 = q.z, h = q.heading; q.far = 0;
      let before = true;
      for (let k = 0; k < 900 && c.list.length; k++) {
        const t = t0 + k * 0.05; c.step(0.05, t, 1e6, 1e6, 0, 0);
        far = Math.max(far, Math.hypot(q.x - x0, q.z - z0));
        const left = (j.x - q.x) * Math.sin(h) - (j.z - q.z) * Math.cos(h) - j.r;
        if (before && left < -2.6) { before = false; if (net.phase(j, h, t).main === "red") ran++; }
        if (before && q.v < 0.05) still++;
      }
    }
    expect(far).toBeGreaterThan(80);
    expect(still).toBeGreaterThan(20);
    expect(ran).toBe(0);
  });

  it("bakes feet that stay on the ground", () => {
    const z = gunzipSync(readFileSync("public/ride/model/rider.bin.gz")), file = parseRider(z.buffer.slice(z.byteOffset, z.byteOffset + z.length) as ArrayBuffer);
    for (const near of [true, false]) {
      const b = bake(file, near), d = b.tex.image.data as unknown as Float32Array;
      expect(b.tris).toBeLessThan(near ? 5000 : 1000);
      expect(d.length).toBe(b.verts * TOTAL * 4);
      for (let c = 0; c < FRAMES.length; c++) for (let f = 0; f < FRAMES[c]; f++) {
        let low = 9, high = -9;
        for (let v = 0; v < b.verts; v++) { const y = d[((START[c] + f) * b.verts + v) * 4 + 1]; expect(Number.isFinite(y)).toBe(true); low = Math.min(low, y); high = Math.max(high, y); }
        expect(Math.abs(low)).toBeLessThan(0.05);
        expect(high).toBeGreaterThan(c === CLIP.sit || c === CLIP.drink ? 1.2 : 1.6);
      }
    }
    expect(STRIDE).toBeGreaterThan(1);
  });

  it("has enough to say", () => {
    expect(LINES.length).toBeGreaterThanOrEqual(60);
    expect(new Set(LINES.map((l) => l.t)).size).toBe(LINES.length);
    for (const s of ["summer", "autumn", "winter"] as const) for (let m = 0; m < 1440; m += 60) expect(LINES.filter((l) => fits(l, m, s, null)).length).toBeGreaterThan(30);
  });
});
