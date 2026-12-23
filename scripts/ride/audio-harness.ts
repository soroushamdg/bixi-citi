/** Page side of audio-render.mjs: the real audio module, a pretend city, an OfflineAudioContext. */
import * as THREE from "three";
import { PAVE, PROP, STYLE, SURF, type RideTile } from "@/lib/ride/format";
import { DEFAULTS, type Settings } from "@/lib/ride/store";
import type { RideCtx, TileState } from "@/ride/core/types";
import { impulse, RECIPES, render } from "@/ride/audio/synth";
import { buildAudio, type RideAudio } from "@/ride/modules/audio";

export interface Scene {
  settings?: Partial<Settings>; seconds: number; level?: string;
  height?: number; road?: boolean; ebike?: boolean; crowd?: number; walls?: number; pave?: number; water?: boolean; fixedMinute?: boolean;
  /** time → rider; missing keys keep their value */
  script: Array<{ t: number; v?: number; pedal?: boolean; surface?: number; event?: [string, Record<string, unknown>]; paused?: boolean; minute?: number; play?: [string, number, number] }>;
}
const box = (x: number, y: number, w: number, h: number) => [x, y, x + w, y, x + w, y + h, x, y + h];
const g = globalThis as unknown as Record<string, unknown>;
g.scene = async (o: Scene) => {
  const rate = 48000, ac = new OfflineAudioContext(2, o.seconds * rate, rate);
  const on = new Map<string, Array<(e: unknown) => void>>();
  const player = { pos: new THREE.Vector3(100, 0, -20), vel: new THREE.Vector3(), heading: 0, speed: 0, cadence: 0, crank: 0, airborne: false, surface: SURF.road as number };
  const clock = { t: 0, dt: 0, real: 0, realDt: 0, minute: 930, frame: 0 };
  const camera = new THREE.PerspectiveCamera();
  const settings = { ...DEFAULTS, volume: 1, ...o.settings };
  const W = o.walls ?? 11;
  const ctx = {
    camera, clock, player, q: { level: o.level ?? "standard" },
    settings: () => settings, season: () => settings.season,
    bus: { on(k: string, f: (e: unknown) => void) { on.set(k, [...(on.get(k) ?? []), f]); return () => {}; }, emit() {} },
    graph: { file: { e: [[0, 0, 2]] }, nearest: () => (o.road === false ? null : { edge: 0, at: 0, d: 60 }) },
    world: {
      groundY: () => o.height ?? 50, surfaceAt: () => ({ y: 0, s: player.surface }),
      // a street running north between two rows of houses
      raycast: (x: number, _z: number, dx: number, _dz: number, max: number) => (Math.abs(dx) < 1e-6 ? max : Math.min(max, Math.max(0, ((dx > 0 ? 100 + W : 100 - W) - x) / dx))),
    },
  } as unknown as RideCtx;
  const audio: RideAudio = buildAudio(ctx, {
    context: () => ac,
    load(put) { put({ name: "impulse", data: impulse() }); for (const n of Object.keys(RECIPES)) put({ name: n, data: [render(n)] }); return () => {}; },
  });
  for (let w = 0; w < 3; w++) {
    const tile: RideTile = {
      v: 1, u: 0, w, mark: [], bar: [], park: [],
      surf: [{ s: SURF.road, p: (o.pave ?? PAVE.asphalt) as 0, r: [box(9300, 0, 1400, 20000)] }, ...(o.water ? [{ s: SURF.water, p: PAVE.asphalt, r: [box(0, 0, 8000, 20000)] }] : [])],
      bld: [
        { i: 1, r: [box(11100, 9000, 1200, 1500)], h: 900, l: 3, y: 1910, s: STYLE.plex, f: [], sh: [[3, 300, 600, "bar", ""]] },
        { i: 2, r: [box(4000, 15000, 2000, 3000)], h: 3000, l: 1, y: 1890, s: STYLE.church, f: [] },
      ],
      tree: Array.from({ length: 40 }, (_, i) => [0, i % 2 ? 9200 : 10800, i * 500, 30]),
      prop: [[PROP.table, 10900, 5000, 0], [PROP.table, 10900, 5300, 0], [PROP.cone, 9400, 14000, 0], [PROP.cone, 9400, 14300, 0], [PROP.cone, 9400, 14600, 0], [PROP.signal, 9200, 19000, 0], [PROP.metro, 9000, 7500, 0]],
    };
    audio.onTile!({ key: `0_${w}`, u: 0, w, data: tile, built: null, lod: 0 } as TileState);
  }
  dispatchEvent(new Event("click"));

  const dt = 1 / 60, ev = [...o.script].sort((a, b) => a.t - b.t);
  let v = 0, want = 0, pedal = false, paused = false, z = player.pos.z;
  const pos = new THREE.Vector3(), vel = new THREE.Vector3();
  const frame = (t: number) => {
    while (ev.length && ev[0].t <= t) {
      const e = ev.shift()!;
      want = e.v ?? want; pedal = e.pedal ?? pedal; paused = e.paused ?? paused;
      if (e.surface !== undefined) player.surface = e.surface;
      if (e.minute !== undefined) clock.minute = e.minute;
      if (e.event) on.get(e.event[0])?.forEach((f) => f({ pos: player.pos, ...e.event![1] }));
      if (e.play) audio.play(e.play[0] as "wings", pos.set(player.pos.x + e.play[1], 1, player.pos.z - e.play[2]));
    }
    clock.dt = paused ? 0 : dt; clock.realDt = dt; clock.t += clock.dt; clock.frame++;
    if (!paused) {
      v += Math.max(-6 * dt, Math.min(1.8 * dt, want - v));
      z -= v * dt;
      player.speed = v; player.cadence = pedal ? 3 + v * 0.5 : 0; player.crank += player.cadence * dt;
      player.pos.z = z; player.vel.set(0, 0, -v);
      camera.position.set(100, 1.6, z);
      if (settings.time === "flow") clock.minute = (clock.minute + dt * 0.5) % 1440;
      // oncoming and overtaking cars at 40 km/h, looped along the street
      for (let i = 0; i < (o.crowd ?? 0); i++) {
        const up = i % 2 ? 1 : -1, s = 11 * up, p = ((((i * 37 + s * clock.t - (100 - z)) % 200) + 200) % 200) - 100;
        audio.car(i, pos.set(100 - up * -3, 0, z - p), vel.set(0, 0, -s), i === 3 ? "bus" : i === 4 ? "ev" : "car");
      }
    }
    audio.late!();
  };
  for (let t = 0; t < o.seconds - dt; t += dt) void ac.suspend(Math.round((t * rate) / 128) * 128 / rate).then(() => { frame(t); return ac.resume(); });
  const t0 = performance.now(), buf = await ac.startRendering();
  const L = buf.getChannelData(0), R = buf.getChannelData(1), out = new Int16Array(L.length * 2);
  let peak = 0;
  for (let i = 0; i < L.length; i++) { peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); out[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767; out[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
  audio.dispose!();
  let s = "";
  const b = new Uint8Array(out.buffer);
  for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
  return { pcm: btoa(s), peak, ms: Math.round(performance.now() - t0) };
};
