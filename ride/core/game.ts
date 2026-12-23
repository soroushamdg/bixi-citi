/** The ride: wires the modules together and runs the frame. */
import * as THREE from "three";
import { project } from "@/lib/geo";
import type { RideIndex, StreetGraphFile } from "@/lib/ride/format";
import { START } from "@/lib/ride/home";
import { decodeRideTerrain } from "@/lib/ride/terrain";
import { rideUI, type RideUI } from "@/lib/ride/store";
import { mulberry } from "./build";
import { createGraph } from "./graph";
import { qualityFor } from "./quality";
import { createWorld } from "./world";
import type { Bus, Clock, PlayerState, RideCtx, RideModule } from "./types";
import { createLight, type LightCore } from "../modules/light";
import { createWorldMaterial } from "../modules/materials";
import { MODULES } from "../modules";
import { measure, print, rideOff, watch, type Watch } from "./perf";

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

export interface StartAt { lat: number; lon: number; heading?: number }
export interface GameOptions { at?: StartAt; /** module names to leave out (dev) */ skip?: string[]; /** no loop: frames come from step() (dev, capture) */ manual?: boolean }

const MODE: Record<RideUI["phase"], { run: boolean }> = {
  loading: { run: false }, ride: { run: true }, paused: { run: false }, map: { run: true }, photo: { run: false }, data: { run: true },
};

export async function createRide(canvas: HTMLCanvasElement, opts: GameOptions = {}) {
  const say = (progress: number, loadText?: string) => rideUI.setState(loadText ? { progress, loadText } : { progress });
  say(0.02, "Opening the city");

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", stencil: false, /* millimetres still count at 500 m although the near plane is 8 cm away */ reversedDepthBuffer: true });
  const gl = renderer.getContext(), ext = gl.getExtension("WEBGL_debug_renderer_info");
  const gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  const st = () => rideUI.getState();
  const q = qualityFor(st().settings.picture, gpu);
  renderer.info.autoReset = false;

  const [index, terrain, graphFile] = await Promise.all([
    fetch("/ride/index.json").then((r) => { if (!r.ok) throw new Error(`index: HTTP ${r.status}`); return r.json() as Promise<RideIndex>; }),
    fetchGz("/ride/terrain.bin.gz").then(decodeRideTerrain),
    fetchGz("/ride/graph.json.gz").then((b) => JSON.parse(new TextDecoder().decode(b)) as StreetGraphFile),
  ]);
  say(0.12, "Laying out the streets");

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(68, 1, 0.08, 14000);
  camera.rotation.order = "YXZ";
  const clock: Clock = { t: 0, dt: 0, real: 0, realDt: 0, minute: st().settings.minute, frame: 0 };
  const bus = createBus();
  const world = createWorld(scene, index, terrain, q, st().settings.season, gl as WebGL2RenderingContext);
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
  // nobody holds a ride that failed to start, so its workers have to go here
  const mat = await createWorldMaterial(ctx, (p) => say(0.12 + p * 0.2)).catch((e) => { world.dispose(); throw e; });
  ctx.worldMaterial = mat;
  for (const [name, make] of MODULES) {
    if (opts.skip?.includes(name)) continue;
    try { mods.push(make(ctx)); } catch (e) { console.error(`module ${name}`, e); }
  }
  world.use(mods, mat);

  /* size */
  let W = 1, H = 1;
  let stale = false;
  const resize = (again = true) => {
    const w = Math.max(2, canvas.clientWidth), h = Math.max(2, canvas.clientHeight);
    if (!again && w === W && h === H) return;
    W = w; H = h;
    renderer.setPixelRatio(q.dpr);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    light.resize(W, H);
    stale = true;
    rideUI.setState({ size: `${Math.round(W * q.dpr)}×${Math.round(H * q.dpr)}` });
  };
  // a new size empties the canvas after this frame was drawn: draw again at once, or it flashes black
  const ro = new ResizeObserver(() => { resize(false); if (stale && clock.frame && !opts.manual) { renderer.info.reset(); light.render(); } });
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
  const wall = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Montreal", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  let live = 0, liveAt = -Infinity;
  /** Montréal's minute of the day, asked once a second */
  const montreal = () => {
    if (clock.real - liveAt < 1) return live;
    liveAt = clock.real;
    const p = wall.formatToParts(new Date()), v = (t: string) => +(p.find((x) => x.type === t)?.value ?? 0);
    return (live = v("hour") * 60 + v("minute") + v("second") / 60);
  };
  let fpsT = 0, fpsN = 0, prevSettings = st().settings;

  const step = (realDt: number, draw = true) => {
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
    // what the houses hide, before anyone chooses what to draw
    world.sight(camera.position);
    for (const m of mods) try { m.late?.(); } catch (e) { oops(m.name, e); }
    camera.updateMatrixWorld();
    light.update();
    stale = false;
    if (!draw) return;
    renderer.info.reset();
    light.render();
    fpsT += realDt; fpsN++;
    if (fpsT > 0.5) { rideUI.setState({ fps: Math.round(fpsN / fpsT), minute: clock.minute }); fpsT = fpsN = 0; }
  };
  const seen = new Set<string>();
  const oops = (n: string, e: unknown) => { const k = n + String(e); if (!seen.has(k)) { seen.add(k); console.error(`module ${n}`, e); } };

  let meter: Watch | null = null, meterEnd = 0;
  const loop = (now: number) => {
    if (stopped) return;
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    if (document.hidden) return;
    const t0 = performance.now();
    step(dt);
    if (!meter) return;
    meter.mark(performance.now() - t0);
    if (now > meterEnd) { print(meter.report()); meter.stop(); meter = null; }
  };
  player.riding = true;
  rideUI.setState({ progress: 1, phase: "ride", gpu });
  // the camera and the rider's limbs find their places in the first steps; the first drawing makes every shader and
  // sends every texture. All of that happens before the loading screen goes
  step(1 / 60, false); step(1 / 60, !opts.manual);
  if (!opts.manual) raf = requestAnimationFrame(loop);

  const handle = {
    ctx, step, modules: mods,
    /** ride a minute and report what it cost; see perf.ts */
    measure: (seconds?: number, drawEvery?: number) => measure(handle, seconds, drawEvery),
    stats: () => ({ ...renderer.info.render, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, tiles: [...world.tiles()].length, pending: world.pending }),
    /** move somewhere else and wait until it is built */
    async go(lat: number, lon: number, heading = 0) {
      const [x, y] = project(lat, lon);
      // first the rider, or the running loop would keep streaming around the old place
      player.teleport(x, -y, (heading * Math.PI) / 180);
      world.focus.copy(player.pos);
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
  const perf = opts.manual ? null : new URLSearchParams(location.search).get("perf");
  if (perf === "gpu") {
    // let the street arrive, then take the loop away and draw one view many times: see bench.ts
    let calm = 0;
    const wait = setInterval(() => {
      calm = st().phase === "ride" && camera.position.distanceTo(player.pos) < 8 && !world.pending ? calm + 1 : 0;
      if (stopped || calm > 16) clearInterval(wait);
      if (!stopped && calm > 16) { cancelAnimationFrame(raf); void import("./bench").then((m) => m.bench(handle)); }
    }, 500);
  } else if (perf) {
    // on a real card: /ride?perf=1 rides a minute by itself, then prints what it cost
    meter = watch(handle); meterEnd = performance.now() + 60_000; rideOff(ctx, 62);
  }
  return handle;
}
export type RideHandle = Awaited<ReturnType<typeof createRide>>;
