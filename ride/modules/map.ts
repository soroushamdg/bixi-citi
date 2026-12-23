/**
 * The city from above. The interface sets phase "map" and this lifts the camera off the bike; drag moves, wheel or pinch
 * comes closer, right-drag turns. A click finds the nearest street, flies down and sets phase "ride" on landing.
 *
 * Opening flight: call `ctx.get<MapModule>("map")?.intro()` once, right after createRide() returned and before the first
 * screen lets go. The camera waits over the city while the phase is "loading" and comes down by itself with "ride".
 */
import * as THREE from "three";
import { project } from "@/lib/geo";
import { RIDE_BOUNDS } from "@/lib/ride/geo";
import { PLACES } from "@/lib/ride/places";
import { rideUI } from "@/lib/ride/store";
import type { MapApi, MapLabel, StationsApi } from "@/components/ride/contracts";
import type { ModuleFactory, RideModule } from "../core/types";
import { ease, rayGround, standOn, uncrowd, type Box, type Spot } from "../far/flight";
import type { CameraApi, View, ViewFn } from "./camera";
import type { FarApi } from "./far";

export interface MapModule extends MapApi { intro(): void }
/** share of the street's haze left up there */
const HAZE = 0.07;
const D = Math.PI / 180, { clamp, lerp } = THREE.MathUtils, FOV = 50, MID = { low: 350, standard: 520, high: 900, film: 1500 };

export const createMap: ModuleFactory = (ctx) => {
  const { camera, canvas, world, player, clock, scene, q, light } = ctx, cam = () => ctx.get<CameraApi>("camera"), far = () => ctx.get<FarApi>("far");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  /* what the hand asked for, and what the camera has reached of it: look-at point, distance, bearing, slope */
  const aim = { x: 0, z: 0, d: 1500, yaw: 0, tilt: 42 * D }, now = { ...aim };
  const e = new THREE.Euler(0, 0, 0, "YXZ"), v3 = new THREE.Vector3(), dir = new THREE.Vector3(), high: View = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: FOV }, low: View = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 72 };
  const start: View = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 60 }, bend = new THREE.Vector3();
  type Mode = "off" | "up" | "map" | "down" | "intro";
  let mode: Mode = "off", k = 0, ready = true, spot: Spot | null = null, phase = rideUI.getState().phase, landed: (() => void) | null = null;

  const aerial = (o: View) => {
    const g = world.groundY(now.x, now.z), c = Math.cos(now.tilt) * now.d;
    o.pos.set(now.x - Math.sin(now.yaw) * c, g + Math.sin(now.tilt) * now.d, now.z + Math.cos(now.yaw) * c);
    o.pos.y = Math.max(o.pos.y, world.groundY(o.pos.x, o.pos.z) + 30);
    o.quat.setFromEuler(e.set(-now.tilt, -now.yaw, 0)); o.fov = FOV;
  };
  /** the pose the ride's own camera will take over from */
  const saddle = (o: View) => {
    const h = player.heading, s = Math.sin(h), c = -Math.cos(h), behind = ctx.settings().view === "behind", p = player.pos;
    if (behind) o.pos.set(p.x - s * 3.44, p.y + 1.9, p.z - c * 3.44); else o.pos.set(p.x - s * 0.4, p.y + 1.47, p.z - c * 0.4);
    o.quat.setFromEuler(e.set(behind ? -11 * D : -12 * D, -h, 0)); o.fov = behind ? 58 : 72;
  };
  /** between air and saddle: the last stretch follows the street, so no house is in the way */
  const glide = (o: View, a: View, t: number) => {
    const h = player.heading, u = 1 - t;
    bend.set(low.pos.x - Math.sin(h) * 80, low.pos.y + 62, low.pos.z + Math.cos(h) * 80);
    o.pos.copy(a.pos).multiplyScalar(u * u).addScaledVector(bend, 2 * u * t).addScaledVector(low.pos, t * t);
    o.quat.slerpQuaternions(a.quat, low.quat, t ** 1.5); o.fov = lerp(a.fov, low.fov, t);
  };

  /* ---------- tiles and air ---------- */
  let near = q.near, mid = q.mid, wide = false, lofty = false;
  const reach = () => {
    if (!wide || (mode === "up" && k < 0.7)) return;
    // from high up the distant city is as good and costs a quarter; lower, more of it comes from the streets' own tiles
    lofty = now.d > (lofty ? 1150 : 1350);
    q.mid = lofty ? -200 : clamp(now.d * 0.5, 320, MID[q.level]);
    // doors and stairs only when low over them
    q.near = now.d < 420 ? near : -100;
  };
  const spread = (on: boolean) => { if (on === wide) return; if (on) { near = q.near; mid = q.mid; wide = true; } else { wide = false; q.near = near; q.mid = mid; } };
  /** a bike nobody can see from up there still costs its draws */
  let hid = false;
  const rider = (on: boolean) => { if (on !== hid) return; const o = scene.getObjectByName("player"); if (o) { o.visible = on; hid = !on; } };
  const air = (height: number) => { const f = far(); if (f) { f.above = clamp((height - 60) / 120, 0, 1); f.haze = lerp(1, HAZE, clamp((height - 60) / 700, 0, 1)); } rider(height < 350); };
  const down = () => { const f = far(); if (f) { f.haze = 1; f.above = 0; } rider(true); };

  /* ---------- flights ---------- */
  const view: ViewFn = (o, dt) => {
    const cut = calm.matches;
    if (mode === "up") {
      k = cut ? 1 : Math.min(1, k + dt / 3);
      aerial(high);
      const t = ease(k), u = 1 - t, h = player.heading;
      bend.set(start.pos.x - Math.sin(h) * 80, start.pos.y + 90, start.pos.z + Math.cos(h) * 80);
      o.pos.copy(start.pos).multiplyScalar(u * u).addScaledVector(bend, 2 * u * t).addScaledVector(high.pos, t * t);
      o.quat.slerpQuaternions(start.quat, high.quat, t); o.fov = lerp(start.fov, high.fov, t);
      if (k >= 1) mode = "map";
    } else if (mode === "map") aerial(o);
    else if (mode === "down") {
      // wait in the air until the street below is built
      k = cut ? (ready ? 1 : 0) : Math.min(1, k + (dt / 4) * (ready ? 1 : clamp((0.46 - k) * 5, 0, 1)));
      if (cut && !ready) { o.pos.copy(start.pos); o.quat.copy(start.quat); return; }
      saddle(low); glide(o, start, ease(k));
      if (k >= 1) land();
    } else if (mode === "intro") {
      if (rideUI.getState().phase === "loading" || !ready) { now.yaw = aim.yaw += cut ? 0 : dt * 0.012; aerial(o); start.pos.copy(o.pos); start.quat.copy(o.quat); start.fov = o.fov; }
      else {
        k = cut ? 1 : Math.min(1, k + dt / 5);
        saddle(low); glide(o, start, ease(k));
        if (k >= 1) { mode = "off"; down(); cam()?.release(0.25, view); return; }
      }
    }
    air(o.pos.y - world.groundY(o.pos.x, o.pos.z));
  };
  const land = () => {
    mode = "off"; down();
    hands(false); show(false);
    cam()?.release(0.25, view);
    phase = "ride"; rideUI.setState({ phase: "ride", page: "none" });
    landed?.(); landed = null;
  };
  const keep = () => { start.pos.copy(camera.position); start.quat.copy(camera.quaternion); start.fov = camera.fov; k = 0; };
  /** from over the river, south of the port: the mountain left, the towers before it, the water and its bridges right, the Plateau behind, sun from the side */
  const hero = () => {
    aim.yaw = 332 * D; aim.x = lerp(1450, player.pos.x, 0.08); aim.z = lerp(900, player.pos.z, 0.08); aim.d = 3000; aim.tilt = 14.5 * D;
    fence(); Object.assign(now, aim);
  };
  const rise = () => {
    spread(true);
    hero();
    keep(); mode = "up"; hands(true); show(true);
    cam()?.takeOver(view, 0);
  };
  const descend = (s: Spot | null) => {
    // called off before the camera had left
    if (mode === "off" && !s) { rideUI.setState({ phase: "ride", page: "none" }); return; }
    if (mode !== "map" && mode !== "up") return;
    spread(false); hands(false);
    ready = false; spot = s;
    const x = s?.x ?? player.pos.x, z = s?.z ?? player.pos.z;
    if (s) player.teleport(s.x, s.z, s.heading);
    world.ready(x, z).then(() => { if (s) player.teleport(s.x, s.z, s.heading); ready = true; });
    keep(); mode = "down";
  };
  const street = (x: number, z: number, facing?: number, max = 160): Spot | null => {
    const g = ctx.graph, hit = g.nearest(x, z, max, (i) => g.file.e[i][2] <= 7);
    return hit && standOn(g.line(hit.edge), hit.at, g.file.e[hit.edge][5], g.file.e[hit.edge][8] / 10, facing);
  };

  /* ---------- hands ---------- */
  const fence = () => {
    aim.x = clamp(aim.x, RIDE_BOUNDS.x0 + 100, RIDE_BOUNDS.x1 - 100); aim.z = clamp(aim.z, -RIDE_BOUNDS.y1 + 100, -RIDE_BOUNDS.y0 - 100);
    aim.d = clamp(aim.d, 170, 5200); aim.tilt = clamp(aim.tilt, 12 * D, 86 * D);
  };
  const ground = (px: number, py: number): boolean => {
    const r = canvas.getBoundingClientRect();
    dir.set(((px - r.left) / r.width) * 2 - 1, 1 - ((py - r.top) / r.height) * 2, 0.5).unproject(camera).sub(camera.position).normalize();
    const s = rayGround(world.terrain, camera.position.x, camera.position.y, camera.position.z, dir.x, dir.y, dir.z);
    v3.copy(camera.position).addScaledVector(dir, s);
    return s < 20000;
  };
  const pan = (dx: number, dy: number) => {
    const m = (2 * now.d * Math.tan((FOV * D) / 2)) / canvas.clientHeight, a = -dx * m, b = (dy * m) / Math.max(0.35, Math.sin(now.tilt)), s = Math.sin(now.yaw), c = Math.cos(now.yaw);
    aim.x += c * a + s * b; aim.z += s * a - c * b; fence();
  };
  const zoom = (f: number, px?: number, py?: number) => {
    const d0 = aim.d; aim.d *= f; fence();
    // what is under the pointer stays there
    if (px !== undefined && py !== undefined && ground(px, py)) { const w = 1 - aim.d / d0; aim.x += (v3.x - aim.x) * w; aim.z += (v3.z - aim.z) * w; fence(); }
  };
  const fingers = new Map<number, { x: number; y: number }>();
  let moved = 0, downAt = 0, turning = false;
  const onDown = (ev: PointerEvent) => {
    if (mode !== "map" && mode !== "up") return;
    try { canvas.setPointerCapture(ev.pointerId); } catch { /* it has gone up already */ }
    fingers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (fingers.size === 1) { moved = 0; downAt = performance.now(); turning = ev.button === 2 || ev.ctrlKey || ev.shiftKey; } else moved = 99;
    canvas.style.cursor = "grabbing";
  };
  const onMove = (ev: PointerEvent) => {
    const f = fingers.get(ev.pointerId); if (!f) return;
    const dx = ev.clientX - f.x, dy = ev.clientY - f.y;
    if (fingers.size === 1) {
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved > 5) { if (turning) { aim.yaw += dx * 0.005; aim.tilt += dy * 0.004; fence(); } else pan(dx, dy); }
    } else if (fingers.size === 2) {
      const o = [...fingers].find(([id]) => id !== ev.pointerId)![1], a0 = Math.atan2(f.y - o.y, f.x - o.x), a1 = Math.atan2(ev.clientY - o.y, ev.clientX - o.x);
      zoom(Math.hypot(f.x - o.x, f.y - o.y) / Math.max(1, Math.hypot(ev.clientX - o.x, ev.clientY - o.y)));
      const turn = a1 - a0 - Math.round((a1 - a0) / (2 * Math.PI)) * 2 * Math.PI;
      aim.yaw -= turn; pan(dx / 2, dy / 2);
    }
    f.x = ev.clientX; f.y = ev.clientY;
  };
  const onUp = (ev: PointerEvent) => {
    if (!fingers.delete(ev.pointerId)) return;
    canvas.style.cursor = "grab";
    if (ev.type === "pointerup" && moved <= 5 && !turning && performance.now() - downAt < 600 && mode === "map") pick(ev.clientX, ev.clientY);
  };
  const pick = (px: number, py: number) => {
    const s = ground(px, py) ? street(v3.x, v3.z, now.yaw) : null;
    if (s) descend(s); else ctx.bus.emit("toast", { text: "No street to ride there", key: "map", ms: 2200 });
  };
  const onWheel = (ev: WheelEvent) => { ev.preventDefault(); if (mode === "map") zoom(Math.exp(clamp(ev.deltaY * (ev.deltaMode ? 24 : 1), -240, 240) * (ev.ctrlKey ? 0.008 : 0.0016)), ev.clientX, ev.clientY); };
  const noMenu = (ev: Event) => ev.preventDefault();
  const held = new Set<string>(), KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Equal", "Minus", "NumpadAdd", "NumpadSubtract", "KeyQ", "KeyE"]);
  const onKey = (ev: KeyboardEvent) => {
    if (ev.type === "keyup") { held.delete(ev.code); return; }
    if (ev.metaKey || ev.ctrlKey || ev.altKey || (ev.target as HTMLElement).closest?.("input,button,a,[role=listbox]") || !KEYS.has(ev.code)) return;
    ev.preventDefault(); held.add(ev.code);
  };
  let using = false;
  const hands = (on: boolean) => {
    if (on === using) return;
    using = on; fingers.clear(); held.clear();
    const f = on ? "addEventListener" : "removeEventListener";
    canvas[f]("pointerdown", onDown as EventListener); canvas[f]("pointermove", onMove as EventListener); canvas[f]("pointerup", onUp as EventListener); canvas[f]("pointercancel", onUp as EventListener);
    if (on) canvas.addEventListener("wheel", onWheel, { passive: false }); else canvas.removeEventListener("wheel", onWheel);
    canvas[f]("contextmenu", noMenu); window[f]("keydown", onKey as EventListener); window[f]("keyup", onKey as EventListener);
    canvas.style.cursor = on ? "grab" : "";
  };
  const keys = (dt: number) => {
    if (!held.size) return;
    const h = (c: string) => +held.has(c), s = canvas.clientHeight * 0.7 * dt;
    pan((h("ArrowLeft") - h("ArrowRight")) * s, (h("ArrowUp") - h("ArrowDown")) * s);
    aim.yaw += (h("KeyE") - h("KeyQ")) * dt;
    const z = h("Minus") + h("NumpadSubtract") - h("Equal") - h("NumpadAdd"); if (z) zoom(Math.exp(z * dt * 1.3));
  };

  /* ---------- names ---------- */
  const labels: MapLabel[] = PLACES.map((p) => ({ key: p.key, name: p.name, x: 0, y: 0, on: false })), spots = PLACES.map((p) => { const [x, y] = project(p.lat, p.lon); return new THREE.Vector3(x, world.groundY(x, -y) + 12, -y); });
  const boxes: Array<Box | null> = labels.map(() => null), rects: Box[] = labels.map((l) => ({ x: 0, y: 0, w: l.name.length * 7.4 + 26, h: 34 })), open: boolean[] = labels.map(() => false);
  const name = () => {
    const W = canvas.clientWidth, H = canvas.clientHeight, fly = mode === "map";
    for (let i = 0; i < labels.length; i++) {
      v3.copy(spots[i]).project(camera); const l = labels[i];
      l.x = (v3.x * 0.5 + 0.5) * W; l.y = (0.5 - v3.y * 0.5) * H;
      const seen = fly && v3.z < 1 && l.x > 8 && l.x < W - 8 && l.y > 40 && l.y < H - 8, b = rects[i]; b.x = l.x; b.y = l.y;
      boxes[i] = seen ? b : null;
    }
    uncrowd(boxes, open);
    for (let i = 0; i < labels.length; i++) labels[i].on = open[i];
  };

  /* ---------- pins: stations, you, where you are going ---------- */
  const MAX = 1400, pos = new Float32Array(MAX * 3), inf = new Float32Array(MAX * 2), geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setAttribute("info", new THREE.BufferAttribute(inf, 2));
  const pinMat = new THREE.ShaderMaterial({
    name: "map-pins", transparent: true, depthWrite: false, depthTest: false,
    uniforms: { uPx: { value: 1 }, uTurn: { value: 0 }, uT: { value: 0 }, uGain: { value: 1 }, uFar: { value: 0 } },
    // info.x: 0 station, 1 you, 2 destination; info.y: share of bikes, −1 unknown
    vertexShader: /* glsl */ `attribute vec2 info; uniform float uPx, uFar; flat varying vec2 vI; varying float vA;
      void main() { vI = info; vec4 p = viewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; float d = -p.z;
        vA = info.x > 0.5 ? 1.0 : smoothstep(3800.0, 2300.0, d); gl_PointSize = uPx * (info.x > 0.5 ? 34.0 : clamp(9500.0 / d, 5.0, 13.0)); if (vA < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: /* glsl */ `flat varying vec2 vI; varying float vA; uniform float uTurn, uT, uGain;
      void main() {
        vec2 q = gl_PointCoord * 2.0 - 1.0; float r = length(q), a = 0.0, w = fwidth(r) * 1.2; vec3 c = vec3(1.0);
        if (vI.x < 0.5) {
          a = 1.0 - smoothstep(0.98 - w, 0.98, r);
          vec3 on = vI.y < 0.0 ? vec3(0.35, 0.37, 0.4) : vI.y < 0.02 ? vec3(0.13, 0.14, 0.16) : vec3(0.72, 0.03, 0.05);
          c = mix(on, vec3(1.0), smoothstep(0.62 - w, 0.62, r));
        } else {
          float s = sin(uTurn), k = cos(uTurn); q = vec2(q.x * k + q.y * s, q.y * k - q.x * s);
          float ring = fract(uT * 0.6), halo = (1.0 - smoothstep(0.0, 0.1, abs(r - ring))) * (1.0 - ring) * 0.55;
          float arrow = max(abs(q.x) * 1.7 + q.y * 0.9 - 0.32, -q.y - 0.52); arrow = max(arrow, -(abs(q.x) * -1.2 + q.y - 0.12 + 0.0) * -1.0 - 0.18);
          float in0 = 1.0 - smoothstep(-w, w, arrow), dot0 = 1.0 - smoothstep(0.56 - w, 0.56, r);
          a = max(dot0, halo); c = mix(vec3(0.72, 0.03, 0.05), vec3(1.0), in0 * dot0); if (dot0 < 0.5) c = vec3(1.0);
          float edge = smoothstep(0.48 - w, 0.48, r) * dot0; c = mix(c, vec3(1.0), edge);
        }
        gl_FragColor = vec4(c * uGain, a * vA);
      }`,
  });
  const pins = new THREE.Points(geo, pinMat); pins.name = "map-pins"; pins.frustumCulled = false; pins.renderOrder = 2000; pins.visible = false; geo.setDrawRange(0, 0); scene.add(pins);
  let asked = -9;
  const stock = () => {
    if (clock.real - asked < 2) return;
    asked = clock.real;
    const list = ctx.get<Partial<StationsApi>>("stations")?.list?.() ?? [];
    let n = 1;
    for (const s of list) { if (n === MAX) break; pos[n * 3] = s.x; pos[n * 3 + 1] = world.groundY(s.x, s.z) + 3; pos[n * 3 + 2] = s.z; inf[n * 2] = 0; inf[n * 2 + 1] = s.bikes < 0 ? -1 : s.bikes / Math.max(1, s.bikes + s.docks); n++; }
    inf[0] = 1; geo.setDrawRange(0, n); geo.attributes.position.needsUpdate = geo.attributes.info.needsUpdate = true;
  };
  const show = (on: boolean) => { pins.visible = on; asked = -9; };
  const mark = () => {
    stock();
    pos[0] = player.pos.x; pos[1] = player.pos.y + 4; pos[2] = player.pos.z; (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    // which way the bike points, on the screen
    v3.copy(player.pos).project(camera); const x = v3.x, y = v3.y;
    v3.set(player.pos.x + Math.sin(player.heading) * 20, player.pos.y, player.pos.z - Math.cos(player.heading) * 20).project(camera);
    const U = pinMat.uniforms; U.uTurn.value = Math.atan2((v3.x - x) * camera.aspect, v3.y - y); U.uT.value = calm.matches ? 0.4 : clock.real; U.uPx.value = ctx.renderer.getPixelRatio(); U.uGain.value = 1 / Math.max(0.05, light.exposure);
  };

  return {
    name: "map",
    places: () => labels,
    choose(to) {
      if (mode !== "map" && mode !== "up") return;
      const p = typeof to === "string" ? PLACES.find((q) => q.key === to) : to;
      if (!p) return;
      const [x, y] = project(p.lat, p.lon), h = p.heading === undefined ? undefined : p.heading * D;
      // the listed places already stand on their street
      const s = typeof to === "string" && h !== undefined ? { x, z: -y, heading: h } : street(x, -y, h, 400);
      if (s) descend(s); else ctx.bus.emit("toast", { text: "No street to ride there", key: "map", ms: 2200 });
    },
    close() { descend(null); },
    intro() {
      if (mode !== "off") return;
      hero();
      k = 0; mode = "intro"; ready = true;
      cam()?.takeOver(view, 0);
      const f = far(); if (f) { f.haze = HAZE; f.above = 1; }
    },
    update() {
      const p = rideUI.getState().phase;
      if (p !== phase) {
        // the opening flight gives way, or its look and its hold on the camera would stay for good
        if (mode === "intro" && (p === "map" || p === "photo")) { mode = "off"; down(); cam()?.release(0, view); }
        if (p === "map" && mode === "off") rise();
        // another screen took over in mid-air: hand everything back
        else if (phase === "map" && mode !== "off" && mode !== "intro") { spread(false); hands(false); show(false); mode = "off"; down(); cam()?.release(0, view); }
        phase = p;
      }
      if (mode === "off" || mode === "intro") return;
      const dt = Math.min(0.1, clock.realDt), r = calm.matches ? 1 : 1 - Math.exp(-dt * 9);
      keys(dt);
      now.x += (aim.x - now.x) * r; now.z += (aim.z - now.z) * r; now.d += (aim.d - now.d) * r; now.yaw += (aim.yaw - now.yaw) * r; now.tilt += (aim.tilt - now.tilt) * r;
      if (mode === "down") world.focus.set(spot?.x ?? player.pos.x, 0, spot?.z ?? player.pos.z); else { world.focus.set(now.x, 0, now.z); reach(); }
    },
    late() { if (mode !== "off" && mode !== "intro") { name(); mark(); } },
    retune() { if (wide) { near = q.near; mid = q.mid; reach(); } },
    dispose() { hands(false); scene.remove(pins); geo.dispose(); pinMat.dispose(); },
  } satisfies RideModule & MapModule;
};
