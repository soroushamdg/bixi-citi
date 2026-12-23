import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { decodeDay } from "@/lib/formats/history";
import { ROAD } from "@/lib/ride/format";
import type { Graph } from "../core/types";
import { find, fromStation, idOf, makeDay, matchNow, notable, ridable, running, since, steady } from "./day";
import { stationsOf } from "./feed";
import { lanePath, timed } from "./path";

const dir = "public/data/history/", json = (f: string) => JSON.parse(readFileSync(f, "utf8"));
const day = makeDay(json(`${dir}meta.json`), json(`${dir}stations.json`), [0, 1, 2, 3].map((k) => { const b = gunzipSync(readFileSync(`${dir}day/${k}.bin.gz`)); return decodeDay(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer); }));
const now = matchNow(day, stationsOf(json("public/ride/bixi/stations.json"), new Map()));

describe("the real day", () => {
  it("holds every ride the site counts", () => {
    expect(day.start.length).toBe(day.meta.storyDay.trips);
    expect(day.byHour.reduce((a, b) => a + b)).toBe(day.start.length);
  });
  it("has one steady id for each ride, and finds it again", () => {
    const ids = new Set<string>();
    for (let i = 0; i < day.start.length; i++) ids.add(idOf(day, i));
    // two people may leave together for the same place and take the same time: those share an id
    expect(ids.size).toBeGreaterThan(day.start.length * 0.999);
    for (const i of [0, 1234, 40000, day.start.length - 1]) expect(find(day, idOf(day, i))).toMatchObject({ start: day.start[i], dur: day.dur[i], from: day.from[i], to: day.to[i] });
    expect(find(day, "nonsense")).toBeNull(); expect(find(day, "260826-abc-zzz")).toBeNull();
  });
  it("knows who is on the road", () => {
    const sec = 17.5 * 3600;
    let brute = 0;
    for (let i = 0; i < day.start.length; i++) if (day.start[i] <= sec && day.start[i] + day.dur[i] > sec && sec - day.start[i] <= 7200) brute++;
    expect(running(day, sec)).toBe(brute); expect(brute).toBeGreaterThan(500);
    expect(day.start[since(day, sec)]).toBeGreaterThanOrEqual(sec);
  });
  it("offers only rides between stations that stand today, 1 to 6 km, at a cyclist's pace", () => {
    const list = notable(day, now);
    expect(list.length).toBeGreaterThan(4);
    for (const { trip, why } of list) { expect(ridable(day, trip.i, now)).toBe(true); expect(why).toMatch(/\w/); expect(find(day, trip.id)?.i).toBe(trip.i); }
    const s = now[list[0].trip.from]!, from = fromStation(day, s.id, now, 15 * 3600, 5);
    expect(from.length).toBeGreaterThan(0);
    for (const t of from) { expect(now[t.from]!.id).toBe(s.id); expect(steady(day, t.i)).toBe(true); }
  });
});

const street = (kind: number, width: number) => ({ nearest: () => ({ edge: 0, at: 0, d: 0 }), file: { e: [[0, 1, kind, 0, 0, 0, 0, 0, width * 10, 0]] } }) as unknown as Pick<Graph, "nearest" | "file">;
describe("a line to ride", () => {
  it("keeps right, whichever way it goes", () => {
    const n = lanePath(street(ROAD.residential, 9), [0, 0, 0, -100]), s = lanePath(street(ROAD.residential, 9), [0, -100, 0, 0]);
    expect(n[0]).toBeCloseTo(1.5); expect(s[0]).toBeCloseTo(-1.5);
  });
  it("takes corners without running back", () => {
    for (const turn of [60, -60]) {
      const p = lanePath(street(ROAD.primary, 14), [0, 0, 0, -80, turn / 20, -81, turn, -81]);
      for (let i = 2; i < p.length; i += 2) expect((p[i] - p[i - 2]) * Math.sign(turn) + (p[i - 1] - p[i + 1])).toBeGreaterThan(0);
    }
  });
});
describe("a ghost's timetable", () => {
  const path = [0, 0, 0, -600, 500, -600, 500, -1200];
  it("takes exactly as long as the real ride", () => {
    for (const dur of [300, 420, 700]) {
      const t = timed(path, dur)!;
      expect(t.metres(0)).toBe(0);
      expect(t.metres(dur)).toBeCloseTo(t.track.length, 3);
      expect(t.metres(dur * 0.97)).toBeLessThan(t.track.length);
      let was = 0;
      for (let s = 1; s <= dur; s++) { const m = t.metres(s); expect(m).toBeGreaterThanOrEqual(was); expect(m - was).toBeLessThan(9.8); was = m; }
    }
  });
  it("answers the same in any order", () => { const t = timed(path, 400)!, a = t.metres(200); t.metres(390); t.metres(3); expect(t.metres(200)).toBe(a); });
  it("refuses what nobody rides", () => { expect(timed(path, 60)).toBeNull(); expect(timed(path, 4000)).toBeNull(); });
});
