/**
 * Photo mode: the ride stands still and the camera is free. Drag turns round the rider, scroll or pinch moves closer, W A S D
 * and Q E carry the point you turn about, right-drag shifts the frame. Everything it touches is put back on leaving.
 */
import * as THREE from "three";
import { rideUI } from "@/lib/ride/store";
import type { PhotoApi } from "@/components/ride/contracts";
import type { ModuleFactory, RideModule } from "../core/types";
import { rayGround } from "../far/flight";
import type { CameraApi, ViewFn } from "./camera";
import type { LightCore } from "./light";

const D = Math.PI / 180, { clamp } = THREE.MathUtils;
/** vertical angle of a full-frame picture, 24 mm high */
export const fovOf = (mm: number) => (2 * Math.atan(12 / mm)) / D;

export const createPhoto: ModuleFactory = (ctx) => {
  const { camera, canvas, world, player, clock, renderer, q } = ctx, light = ctx.light as LightCore, cam = () => ctx.get<CameraApi>("camera");
  const aim = { yaw: 0, tilt: 0, d: 4.5 }, now = { ...aim, x: 0, y: 0, z: 0 }, target = new THREE.Vector3(), dir = new THREE.Vector3(), e = new THREE.Euler(0, 0, 0, "YXZ"), real = new THREE.Vector3();
  let on = false, focal = 35, focus: number | null = null, sharp = 4, undo: (() => void) | null = null;

  /** what the middle of the picture shows: the rider, a wall or the ground */
  const middle = () => {
    camera.getWorldDirection(dir);
    const c = camera.position, flat = Math.hypot(dir.x, dir.z), p = player.pos;
    let s = rayGround(world.terrain, c.x, c.y, c.z, dir.x, dir.y, dir.z, 400);
    if (flat > 0.05) {
      const wall = world.raycast(c.x, c.z, dir.x / flat, dir.z / flat, 200) / flat; if (wall < 199) s = Math.min(s, wall);
      const t = ((p.x - c.x) * dir.x + (p.z - c.z) * dir.z) / (flat * flat), off = Math.hypot(c.x + dir.x * t - p.x, c.z + dir.z * t - p.z), y = c.y + dir.y * t - p.y;
      if (t > 0 && off < 0.6 && y > -0.1 && y < 1.95) s = Math.min(s, t);
    }
    return clamp(s, 0.6, 400);
  };
  /**
   * light.ts focuses on the rider. While one frame is drawn the rider's point stands where the focus should be; nothing else
   * reads it during a draw, and it is put back at once.
   */
  const focused = (draw: () => void) => {
    camera.getWorldDirection(dir); real.copy(player.pos);
    player.pos.copy(camera.position).addScaledVector(dir, sharp); player.pos.y -= 1;
    try { draw(); } finally { player.pos.copy(real); }
  };

  const view: ViewFn = (o, dt) => {
    const k = 1 - Math.exp(-dt * 14); let turn = aim.yaw - now.yaw; turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
    now.yaw += turn * k; now.tilt += (aim.tilt - now.tilt) * k; now.d += (aim.d - now.d) * k;
    now.x += (target.x - now.x) * k; now.y += (target.y - now.y) * k; now.z += (target.z - now.z) * k;
    const c = Math.cos(now.tilt), dx = Math.sin(now.yaw) * c, dy = Math.sin(now.tilt), dz = -Math.cos(now.yaw) * c;
    // do not back into a house
    const free = c > 0.05 ? Math.min(now.d, Math.max(0.5, (world.raycast(now.x, now.z, -Math.sin(now.yaw), Math.cos(now.yaw), now.d + 0.5) - 0.3) / c)) : now.d;
    o.pos.set(now.x - dx * free, now.y - dy * free, now.z - dz * free);
    o.pos.y = Math.max(o.pos.y, world.surfaceAt(o.pos.x, o.pos.z).y + 0.16);
    o.quat.setFromEuler(e.set(now.tilt, -now.yaw, 0)); o.fov = fovOf(focal);
  };

  /* ---------- hands ---------- */
  const fingers = new Map<number, { x: number; y: number }>(), held = new Set<string>(), KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
  let sliding = false;
  const onDown = (ev: PointerEvent) => { canvas.setPointerCapture(ev.pointerId); fingers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY }); sliding = ev.button === 2 || ev.shiftKey; canvas.style.cursor = "grabbing"; };
  const slide = (dx: number, dy: number) => {
    const m = (2 * now.d * Math.tan((fovOf(focal) * D) / 2)) / canvas.clientHeight;
    target.x -= Math.cos(now.yaw) * dx * m; target.z -= Math.sin(now.yaw) * dx * m; target.y += dy * m; rein();
  };
  const rein = () => {
    const x = target.x - player.pos.x, z = target.z - player.pos.z, d = Math.hypot(x, z), max = 120;
    if (d > max) { target.x = player.pos.x + (x / d) * max; target.z = player.pos.z + (z / d) * max; }
    const g = world.groundY(target.x, target.z); target.y = clamp(target.y, g + 0.2, g + 90);
  };
  const onMove = (ev: PointerEvent) => {
    const f = fingers.get(ev.pointerId); if (!f) return;
    const dx = ev.clientX - f.x, dy = ev.clientY - f.y;
    if (fingers.size === 2) {
      const o = [...fingers].find(([id]) => id !== ev.pointerId)![1];
      aim.d = clamp((aim.d * Math.hypot(f.x - o.x, f.y - o.y)) / Math.max(1, Math.hypot(ev.clientX - o.x, ev.clientY - o.y)), 0.7, 80); slide(dx / 2, dy / 2);
    } else if (sliding) slide(dx, dy);
    else { const k = 0.0042 * Math.min(1.2, fovOf(focal) / 50); aim.yaw += dx * k * 1.3; aim.tilt = clamp(aim.tilt - dy * k, -86 * D, 70 * D); }
    f.x = ev.clientX; f.y = ev.clientY;
  };
  const onUp = (ev: PointerEvent) => { fingers.delete(ev.pointerId); canvas.style.cursor = "grab"; };
  const onWheel = (ev: WheelEvent) => { ev.preventDefault(); aim.d = clamp(aim.d * Math.exp(clamp(ev.deltaY * (ev.deltaMode ? 24 : 1), -240, 240) * 0.0018), 0.7, 80); };
  const noMenu = (ev: Event) => ev.preventDefault();
  const onKey = (ev: KeyboardEvent) => {
    if (ev.type === "keyup") { held.delete(ev.code); return; }
    if (ev.metaKey || ev.ctrlKey || ev.altKey || !KEYS.has(ev.code) || (ev.code.startsWith("Arrow") && (ev.target as HTMLElement).closest?.("input,[role=slider]"))) return;
    ev.preventDefault(); held.add(ev.code);
  };
  const hands = (use: boolean) => {
    fingers.clear(); held.clear();
    const f = use ? "addEventListener" : "removeEventListener";
    canvas[f]("pointerdown", onDown as EventListener); canvas[f]("pointermove", onMove as EventListener); canvas[f]("pointerup", onUp as EventListener); canvas[f]("pointercancel", onUp as EventListener);
    if (use) canvas.addEventListener("wheel", onWheel, { passive: false }); else canvas.removeEventListener("wheel", onWheel);
    canvas[f]("contextmenu", noMenu); window[f]("keydown", onKey as EventListener); window[f]("keyup", onKey as EventListener);
    canvas.style.cursor = use ? "grab" : "";
  };
  const fly = (dt: number) => {
    if (!held.size) return;
    const h = (...c: string[]) => +c.some((x) => held.has(x)), f = h("KeyW", "ArrowUp") - h("KeyS", "ArrowDown"), r = h("KeyD", "ArrowRight") - h("KeyA", "ArrowLeft"), u = h("KeyE") - h("KeyQ"), v = dt * Math.max(1.6, now.d * 0.9);
    const s = Math.sin(now.yaw), c = Math.cos(now.yaw);
    target.x += (s * f + c * r) * v; target.z += (-c * f + s * r) * v; target.y += u * v; rein();
  };

  /* ---------- in and out ---------- */
  const enter = () => {
    on = true; focus = null; focal = 35;
    // a three-quarter view from behind the rider's shoulder, on the side with more room
    const h = player.heading, room = (a: number) => world.raycast(player.pos.x, player.pos.z, Math.sin(a), -Math.cos(a), 8), side = room(h + Math.PI + 0.6) >= room(h + Math.PI - 0.6) ? -1 : 1;
    target.copy(player.pos).y += 0.95; aim.yaw = h + side * -0.6; aim.tilt = -9 * D; aim.d = 4.6;
    Object.assign(now, aim, { x: target.x, y: target.y, z: target.z });
    // depth of field needs the scene's depth, which light.ts keeps only when it draws contact shade
    const ao = q.ao, level = q.level, draw = light.render;
    if (!q.ao) { q.ao = true; light.retune(); }
    light.render = () => focused(() => draw.call(light));
    undo = () => { light.render = draw; if (q.level === level && q.ao !== ao) { q.ao = ao; light.retune(); } };
    hands(true); cam()?.takeOver(view, 0.7);
  };
  const leave = () => { on = false; hands(false); undo?.(); undo = null; cam()?.release(0.7, view); };

  return {
    name: "photo",
    get focal() { return focal; },
    get focus() { return focus; },
    set(p) { if (p.focal !== undefined) focal = clamp(p.focal, 14, 135); if (p.focus !== undefined) focus = p.focus; },
    async shutter() {
      const W = Math.max(2, canvas.clientWidth), H = Math.max(2, canvas.clientHeight), ratio = renderer.getPixelRatio(), scale = light.scale;
      const most = Math.min(6144, renderer.capabilities.maxTextureSize), big = Math.min(Math.max(1, ratio) * 2, most / Math.max(W, H));
      const sheet = document.createElement("canvas");
      try {
        renderer.setPixelRatio(big); renderer.setSize(W, H, false); light.resize(W, H); light.scale = 1;
        // the picture gathers its fine edges from many slightly shifted ones
        for (let i = 0; i < (ctx.q.taa ? 24 : 1); i++) light.render();
        // a narrow white mount, a little deeper below: nothing written on it
        const w = canvas.width, h = canvas.height, b = Math.round(Math.min(w, h) * 0.024);
        sheet.width = w + b * 2; sheet.height = h + Math.round(b * 2.5);
        const g = sheet.getContext("2d")!; g.fillStyle = "#fbfaf7"; g.fillRect(0, 0, sheet.width, sheet.height); g.drawImage(canvas, b, b);
      } finally {
        renderer.setPixelRatio(ratio); renderer.setSize(W, H, false); light.resize(W, H); light.scale = scale; light.render();
      }
      const blob = await new Promise<Blob>((ok, no) => sheet.toBlob((x) => (x ? ok(x) : no(new Error("empty picture"))), "image/png"));
      ctx.bus.emit("photo", { blob });
      return blob;
    },
    update() {
      const photo = rideUI.getState().phase === "photo";
      if (photo !== on) { if (photo) enter(); else leave(); }
      if (on) fly(Math.min(0.1, clock.realDt));
    },
    late() { if (on) { const s = focus ?? middle(); sharp += (s - sharp) * (focus === null ? 1 - Math.exp(-clock.realDt * 9) : 1); } },
    dispose() { if (on) leave(); },
  } satisfies RideModule & PhotoApi;
};
