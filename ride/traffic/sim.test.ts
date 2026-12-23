import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { project } from "@/lib/geo";
import type { StreetGraphFile } from "@/lib/ride/format";
import { createGraph } from "../core/graph";
import { Net, type Link } from "./net";
import { Sim, type Car, type Shape } from "./sim";

const CAR: Shape = { L: 4.5, W: 1.82, wb: 2.7, fo: 0.88 }, BUS: Shape = { L: 12.2, W: 2.55, wb: 6.1, fo: 2.8 };
const graph = createGraph(JSON.parse(gunzipSync(readFileSync("public/ride/graph.json.gz")).toString()) as StreetGraphFile);
const rnd = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647;

/** corners of a car's box, a hand's width smaller than the metal */
function touch(a: Car, b: Car): boolean {
  const box = (c: Car) => { const m = c.shape.fo - c.shape.L / 2, hl = c.shape.L / 2 - 0.05, hw = c.shape.W / 2 - 0.06; return { x: c.x + c.hx * m, z: c.z + c.hz * m, hx: c.hx, hz: c.hz, hl, hw }; };
  const A = box(a), B = box(b), dx = B.x - A.x, dz = B.z - A.z;
  if (Math.hypot(dx, dz) > A.hl + B.hl + 2) return false;
  for (const o of [A, B]) for (const [ux, uz] of [[o.hx, o.hz], [-o.hz, o.hx]]) {
    const r = (q: typeof A) => q.hl * Math.abs(q.hx * ux + q.hz * uz) + q.hw * Math.abs(-q.hz * ux + q.hx * uz);
    if (Math.abs(dx * ux + dz * uz) > r(A) + r(B)) return false;
  }
  return true;
}

describe("traffic", () => {
  let net: Net, cx = 0, cz = 0;
  beforeAll(() => { const [x, y] = project(45.5235, -73.5815); cx = x; cz = -y; net = new Net(graph, (a, b) => Math.hypot(a - cx, b - cz) < 900); });

  const fill = (sim: Sim, n: number, seed = 5, R = 420) => {
    const r = rnd(seed), links = net.links.filter((l) => Math.hypot(l.p[0] - cx, l.p[1] - cz) < R && l.to.out.length);
    for (let i = 0, k = 0; i < n && k < 4000; k++) {
      const l = links[Math.floor(r() * links.length)], sh = i % 14 === 0 && l.cls <= 3 ? BUS : CAR, lane = sh === BUS ? 0 : Math.floor(r() * l.n), s = l.s0 + r() * (l.s1 - l.s0 - sh.fo - 3);
      if (s < l.s0 || !sim.free(l, lane, s, sh.L, 5)) continue;
      sim.add(0, sh, l, lane, s, 5, 0); i++;
    }
  };

  it("drives five minutes without touching, jamming or running a red", () => {
    const sim = new Sim(net);
    fill(sim, 90);
    let hits = 0, red = 0, worstWait = 0, metres = 0, seconds = 0;
    const met = new Set<string>(), was = new Map<number, boolean>();
    for (let k = 0; k < 300 * 20; k++) {
      sim.step(0.05, k * 0.05);
      for (const c of [...sim.cars]) {
        if (c.across && was.get(c.id) === false && c.conn!.a.to.signal && net.phase(c.conn!.a.to, c.conn!.a.heading1, sim.t).main === "red") red++;
        was.set(c.id, c.across);
        metres += c.v * 0.05; seconds += 0.05;
        worstWait = Math.max(worstWait, c.wait);
        // the edge of this test's world
        if (!c.conn && c.v < 0.1) sim.remove(c);
      }
      if (k % 20 === 0) fill(sim, 90 - sim.cars.length, k + 3);
      if (k % 5 === 0) for (let i = 0; i < sim.cars.length; i++) for (let j = i + 1; j < sim.cars.length; j++) if (touch(sim.cars[i], sim.cars[j])) {
        const key = `${sim.cars[i].id}-${sim.cars[j].id}`;
        if (!met.has(key)) { met.add(key); hits++; }
      }
    }
    const mean = metres / seconds;
    expect(red).toBe(0);
    expect(hits).toBe(0);
    expect(mean).toBeGreaterThan(2);
    expect(worstWait).toBeLessThan(110);
  }, 60_000);

  it("stops for somebody standing in the lane", () => {
    const sim = new Sim(net), l = net.links.find((q: Link) => q.length > 150 && q.n === 1)!;
    const c = sim.add(0, CAR, l, 0, l.s0 + 2, 8, 0), o = [0, 0, 0, 0];
    net.place(l, l.s0 + 70, l.off[0], o);
    let min = 99;
    for (let k = 0; k < 400; k++) { sim.movers.n = 0; sim.movers.add(o[0], o[1], 0, 0, 0); sim.step(0.05, k * 0.05); min = Math.min(min, Math.hypot(c.x - o[0], c.z - o[1])); }
    expect(c.v).toBeLessThan(0.05);
    expect(min).toBeGreaterThan(CAR.fo + 0.8);
  });

  it("passes a cyclist with room, or stays behind", () => {
    for (const l of net.links.filter((q: Link) => q.length > 150 && q.to.out.length).slice(0, 12)) {
      const sim = new Sim(net), c = sim.add(0, CAR, l, 0, l.s0 + 1, 7, 0), o = [0, 0, 0, 0];
      let near = 99;
      for (let k = 0, s = l.s0 + 22; k < 600 && !c.across; k++, s += 5 * 0.05) {
        net.place(l, Math.min(s, l.length), Math.max(0.6, l.inR - 0.7), o);
        sim.movers.n = 0; sim.movers.add(o[0], o[1], o[2] * 5, o[3] * 5, 0);
        sim.step(0.05, k * 0.05);
        const dx = o[0] - c.x, dz = o[1] - c.z, f = dx * c.hx + dz * c.hz, r = Math.abs(-dx * c.hz + dz * c.hx);
        const ef = Math.max(0, f - CAR.fo, CAR.fo - CAR.L - f), er = Math.max(0, r - CAR.W / 2);
        near = Math.min(near, Math.hypot(ef, er));
      }
      expect(near).toBeGreaterThan(0.55);
    }
  });

  it("thinks for 60 cars well inside a frame", () => {
    const sim = new Sim(net);
    fill(sim, 60);
    for (let i = 0; i < 100; i++) sim.movers.add(cx + i * 3 - 150, cz + (i % 9) * 8, 1, 0, 2);
    for (let k = 0; k < 300; k++) sim.step(1 / 60, k / 60);
    const t = performance.now();
    for (let k = 0; k < 600; k++) sim.step(1 / 60, 5 + k / 60);
    const ms = (performance.now() - t) / 600;
    expect(ms).toBeLessThan(1);
  });
});
