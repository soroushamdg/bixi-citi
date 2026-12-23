/**
 * The eyes: over the handlebars, or behind the bike on a soft arm. Any module may borrow the camera:
 *
 *   const cam = ctx.get<CameraApi>("camera")!;
 *   cam.takeOver((v, dt) => { v.pos.set(…); v.quat.…; v.fov = 50; }, 1.2);   // blends over 1.2 s, runs every frame
 *   cam.release(0.8);                                                         // blends back to the ride
 */
import * as THREE from "three";
import { rideUI, setSetting } from "@/lib/ride/store";
import type { ModuleFactory, RideModule } from "../core/types";
import type { PlayerApi } from "./player";

export interface View { pos: THREE.Vector3; quat: THREE.Quaternion; fov: number }
export type ViewFn = (v: View, realDt: number) => void;
export interface CameraApi {
  /** `fn` starts from the present view and fills it in each frame, also while the ride is paused */
  takeOver(fn: ViewFn, blend?: number): void;
  /** back to the rider; pass the function given to takeOver to release only if it is still in charge */
  release(blend?: number, fn?: ViewFn): void;
  readonly taken: boolean;
  /** jump to the end of any blend */
  cut(): void;
}

const D = Math.PI / 180, { clamp, lerp, smoothstep } = THREE.MathUtils;
const wrap = (a: number) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI, soft = (t: number) => t * t * (3 - 2 * t);
const view = (): View => ({ pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 70 });
/** eyes over the saddle, bike space; how far down they look */
const EYE = { y: 1.47, z: 0.40, pitch: -12 * D, fov: 72 }, ARM = { len: 3.5, up: 1.22, pitch: -11 * D, fov: 58 };

export const createCamera: ModuleFactory = (ctx) => {
  const { camera, clock, player, world } = ctx, me = () => ctx.get<PlayerApi>("player");
  const calmQ = matchMedia("(prefers-reduced-motion: reduce)");
  const own = view(), from = view(), over = view(), eye = new THREE.Vector3(), e = new THREE.Euler(0, 0, 0, "YXZ");
  let taker: ViewFn | null = null, t = 1, T = 1;
  let behind = ctx.settings().view === "behind" ? 1 : 0, yaw = 0, pitch = 0, idle = 9, back = 0, lead = 0, follow = 0, arm = ARM.len, zoom = 1, eyeY = 0, orbitY = 0, roll = 0, wide = 0, stand = 0, fresh = true, offView: (() => void) | null = null;

  const snap = () => { fresh = true; t = 1; };
  const switchTo = (fn: ViewFn | null, blend: number) => {
    from.pos.copy(camera.position); from.quat.copy(camera.quaternion); from.fov = camera.fov;
    over.pos.copy(from.pos); over.quat.copy(from.quat); over.fov = from.fov;
    taker = fn; T = Math.max(1e-3, calmQ.matches ? Math.min(blend, 0.25) : blend); t = blend > 0 ? 0 : 1;
  };

  /* before Start: high behind the bike, looking down the street; then down to the saddle */
  let opening = false;
  const waiting: ViewFn = (v) => {
    const s = calmQ.matches ? 0 : Math.sin(clock.real * 0.09) * 0.16, h = player.heading + s, dx = -Math.sin(h), dz = Math.cos(h);
    const far = clamp(world.raycast(player.pos.x, player.pos.z, dx, dz, 46) - 3, 6, 40);
    v.pos.set(player.pos.x + dx * far, player.pos.y + 24, player.pos.z + dz * far);
    v.quat.setFromEuler(e.set(-Math.atan2(22, far + 34), -h, 0)); v.fov = 52;
  };

  const ride = (dt: number) => {
    const p = me(), s = p?.sim, look = p?.look, calm = calmQ.matches, ease = (r: number) => (fresh ? 1 : 1 - Math.exp(-r * dt)), speed = player.speed, fast = Math.abs(speed);
    const inHand = rideUI.getState().phase === "ride";
    /* looking about */
    if (look && inHand) {
      const k = 0.0042 * (camera.fov / 70), stick = Math.abs(look.x) + Math.abs(look.y) > 0.02;
      yaw += look.dx * -k + look.x * 2.6 * dt; pitch += look.dy * k - look.y * 1.6 * dt;
      zoom = clamp(zoom * 1.12 ** look.zoom, 0.55, 2.6);
      idle = look.dragging || stick || look.dx || look.dy ? 0 : idle + dt;
      const limit = lerp(2.35, 99, behind);
      yaw = clamp(yaw, -limit, limit); pitch = clamp(pitch, -58 * D, 62 * D);
      // back to the road by itself, once you ride on
      if (idle > 1.4 && fast > 1) { const r = 1 - Math.exp(-1.9 * dt * smoothstep(idle, 1.4, 2.4)); yaw -= wrap(yaw) * r; pitch -= pitch * r; if (Math.abs(yaw) > Math.PI) yaw = wrap(yaw); }
      back += ((look.back ? 1 : 0) - back) * ease(calm ? 40 : 11);
    }
    behind += ((ctx.settings().view === "behind" ? 1 : 0) - behind) * ease(calm ? 40 : 4.6);
    if (behind < 0.002) behind = 0; else if (behind > 0.998) behind = 1;
    const k = soft(behind), h = player.heading, sh = Math.sin(h), ch = -Math.cos(h), { x, y, z } = player.pos;

    /* over the bars: the head stays level, the gaze goes where the turn goes */
    const turn = fast > 0.5 ? clamp((9.81 * Math.tan(player.lean)) / Math.max(2.5, fast), -1.2, 1.2) : player.steer * 0.4;
    lead += (clamp(turn * 0.34, -0.4, 0.4) * (calm ? 0.5 : 1) - lead) * ease(3.6);
    eyeY = fresh ? y : clamp(eyeY + (y - eyeY) * ease(player.airborne ? 30 : 17), y - 0.1, y + 0.1);
    stand += ((s?.stand ?? 0) - stand) * ease(7);
    wide += ((calm ? 0 : smoothstep(fast, 4, 15) * 8) - wide) * ease(1.5);
    roll += ((calm ? 0 : -player.lean * 0.30 - (s?.swing ?? 0) * 0.05) - roll) * ease(8);
    const work = Math.min(1, player.cadence / 7) * (calm ? 0 : 1), bob = Math.sin(player.crank * 2) * 0.0022 * work * (1 + stand * 3), side = Math.sin(player.crank) * 0.003 * work * (1 + stand * 3);
    const up = EYE.y + stand * 0.07 - (s?.dip ?? 0) * 0.5 + bob, along = -EYE.z + stand * 0.02 + Math.max(0, player.wheelie) * -0.25, across = Math.sin(player.lean) * 0.8 + side;
    eye.set(x + sh * along - ch * across, eyeY + up + Math.sin(player.pitch) * along + Math.max(0, player.wheelie) * 0.1, z + ch * along + sh * across);
    const eYaw = lead + yaw + back * 2.55 * (yaw + lead > 0.05 ? 1 : -1), ePitch = (EYE.pitch - stand * 4 * D) * (1 - back * 0.6) + pitch + player.pitch * 0.75;
    // looking round moves the head as a neck does
    eye.x += sh * -0.06 * (1 - Math.cos(eYaw)) - ch * Math.sin(eYaw) * 0.09; eye.z += ch * -0.06 * (1 - Math.cos(eYaw)) + sh * Math.sin(eYaw) * 0.09;

    /* behind: an arm that swings after the bike */
    const path = s ? Math.atan2(player.vel.x, -player.vel.z) : h, wantH = speed > 1 ? h + wrap(path - h) * 0.7 : h;
    follow = fresh ? wantH : wrap(follow + wrap(wantH - follow) * ease(1.6 + Math.min(4, fast * 0.6)));
    orbitY = fresh ? y : orbitY + (y - orbitY) * ease(player.airborne ? 5 : 11);
    const oYaw = follow + yaw + back * Math.PI, oPitch = clamp(ARM.pitch + pitch * 0.9 + player.pitch * 0.55, -80 * D, 24 * D), want = ARM.len * zoom * (1 + (calm ? 0 : smoothstep(fast, 5, 16) * 0.14));
    const dx = Math.sin(oYaw) * Math.cos(oPitch), dy = Math.sin(oPitch), dz = -Math.cos(oYaw) * Math.cos(oPitch), flat = Math.max(0.05, Math.cos(oPitch));
    let free = want;
    if (k > 0) {
      // three rays, so a corner does not cut in from the side
      for (let i = -1; i <= 1; i++) { const a = i * 0.13, rx = -(Math.sin(oYaw + a)), rz = Math.cos(oYaw + a); free = Math.min(free, (world.raycast(x, z, rx, rz, want + 0.6) - 0.35) / flat); }
      free = Math.max(0.9, free);
    }
    arm = fresh || free < arm ? lerp(arm, free, fresh ? 1 : ease(22)) : arm + (free - arm) * ease(2.2);
    const ox = x - dx * arm, oz = z - dz * arm; let oy = orbitY + ARM.up - dy * arm;
    if (k > 0) oy = Math.max(oy, world.surfaceAt(ox, oz).y + 0.3);

    /* one into the other, over the shoulder rather than through the head */
    own.pos.set(lerp(eye.x, ox, k), lerp(eye.y, oy, k) + Math.sin(k * Math.PI) * 0.28, lerp(eye.z, oz, k));
    const cy = h + eYaw, a = cy + wrap(oYaw - cy) * k;
    own.quat.setFromEuler(e.set(clamp(lerp(ePitch, oPitch, k), -1.45, 1.45), -a, roll * (1 - k * 0.75)));
    // tall windows would see a slit: widen upwards
    const tall = (2 * Math.atan(Math.tan(27 * D) / Math.max(0.3, camera.aspect))) / D;
    own.fov = Math.min(96, Math.max(lerp(EYE.fov, ARM.fov, k), tall) + wide);
    if (p) { p.gaze.yaw = wrap(eYaw) * (1 - k) + (lead * 1.6 + clamp(wrap(yaw), -1, 1) * 0.5) * k; p.gaze.pitch = lerp(ePitch * 0.5, pitch * 0.2, k); }
    fresh = false;
  };

  const off = ctx.bus.on("teleport", () => { fresh = true; yaw = pitch = 0; idle = 9; });
  const api: CameraApi = {
    takeOver: (fn, blend = 0.8) => switchTo(fn, blend),
    release(blend = 0.8, fn) { if (taker && (!fn || fn === taker)) switchTo(null, blend); },
    get taken() { return !!taker; },
    cut: snap,
  };
  return Object.assign(api, {
    name: "camera",
    update() {
      const phase = rideUI.getState().phase, dt = Math.min(0.1, clock.realDt), p = me();
      if (!offView && p) { const f = () => setSetting("view", ctx.settings().view === "behind" ? "handlebars" : "behind"); p.onView.add(f); offView = () => p.onView.delete(f); }
      if (phase === "loading" && !opening && !taker) { opening = true; switchTo(waiting, 0); }
      else if (phase !== "loading" && opening) { opening = false; if (taker === waiting) switchTo(null, calmQ.matches ? 0 : 2.8); }
      ride(dt);
      let to = own;
      if (taker) { taker(over, dt); to = over; }
      if (t < 1) {
        t = Math.min(1, t + dt / T);
        const k = soft(soft(t));
        camera.position.lerpVectors(from.pos, to.pos, k); camera.quaternion.slerpQuaternions(from.quat, to.quat, k); camera.fov = lerp(from.fov, to.fov, k);
      } else { camera.position.copy(to.pos); camera.quaternion.copy(to.quat); camera.fov = to.fov; }
      camera.updateProjectionMatrix();
      // inside the rider's head there is no head
      if (p) p.gaze.first = camera.position.distanceTo(eye) < (p.gaze.first ? 0.5 : 0.42);
    },
    dispose() { off(); offView?.(); },
  } satisfies RideModule);
};
