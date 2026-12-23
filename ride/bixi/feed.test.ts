import { afterEach, describe, expect, it } from "vitest";
import type { LiveStatus } from "@/lib/gbfs";
import { feed, shown, startFeed, type FeedIO } from "./feed";
import { countsOf, DOCK, move, settle, wanted } from "./racks";

const info = { t: 1000, ids: ["7", "9"], name: ["Rachel / de Brébeuf", "Roy / St-André"], lat: [45.5269, 45.5215], lon: [-73.5727, -73.5704], cap: [10, 8] };
const status = (t: number, b: number[], e = [1, 0]): LiveStatus => ({ t, fetched: t, ids: ["7", "9"], b, e, d: [10 - b[0], 8 - b[1]], f: [7, 7] });

/** a clock of our own, and a proxy that answers what the test puts there */
function fake(answers: { status: LiveStatus | null; list?: boolean }) {
  let now = 0, q: Array<{ at: number; f: () => void }> = [];
  const io: FeedIO = {
    async json<T>(url: string) {
      if (url.includes("/status")) { if (!answers.status) throw new Error("down"); return answers.status as T; }
      if (url.includes("/api/gbfs/stations")) { if (answers.list === false) throw new Error("down"); return info as T; }
      return { ...info, t: 500, code: ["6100", "6200"] } as T;
    },
    later(f, ms) { const j = { at: now + ms, f }; q.push(j); return () => { q = q.filter((x) => x !== j); }; },
    visible: () => true, rand: () => 0.5,
  };
  const run = async (ms: number) => {
    const end = now + ms;
    for (;;) { const j = q.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0]; if (!j) break; q = q.filter((x) => x !== j); now = j.at; j.f(); for (let i = 0; i < 8; i++) await Promise.resolve(); }
    now = end;
  };
  return { io, run };
}
let stop = () => {};
afterEach(() => stop());

describe("live stations", () => {
  it("shows real counts and plays every change once", async () => {
    const a = { status: status(100, [5, 2]) }, { io, run } = fake(a), seen: string[] = [];
    const f = startFeed((s, p) => { for (let i = 0; i < p.n; i++) seen.push(`${s.id}:${p.kind}`); }, io);
    stop = f.stop;
    await f.ready;
    expect(feed.getState().source).toBe("live");
    expect(feed.getState().stations[0]).toMatchObject({ bikes: 5, ebikes: 1, docks: 5, code: "6100" });
    a.status = status(130, [3, 3]);
    await run(29_000); expect(seen).toEqual([]);
    await run(30_000);
    expect(seen.sort()).toEqual(["7:leave", "7:leave", "9:dock"]);
    expect(feed.getState()).toMatchObject({ asOf: 130, moves: { left: 2, docked: 1 }, net: { bikes: 6 } });
  });
  it("falls back to the dated list without inventing counts", async () => {
    const f = startFeed(() => {}, fake({ status: null, list: false }).io);
    stop = f.stop;
    await f.ready;
    const s = feed.getState();
    expect(s).toMatchObject({ source: "offline", listed: 500, net: null });
    expect(s.stations).toHaveLength(2);
    expect(shown(s.stations[0])).toBeNull();
  });
  it("recovers when the feed comes back", async () => {
    const a: { status: LiveStatus | null; list?: boolean } = { status: null, list: false }, { io, run } = fake(a), f = startFeed(() => {}, io);
    stop = f.stop;
    await f.ready;
    a.status = status(200, [4, 4]); a.list = true;
    await run(31_000);
    expect(feed.getState()).toMatchObject({ source: "live", asOf: 200 });
  });
  it("keeps the player's bikes apart from BIXI's numbers", async () => {
    const f = startFeed(() => {}, fake({ status: status(100, [5, 2]) }).io);
    stop = f.stop;
    await f.ready;
    const s = feed.getState().stations[0];
    s.mine[1]++;
    expect(s.bikes).toBe(5);
    expect(shown(s)).toEqual({ bikes: 6, ebikes: 2, free: 4 });
  });
});

describe("racks", () => {
  const rand = () => 0.4;
  it("reaches the counts and never touches the dock you stand at", () => {
    const r = new Uint8Array(12);
    settle(r, wanted(12, 7, 3, 1), rand);
    expect(countsOf(r)).toEqual({ classic: 4, electric: 3, broken: 1 });
    const mine = r.indexOf(DOCK.classic);
    settle(r, wanted(12, 0, 0, 0), rand, mine);
    expect(countsOf(r)).toEqual({ classic: 1, electric: 0, broken: 0 });
    expect(r[mine]).toBe(DOCK.classic);
  });
  it("moves one bike of the missing kind", () => {
    const r = new Uint8Array(6);
    settle(r, wanted(6, 3, 1, 0), rand);
    expect(move(r, wanted(6, 4, 2, 0), 1, rand)).toBeGreaterThanOrEqual(0);
    expect(countsOf(r)).toEqual({ classic: 2, electric: 2, broken: 0 });
    expect(move(r, wanted(6, 4, 2, 0), 1, rand)).toBe(-1);
  });
});
