import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";
import { project } from "@/lib/geo";
import type { RideIndex, StreetGraphFile } from "@/lib/ride/format";
import { RIDE_BOUNDS } from "@/lib/ride/geo";
import { createGraph } from "../core/graph";
import type { Graph } from "../core/types";
import { createJudge, moment, type Moment } from "./judge";
import { ELSEWHERE, FINDS, type AnyId, type Find, type LatLon } from "./list";
import { PROPS, propModel } from "./props";

const DATA = "public/ride/graph.json.gz";
const at = (p: LatLon): [number, number] => { const [x, y] = project(p[0], p[1]); return [x, -y]; };
const placed = FINDS.flatMap((f) => ("at" in f.trigger ? [{ f, t: f.trigger }] : []));

describe("the list", () => {
  it("has enough of each sort, all with their own key and title", () => {
    expect(new Set(FINDS.map((f) => f.key)).size).toBe(FINDS.length);
    expect(new Set(FINDS.map((f) => f.title)).size).toBe(FINDS.length);
    expect(placed.length).toBeGreaterThanOrEqual(70);
    expect(FINDS.filter((f) => f.trigger.do === "any").length).toBeGreaterThanOrEqual(15);
  });
  it.each(FINDS.map((f) => [f.key, f] as const))("%s fits its places", (_, f) => {
    expect(f.title.length).toBeLessThanOrEqual(36);
    expect(f.hint.length).toBeLessThanOrEqual(115);
    expect(f.line.length).toBeLessThanOrEqual(190);
    for (const s of [f.title, f.hint, f.line]) expect(s).toBe(s.trim());
    expect(f.hint).toMatch(/[.?!]$/); expect(f.line).toMatch(/[.?!”]$/);
    if ("at" in f.trigger || f.trigger.do === "street") expect(f.source).toMatch(/^https:\/\//);
  });
});

describe.skipIf(!existsSync(DATA))("on the map", () => {
  let g: Graph, hoods: Set<string>;
  beforeAll(() => {
    g = createGraph(JSON.parse(gunzipSync(readFileSync(DATA)).toString()) as StreetGraphFile);
    hoods = new Set((JSON.parse(readFileSync("public/ride/index.json", "utf8")) as RideIndex).hoods.map((h) => h.name));
  });
  it("uses the map's own names", () => { for (const f of FINDS) expect(hoods.has(f.hood) || (ELSEWHERE as readonly string[]).includes(f.hood), f.hood).toBe(true); });
  it("asks for no more neighbourhoods than there are", () => { for (const f of FINDS) if (f.trigger.do === "count" && f.trigger.of === "hoods") expect(f.trigger.n).toBeLessThanOrEqual(hoods.size); });
  it("can be reached from a street", () => {
    for (const { f, t } of placed) {
      const [x, z] = at(t.at);
      expect(x > RIDE_BOUNDS.x0 && x < RIDE_BOUNDS.x1 && -z > RIDE_BOUNDS.y0 && -z < RIDE_BOUNDS.y1, f.key).toBe(true);
      expect(g.nearest(x, z, 300)?.d ?? 999, f.key).toBeLessThan(t.r * 0.85);
    }
    for (const f of FINDS) if (f.trigger.do === "street") for (const p of f.trigger.gates) expect(g.nearest(...at(p), 60)?.d ?? 999, f.key).toBeLessThan(f.trigger.r * 0.5);
  });
  it("follows each street both ways, at riding pace", () => {
    for (const [i, f] of FINDS.entries()) {
      if (f.trigger.do !== "street") continue;
      const gates = f.trigger.gates.map(at), way: number[] = [];
      for (let k = 0; k + 1 < gates.length; k++) {
        const r = f.trigger.stray ? g.route(...gates[k], ...gates[k + 1], "bike")! : null;
        if (r) for (let q = 0; q + 3 < r.length; q += 2) { const n = Math.max(1, Math.ceil(Math.hypot(r[q + 2] - r[q], r[q + 3] - r[q + 1]) / 3)); for (let s = 0; s < n; s++) way.push(r[q] + ((r[q + 2] - r[q]) * s) / n, r[q + 1] + ((r[q + 3] - r[q + 1]) * s) / n); }
        else { const [a, b] = [gates[k], gates[k + 1]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3); for (let s = 0; s <= n; s++) way.push(a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n); }
      }
      for (const back of [false, true]) {
        const j = createJudge(FINDS), m = moment(), hit: number[] = [];
        for (let q = 0; q < way.length / 2; q++) { const p = back ? way.length / 2 - 1 - q : q; m.x = way[p * 2]; m.z = way[p * 2 + 1]; m.speed = 6; j.read(m, (k) => k === i, (k) => hit.push(k)); }
        expect(hit, `${f.key} ${back}`).toEqual([i]);
      }
      // starting half way and leaving at the end is not the whole street
      const j = createJudge(FINDS), m = moment(), hit: number[] = [];
      for (let p = Math.floor(way.length / 4); p < way.length / 2; p++) { m.x = way[p * 2]; m.z = way[p * 2 + 1]; j.read(m, (k) => k === i, (k) => hit.push(k)); }
      expect(hit, f.key).toEqual([]);
    }
  });
});

/** the right hour, season and light for a find */
function set(m: Moment, f: Find) {
  const w = "when" in f.trigger ? f.trigger.when : undefined;
  m.season = w?.season ?? "summer"; m.night = w?.light === "night" ? 1 : 0; m.minute = w?.hours ? w.hours[0] * 60 + 5 : 900;
}
const run = (i: number, m: Moment, n: number, j = createJudge(FINDS)) => { const hit: number[] = []; for (let k = 0; k < n; k++) j.read(m, (q) => q === i, (q) => hit.push(q)); return hit.length; };

describe("earning a find", () => {
  it.each(placed.map(({ f, t }) => [f.key, f, t] as const))("%s", (_, f, t) => {
    const i = FINDS.indexOf(f), m = moment(), [x, z] = at(t.at), j = createJudge(FINDS);
    set(m, f); m.x = x; m.z = z; m.ex = x; m.ez = z; m.speed = 5;
    const event = (what: "bell" | "trick" | "dock", px: number) => { let n = 0; j.event(what, px, z, m, (q) => q === i, () => n++); return n; };
    if (t.do === "bell" || t.do === "trick" || t.do === "dock") { expect(event(t.do, x)).toBe(1); expect(event(t.do, x + t.r + 5)).toBe(0); expect(run(i, m, 30, j)).toBe(0); return; }
    if (t.do === "stop") { expect(run(i, m, 40, j)).toBe(0); m.speed = 0; }
    if (t.do === "look") {
      const [lx, lz] = at(t.to), d = Math.hypot(lx - x, t.up - m.ey, lz - z);
      m.dx = -(lx - x) / d; m.dy = 0; m.dz = -(lz - z) / d; expect(run(i, m, 20, j)).toBe(0); // looking away
      m.dx = (lx - x) / d; m.dy = (t.up - m.ey) / d; m.dz = (lz - z) / d;
    }
    expect(run(i, m, 40, j)).toBeGreaterThan(0);
    m.x += t.r + 5; expect(run(i, m, 40)).toBe(0);
    m.x = x; if (t.when) { m.season = "autumn"; m.night = t.when.light === "night" ? 0 : 1; m.minute = 240; expect(run(i, m, 40)).toBe(0); }
  });
  it("counts", () => {
    for (const [i, f] of FINDS.entries()) {
      if (f.trigger.do !== "count") continue;
      const { of, n } = f.trigger, m = moment(), need = n || FINDS.length - 1, give = (v: number) => { m.hoods = m.docks = m.finds = 0; m.metres = 0; if (of === "km") m.metres = v * 1000; else m[of] = v; };
      give(need - 0.5); expect(run(i, m, 2), f.key).toBe(0); give(need); expect(run(i, m, 1), f.key).toBe(1);
    }
  });
});

describe("anywhere", () => {
  const i = (id: AnyId) => FINDS.findIndex((f) => f.trigger.do === "any" && f.trigger.id === id);
  /** `start` is an ordinary moment that must not count, `change` makes it count within n readings */
  const cases: Array<[AnyId, (m: Moment) => void, number]> = [
    ["snow", (m) => { m.snow = 1; m.speed = 8; }, 700], ["winter-night", (m) => { m.season = "winter"; m.night = 1; m.minute = 60; m.speed = 0; }, 45], ["fast", (m) => { m.speed = 14; }, 1],
    ["alley", (m) => { m.surface = "alley"; }, 200], ["green-alley", (m) => { m.surface = "greenAlley"; }, 60], ["red-light", (m) => { m.redLight = true; m.speed = 0; }, 20],
    ["cat", (m) => { m.cat = 4; m.speed = 0; }, 25], ["raccoon", (m) => { m.raccoon = 8; m.night = 1; }, 1], ["metro", (m) => { m.metro = 9; m.speed = 0; }, 25],
    ["north", (m) => { m.minute = 1220; m.night = 0.4; m.heading = 5.27; m.speed = 5; }, 130],
  ];
  it.each(cases)("%s", (id, change, n) => {
    const m = moment(); m.speed = 5; expect(run(i(id), m, n)).toBe(0); change(m); expect(run(i(id), m, n)).toBeGreaterThan(0);
  });
  it("midnight has to pass, not be set", () => {
    const m = moment(), j = createJudge(FINDS), k = i("midnight"); m.speed = 5; m.minute = 900; run(k, m, 1, j); m.minute = 2; expect(run(k, m, 3, j)).toBe(0); m.minute = 1439.9; run(k, m, 1, j); m.minute = 0.1; expect(run(k, m, 1, j)).toBe(1);
  });
  it("three seasons, each ridden", () => {
    const m = moment(), j = createJudge(FINDS), k = i("seasons"); m.speed = 5;
    for (const s of ["summer", "winter"] as const) { m.season = s; expect(run(k, m, 80, j)).toBe(0); }
    m.season = "autumn"; expect(run(k, m, 30, j)).toBe(0); expect(run(k, m, 60, j)).toBeGreaterThan(0);
  });
  it("the module can hand out the rest by name", () => {
    const j = createJudge(FINDS);
    for (const id of ["hop", "air", "squirrel", "cone", "wheelie", "track-stand", "no-hands", "first-dock"] as AnyId[]) { let n = 0; j.any(id, () => true, () => n++); expect(n, id).toBe(1); }
  });
});

describe("props", () => {
  it("are many, small and sound", () => {
    expect(PROPS.length).toBeGreaterThanOrEqual(25);
    expect(new Set(PROPS.map((p) => p.key)).size).toBe(PROPS.length);
    for (const p of PROPS) {
      const d = propModel(p), n = d.position.length / 3;
      expect(d.index.length / 3, p.key).toBeLessThan(16000);
      expect(d.position.every(Number.isFinite) && d.uv.every(Number.isFinite), p.key).toBe(true);
      expect(d.index.every((k) => k < n), p.key).toBe(true);
    }
  });
  it("stay in budget wherever you stand", () => {
    for (const a of PROPS) {
      let tris = 0; const [x, z] = at(a.at);
      for (const b of PROPS) { const [u, v] = at(b.at); if (Math.hypot(u - x, v - z) < 155) tris += propModel(b).index.length / 3; }
      expect(tris, a.key).toBeLessThan(55000);
    }
  });
});
