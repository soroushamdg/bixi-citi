/**
 * What a frame costs: milliseconds of every module, draw calls and triangles by mesh and pass, tile timings, heap.
 * Nothing is measured until watch() is called. In a browser: /ride?perf=1 rides a minute by itself and prints tables;
 * without a GPU: node scripts/ride/perf.mjs.
 */
import type * as THREE from "three";
import type { RideCtx, RideModule } from "./types";
import type { WorldCore } from "./world";
import type { PlayerApi } from "../modules/player";

export interface Watched { ctx: RideCtx; modules: RideModule[]; step(dt: number): void }
export interface Spread { median: number; p95: number; max: number }
export interface DrawRow { mesh: string; pass: string; calls: number; tris: number }
export interface PerfReport {
  cpu: Record<string, Spread>;
  /** the last drawn frame, and the median and worst over the ride */
  draws: DrawRow[]; calls: Spread; tris: Spread;
  build: Record<string, Spread & { n: number }>;
  /** how far away (m) the nearest unfinished tile was, at worst; Infinity = nothing was ever late */
  gap: number;
  heapMB: { start: number; end: number; peak: number };
  frame: Spread; gpuMs: number; scale: number; frames: number;
}

export function spread(v: number[]): Spread {
  if (!v.length) return { median: 0, p95: 0, max: 0 };
  const s = v.slice().sort((a, b) => a - b), r = (x: number) => Math.round(x * 100) / 100;
  return { median: r(s[s.length >> 1]), p95: r(s[Math.min(s.length - 1, Math.floor(s.length * 0.95))]), max: r(s[s.length - 1]) };
}

type Timed = Record<string, ((...a: never[]) => unknown) | undefined>;

export function watch(ride: Watched) {
  const { ctx } = ride, r = ctx.renderer, cpu = new Map<string, number[]>(), undo: Array<() => void> = [];
  const now = () => performance.now();
  /** what each part spent this frame; written down once a frame */
  const spent = new Map<string, number>();
  const time = (o: object, k: string, name: string) => {
    const t = o as Timed, f = t[k];
    if (typeof f !== "function") return;
    const own = Object.getOwnPropertyDescriptor(o, k);
    t[k] = function (this: unknown, ...a: never[]) { const t0 = now(); try { return f.apply(this ?? o, a); } finally { spent.set(name, (spent.get(name) ?? 0) + now() - t0); } };
    undo.push(() => { if (own) Object.defineProperty(o, k, own); else delete t[k]; });
  };
  for (const m of ride.modules) { time(m, "update", m.name); time(m, "late", m.name); time(m, "onTile", `${m.name} onTile`); }
  time(ctx.world, "update", "world");
  time(ctx.light, "update", "light");
  time(ctx.light, "render", "render");

  /* draws */
  const rows = new Map<string, DrawRow>(), draw = r.renderBufferDirect, target = new Map<unknown, string>();
  const passOf = (scene: unknown): string => {
    if (scene === ctx.scene) return "view";
    if (scene) return "post";
    // three hands no scene to the shadow pass: the target tells which map
    const t = r.getRenderTarget();
    let n = target.get(t);
    if (!n) { ctx.scene.traverse((o) => { const l = o as THREE.DirectionalLight; if (l.isDirectionalLight && l.shadow.map === t) n = `shadow ${l.name.replace("sun", "")}`; }); target.set(t, (n ??= "shadow ?")); }
    return n;
  };
  // a tile issues its second draw from the hook after the first, so a draw ends where the next one begins
  let cur: DrawRow | null = null, c0 = 0, n0 = 0;
  const close = () => { const i = r.info.render; if (cur) { cur.calls += i.calls - c0; cur.tris += i.triangles - n0; } cur = null; c0 = i.calls; n0 = i.triangles; };
  r.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    close();
    const pass = passOf(scene), mesh = (object.name || object.parent?.name || material.name || object.type).split("@")[0], k = `${pass}|${mesh}`;
    cur = rows.get(k) ?? null;
    if (!cur) rows.set(k, (cur = { mesh, pass, calls: 0, tris: 0 }));
    draw.call(r, camera, scene, geometry, material, object, group);
  };
  const reset = r.info.reset;
  r.info.reset = () => { close(); reset.call(r.info); c0 = n0 = 0; };
  undo.push(() => { r.renderBufferDirect = draw; r.info.reset = reset; });

  const calls: number[] = [], tris: number[] = [], frame: number[] = [], heap = () => ((performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0) / 1048576;
  const h0 = heap();
  let peak = h0, last: DrawRow[] = [], gap = Infinity, frames = 0;
  const world = ctx.world as WorldCore;

  const self = {
    /** close a frame: `drawn` when it reached the renderer */
    mark(ms: number, drawn = true) {
      frames++; close();
      frame.push(ms);
      for (const [k, v] of spent) { let l = cpu.get(k); if (!l) cpu.set(k, (l = [])); l.push(v); }
      spent.clear();
      peak = Math.max(peak, heap());
      for (const t of world.tiles()) {
        const e = t as typeof t & { want?: number; dist?: number };
        if (e.want !== undefined && e.want !== t.lod && e.dist !== undefined) gap = Math.min(gap, e.dist);
      }
      if (drawn) { last = [...rows.values()].map((x) => ({ ...x })); calls.push(last.reduce((s, x) => s + x.calls, 0)); tris.push(last.reduce((s, x) => s + x.tris, 0)); }
      for (const e of rows.values()) { e.calls = 0; e.tris = 0; }
    },
    report(): PerfReport {
      const l = ctx.light as unknown as { gpuMs?: number; scale: number }, log = world.timing ?? {};
      return {
        cpu: Object.fromEntries([...cpu].map(([k, v]) => [k, spread(v)])),
        draws: last.filter((x) => x.calls).sort((a, b) => b.tris - a.tris), calls: spread(calls), tris: spread(tris),
        build: Object.fromEntries(Object.entries(log).map(([k, v]) => [k, { ...spread(v), n: v.length }])),
        gap, heapMB: { start: Math.round(h0), end: Math.round(heap()), peak: Math.round(peak) }, frame: spread(frame), gpuMs: l.gpuMs ?? 0, scale: l.scale, frames,
      };
    },
    stop() { undo.splice(0).reverse().forEach((f) => f()); },
  };
  return self;
}
export type Watch = ReturnType<typeof watch>;

/** a line through the streets long enough for `metres`, from where the bike stands; straight ahead when no route is known */
export function longRoute(ctx: RideCtx, metres: number): Float32Array {
  const p = ctx.player.pos, h = ctx.player.heading, ahead = (a: number, d: number) => [p.x + Math.sin(h + a) * d, p.z - Math.cos(h + a) * d] as const;
  let best: Float32Array | null = null, bl = metres * 0.6;
  // straight on first, then ever wider to both sides
  for (const a of [0, 0.35, -0.35, 0.8, -0.8, 1.5, -1.5, 3.1]) {
    const l = ctx.graph.route(p.x, p.z, ...ahead(a, metres), "bike");
    if (!l || l.length < 4) continue;
    let d = 0;
    for (let i = 2; i < l.length; i += 2) d += Math.hypot(l[i] - l[i - 2], l[i + 1] - l[i - 1]);
    if (d >= metres * 0.95) return l;
    if (d > bl) { bl = d; best = l; }
  }
  return best ?? new Float32Array([p.x, p.z, ...ahead(0, metres)]);
}

const SPEED = 30 / 3.6;
/** put the bike on its way for `seconds` at 30 km/h */
export function rideOff(ctx: RideCtx, seconds: number) {
  const pilot = ctx.get<PlayerApi>("player")?.autopilot;
  return pilot?.(longRoute(ctx, seconds * SPEED + 30), SPEED, { interrupt: false }) ?? null;
}
/**
 * Ride `seconds` in fixed steps at the pace of real time, so tiles have as long to arrive as they would in play.
 * Only every `drawEvery`-th frame is drawn: in software a picture takes seconds.
 */
export async function measure(ride: Watched, seconds = 60, drawEvery = 300, dt = 1 / 30): Promise<PerfReport> {
  rideOff(ride.ctx, seconds);
  const w = watch(ride), l = ride.ctx.light as unknown as { render(): void }, draw = l.render, n = Math.round(seconds / dt);
  try {
    for (let i = 0; i < n; i++) {
      const drawn = i === n - 1 || i % drawEvery === 0, t0 = performance.now();
      l.render = drawn ? draw : () => {};
      ride.step(dt);
      const ms = performance.now() - t0;
      // a frame drawn in software says nothing about time
      w.mark(drawn ? 0 : ms, drawn);
      await new Promise((ok) => setTimeout(ok, Math.max(0, dt * 1000 - ms)));
    }
    return w.report();
  } finally { l.render = draw; w.stop(); }
}

/** the same report for people */
export function print(p: PerfReport) {
  console.log(`%cframe ${p.frame.median} ms median, ${p.frame.p95} p95, ${p.frame.max} worst · GPU ${p.gpuMs.toFixed(1)} ms · resolution ${Math.round(p.scale * 100)} % · ${p.calls.median} draws (${p.calls.max}) · ${(p.tris.median / 1e6).toFixed(2)} M triangles (${(p.tris.max / 1e6).toFixed(2)}) · heap ${p.heapMB.start} → ${p.heapMB.end} MB (${p.heapMB.peak})`, "font-weight:bold");
  console.table(p.cpu); console.table(p.build); console.table(p.draws);
}
