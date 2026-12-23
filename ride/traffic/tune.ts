/**
 * Measures the streets around the rider: where the kerbs really are, which rows are parked, where a bike lane is painted,
 * who has an ARRÊT and where buses stop. Until a street has been measured its lanes are guessed from the city's records.
 */
import { MARK, PROP, SURF } from "@/lib/ride/format";
import { RIDE_TILE } from "@/lib/ride/geo";
import type { TileState, World } from "../core/types";
import type { Link, Net } from "./net";
import type { Sim } from "./sim";

export interface BusStop { x: number; z: number; heading: number; link: Link; s: number; shelter: boolean }
export const tileKey = (u: number, w: number) => (u + 512) * 1024 + w + 512;

export class Tuner {
  /** links by the tiles they touch */
  readonly byTile = new Map<number, Link[]>();
  readonly stops = new Map<number, BusStop[]>();
  private at = new Map<Link, number[]>(); private s = new Map<Link, number[]>(); private todo: Link[] = [];
  constructor(readonly net: Net, readonly sim: Sim, readonly world: Pick<World, "surfaceAt" | "tile">) {
    for (const l of net.links) {
      const keys: number[] = [];
      for (let i = 0; i < l.at.length; i++) {
        const steps = i ? Math.max(1, Math.ceil((l.at[i] - l.at[i - 1]) / 50)) : 1;
        for (let k = 1; k <= steps; k++) {
          const t = i ? k / steps : 1, j = i ? i - 1 : 0, x = l.p[j * 2] + (l.p[i * 2] - l.p[j * 2]) * t, z = l.p[j * 2 + 1] + (l.p[i * 2 + 1] - l.p[j * 2 + 1]) * t;
          const key = tileKey(Math.floor(x / RIDE_TILE), Math.floor(-z / RIDE_TILE));
          if (!keys.includes(key)) keys.push(key);
        }
      }
      this.at.set(l, keys);
      for (const k of keys) { const a = this.byTile.get(k); if (a) a.push(l); else this.byTile.set(k, [l]); }
    }
  }

  /** distances of the bus stops along a link, in order */
  readonly stopsOf = (l: Link): readonly number[] | undefined => this.s.get(l);

  arrived(t: TileState) {
    const key = tileKey(t.u, t.w), links = this.byTile.get(key) ?? [];
    for (const l of links) if (!l.tuned && !this.todo.includes(l)) this.todo.push(l);
    if (this.stops.has(key)) return;
    const found: BusStop[] = [], X = t.u * RIDE_TILE, Z = -t.w * RIDE_TILE;
    for (const p of t.data.prop) {
      if (p[0] !== PROP.busStop && p[0] !== PROP.busShelter) continue;
      const x = X + p[1] / 100, z = Z - p[2] / 100, shelter = p[0] === PROP.busShelter;
      const same = found.find((f) => Math.hypot(f.x - x, f.z - z) < 14);
      if (same) { same.shelter ||= shelter; continue; }
      let best: BusStop | null = null, bd = 13;
      for (const l of links) {
        if (l.cls > 3 || l.length < 40) continue;
        const q = this.net.project(l, x, z);
        if (q.off < 1.5 || q.off > bd || q.s < 1 || q.s > l.length - 1) continue;
        // the front door opens at the post, and the bus stands clear of the crossing
        const s = Math.min(q.s, l.s1 - 1);
        if (s < 16) continue;
        bd = q.off; best = { x, z, heading: 0, link: l, s, shelter };
      }
      if (!best) continue;
      const o = [0, 0, 0, 0]; this.net.place(best.link, best.s, 0, o); best.heading = Math.atan2(o[2], -o[3]);
      found.push(best);
      const a = this.s.get(best.link) ?? []; if (!a.some((s) => Math.abs(s - best!.s) < 30)) { a.push(best.s); a.sort((m, n) => m - n); } this.s.set(best.link, a);
    }
    this.stops.set(key, found);
  }

  /** measure a street or two, the nearest to (x, z) first; call every frame */
  work(max = 2, x = 0, z = 0) {
    for (; max > 0 && this.todo.length; max--) {
      let best = -1, bd = Infinity;
      for (let i = this.todo.length - 1; i >= 0; i--) {
        const l = this.todo[i], keys = this.at.get(l)!; let have = 0;
        for (const k of keys) if (this.world.tile((k >> 10) - 512, (k & 1023) - 512)?.data) have++;
        // out of sight again, or measured along with its twin; the last one, already looked at, takes its place
        if (l.tuned || !have) { const last = this.todo.pop()!; if (i < this.todo.length) { this.todo[i] = last; if (best === this.todo.length) best = i; } continue; }
        if (have < keys.length * 0.6) continue;
        const m = (l.p.length >> 2) * 2, d = Math.min((l.p[0] - x) ** 2 + (l.p[1] - z) ** 2, (l.p[m] - x) ** 2 + (l.p[m + 1] - z) ** 2, (l.to.x - x) ** 2 + (l.to.z - z) ** 2);
        if (d < bd) { bd = d; best = i; }
      }
      if (best < 0) return;
      const l = this.todo[best], last = this.todo.pop()!;
      if (best < this.todo.length) this.todo[best] = last;
      this.measure(l, this.at.get(l)!);
    }
  }

  private measure(l: Link, keys: number[]) {
    const o = [0, 0, 0, 0], R: number[] = [], L: number[] = [], net = this.net;
    for (let k = 0; k < 7; k++) {
      net.place(l, l.s0 + ((l.s1 - l.s0) * (k + 0.5)) / 7, 0, o);
      if (!this.world.tile(Math.floor(o[0] / RIDE_TILE), Math.floor(-o[1] / RIDE_TILE)) || this.world.surfaceAt(o[0], o[1]).s !== SURF.road) continue;
      for (const [out, sg] of [[R, 1], [L, -1]] as const) { let d = 0.5; while (d < 12 && this.world.surfaceAt(o[0] - o[3] * d * sg, o[1] + o[2] * d * sg).s === SURF.road) d += 0.25; out.push(d); }
    }
    const mid = (a: number[]) => a.sort((m, n) => m - n)[a.length >> 1];
    const kr = R.length > 2 ? Math.min(mid(R), l.width / 2 + 2.5) : l.kerbR, kl = L.length > 2 ? Math.min(mid(L), l.width / 2 + 2.5) : l.kerbL;
    const pr: number[] = [], pl: number[] = []; let br = Infinity, bl = Infinity, sign = false, signs = false;
    for (const key of keys) {
      const u = (key >> 10) - 512, w = (key & 1023) - 512, t = this.world.tile(u, w);
      if (!t?.data) continue; // still on its way
      const X = u * RIDE_TILE, Z = -w * RIDE_TILE;
      for (const p of t.data.park) {
        const x = X + p[0] / 100, z = Z - p[1] / 100, q = net.project(l, x, z);
        if (Math.abs(q.off) > Math.max(kr, kl) + 0.8 || q.s < l.s0 || q.s > l.s1) continue;
        net.place(l, q.s, 0, o);
        const h = (p[2] * Math.PI) / 180, along = Math.abs(Math.sin(h) * o[2] - Math.cos(h) * o[3]);
        // a car's near side: parked along the kerb or nose in
        (q.off > 0 ? pr : pl).push(Math.abs(q.off) - (along > 0.7 ? 1.0 : 2.4));
      }
      for (const m of t.data.mark) {
        if (m.k !== MARK.bikeEdge) continue;
        for (let i = 2; i < m.p.length; i += 2) {
          const q = net.project(l, X + (m.p[i] + m.p[i - 2]) / 200, Z - (m.p[i + 1] + m.p[i - 1]) / 200);
          if (q.s < l.s0 || q.s > l.s1 || Math.abs(q.off) < 1.4) continue;
          if (q.off > 0 && q.off < kr) br = Math.min(br, q.off); else if (q.off < 0 && -q.off < kl) bl = Math.min(bl, -q.off);
        }
      }
      for (const p of t.data.prop) {
        if (p[0] !== PROP.stopSign) continue;
        const x = X + p[1] / 100, z = Z - p[2] / 100;
        if (Math.hypot(x - l.to.x, z - l.to.z) > 24) continue;
        signs = true;
        // the sign faces those it stops
        if (Math.cos((p[3] * Math.PI) / 180 - l.heading1) < -0.6) sign = true;
      }
    }
    const inner = (a: number[]) => (a.length < 2 ? Infinity : a.sort((m, n) => m - n)[Math.floor(a.length * 0.15)]);
    const set = (q: Link, r: number, k: number, p: number, p2: number, b: number, b2: number) => {
      const before = q.off.slice();
      q.kerbR = r; q.kerbL = k; q.parkR = p; q.parkL = p2; q.bikeR = b; q.bikeL = b2; q.tuned = true;
      net.lanes(q); net.forget(q); this.sim.relane(q, before);
    };
    const PR = inner(pr), PL = inner(pl);
    set(l, kr, kl, PR, PL, br, bl);
    if (l.twin) set(l.twin, kl, kr, PL, PR, bl, br);
    if (signs && !l.to.signal) l.stop = sign;
  }
}
