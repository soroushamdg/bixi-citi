/**
 * Sound. Everything is synthesised in a worker (ride/audio/synth.ts) after the first frame, so the
 * ride opens without waiting for it. Browsers allow sound only after a gesture: the click that
 * starts the ride, or the next one.
 *
 * Other modules: `const audio = ctx.get<RideAudio>("audio")`, then `audio?.car(…)` each frame
 * (this module updates after traffic) and `audio?.play("squirrel", pos)`.
 */
import type * as THREE from "three";
import type { SynthOut } from "../audio/synth.worker";
import { createEngine, type Engine, type Frame } from "../audio/engine";
import type { CarKind } from "../audio/mix";
import { Bank } from "../audio/nodes";
import { createPlaces } from "../audio/places";
import type { ModuleFactory, RideCtx, RideModule } from "../core/types";

type Vec = Pick<THREE.Vector3, "x" | "y" | "z">;
/** one-shots others may ask for */
export type Call = "squirrel" | "wings" | "bird.gull" | "bird.crow" | "bird.sparrow" | "metro.chime" | "honk.car" | "honk.bus" | "honk.truck" | "beep.ok" | "beep.go";
export interface RideAudio extends RideModule {
  /** a moving vehicle, every frame it exists: the nearest six are heard */
  car(id: number, pos: Vec, vel: Vec, kind: CarKind): void;
  /** play once at a place, or on the bike without one */
  play(name: Call, pos?: Vec, gain?: number): void;
}
/** how the module gets a context and its sounds; tests pass an offline one */
export interface Host {
  context(): BaseAudioContext;
  load(put: (m: SynthOut) => void): () => void;
}
const browser: Host = {
  context: () => new AudioContext({ latencyHint: "interactive" }),
  load(put) {
    const w = new Worker(new URL("../audio/synth.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<SynthOut>) => put(e.data);
    w.onerror = (e) => console.warn("sound worker", e.message);
    return () => w.terminate();
  },
};

const REACH = 60;
export function buildAudio(ctx: RideCtx, host: Host): RideAudio {
  const { bus, player, world, clock, camera } = ctx;
  const places = createPlaces(ctx);
  let ac: BaseAudioContext | null = null, bank: Bank | null = null, eng: Engine | null = null, stopLoad: (() => void) | null = null, dead = false;

  const f: Frame = {
    dt: 0, paused: false, sound: true, volume: 0, hrtf: false, minute: 0, season: "autumn",
    speed: 0, cadence: 0, crank: 0, airborne: false, skid: false, ebike: false, surface: 1, pave: -1,
    x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1, vx: 0, vz: 0,
    place: places.place, near: places.near, tree: places.tree, walls: new Float32Array(4).fill(REACH),
  };
  const hrtf = () => ctx.q.level === "high" || ctx.q.level === "film";

  /* ---------- waking and sleeping ---------- */
  const live = () => (ac && "suspend" in ac && typeof (ac as AudioContext).close === "function" ? (ac as AudioContext) : null);
  const wake = () => {
    if (dead || !ctx.settings().sound) return;
    if (!ac) {
      try { ac = host.context(); } catch (e) { console.warn("no sound", e); return; }
      bank = new Bank(ac);
      eng = createEngine(ac, bank, hrtf());
    }
    const a = live();
    if (a && a.state !== "running" && !document.hidden) void a.resume().catch(() => {});
  };
  const GESTURES = ["pointerup", "touchend", "keydown", "click"] as const;
  const hidden = () => { if (document.hidden) void live()?.suspend(); else if (ac) wake(); };
  for (const g of GESTURES) addEventListener(g, wake, { capture: true, passive: true });
  document.addEventListener("visibilitychange", hidden);
  if (navigator.userActivation?.hasBeenActive) wake();
  let silentFor = 0;

  /* ---------- events ---------- */
  const behind = (x: number, z: number, d: number) => d > 6 && d < 150 && world.raycast(f.x, f.z, (x - f.x) / d, (z - f.z) / d, d) < d - 4; // a source on a façade is not behind it
  const at = (p: Vec, name: string, g: number) => { eng?.shotAt(name, p.x, p.y + 1, p.z, g, 1, 0, behind(p.x, p.z, Math.hypot(p.x - f.x, p.z - f.z)) ? 1 : 0); };
  const vary = () => 0.96 + Math.random() * 0.08;
  const mine = (p: Vec) => Math.hypot(p.x - player.pos.x, p.z - player.pos.z) < 3;
  const off = [
    bus.on("bell", (e) => { if (mine(e.pos)) eng?.shot("bell", 0.5, vary()); else at(e.pos, "bell", 1); }),
    bus.on("hop", (e) => eng?.shot("hop", 0.25 + 0.25 * Math.min(1, e.power), vary())),
    bus.on("land", (e) => eng?.shot("land", Math.min(0.95, 0.25 + e.impact * 0.1), vary())),
    bus.on("crash", (e) => eng?.shot("crash", Math.min(1, 0.35 + e.impact * 0.08), vary())),
    bus.on("skid", (e) => { f.skid = e.on; }),
    bus.on("teleport", () => { f.skid = false; eng?.moved(); lookIn = 0; }),
    bus.on("dock", () => { eng?.shot("dock", 0.7); eng?.shot("beep.ok", 0.16, 1, 0.55); }),
    bus.on("undock", (e) => { f.ebike = e.ebike; eng?.shot("beep.go", 0.16); eng?.shot("release", 0.65, 1, 0.38); }),
    bus.on("honk", (e) => at(e.pos, `honk.${e.kind}`, 0.9)),
  ];

  /* ---------- rays: one per turn, so the cost is flat ---------- */
  let lookIn = 0, rayIn = 0, turn = 0;
  const rays = () => {
    turn++;
    if (turn % 2) { // walls: ahead, right, behind, left
      const k = (turn >> 1) % 4, a = player.heading + (k * Math.PI) / 2, d = world.raycast(f.x, f.z, Math.sin(a), -Math.cos(a), REACH);
      f.walls[k] += (d - f.walls[k]) * 0.6;
    } else if (eng) {
      const s = eng.lasting[(turn >> 1) % eng.lasting.length];
      s.blocked += ((behind(s.x, s.z, Math.hypot(s.x - f.x, s.z - f.z)) ? 1 : 0) - s.blocked) * 0.6;
    }
  };

  return {
    name: "audio",
    onTile: places.onTile, offTile: places.offTile,
    car(id, p, v, kind) { eng?.car(id, p.x, p.y, p.z, v.x, v.z, kind); },
    play(name, p, gain = 0.5) { if (p) at(p, name, gain); else eng?.shot(name, gain); },
    late() {
      const s = ctx.settings();
      if (!eng || !ac || !bank) return;
      if (!stopLoad && clock.frame > 1) {
        const b = bank, e = eng;
        stopLoad = host.load((m) => { if (!dead) { if (m.name === "impulse") b.putNative(m.name, m.data); else b.put(m.name, m.data); e.ready(m.name); } });
      }
      // muted for a while: let the sound card sleep
      silentFor = s.sound && s.volume > 0 ? 0 : silentFor + clock.realDt;
      const a = live();
      if (a) {
        if (silentFor > 1 && a.state === "running") void a.suspend();
        else if (silentFor === 0 && a.state === "suspended" && !document.hidden && navigator.userActivation?.hasBeenActive) void a.resume().catch(() => {});
        if (a.state !== "running") return;
      }
      const m = camera.matrixWorld.elements;
      camera.updateMatrixWorld();
      f.x = m[12]; f.y = m[13]; f.z = m[14]; f.fx = -m[8]; f.fy = -m[9]; f.fz = -m[10];
      f.vx = player.vel.x; f.vz = player.vel.z;
      f.dt = clock.dt; f.paused = clock.dt === 0; f.sound = s.sound; f.volume = s.volume; f.minute = clock.minute; f.season = s.season; f.hrtf = hrtf();
      f.speed = player.speed; f.cadence = Math.abs(player.cadence); f.crank = player.crank; f.airborne = player.airborne; f.surface = player.surface;
      if ((lookIn -= clock.realDt) <= 0) { lookIn = 0.4; places.look(player.pos.x, player.pos.z); }
      if ((rayIn -= clock.realDt) <= 0) { rayIn = 0.04; rays(); f.pave = places.paveAt(player.pos.x, player.pos.z); }
      eng.update(f);
    },
    dispose() {
      dead = true;
      for (const g of GESTURES) removeEventListener(g, wake, { capture: true });
      document.removeEventListener("visibilitychange", hidden);
      for (const o of off) o();
      stopLoad?.();
      eng?.dispose();
      bank?.clear();
      places.clear();
      const a = live();
      if (a && a.state !== "closed") void a.close();
      ac = eng = bank = null;
    },
  };
}
export const createAudio: ModuleFactory = (ctx) => buildAudio(ctx, browser);
