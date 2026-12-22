/** The ride: wires the modules together and runs the frame. */
import * as THREE from "three";
import { project } from "@/lib/geo";
import type { RideIndex, StreetGraphFile } from "@/lib/ride/format";
import { decodeRideTerrain } from "@/lib/ride/terrain";
import { rideUI, type RideUI } from "@/lib/ride/store";
import { mulberry } from "./build";
import { createGraph } from "./graph";
import { qualityFor } from "./quality";
import { createWorld } from "./world";
import type { Bus, Clock, PlayerState, RideCtx, RideEvents, RideModule } from "./types";
import { createLight, type LightCore } from "../modules/light";
import { createWorldMaterial } from "../modules/materials";
import { MODULES } from "../modules";

export async function fetchGz(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const buf = await r.arrayBuffer(), b = new Uint8Array(buf);
  return b[0] === 0x1f && b[1] === 0x8b ? new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : buf;
}

function createBus(): Bus {
  const m = new Map<string, Set<(e: never) => void>>();
  return {
    on(k, f) { let s = m.get(k); if (!s) m.set(k, (s = new Set())); s.add(f as never); return () => s.delete(f as never); },
    emit(k, e) { m.get(k)?.forEach((f) => { try { (f as (x: unknown) => void)(e); } catch (err) { console.error(`event ${k}`, err); } }); },
  };
}

/** where the ride begins: rue Rachel at Saint-Denis, on the Plateau */
export const START = { lat: 45.52268, lon: -73.57648, heading: 58 };
export interface StartAt { lat: number; lon: number; heading?: number }
export interface GameOptions { at?: StartAt; /** module names to leave out (dev) */ skip?: string[]; /** no loop: frames come from step() (dev, capture) */ manual?: boolean }

const MODE: Record<RideUI["phase"], { run: boolean }> = {
  loading: { run: false }, ride: { run: true }, paused: { run: false }, map: { run: true }, photo: { run: false }, data: { run: true },
};

export async function createRide(canvas: HTMLCanvasElement, opts: GameOptions = {}) {
  const say = (progress: number, loadText?: string) => rideUI.setState(loadText ? { progress, loadText } : { progress });
  say(0.02, "Opening the city");

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", stencil: false });
  const gl = renderer.getContext(), ext = gl.getExtension("WEBGL_debug_renderer_info");
  const gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  const st = () => rideUI.getState();
  const q = qualityFor(st().settings.picture, gpu);
  renderer.info.autoReset = false;

  const [index, terrain, graphFile] = await Promise.all([
    fetch("/ride/index.json").then((r) => r.json() as Promise<RideIndex>),
    fetchGz("/ride/terrain.bin.gz").then(decodeRideTerrain),
    fetchGz("/ride/graph.json.gz").then((b) => JSON.parse(new TextDecoder().decode(b)) as StreetGraphFile),
  ]);
  say(0.12, "Laying out the streets");

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(68, 1, 0.08, 14000);
  camera.rotation.order = "YXZ";
  const clock: Clock = { t: 0, dt: 0, real: 0, realDt: 0, minute: st().settings.minute, frame: 0 };
  const bus = createBus();
  const world = createWorld(scene, index, terrain, q, st().settings.season);
  const player: PlayerState = {
    pos: new THREE.Vector3(), vel: new THREE.Vector3(), heading: 0, speed: 0, lean: 0, steer: 0, pitch: 0, wheelie: 0,
    crank: 0, cadence: 0, airborne: false, surface: 1, riding: false,
    teleport(x, z, heading) {
      this.pos.set(x, world.surfaceAt(x, z).y, z); this.vel.set(0, 0, 0); this.heading = heading; this.speed = this.lean = this.steer = this.pitch = this.wheelie = 0;
      bus.emit("teleport", { x, z });
    },
  };
  const mods: RideModule[] = [];
  const ctx = {
    scene, camera, renderer, canvas, q, clock, bus, world, player,
    graph: createGraph(graphFile),
    light: null as unknown as LightCore,
    worldMaterial: null as unknown as THREE.Material,
    settings: () => st().settings,
    season: () => st().settings.season,
    get: <T,>(name: string) => mods.find((m) => m.name === name) as T | undefined,
    rng: mulberry,
  } satisfies RideCtx;

  const light = createLight(ctx);
  ctx.light = light;
  const mat = await createWorldMaterial(ctx, (p) => say(0.12 + p * 0.2));
  ctx.worldMaterial = mat;
  for (const [name, make] of MODULES) {
    if (opts.skip?.includes(name)) continue;
    try { mods.push(make(ctx)); } catch (e) { console.error(`module ${name}`, e); }
  }
  world.use(mods, mat);

  /* size */
  let W = 1, H = 1;
  const resize = () => {
    W = Math.max(2, canvas.clientWidth); H = Math.max(2, canvas.clientHeight);
    renderer.setPixelRatio(q.dpr);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    light.resize(W, H);
    rideUI.setState({ size: `${Math.round(W * q.dpr)}×${Math.round(H * q.dpr)}` });
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  /* place the rider, load everything around */
  const at = opts.at ?? START, [sx, sy] = project(at.lat, at.lon);
  player.teleport(sx, -sy, ((at.heading ?? 0) * Math.PI) / 180);
  world.focus.copy(player.pos);
  const parts = new Float32Array(mods.length + 1);
  const bump = () => say(0.32 + 0.66 * (parts.reduce((a, b) => a + b, 0) / parts.length));
  let raf = 0, stopped = false, last = performance.now();
  const pump = setInterval(() => world.update(clock.frame), 30);
  await Promise.all([
    light.init((p) => { parts[mods.length] = Math.max(parts[mods.length], p * 0.5); bump(); }),
    ...mods.map(async (m, i) => {
      try { await m.init?.((p) => { parts[i] = p; bump(); }); } catch (e) { console.error(`module ${m.name} init`, e); }
      parts[i] = 1; bump();
    }),
    world.ready(player.pos.x, player.pos.z).then(() => { parts[mods.length] = 1; bump(); }),
  ]);
  clearInterval(pump);
  player.teleport(player.pos.x, player.pos.z, player.heading);

  /* clock */
  const montreal = () => {
    const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Montreal", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
    const v = (t: string) => +(p.find((x) => x.type === t)?.value ?? 0);
    return v("hour") * 60 + v("minute") + v("second") / 60;
  };
  let fpsT = 0, fpsN = 0, prevSettings = st().settings;

  const step = (realDt: number) => {
    const s = st(), run = MODE[s.phase].run;
    clock.realDt = realDt; clock.real += realDt;
    clock.dt = run ? Math.min(0.05, realDt) : 0;
    clock.t += clock.dt;
    clock.frame++;
    const set = s.settings;
    if (set !== prevSettings) {
      if (set.picture !== prevSettings.picture) { Object.assign(q, qualityFor(set.picture, gpu)); resize(); }
      if (set.picture !== prevSettings.picture || set.season !== prevSettings.season) { world.retune(q, set.season); light.retune(); mods.forEach((m) => m.retune?.()); }
      if (set.minute !== prevSettings.minute) clock.minute = set.minute;
      prevSettings = set;
    }
    if (set.time === "live") clock.minute = montreal();
    else if (set.time === "flow") clock.minute = (clock.minute + clock.dt * 0.5) % 1440;
    else clock.minute = set.minute;

    for (const m of mods) try { m.update?.(); } catch (e) { oops(m.name, e); }
    if (s.phase !== "map") world.focus.copy(camera.position);
    world.update(clock.frame);
    for (const m of mods) try { m.late?.(); } catch (e) { oops(m.name, e); }
    camera.updateMatrixWorld();
    light.update();
    renderer.info.reset();
    light.render();
    fpsT += realDt; fpsN++;
    if (fpsT > 0.5) { rideUI.setState({ fps: Math.round(fpsN / fpsT), minute: clock.minute }); fpsT = fpsN = 0; }
  };
  const seen = new Set<string>();
  const oops = (n: string, e: unknown) => { const k = n + String(e); if (!seen.has(k)) { seen.add(k); console.error(`module ${n}`, e); } };

  const loop = (now: number) => {
    if (stopped) return;
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    if (!document.hidden) step(dt);
  };
  player.riding = true;
  rideUI.setState({ progress: 1, phase: "ride", gpu });
  if (!opts.manual) raf = requestAnimationFrame(loop);

  return {
    ctx, step, modules: mods,
    stats: () => ({ ...renderer.info.render, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, tiles: [...world.tiles()].length, pending: world.pending }),
    /** move somewhere else and wait until it is built */
    async go(lat: number, lon: number, heading = 0) {
      const [x, y] = project(lat, lon);
      const keep = setInterval(() => world.update(clock.frame), 30);
      await world.ready(x, -y);
      clearInterval(keep);
      player.teleport(x, -y, (heading * Math.PI) / 180);
    },
    dispose() {
      stopped = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      mods.forEach((m) => m.dispose?.());
      world.dispose();
      light.dispose();
      renderer.dispose();
    },
  };
}
export type RideHandle = Awaited<ReturnType<typeof createRide>>;
