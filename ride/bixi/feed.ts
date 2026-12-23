/**
 * The stations and what stands in them. Live counts come through the site's own proxy (/api/gbfs), changes between two
 * snapshots are played back over the interval like on the dashboard (lib/live/diff.ts). Without the feed the ride shows a
 * dated list of stations and says that it does not know the counts.
 *
 * Two numbers are kept apart: `bikes`, `ebikes`, `docks` are BIXI's; `mine` is what the player took or left.
 */
import { createStore } from "zustand/vanilla";
import { useStore } from "zustand";
import { project } from "@/lib/geo";
import type { LiveStatus, StationInfo } from "@/lib/gbfs";
import { diffSnapshots, scheduleReplay, type ReplayPulse, type SnapshotDiff } from "@/lib/live/diff";

export interface Station {
  id: string; name: string; /** number on the kiosk, "" when not known */ code: string;
  lat: number; lon: number; /** three.js metres, as recorded */ x: number; z: number; cap: number;
  /** from the feed; −1 while not known */
  bikes: number; ebikes: number; docks: number; open: boolean;
  /** the player's own changes: classic and electric bikes left here, minus those taken */
  mine: [classic: number, electric: number];
}
export interface Net { stations: number; bikes: number; ebikes: number; docks: number; empty: number; full: number }
export interface FeedState {
  /** "wait" before the first answer; "offline" shows stations as listed on `listed` without counts */
  source: "wait" | "live" | "offline";
  stations: readonly Station[];
  /** epoch seconds: BIXI's last update, and the date of the station list */
  asOf: number; listed: number;
  /** bumped whenever a count changes */
  rev: number;
  net: Net | null;
  /** real bikes taken and returned since the ride began, trucks left out */
  moves: { left: number; docked: number; since: number };
}
export const feed = createStore<FeedState>(() => ({ source: "wait", stations: [], asOf: 0, listed: 0, rev: 0, net: null, moves: { left: 0, docked: 0, since: 0 } }));
export const useFeed = <T,>(sel: (s: FeedState) => T) => useStore(feed, sel);

type Listed = StationInfo & { code?: string[] };
export function stationsOf(info: Listed, codes: ReadonlyMap<string, string>): Station[] {
  return info.ids.map((id, i) => {
    const [x, y] = project(info.lat[i], info.lon[i]);
    return { id, name: info.name[i], code: info.code?.[i] ?? codes.get(id) ?? "", lat: info.lat[i], lon: info.lon[i], x, z: -y, cap: info.cap[i], bikes: -1, ebikes: 0, docks: -1, open: true, mine: [0, 0] };
  });
}
export function applyStatus(list: readonly Station[], s: LiveStatus): Net {
  const at = new Map(s.ids.map((id, i) => [id, i])), net: Net = { stations: 0, bikes: 0, ebikes: 0, docks: 0, empty: 0, full: 0 };
  for (const st of list) {
    const i = at.get(st.id);
    if (i === undefined || !(s.f[i] & 4)) { st.bikes = st.docks = -1; st.ebikes = 0; st.open = i === undefined; continue; }
    st.bikes = s.b[i]; st.ebikes = s.e[i]; st.docks = s.d[i]; st.open = (s.f[i] & 3) === 3;
    net.stations++; net.bikes += s.b[i]; net.ebikes += s.e[i]; net.docks += s.d[i];
    if (!s.b[i]) net.empty++;
    if (!s.d[i]) net.full++;
  }
  return net;
}

export interface FeedIO { json<T>(url: string): Promise<T>; later(f: () => void, ms: number): () => void; visible(): boolean; rand?: () => number }
const browser: FeedIO = {
  async json<T>(url: string) { const r = await fetch(url, url.startsWith("/api/gbfs/status") ? { cache: "no-store" } : undefined); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return (await r.json()) as T; },
  later(f, ms) { const t = setTimeout(f, ms); return () => clearTimeout(t); },
  visible: () => document.visibilityState === "visible",
};
/** the proxy's copy changes about every 30 s; ask a little less often than the dashboard does */
const EVERY = 30_000;
const SNAPSHOT = "/ride/bixi/stations.json";

/**
 * Starts reading; resolves with the first list, returns the way to stop. `onPulse` gets every real change at its moment.
 */
export function startFeed(onPulse: (s: Station, p: ReplayPulse) => void, io: FeedIO = browser) {
  let prev: LiveStatus | null = null, off = false, stopPoll = () => {}, replays: Array<() => void> = [];
  let byId = new Map<string, Station>();
  const codes = new Map<string, string>();

  const take = (next: LiveStatus) => {
    if (prev && next.t <= prev.t) return;
    const { stations, moves, rev } = feed.getState(), net = applyStatus(stations, next);
    let diff: SnapshotDiff | null = null;
    if (prev) diff = diffSnapshots(prev, next);
    feed.setState({
      source: "live", asOf: next.t, net, rev: rev + 1,
      moves: diff ? { left: moves.left + diff.left, docked: moves.docked + diff.docked, since: moves.since } : { left: 0, docked: 0, since: next.t },
    });
    if (diff && prev) {
      replays.forEach((f) => f());
      replays = scheduleReplay(diff, Math.min(next.t - prev.t, 45), io.rand).flatMap((p) => { const s = byId.get(p.id); return s ? [io.later(() => onPulse(s, p), p.at * 1000)] : []; });
    }
    prev = next;
  };
  const list = async (): Promise<void> => {
    const info = await io.json<Listed>("/api/gbfs/stations");
    if (off) return;
    // a list that arrives late keeps what the player already changed
    const had = byId, stations = stationsOf(info, codes);
    for (const s of stations) { const h = had.get(s.id); if (h) s.mine = h.mine; }
    byId = new Map(stations.map((s) => [s.id, s]));
    feed.setState((f) => ({ stations, listed: info.t, rev: f.rev + 1 }));
  };
  let listed = false;
  const poll = async () => {
    try {
      if (!listed) { await list(); listed = true; }
      take(await io.json<LiveStatus>("/api/gbfs/status"));
    } catch { /* the next round tries again; the panel shows how old the numbers are */ }
  };
  const loop = () => { stopPoll = io.later(async () => { if (off) return; if (io.visible()) await poll(); if (!off) loop(); }, EVERY); };

  const ready = (async () => {
    feed.setState({ source: "wait", stations: [], asOf: 0, listed: 0, net: null });
    const snap = await io.json<Listed>(SNAPSHOT).catch(() => null);
    snap?.ids.forEach((id, i) => { if (snap.code?.[i]) codes.set(id, snap.code[i]); });
    await poll();
    if (off) return;
    if (!listed && snap) {
      const stations = stationsOf(snap, codes);
      byId = new Map(stations.map((s) => [s.id, s]));
      feed.setState((f) => ({ source: "offline", stations, listed: snap.t, rev: f.rev + 1 }));
    } else if (feed.getState().source === "wait") feed.setState({ source: "offline" });
    loop();
  })();
  return { ready, stop() { off = true; stopPoll(); replays.forEach((f) => f()); } };
}

/** "20 s ago", "4 min ago" */
export function age(asOf: number, now = Date.now() / 1000): string {
  const s = Math.max(0, now - asOf);
  return s < 90 ? `${Math.max(5, Math.round(s / 5) * 5)} s ago` : s < 5400 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
}
const TZ = "America/Montreal";
export const dayOf = (t: number) => new Date(t * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: TZ });
/** what stands there now, the player's own bikes counted */
export function shown(s: Station): { bikes: number; ebikes: number; free: number } | null {
  if (s.bikes < 0) return null;
  const ebikes = Math.max(0, s.ebikes + s.mine[1]), bikes = Math.max(0, s.bikes - s.ebikes + s.mine[0]) + ebikes;
  return { bikes, ebikes, free: Math.max(0, s.docks - s.mine[0] - s.mine[1]) };
}
