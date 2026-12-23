/**
 * Every BIXI station, standing where it really stands (ride/bixi/place.ts), holding as many bikes as it really does
 * (ride/bixi/feed.ts), and what you do there: dock, look along the row, take another bike.
 *
 * Other modules: ctx.get<Stations>("stations")
 *   list()            marks for maps
 *   blocks(x, z, r)   is this ground taken by a station? Parked cars ask before they stand there; `placed` grows when the answer may change
 *   dockAt(id)        go there and stand at a dock with a bike; expect(id) keeps a dock free for a ride that ends there
 *   approach(id)      the street side of a free dock; leave() takes the bike out, arrive(id) puts it in when close enough
 */
import * as THREE from "three";
import type { StationMark, StationsApi } from "@/components/ride/contracts";
import { runtime } from "@/components/ride/runtime";
import { RIDE_BOUNDS, RIDE_TILE, tileKey } from "@/lib/ride/geo";
import { rideUI, type RideUI } from "@/lib/ride/store";
import type { ReplayPulse } from "@/lib/live/diff";
import { KERB } from "../core/build";
import type { ModuleFactory, RideModule, TileState } from "../core/types";
import { age, feed, shown, startFeed, type Station } from "../bixi/feed";
import { overlayOn } from "../bixi/overlay";
import { drawPanel } from "../bixi/panelart";
import { placeStation, REACH, streetHeading, tilesFor, type Layout, type Spot } from "../bixi/place";
import { DOCK, move, settle, wanted, type Rack } from "../bixi/racks";
import { far, farText, mmss, pace, plural, short } from "../bixi/words";
import { BIXI_BLUE, BIXI_RED, bixiInstanced } from "../models/bixi";
import { lampsOf } from "../player/paint";
import { dockGeometry, kioskGeometry, LAMP, PanelAtlas, panelGeometry, stationMaterial } from "../models/station";
import { input, type PlayerApi } from "./player";

export interface Stations extends RideModule, StationsApi {
  blocks(x: number, z: number, r: number): boolean;
  readonly placed: number;
  dockAt(id: string): Promise<boolean>;
  /** `aim`: the heading in which to leave the dock */
  expect(id: string | null, aim?: number): void;
  approach(id: string): { x: number; z: number } | null;
  leave(): void;
  arrive(id: string): boolean;
  /** the station the player stands at */
  readonly docked: Station | null;
  /** nearest first */
  near(x: number, z: number, n: number): Array<{ s: Station; d: number }>;
  get(id: string): Station | undefined;
}

interface Site {
  s: Station; i: number; layout: Layout | null; rack: Rack; ready: boolean; need: string[]; tiles: string[];
  /** matrices of docks, docked bikes, and kiosk */
  dm: Float32Array; bm: Float32Array; km: Float32Array;
  /** docks where a bike is rolling in (1) or out (−1) */
  moving: Map<number, { t: number; dir: 1 | -1; kind: number }>;
  d: number; slot: number; settleAt: number;
}
const NEAR = 30, SLIDE = 0.9;

export const createStations: ModuleFactory = (ctx): Stations => {
  const { world, player, clock, bus } = ctx, me = () => ctx.get<PlayerApi>("player");
  const root = new THREE.Group(), ui = overlayOn(ctx.canvas), rand = ctx.rng(20261);
  root.name = "stations"; root.matrixAutoUpdate = false;
  ctx.scene.add(root);

  /* ---------- what is drawn ---------- */
  const { material, uniforms } = stationMaterial(ctx.light), bike = bixiInstanced(ctx.light), atlas = new PanelAtlas(ctx.renderer, ctx.light, ctx.q.level === "low" || ctx.q.mobile);
  class Pool {
    n = 0; mesh!: THREE.InstancedMesh;
    constructor(private g: THREE.BufferGeometry, private m: THREE.Material, private name: string, private shadow: boolean, private extra: string | null, private size = 1, private tint = false, cap = 64) { this.make(cap); }
    private make(cap: number) {
      const old = this.mesh, k = (this.mesh = new THREE.InstancedMesh(this.g, this.m, cap));
      k.name = `station:${this.name}`; k.boundingSphere = new THREE.Sphere(); k.castShadow = this.shadow; k.receiveShadow = true; k.matrixAutoUpdate = false; k.count = 0; k.visible = false;
      k.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (this.tint) k.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
      const a = this.extra ? new THREE.InstancedBufferAttribute(new Float32Array(cap * this.size), this.size).setUsage(THREE.DynamicDrawUsage) : null;
      if (old) {
        (k.instanceMatrix.array as Float32Array).set(old.instanceMatrix.array);
        if (k.instanceColor) (k.instanceColor.array as Float32Array).set(old.instanceColor!.array);
        if (a) (a.array as Float32Array).set(this.g.attributes[this.extra!].array);
        root.remove(old); old.dispose();
      }
      if (a) this.g.setAttribute(this.extra!, a);
      root.add(k);
    }
    add(m: Float32Array, at: number): number {
      if (this.n === this.mesh.instanceMatrix.count) this.make(this.n * 2);
      const o = this.mesh.instanceMatrix.array as Float32Array, b = this.n * 16;
      for (let k = 0; k < 16; k++) o[b + k] = m[at + k];
      return this.n++;
    }
    get data() { return this.g.attributes[this.extra!].array as Float32Array; }
    done() {
      const k = this.mesh, o = k.instanceMatrix.array, s = k.boundingSphere!;
      // so that what is behind the eye, or beyond a shadow cascade, costs nothing
      let ax = Infinity, ay = Infinity, az = Infinity, bx = -Infinity, by = -Infinity, bz = -Infinity;
      for (let i = 0, b = 12; i < this.n; i++, b += 16) { ax = Math.min(ax, o[b]); bx = Math.max(bx, o[b]); ay = Math.min(ay, o[b + 1]); by = Math.max(by, o[b + 1]); az = Math.min(az, o[b + 2]); bz = Math.max(bz, o[b + 2]); }
      if (this.n) { s.center.set((ax + bx) / 2, (ay + by) / 2 + 1, (az + bz) / 2); s.radius = Math.hypot(bx - ax, by - ay, bz - az) / 2 + 3; } k.count = this.n; k.visible = this.n > 0; k.instanceMatrix.needsUpdate = true;
      if (k.instanceColor) k.instanceColor.needsUpdate = true;
      if (this.extra) this.g.attributes[this.extra].needsUpdate = true;
    }
    dispose() { this.g.dispose(); this.mesh.dispose(); }
  }
  // the cranks of docked bikes hang still
  const pools = {
    dock: new Pool(dockGeometry(0), material, "dock", true, "aLight"), dockFar: new Pool(dockGeometry(1), material, "dock-far", false, "aLight", 1, false, 256),
    kiosk: new Pool(kioskGeometry(0), material, "kiosk", true, "aLight", 1, false, 8), kioskFar: new Pool(kioskGeometry(1), material, "kiosk-far", false, "aLight", 1, false, 32),
    map: new Pool(panelGeometry(), atlas.material, "map", false, "aRect", 4, false, 32),
    bike: new Pool(bike.near, bike.material, "bike", true, "phase", 1, true), bikeFar: new Pool(bike.far, bike.material, "bike-far", false, "phase", 1, true, 256),
  };
  const all = Object.values(pools);

  /* ---------- where they stand ---------- */
  let sites: Site[] = [], byId = new Map<string, Site>(), marks: StationMark[] = [], placed = 0, dirty = true;
  const wants = new Map<string, Set<Site>>(), holds = new Map<string, Set<Site>>(), todo = new Set<Site>(), bare = new WeakMap<object, Float32Array>();
  const ground = { tile(u: number, w: number) { const t = world.tile(u, w); return t?.built && t.data ? { data: t.data, surf: t.built.surf } : undefined; } };
  const complete = (q: Site) => q.need.every((k) => { if (!(k in world.index.tiles)) return true; const [u, w] = k.split("_"); return !!world.tile(+u, +w)?.built; });

  const M = new THREE.Matrix4(), up = new THREE.Vector3(), fw = new THREE.Vector3(), rt = new THREE.Vector3();
  /** stands on the slope, facing `heading` */
  const stand = (x: number, z: number, y0: number, heading: number, out: Float32Array, at: number) => {
    const e = 0.5, y = world.groundY(x, z);
    up.set(world.groundY(x - e, z) - world.groundY(x + e, z), 2 * e, world.groundY(x, z - e) - world.groundY(x, z + e)).normalize();
    fw.set(Math.sin(heading), 0, -Math.cos(heading)); rt.crossVectors(fw, up).normalize(); fw.crossVectors(up, rt);
    M.makeBasis(rt, up, fw.negate()).setPosition(x, y + y0, z).toArray(out, at);
  };
  const place = (q: Site) => {
    const h = streetHeading(ctx.graph, q.s.x, q.s.z)?.heading ?? 0, n = Math.max(3, q.s.cap || 15), l = (q.layout = placeStation(ground, q.s.x, q.s.z, n, h, (q.i * 0.618) % 1)), y0 = l.onStreet ? 0.012 : KERB;
    q.rack = new Uint8Array(l.docks.length); q.dm = new Float32Array(l.docks.length * 16); q.bm = new Float32Array(l.docks.length * 16);
    const keys = new Set<string>();
    l.docks.forEach((d, k) => {
      stand(d.x, d.z, y0, d.heading, q.dm, k * 16);
      stand(d.x - Math.sin(d.heading) * REACH, d.z + Math.cos(d.heading) * REACH, y0 + 0.004, d.heading, q.bm, k * 16);
      keys.add(tileKey(Math.floor(d.x / RIDE_TILE), Math.floor(-d.z / RIDE_TILE)));
    });
    stand(l.kiosk.x, l.kiosk.z, y0, l.kiosk.heading, q.km, 0);
    q.tiles = [...keys];
    for (const k of keys) { let s = holds.get(k); if (!s) holds.set(k, (s = new Set())); s.add(q); }
    q.ready = true; placed++; dirty = true;
    settle(q.rack, goal(q), rand);
    // on maps too, the mark belongs where the docks are
    const mark = marks[q.i]; if (mark?.id === q.s.id) { mark.x = l.x; mark.z = l.z; }
    q.tiles.forEach(solid);
  };
  /** the station's posts and bikes join the tile's own */
  const solid = (key: string) => {
    const set = holds.get(key), [u, w] = key.split("_").map(Number), b = world.tile(u, w)?.built;
    if (!set || !b) return;
    if (!bare.has(b)) bare.set(b, b.cir);
    const out = Array.from(bare.get(b)!), ox = u * RIDE_TILE, oz = -w * RIDE_TILE;
    for (const q of set) {
      const l = q.layout!;
      l.docks.forEach((d, k) => {
        if (tileKey(Math.floor(d.x / RIDE_TILE), Math.floor(-d.z / RIDE_TILE)) !== key) return;
        out.push(d.x - ox, d.z - oz, 0.1, q.dm[k * 16 + 13] + 0.75);
        if ((q.rack[k] === DOCK.classic || q.rack[k] === DOCK.electric) && !(at?.q === q && at.k === k)) for (const s of [0.55, 1.05, 1.6]) out.push(d.x - Math.sin(d.heading) * s - ox, d.z + Math.cos(d.heading) * s - oz, 0.2, q.dm[k * 16 + 13] + 1);
      });
      if (q.tiles[0] === key) { const c = Math.cos(l.kiosk.heading), s = Math.sin(l.kiosk.heading); for (const x of [-0.42, 0.05, 0.3, 0.55]) out.push(l.kiosk.x + c * x - ox, l.kiosk.z + s * x - oz, 0.16, q.km[13] + 2); }
    }
    b.cir = new Float32Array(out);
  };

  /* ---------- what they hold ---------- */
  const goal = (q: Site) => {
    const s = q.s, n = q.rack.length;
    if (s.bikes >= 0) return wanted(n, s.bikes + s.mine[0] + s.mine[1], s.ebikes + s.mine[1], s.cap - s.bikes - s.docks);
    // not known: some bikes for the look of it; nothing on screen gives them a number
    const some = Math.round(n * (0.35 + 0.3 * ((q.i * 0.377) % 1)));
    return wanted(n, some + s.mine[0] + s.mine[1], Math.round(some * 0.2) + s.mine[1], 0);
  };
  const held = (q: Site) => (at?.q === q ? at.k : -1);
  const slide = (q: Site, k: number, dir: 1 | -1, kind: number) => { if (q.d < 60) q.moving.set(k, { t: 0, dir, kind }); dirty = true; if (q.d < 150) q.tiles.forEach(solid); };
  const onPulse = (s: Station, p: ReplayPulse) => {
    const q = byId.get(s.id);
    if (!q?.ready) return;
    for (let i = 0; i < p.n; i++) {
      const before = q.rack.slice(), k = move(q.rack, goal(q), p.kind === "dock" ? 1 : -1, rand, held(q));
      if (k < 0) break;
      slide(q, k, p.kind === "dock" ? 1 : -1, p.kind === "dock" ? q.rack[k] : before[k]);
    }
  };
  const remark = () => { marks = sites.map(({ s, layout: l }) => ({ id: s.id, name: s.name, x: l?.x ?? s.x, z: l?.z ?? s.z, bikes: shown(s)?.bikes ?? -1, docks: s.cap })); };
  let seen: readonly Station[] | null = null;
  const onFeed = () => {
    const f = feed.getState();
    if (f.stations !== seen) {
      seen = f.stations;
      const old = byId;
      byId = new Map(); wants.clear();
      const m = 40;
      sites = f.stations.filter((s) => s.x > RIDE_BOUNDS.x0 + m && s.x < RIDE_BOUNDS.x1 - m && -s.z > RIDE_BOUNDS.y0 + m && -s.z < RIDE_BOUNDS.y1 - m).map((s, i) => {
        const was = old.get(s.id), same = was && was.s.x === s.x && was.s.z === s.z && was.s.cap === s.cap;
        const q: Site = same ? Object.assign(was, { s, i }) : { s, i, layout: null, rack: new Uint8Array(0), ready: false, need: tilesFor(s.x, s.z), tiles: [], dm: new Float32Array(0), bm: new Float32Array(0), km: new Float32Array(16), moving: new Map(), d: Infinity, slot: -1, settleAt: 0 };
        byId.set(s.id, q);
        for (const k of q.need) { let w = wants.get(k); if (!w) wants.set(k, (w = new Set())); w.add(q); }
        if (!q.ready) todo.add(q);
        return q;
      });
      for (const [id, q] of old) if (byId.get(id) !== q) { todo.delete(q); for (const k of q.tiles) { holds.get(k)?.delete(q); solid(k); } }
    }
    // changes near by are played one at a time; whatever is left over is put right after the interval
    for (const q of sites) if (q.ready) { if (q.d > 150 || !q.settleAt) even(q); if (!(q.settleAt > clock.real && q.settleAt < Infinity)) q.settleAt = clock.real + 50; }
    remark();
  };
  const even = (q: Site) => { const c = settle(q.rack, goal(q), rand, held(q)); if (c.length) { dirty = true; if (q.d < 200) q.tiles.forEach(solid); } };

  /* ---------- the printed maps: the nearest few have their own ---------- */
  const slots: Array<Site | null> = Array.from({ length: atlas.slots }, () => null);
  let nextPaint = 0;
  const print = () => {
    if (atlas.busy || clock.real < nextPaint) return;
    let best: Site | null = null;
    for (const q of sites) if (q.ready && q.slot < 0 && q.d < 130 && (!best || q.d < best.d)) best = q;
    if (!best) return;
    // slot 0 is the plain board everyone else shows
    let s = slots.findIndex((q, i) => i > 0 && !q);
    if (s < 0) { s = 1; for (let i = 2; i < slots.length; i++) if (slots[i]!.d > slots[s]!.d) s = i; if (slots[s]!.d < best.d + 20) return; slots[s]!.slot = -1; }
    slots[s] = best; nextPaint = clock.real + 0.35; dirty = true;
    const st = best.s, q = best;
    atlas.paint(s, (g, w, h) => drawPanel(g, w, h, st, ctx.graph, world.tiles(), feed.getState().stations), () => { if (slots[s] === q) q.slot = s; dirty = true; });
  };

  /* ---------- gather what is near the eye ---------- */
  const T = new Float32Array(16);
  const gather = () => {
    dirty = false;
    const q0 = ctx.q.level, k = q0 === "low" ? 0.6 : q0 === "standard" ? 0.85 : 1, near = NEAR * k, reach = 270 * k;
    for (const p of all) p.n = 0;
    for (const q of sites) {
      if (!q.ready || q.d > reach) continue;
      const l = q.layout!, c = ctx.camera.position;
      l.docks.forEach((d, i) => {
        const dd = Math.hypot(d.x - c.x, d.z - c.z), close = dd < near, p = close ? pools.dock : pools.dockFar, kind = q.rack[i], mv = q.moving.get(i);
        const n = p.add(q.dm, i * 16), mine = at?.q === q && at.k === i;
        p.data[n] = mine ? (at!.busy ? LAMP.red : LAMP.green) : mv ? LAMP.red : kind === DOCK.broken ? LAMP.red : kind ? LAMP.green : LAMP.off;
        const kindShown = mv ? mv.kind : kind;
        if (mine || (kindShown !== DOCK.classic && kindShown !== DOCK.electric) || (mv && mv.dir < 0 && mv.t >= 1) || dd > reach * 0.9) return;
        let m = q.bm, o = i * 16;
        if (mv) {
          const e = mv.dir > 0 ? 1 - mv.t : mv.t, back = e * e * 1.5, s = Math.min(1, (1 - e) * 5) || 0.001;
          for (let j = 0; j < 16; j++) T[j] = m[o + j] * (j < 12 ? s : 1);
          for (let j = 0; j < 3; j++) T[12 + j] += m[o + 8 + j] * back;
          m = T; o = 0;
        }
        const b = close ? pools.bike : pools.bikeFar;
        const bi = b.add(m, o);
        (kindShown === DOCK.electric ? BIXI_BLUE : BIXI_RED).toArray(b.mesh.instanceColor!.array, bi * 3);
        // cranks as people left them
        b.data[bi] = close ? ((q.i * 7 + i * 5) % 11) * 0.571 : 0;
      });
      const kp = q.d < near + 8 ? pools.kiosk : pools.kioskFar;
      kp.data[kp.add(q.km, 0)] = LAMP.green;
      if (q.d < 200) pools.map.data.set(atlas.rect(Math.max(0, q.slot)), pools.map.add(q.km, 0) * 4);
    }
    for (const p of all) p.done();
  };

  /* ---------- you, at a dock ---------- */
  interface At { q: Site; k: number; busy: boolean; ebike: boolean }
  let at: At | null = null, stage: { t: number; next: () => void } | null = null, self = false, target: string | null = null, aim: number | null = null, prompt: RideUI["prompt"] = null, check = 0, steer = 0, left = 0;
  const ride = { m: 0, t: 0, from: "" };
  const say = (p: RideUI["prompt"]) => {
    const now = rideUI.getState().prompt;
    if (!p) { if (prompt && now === prompt) rideUI.setState({ prompt: null }); prompt = null; return; }
    if (now && now !== prompt) return; // somebody else is asking
    if (prompt && now === prompt && p.text === prompt.text && p.sub === prompt.sub) return;
    rideUI.setState({ prompt: (prompt = p) });
  };
  const behind = (d: Spot, m = REACH) => ({ x: d.x - Math.sin(d.heading) * m, z: d.z + Math.cos(d.heading) * m });
  const later = (s: number, next: () => void) => { stage = { t: s, next }; };
  const stateOf = (s: Station) => {
    const n = shown(s), f = feed.getState();
    return n ? `${plural(n.bikes, "bike")}${n.ebikes ? `, ${n.ebikes} electric` : ""} · ${n.free} free ${n.free === 1 ? "dock" : "docks"} · ${age(f.asOf)}` : `${s.cap} docks · live counts are out of reach`;
  };
  /** a bike number that stays with its dock while it stands there */
  const numberAt = (q: Site, k: number) => 1000 + ((q.i * 7919 + k * 4657 + q.rack[k] * 131) % 8999);
  const dress = (a: At) => me()?.setBike({ ebike: a.ebike, number: numberAt(a.q, a.k), battery: 0.45 + 0.5 * (((a.q.i * 13 + a.k * 29) % 17) / 17) });

  /** the nearest free dock within a step, in front rather than beside */
  const reachable = (): { q: Site; k: number } | { q: Site; k: -1 } | null => {
    const { x, z } = player.pos;
    let best: { q: Site; k: number } | null = null, bd = 3.4, full: Site | null = null, fd = 3.4;
    for (const q of sites) {
      if (!q.ready || Math.abs(q.layout!.x - x) > 45 || Math.abs(q.layout!.z - z) > 45) continue;
      q.layout!.docks.forEach((d, k) => {
        const p = behind(d), dist = Math.hypot(p.x - x, p.z - z) + (1 - Math.cos(d.heading - player.heading)) * 0.35;
        if (q.rack[k] === DOCK.free && !q.moving.has(k)) { if (dist < bd) { bd = dist; best = { q, k }; } } else if (dist < fd) { fd = dist; full = q; }
      });
    }
    return best ?? (full && !(full as Site).rack.includes(DOCK.free) ? { q: full, k: -1 } : null);
  };
  const kindOf = (e: boolean) => (e ? DOCK.electric : DOCK.classic);
  const count = (q: Site, ebike: boolean, by: 1 | -1) => { q.s.mine[ebike ? 1 : 0] += by; feed.setState((f) => ({ rev: f.rev + 1 })); dirty = true; q.tiles.forEach(solid); };

  const dock = (q: Site, k: number) => {
    const d = q.layout!.docks[k], p = me();
    if (!p) return;
    const ebike = p.bike.ebike;
    at = { q, k, busy: true, ebike }; q.rack[k] = kindOf(ebike); dirty = true; say(null);
    p.lock(behind(d), d.heading);
    later(0.52, () => {
      if (!at) return;
      at.busy = false;
      count(q, ebike, 1);
      bus.emit("dock", { station: +q.s.id || 0, bikes: shown(q.s)?.bikes ?? 0 });
      const docks = rideUI.getState().docks;
      if (!docks.includes(q.s.id)) rideUI.setState({ docks: [...docks, q.s.id] });
      if (ride.m > 60) {
        const u = ctx.settings().units, f = far(ride.m, u), v = pace(ride.m / Math.max(1, ride.t), u);
        ui.card({
          title: short(q.s.name), sub: ride.from && ride.from !== q.s.name ? `From ${short(ride.from)}` : undefined,
          nums: [{ value: f.value, unit: f.unit, name: "ridden" }, { value: mmss(ride.t), name: "time" }, { value: v.value, unit: v.unit, name: "average" }],
          foot: docks.includes(q.s.id) ? undefined : `${plural(docks.length + 1, "station")} used so far`,
        });
      }
    });
  };
  const step = (dir: 1 | -1) => {
    if (!at || at.busy) return;
    const { q } = at, n = q.rack.length;
    let k = at.k;
    for (let i = 0; i < n; i++) { k = (k + dir + n) % n; if ((q.rack[k] === DOCK.classic || q.rack[k] === DOCK.electric) && !q.moving.has(k)) break; }
    if (k === at.k) return;
    const p = me();
    if (!p) return;
    const d = q.layout!.docks[k];
    at = { q, k, busy: true, ebike: q.rack[k] === DOCK.electric }; dirty = true;
    p.visible = false; p.lock(behind(d), d.heading);
    later(0.5, () => { if (at) { at.busy = false; dress(at); } p.visible = true; dirty = true; });
  };
  /** out of the dock, then round into the street */
  const leave = () => {
    const p = me();
    if (!at || at.busy || !p) return;
    const { q, k, ebike } = at, d = q.layout!.docks[k], street = streetHeading(ctx.graph, d.x, d.z)?.heading ?? d.heading + Math.PI / 2;
    at.busy = true; dirty = true; say(null); ui.card(null);
    p.lock(behind(d, REACH + 1.5), d.heading);
    bus.emit("undock", { station: +q.s.id || 0, ebike });
    later(0.5, () => {
      const along = Math.abs(Math.sin(street - d.heading)) > 0.5 ? street : d.heading + Math.PI / 2;
      let to = { ...behind(d, REACH + 2.9), h: along }, best = Infinity;
      for (const h of [along, along + Math.PI]) for (const back of [2.9, 2.3, 3.6]) {
        const b = behind(d, REACH + back), x = b.x + Math.sin(h) * 0.9, z = b.z - Math.cos(h) * 0.9, hits = world.collide(x, z, 0.6).length + world.collide(x + Math.sin(h) * 1.6, z - Math.cos(h) * 1.6, 0.5).length, c = hits * 3 + (aim === null ? (h === along ? 0 : 1) : 1 - Math.cos(h - aim)) + Math.abs(back - 2.9) * 0.3;
        if (c < best) { best = c; to = { x, z, h }; }
      }
      q.rack[k] = DOCK.free; at = null;
      count(q, ebike, -1);
      p.lock(to, to.h);
      later(0.52, () => { p.unlock(); ride.m = ride.t = 0; ride.from = q.s.name; left = clock.t; });
    });
  };
  const noRoom = (q: Site) => {
    const next = api.near(player.pos.x, player.pos.z, 8).find((o) => o.s !== q.s && (shown(o.s)?.free ?? 0) > 0);
    rideUI.setState({ toast: { text: `${short(q.s.name)} is full.${next ? ` ${short(next.s.name)} has ${plural(shown(next.s)!.free, "free dock")}, ${farText(next.d, ctx.settings().units)} away.` : ""}`, at: performance.now() } });
  };
  const roomFor = (q: Site) => {
    if (q.rack.includes(DOCK.free)) return;
    const i = q.rack.findIndex((v, k) => v === DOCK.classic && k !== held(q));
    if (i >= 0) { q.rack[i] = DOCK.free; count(q, false, -1); }
  };

  const onKey = (e: KeyboardEvent) => {
    if (rideUI.getState().phase !== "ride" || e.repeat || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement)?.matches?.("input,textarea,select")) return;
    if (e.code === "KeyE") {
      if (at) { leave(); return; }
      if (stage || Math.abs(player.speed) > 5) return;
      const r = reachable();
      if (r) { if (r.k >= 0) dock(r.q, r.k); else noRoom(r.q); }
    } else if (at) { if (e.code === "KeyA" || e.code === "ArrowLeft") step(-1); else if (e.code === "KeyD" || e.code === "ArrowRight") step(1); }
  };
  const look = () => {
    if (rideUI.getState().phase !== "ride") return;
    if (at) {
      if (at.busy) { say(null); return; }
      const others = at.q.rack.reduce((n, v) => n + (v === DOCK.classic || v === DOCK.electric ? 1 : 0), 0) - 1, touch = runtime.getState().input === "touch";
      say({ key: "E", text: at.ebike ? "Take this electric BIXI" : "Take this BIXI", sub: others > 0 ? (touch ? "Steer left or right for another bike" : `A or D for another · ${stateOf(at.q.s)}`) : stateOf(at.q.s) });
      return;
    }
    // just left: nobody asks to go straight back
    if (stage || Math.abs(player.speed) > 5 || (left && clock.t - left < 7)) { say(null); return; }
    const r = reachable();
    say(r ? { key: "E", text: r.k >= 0 ? `Dock at ${short(r.q.s.name)}` : `${short(r.q.s.name)} is full`, sub: stateOf(r.q.s) } : null);
  };

  /* ---------- going somewhere ---------- */
  const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
  const dockAt = async (id: string): Promise<boolean> => {
    const q = byId.get(id), p = me();
    if (!q || !p) return false;
    if (at?.q === q && !at.busy) return true;
    stage = null; quit();
    self = true;
    if (!q.ready || q.d > 80) { player.teleport(q.s.x, q.s.z, 0); p.lock({ x: q.s.x, z: q.s.z }, 0); await world.ready(q.s.x, q.s.z); }
    for (let i = 0; i < 100 && !q.ready; i++) { if (complete(q)) place(q); else await sleep(60); }
    self = false;
    if (!q.ready || gone) return false;
    // a bike that stands there, near the kiosk end where the row can be seen
    let k = q.rack.findIndex((v) => v === DOCK.classic); if (k < 0) k = q.rack.findIndex((v) => v === DOCK.electric);
    if (k < 0) { k = Math.max(0, q.rack.indexOf(DOCK.free)); q.rack[k] = DOCK.classic; count(q, false, 1); }
    const d = q.layout!.docks[k], b = behind(d);
    self = true; player.teleport(b.x, b.z, d.heading); self = false;
    p.lock(b, d.heading);
    at = { q, k, busy: false, ebike: q.rack[k] === DOCK.electric };
    dress(at); p.visible = true; dirty = true; ride.m = ride.t = 0; ride.from = "";
    return true;
  };
  /** the player was moved away from a dock: that bike went along */
  const quit = () => { const p = me(); if (p) p.visible = true; if (at) { const a = at; at = null; if (!a.busy || stage === null) { a.q.rack[a.k] = DOCK.free; count(a.q, a.ebike, -1); } } stage = null; say(null); ui.card(null); dirty = true; };

  let gone = false, stop = () => {}, lx = NaN, lz = NaN, asked = false;
  const offs: Array<() => void> = [];
  const api: Stations = {
    name: "stations",
    list: () => marks,
    get placed() { return placed; },
    get docked() { return at && !at.busy ? at.q.s : null; },
    get: (id) => byId.get(id)?.s,
    near(x, z, n) { return sites.map(({ s, layout: l }) => ({ s, d: Math.hypot((l?.x ?? s.x) - x, (l?.z ?? s.z) - z) })).sort((a, b) => a.d - b.d).slice(0, n); },
    expect(id, to) { target = id; aim = to ?? null; },
    approach(id) {
      const q = byId.get(id);
      if (!q?.ready) return null;
      const k = q.rack.findIndex((v, i) => v === DOCK.free && !q.moving.has(i));
      return k < 0 ? null : behind(q.layout!.docks[k], REACH + 1.6);
    },
    leave,
    arrive(id) {
      const q = byId.get(id);
      if (!q?.ready || at || stage) return false;
      let b = -1, bd = 9;
      q.layout!.docks.forEach((d, k) => { const p = behind(d), e = Math.hypot(p.x - player.pos.x, p.z - player.pos.z); if (q.rack[k] === DOCK.free && !q.moving.has(k) && e < bd) { bd = e; b = k; } });
      if (b >= 0) dock(q, b);
      return b >= 0;
    },
    dockAt,
    blocks(x, z, r) {
      for (const q of sites) {
        const l = q.layout;
        if (!l || Math.abs(l.x - x) > 60 || Math.abs(l.z - z) > 60) continue;
        if (Math.hypot(l.kiosk.x - x, l.kiosk.z - z) < r + 0.8) return true;
        for (const d of l.docks) {
          const s = Math.sin(d.heading), c = -Math.cos(d.heading), t = Math.max(0, Math.min(2, (d.x - x) * s + (d.z - z) * c));
          if (Math.hypot(d.x - s * t - x, d.z - c * t - z) < r + 0.37) return true;
        }
      }
      return false;
    },
    async init(progress) {
      atlas.paint(0, (g, w, h) => drawPanel(g, w, h, null, ctx.graph, [], [])); atlas.work(1e9);
      const f = startFeed(onPulse);
      stop = f.stop;
      let was = -1;
      offs.push(feed.subscribe((s) => { if (s.asOf !== was || s.stations !== seen) { was = s.asOf; onFeed(); } else remark(); }));
      addEventListener("keydown", onKey);
      offs.push(() => removeEventListener("keydown", onKey), bus.on("teleport", () => { if (!self) quit(); }));
      // a slow feed must not hold up the ride
      await Promise.race([f.ready, sleep(6000)]);
      progress(1);
    },
    onTile(t: TileState) {
      wants.get(t.key)?.forEach((q) => { if (!q.ready) todo.add(q); });
      if (holds.has(t.key)) solid(t.key);
    },
    update() {
      const dt = clock.dt, { x, z } = player.pos;
      for (const q of todo) { todo.delete(q); if (!q.ready && complete(q)) { place(q); break; } }
      if (!at && !stage) { const v = Math.abs(player.speed); ride.m += v * dt; if (ride.m > 0) ride.t += dt; }
      if (stage && (stage.t -= dt) <= 0) { const { next } = stage; stage = null; next(); }
      // /ride?station=ID starts at its dock
      if (!asked && runtime.getState().ride) { asked = true; const q = new URLSearchParams(location.search), id = q.get("station"); if (id && !q.get("trip")) void dockAt(id); }
      atlas.work(1.5);
      if ((check -= clock.realDt) <= 0) {
        check = 0.15;
        for (const q of sites) { q.d = q.ready ? Math.max(0, Math.hypot(q.layout!.x - x, q.layout!.z - z) - q.rack.length * 0.18) : Math.hypot(q.s.x - x, q.s.z - z); if (q.settleAt > 0 && clock.real > q.settleAt && q.ready) { q.settleAt = Infinity; even(q); } }
        if (target) { const q = byId.get(target); if (q?.ready && q.d < 60) roomFor(q); }
        look();
        print();
      }
      if (at) { const s = Math.abs(input.steer) > 0.5 ? Math.sign(input.steer) : 0; if (s && s !== steer) step(s as 1 | -1); steer = s; }
    },
    late() {
      const c = ctx.camera.position, night = ctx.light.night.value;
      for (const q of sites) if (q.moving.size) { dirty = true; for (const [k, m] of q.moving) { m.t += clock.dt / SLIDE; if (m.t >= 1) q.moving.delete(k); } }
      if (dirty || !(Math.hypot(c.x - lx, c.z - lz) < 4)) { lx = c.x; lz = c.z; gather(); }
      uniforms.uDock.value = 2.6 - 1.7 * night;
      atlas.glow.value = 0.2 * night;
      lampsOf(bike.material).uLamp.value.set(0, 0.05);
      if (night > 0.2) for (const q of sites) {
        if (!q.ready || q.d > 55) continue;
        const l = q.layout!, h = l.kiosk.heading;
        ctx.light.flash(l.kiosk.x + Math.sin(h) * 0.7, q.km[13] + 1.7, l.kiosk.z - Math.cos(h) * 0.7, 0.2 * night, 0.23 * night, 0.24 * night, 5);
        for (let k = 2; k < l.docks.length; k += 6) if (q.rack[k] === DOCK.classic || q.rack[k] === DOCK.electric) ctx.light.flash(l.docks[k].x, q.dm[k * 16 + 13] + 0.95, l.docks[k].z, 0.004, 0.07 * night, 0.018, 2.6);
      }
    },
    retune() { dirty = true; },
    dispose() {
      gone = true; stop(); offs.forEach((f) => f()); say(null); ui.dispose();
      ctx.scene.remove(root); all.forEach((p) => p.dispose()); material.dispose(); bike.material.dispose(); atlas.dispose();
    },
  };
  return api;
};
