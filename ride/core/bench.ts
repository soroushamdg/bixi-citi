/**
 * Where the graphics card's time goes: /ride?perf=gpu. The same view is drawn again and again with one thing changed at a
 * time, and each round ends with a read-back, so the numbers are whole frames of the card and not what the browser schedules.
 * First a ride through the night that names every draw the driver refuses. Prints a table and leaves it on `window.rideBench`.
 */
import * as THREE from "three";
import { rideUI } from "@/lib/ride/store";
import type { LightCore } from "../modules/light";
import { rideOff } from "./perf";
import type { RideCtx } from "./types";

interface Ride { ctx: RideCtx; step(dt: number, draw?: boolean): void }
export interface BenchRow { view: string; what: string; ms: number; saves: number }

/** GLSL switched off by name: text in the finished shader, and what stands there instead */
const CUTS: Record<string, Array<[string | RegExp, string]>> = {
  "no sun shadow lookups": [["float rideSunShadow(highp vec3 w, vec3 n) {", "float rideSunShadow(highp vec3 w, vec3 n) { return 1.0;"]],
  "one-tap shadows": [["float ridePcf5(highp sampler2DShadow m, vec2 size, highp vec3 c) {", "float ridePcf5(highp sampler2DShadow m, vec2 size, highp vec3 c) { return texture(m, c);"], ["float ridePcf3(highp sampler2DShadow m, vec2 size, highp vec3 c) {", "float ridePcf3(highp sampler2DShadow m, vec2 size, highp vec3 c) { return texture(m, c);"]],
  "no rooms, shops, curtain walls": [["int kind = int(wMat.y + 0.5);", "int kind = int(wMat.y + 0.5); if (kind == 1 || kind == 2 || kind == 4) kind = 3;"]],
  "world: colour only": [["int kind = int(wMat.y + 0.5);", "const int kind = 9;"]],
  "world: no photographs": [["vec3 layerAt(vec2 p, vec2 gx, vec2 gy) {", "vec3 layerAt(vec2 p, vec2 gx, vec2 gy) { return vec3(0.2);"]],
  "no discard": [[/\bdiscard;/g, ";"]],
  "no far sun, far sky": [["float farSun(highp vec3 w, float h) {", "float farSun(highp vec3 w, float h) { return 1.0;"], ["float farSkyOpen(highp vec2 p, float h) {", "float farSkyOpen(highp vec2 p, float h) { return 1.0;"]],
  "plain water": [["vec3 farWater(highp vec3 w, float still, float open) {", "vec3 farWater(highp vec3 w, float still, float open) { return vec3(0.02, 0.05, 0.08);"]],
};

export async function bench(ride: Ride, rounds = 8): Promise<BenchRow[]> {
  const { ctx } = ride, { renderer, scene, q } = ctx, light = ctx.light as LightCore, gl = renderer.getContext() as WebGL2RenderingContext;
  const rows: BenchRow[] = [], pixel = new Uint8Array(4), breathe = () => new Promise((ok) => setTimeout(ok, 30));
  const suns = scene.children.filter((o): o is THREE.DirectionalLight => (o as THREE.DirectionalLight).isDirectionalLight);
  const finish = () => { renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); };
  const time = async (each?: () => void) => {
    // new programs and buffers settle first
    for (let i = 0; i < 2; i++) { each?.(); light.render(); } finish();
    const all: number[] = [];
    for (let k = 0; k < 3; k++) {
      await breathe();
      const t0 = performance.now();
      for (let i = 0; i < rounds; i++) { each?.(); renderer.info.reset(); light.render(); }
      finish(); all.push((performance.now() - t0) / rounds);
    }
    return all.sort((a, b) => a - b)[1];
  };

  /* shader edits: every program is built again with some text exchanged */
  const source = gl.shaderSource.bind(gl); let edits: Array<[string | RegExp, string]> = [], stamp = 0;
  gl.shaderSource = (s, src) => { for (const [a, b] of edits) src = src.replace(a, b); source(s, src); };
  const rebuild = (e: typeof edits) => {
    edits = e; stamp++;
    scene.traverse((o) => { const m = (o as THREE.Mesh).material; for (const x of Array.isArray(m) ? m : m ? [m] : []) { if (e.length) (x.defines ??= {}).RIDE_BENCH = stamp; else if (x.defines) delete x.defines.RIDE_BENCH; x.needsUpdate = true; } });
  };

  const measure = async (view: string) => {
    light.scale = 1;
    const base = await time(), add = (what: string, ms: number) => { rows.push({ view, what, ms: +ms.toFixed(2), saves: +(base - ms).toFixed(2) }); console.log(`bench ${view} · ${what}: ${ms.toFixed(1)} ms (${(base - ms).toFixed(1)})`); };
    add("everything, shadow maps at rest", base);
    light.scale = 0.6; add("60 % resolution", await time()); light.scale = 1;
    for (const [i, s] of suns.entries()) if (s.visible) add(`+ shadow map ${i} drawn`, await time(() => { s.shadow.needsUpdate = true; }));
    const over = new THREE.MeshBasicMaterial({ color: 0x808080 });
    scene.overrideMaterial = over; add("no shading at all", await time()); scene.overrideMaterial = null; over.dispose();
    const parts: THREE.Object3D[] = [];
    for (const o of scene.children) if (o.visible && !(o as THREE.Light).isLight) { if (["far", "trees", "props"].includes(o.name)) parts.push(...o.children.filter((c) => c.visible && !c.name.startsWith("prop:"))); parts.push(o); }
    const groups = new Map<string, THREE.Object3D[]>();
    for (const o of parts) { const k = `${o.parent === scene ? "" : `${o.parent!.name}/`}${(o.name || o.type).split("@")[0]}`; groups.set(k, [...(groups.get(k) ?? []), o]); }
    for (const [k, l] of groups) { l.forEach((o) => { o.visible = false; }); add(`without ${k}`, await time()); l.forEach((o) => { o.visible = true; }); }
    const keep = { taa: q.taa, ao: q.ao, bloom: q.bloom }, size = () => light.resize(0, 0);
    for (const [what, x] of [["no temporal smoothing", { taa: false }], ["no occlusion", { ao: false }], ["no bloom", { bloom: false }], ["none of the three", { taa: false, ao: false, bloom: false }]] as const) { Object.assign(q, x); size(); add(what, await time()); Object.assign(q, keep); size(); }
    for (const [what, e] of Object.entries(CUTS)) { rebuild(e); add(what, await time()); }
    rebuild([]); await time();
  };

  /* draws the driver refuses, by name: a ride through the night */
  const refused = new Map<string, number>(), draw = renderer.renderBufferDirect;
  const night = async () => {
    rideUI.setState({ settings: { ...rideUI.getState().settings, minute: 21.5 * 60, time: "fixed" } });
    renderer.renderBufferDirect = function (camera, inScene, geometry, material, object, group) {
      while (gl.getError()) { /* somebody else's */ }
      draw.call(renderer, camera, inScene, geometry, material, object, group);
      const e = gl.getError(); if (!e) return;
      const a = geometry.attributes as Record<string, { count: number }>, n = (object as THREE.InstancedMesh).count ?? (geometry as THREE.InstancedBufferGeometry).instanceCount;
      const k = `${e} ${object.name || object.parent?.name || object.type} / ${material.name || material.type} ${inScene ? "" : "in a shadow or a full-screen pass "}× ${n}: ${Object.keys(a).map((x) => `${x} ${a[x].count}`).join(", ")}`;
      refused.set(k, (refused.get(k) ?? 0) + 1);
    };
    rideOff(ctx, 42);
    for (let i = 0; i < 1200; i++) { ride.step(1 / 30, i % 4 === 0); if (i % 4 === 0) await new Promise((ok) => setTimeout(ok, 10)); }
    renderer.renderBufferDirect = draw;
    console.log(`bench refused draws: ${JSON.stringify(Object.fromEntries(refused))}`);
  };

  await night();
  rideUI.setState({ settings: { ...rideUI.getState().settings, minute: 15.5 * 60 } });
  for (let i = 0; i < 20; i++) ride.step(1 / 30);
  await measure("street");
  // the map lifts off by itself; wait until its city has arrived
  rideUI.setState({ phase: "map" });
  for (let i = 0; i < 240; i++) { ride.step(1 / 20, i % 20 === 0); await new Promise((ok) => setTimeout(ok, 25)); }
  await measure("map");
  gl.shaderSource = source;
  console.log(`bench rows: ${JSON.stringify(rows)}`); console.table(rows);
  (globalThis as unknown as { rideBench: BenchRow[] }).rideBench = rows;
  return rows;
}
