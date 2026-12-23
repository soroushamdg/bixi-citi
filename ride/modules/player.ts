/**
 * You: the bike, the rider and what your hands do. Physics runs in fixed steps, the picture is blended between them.
 *
 * For other modules: `ctx.get<PlayerApi>("player")` (types below), and `ctx.player` for where the bike is.
 */
import * as THREE from "three";
import { rideUI } from "@/lib/ride/store";
import { SURF } from "@/lib/ride/format";
import type { Hit, ModuleFactory, RideModule } from "../core/types";
import { createBixi, type Bixi } from "../models/bixi";
import { loadRider, type Rider } from "../models/rider";
import { createManners, createTrack, leanFor, pace, steerFor, type InTheWay, type SpeedProfile, type Track, type TrackPoint } from "../player/autopilot";
import { createInput, input, type Look, type Press } from "../player/input";
import { createPhysics, NO_CONTROLS, STEP, wrap, type Sim } from "../player/physics";
import { isParked } from "../traffic/parked";
import type { RiderPose } from "../player/pose";

export { input };
export type { SpeedProfile };

export interface AutopilotOptions {
  /** the rider's own steering or brake ends it (default true) */
  interrupt?: boolean;
  /** start this many metres along */
  from?: number;
  onEnd?(why: "arrived" | "rider" | "stopped"): void;
}
export interface Autopilot { readonly metres: number; readonly length: number; readonly active: boolean; /** hold still for a while */ paused: boolean; stop(): void }

export interface PlayerApi {
  /** touch controls: steer −1…1, pedal and brake 0…1 (pedal above 1 stands up) */
  input(i: Partial<typeof input>): void;
  /** glides into a dock (or anywhere) in half a second and holds the bike there, one foot down; `pos` is midway between the wheels */
  lock(pos: { x: number; z: number }, heading: number): void;
  /** hands the bike back; `back` rolls it out that many metres first */
  unlock(back?: number): void;
  readonly locked: boolean;
  /** e-bikes are blue, help up to 32 km/h and use their battery (0…1) */
  setBike(o: { ebike?: boolean; number?: number; battery?: number }): void;
  readonly bike: { ebike: boolean; number: number; battery: number; assist: number };
  /** rides along x, z pairs; speed in m/s: a number, one per point, or a function of metres. null when the path is too short */
  autopilot(path: ArrayLike<number>, speed?: SpeedProfile, o?: AutopilotOptions): Autopilot | null;
  /** back to the nearest street, facing along it (key R) */
  reset(): void;
  ring(): void;
  /** the live simulation, read only */
  readonly sim: Sim;
  /** what the camera asks for and what it tells: where the rider looks (relative to the bike), and whether we see through their eyes */
  readonly look: Look;
  readonly gaze: { yaw: number; pitch: number; first: boolean };
  readonly onView: Set<() => void>;
  /** hide bike and rider */
  visible: boolean;
}

/** what is blended between two physics steps */
const BLEND = ["x", "y", "z", "slip", "lean", "steer", "pitch", "wheelie", "dip"] as const;
const NONE: Hit[] = [];
const PIVOT = 0.56, AXLE = 0.33;

export const createPlayer: ModuleFactory = (ctx) => {
  const { world, bus, clock, player } = ctx;
  /* most of the street is empty: walls are only asked about when something is close */
  let close = true;
  const ground = {
    surfaceAt: (x: number, z: number) => world.surfaceAt(x, z),
    collide: (x: number, z: number, r: number, y?: number) => (close ? world.collide(x, z, r, y) : NONE),
  };
  const phys = createPhysics(ground, (k, e) => {
    const pos = player.pos;
    if (k === "trick") {
      const t = e as unknown as { name: string; score: number }, best = rideUI.getState().tricks;
      bus.emit("trick", t);
      if (t.score > (best[t.name] ?? 0)) rideUI.setState({ tricks: { ...best, [t.name]: t.score } });
    } else bus.emit(k, { ...e, pos } as never);
  });

  const root = new THREE.Group(), tilt = new THREE.Group();
  root.name = "player"; root.rotation.order = "YXZ"; root.add(tilt);
  let rider: Rider | null = null;
  const onView = new Set<() => void>(), gaze = { yaw: 0, pitch: 0, first: false };
  const pose: RiderPose = {}, prev = { ...phys.s }, now = { ...phys.s };
  let acc = 0, rung = 99, roll = 0, rollR = 0, metres = 0, saved = 0, hole = 40, shownFirst = false, headYaw = 0, headPitch = 0, number = 4217;
  const bixi: Bixi = createBixi({ light: ctx.light, detail: ctx.q.mobile ? 0.5 : 1, number });
  let safe: { x: number; z: number; heading: number } | null = null;

  /* held in place: a glide from a to b */
  let locked = false, glide = 1, glideT = 0.5, freeAfter = false;
  const a = { x: 0, z: 0, h: 0 }, b = { x: 0, z: 0, h: 0 };
  /* riding by itself */
  let auto: (Autopilot & { track: Track; m: number; v: number; o: AutopilotOptions; manners: ReturnType<typeof createManners>; nudge: number }) | null = null;
  const inWay: InTheWay[] = [];
  const tp: TrackPoint = { x: 0, z: 0, heading: 0, curve: 0 };

  const keep = () => { Object.assign(prev, phys.s); Object.assign(now, phys.s); };
  const place = (x: number, z: number, heading: number) => { phys.place(x, z, heading); keep(); acc = 0; };
  const endAuto = (why: "arrived" | "rider" | "stopped") => { const p = auto; if (!p) return; auto = null; p.o.onEnd?.(why); };

  /** one step along the line: the same state as the physics, so everything downstream looks alike */
  const follow = (dt: number) => {
    const p = auto!, s = phys.s;
    p.v = pace(p.v, p.paused || p.manners.blocked ? 0 : Math.max(0.35, p.track.limit(p.m)), dt);
    const v0 = s.v;
    p.m = Math.min(p.track.length, p.m + p.v * dt);
    p.track.at(p.m, tp);
    tp.x += Math.cos(tp.heading) * p.manners.side; tp.z += Math.sin(tp.heading) * p.manners.side;
    // joins the line softly from wherever the bike was
    const k = 1 - Math.exp(-dt * (1.2 + p.v * 1.4));
    s.x += (tp.x - s.x) * k; s.z += (tp.z - s.z) * k;
    const hx = Math.sin(tp.heading), hz = -Math.cos(tp.heading);
    s.x += hx * p.v * dt * (1 - k); s.z += hz * p.v * dt * (1 - k);
    s.heading = wrap(s.heading + wrap(tp.heading - s.heading) * Math.min(1, dt * 9));
    s.v = p.v; s.slip = s.wheelie = s.wheelieV = 0; s.airborne = false; s.stagger = s.swing = 0;
    s.accel += ((p.v - v0) / dt - s.accel) * 0.05;
    const ease = 1 - Math.exp(-dt * 6), still = p.v < 0.2;
    s.lean += (leanFor(p.v, tp.curve) - 0.115 * s.foot - s.lean) * ease; s.steer += (steerFor(tp.curve) * 1.15 - s.steer) * ease;
    s.foot += ((still ? 1 : 0) - s.foot) * ease; s.stand += (0 - s.stand) * ease; s.noHands += (0 - s.noHands) * ease;
    const slow = p.v > p.track.limit(p.m + p.v) + 0.4 || p.manners.blocked;
    s.brakeF += ((slow ? 0.35 : 0) - s.brakeF) * ease; s.brakeR = s.brakeF;
    s.cadence += ((slow || still ? 0 : Math.min(8.4, Math.max(3.2, (p.v / 4.4) * 2 * Math.PI))) - s.cadence) * ease;
    s.crank = (s.crank + s.cadence * dt) % (2 * Math.PI);
    const sh = Math.sin(s.heading) * PIVOT, ch = -Math.cos(s.heading) * PIVOT, f = world.surfaceAt(s.x + sh, s.z + ch), r = world.surfaceAt(s.x - sh, s.z - ch);
    s.y += ((f.y + r.y) / 2 - s.y) * (1 - Math.exp(-dt * 40)); s.vy = 0;
    s.pitch += (Math.atan2(f.y - r.y, PIVOT * 2) - s.pitch) * (1 - Math.exp(-dt * 16));
    s.dip += (0 - s.dip) * ease; s.dipV = 0;
    if (f.s !== s.surface) { bus.emit("surface", { from: s.surface, to: f.s }); s.surface = f.s; }
    if (p.m >= p.track.length - 0.12) { s.v = 0; endAuto("arrived"); }
  };

  const reset = () => {
    endAuto("rider");
    const s = phys.s, g = ctx.graph, hit = g.nearest(s.x, s.z, 160, (e) => { const c = g.file.e[e][2]; return c >= 1 && c <= 7; });
    let to: { x: number; z: number; heading: number } | null = null;
    if (hit) {
      const l = g.line(hit.edge), e = g.file.e[hit.edge];
      let run = 0, i = 2;
      for (; i < l.length - 2; i += 2) { const d = Math.hypot(l[i] - l[i - 2], l[i + 1] - l[i - 1]); if (run + d >= hit.at) break; run += d; }
      if (l.length >= 4) {
        const dx = l[i] - l[i - 2], dz = l[i + 1] - l[i - 1], L = Math.hypot(dx, dz) || 1, t = Math.min(1, Math.max(0, (hit.at - run) / L));
        // the way you were facing, unless the street only goes the other way; then keep right
        const way = e[4] !== 0 ? e[4] : dx * Math.sin(s.heading) - dz * Math.cos(s.heading) >= 0 ? 1 : -1, ux = (dx / L) * way, uz = (dz / L) * way, off = Math.min(2.6, e[8] / 45);
        to = { x: l[i - 2] + dx * t - uz * off, z: l[i - 1] + dz * t + ux * off, heading: Math.atan2(ux, -uz) };
        if (world.collide(to.x, to.z, 0.5, s.y + 0.2).length) { to.x += uz * off; to.z -= ux * off; }
      }
    }
    to ??= safe ?? { x: s.x, z: s.z, heading: s.heading };
    // last resort: step outwards until nothing is in the way
    for (let r = 1; r < 24 && world.collide(to.x, to.z, 0.5).length; r++) { to = { ...to, x: to.x + Math.cos(r * 2.4) * r * 0.5, z: to.z + Math.sin(r * 2.4) * r * 0.5 }; }
    player.teleport(to.x, to.z, to.heading);
  };
  const ring = () => { if (rung < 0.12) return; rung = 0; bus.emit("bell", { pos: player.pos }); };
  const keys = createInput(ctx.canvas, (p: Press) => {
    if (p === "bell") ring();
    else if (p === "view") onView.forEach((f) => f());
    else if (!locked) reset();
  });
  const offs = [bus.on("teleport", ({ x, z }) => { endAuto("stopped"); locked = false; glide = 1; place(x, z, player.heading); })];

  const api = {
    input(i: Partial<typeof input>) { Object.assign(input, i); },
    lock(pos: { x: number; z: number }, heading: number) {
      endAuto("stopped");
      a.x = phys.s.x; a.z = phys.s.z; a.h = phys.s.heading; b.x = pos.x; b.z = pos.z; b.h = a.h + wrap(heading - a.h);
      locked = true; freeAfter = false; glide = 0; glideT = 0.5;
    },
    unlock(back = 0) {
      if (!locked) return;
      if (back <= 0) { locked = false; glide = 1; place(phys.s.x, phys.s.z, phys.s.heading); return; }
      a.x = phys.s.x; a.z = phys.s.z; a.h = b.h = phys.s.heading; b.x = a.x - Math.sin(a.h) * back; b.z = a.z + Math.cos(a.h) * back;
      glide = 0; glideT = 0.5 + back * 0.45; freeAfter = true;
    },
    get locked() { return locked; },
    setBike(o: { ebike?: boolean; number?: number; battery?: number }) {
      number = o.number ?? number;
      if (o.battery !== undefined) phys.s.battery = o.battery;
      const ebike = o.ebike ?? bixi.ebike;
      phys.configure({ ebike }); bixi.dress({ ebike, number });
    },
    get bike() { return { ebike: bixi.ebike, number, battery: phys.s.battery, assist: phys.s.assist }; },
    autopilot(path: ArrayLike<number>, speed: SpeedProfile = 5.6, o: AutopilotOptions = {}): Autopilot | null {
      const track = createTrack(path, speed);
      if (!track) return null;
      endAuto("stopped");
      if (locked) api.unlock();
      const from = Math.min(Math.max(0, o.from ?? 0), track.length - 0.5);
      const p = {
        track, m: from, v: Math.max(0, phys.s.v), o, manners: createManners(), nudge: 0, paused: false,
        get metres() { return p.m; }, length: track.length, get active(): boolean { return auto === p; },
        stop() { if (auto === p) endAuto("stopped"); },
      };
      track.at(from, tp);
      // too far to ride there: start on the line
      if (Math.hypot(tp.x - phys.s.x, tp.z - phys.s.z) > 6) { player.teleport(tp.x, tp.z, tp.heading); p.v = 0; }
      auto = p;
      return p;
    },
    reset, ring,
    get sim() { return phys.s; },
    look: keys.look, gaze, onView,
    get visible() { return root.visible; }, set visible(v: boolean) { root.visible = v; },
  } satisfies PlayerApi;

  const show = (dt: number) => {
    const s = phys.s, k = acc / STEP, n = now, unit = ctx.settings().units;
    for (const f of BLEND) n[f] = prev[f] + (s[f] - prev[f]) * k;
    const heading = wrap(prev.heading + wrap(s.heading - prev.heading) * k), path = heading - n.slip;
    let turn = s.crank - prev.crank; if (turn < -Math.PI) turn += 2 * Math.PI;
    const crank = prev.crank + turn * k, speed = s.v;
    player.pos.set(n.x, n.y, n.z);
    player.vel.set(Math.sin(path) * speed, s.airborne ? s.vy : 0, -Math.cos(path) * speed);
    player.heading = heading; player.speed = speed; player.lean = n.lean; player.steer = n.steer; player.pitch = n.pitch; player.wheelie = n.wheelie;
    player.crank = crank; player.cadence = s.cadence; player.airborne = s.airborne; player.surface = s.surface;

    /* the frame hums on rough ground */
    const hum = Math.min(1, Math.abs(speed) / 7) * s.rough, buzz = hum * 0.0028 * Math.sin(clock.t * 97) * Math.sin(clock.t * 61);
    root.position.set(n.x, n.y + buzz, n.z);
    root.rotation.set(n.pitch, -heading, -n.lean);
    // a wheelie turns about the back axle, a stoppie about the front one
    const w = n.wheelie, pz = w >= 0 ? PIVOT : -PIVOT, c = Math.cos(w), sn = Math.sin(w);
    tilt.rotation.x = w; tilt.position.set(0, AXLE - (AXLE * c - pz * sn), pz - (AXLE * sn + pz * c));

    roll = (roll - (speed * dt) / AXLE) % (2 * Math.PI);
    if (!(keys.c.skid && s.skidding)) rollR = (rollR - (speed * dt) / AXLE) % (2 * Math.PI);
    bixi.nodes.front.rotation.x = roll; bixi.nodes.rear.rotation.x = rollR;
    bixi.setSteer(n.steer); bixi.setCrank(crank); bixi.setLevers(s.brakeF, s.brakeR); bixi.setStand(0);
    rung += dt; bixi.setBell(rung);
    const night = ctx.light.night.value, blink = Math.abs(speed) < 0.4 ? (clock.t * 1.6) % 1 < 0.5 ? 1 : 0.08 : 1;
    bixi.setLamps((0.9 + 2.6 * night) * blink, (0.75 - 0.3 * night) * blink);
    if (night > 0.3) ctx.light.flash(n.x - Math.sin(heading) * 0.85, n.y + 0.5, n.z + Math.cos(heading) * 0.85, 0.07 * night * blink, 0.003 * blink, 0.002 * blink, 3);
    bixi.display.set({ speed: Math.abs(speed) * (unit === "mph" ? 2.23694 : 3.6), unit: unit === "mph" ? "mph" : "km/h", minute: clock.minute, battery: s.battery, ebike: bixi.ebike, assist: s.assist });

    if (rider) {
      if (gaze.first !== shownFirst) rider.setFirstPerson((shownFirst = gaze.first));
      // the head follows the eyes, a little later
      const e = 1 - Math.exp(-dt * 9);
      headYaw += (THREE.MathUtils.clamp(gaze.yaw, -1.25, 1.25) - headYaw) * e; headPitch += (THREE.MathUtils.clamp(gaze.pitch, -0.6, 0.5) - headPitch) * e;
      pose.crank = crank; pose.cadence = s.cadence; pose.steer = n.steer; pose.stand = Math.min(1, s.stand + Math.max(0, w) * 0.4); pose.footDown = s.foot; pose.lean = n.lean; pose.noHands = s.noHands;
      pose.brakeF = s.brakeF; pose.brakeR = s.brakeR; pose.bell = Math.max(0, 1 - Math.abs(rung - 0.09) / 0.16); pose.yaw = headYaw; pose.pitch = headPitch;
      pose.dip = n.dip + s.charge * 0.05; pose.first = shownFirst; pose.t = clock.t; pose.sway = s.swing;
      rider.pose(pose);
    }
  };

  // assigned onto the api, not spread: its getters stay live
  return Object.assign(api, {
    name: "player",
    async init(progress: (p: number) => void) {
      tilt.add(bixi.root); ctx.scene.add(root);
      root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = o.receiveShadow = true; } });
      phys.configure({ season: ctx.season() });
      progress(0.4);
      rider = await loadRider({ light: ctx.light, season: ctx.season() });
      tilt.add(rider.root);
      progress(1);
    },
    update() {
      const dt = clock.dt, s0 = phys.s, phase = rideUI.getState().phase;
      keys.read();
      const c = phase === "ride" ? keys.c : idle;
      player.riding = phase === "ride" && !locked;
      if (locked) {
        if (glide < 1 && dt > 0) {
          glide = Math.min(1, glide + dt / glideT);
          const k = glide * glide * (3 - 2 * glide), x0 = s0.x, z0 = s0.z;
          phys.place(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k, a.h + (b.h - a.h) * k);
          phys.s.v = (Math.hypot(phys.s.x - x0, phys.s.z - z0) / dt) * (freeAfter ? -1 : 1);
          phys.s.foot = 1;
          if (glide === 1) { phys.s.v = 0; if (freeAfter) locked = false; }
        }
        phys.s.lean += (-0.03 - phys.s.lean) * Math.min(1, dt * 5);
        keep(); acc = 0;
      } else if (dt > 0) {
        close = world.collide(s0.x, s0.z, 1.1 + Math.abs(s0.v) * dt * 1.3, s0.y - 0.5).length > 0;
        if (auto) {
          const p: NonNullable<typeof auto> = auto, ahead = 1.4 + p.v * 0.9;
          const rx = Math.cos(s0.heading), rz = Math.sin(s0.heading);
          inWay.length = 0;
          for (let d = 1.3; d <= ahead + 0.6; d += 1.1) for (const h of world.collide(s0.x + rz * d, s0.z - rx * d, 0.4, s0.y + 0.3)) {
            if (h.kind !== "car" && h.kind !== "person") continue;
            // straight behind something: past it on the left
            const over = (h.nx * rx + h.nz * rz) * h.depth;
            inWay.push({ still: h.kind === "car" && isParked(h.ref), push: Math.abs(over) < 0.03 ? -0.4 : over });
          }
          p.manners.read(inWay, dt);
          p.nudge = Math.abs(c.steer) > 0.3 || c.brake > 0.3 ? p.nudge + dt : 0;
          if (p.nudge > 0.15 && p.o.interrupt !== false) endAuto("rider");
        }
        acc += dt;
        while (acc >= STEP) {
          acc -= STEP;
          Object.assign(prev, phys.s);
          if (auto) follow(STEP); else phys.step(c, STEP);
          const v = Math.abs(phys.s.v) * STEP; metres += v; hole -= v;
          // it is Montréal: now and then there is a pothole
          if (hole < 0) { hole = 60 + Math.random() * 260; if (!phys.s.airborne && (phys.s.surface === SURF.road || phys.s.surface === SURF.alley) && Math.abs(phys.s.v) > 3) phys.bump(0.35 + Math.random() * 0.4); }
        }
        const s = phys.s;
        if (s.surface === SURF.road || s.surface === SURF.bikeway) { if (!close && !s.airborne) { safe ??= { x: 0, z: 0, heading: 0 }; safe.x = s.x; safe.z = s.z; safe.heading = s.heading; } }
        if (metres > 5 && clock.t - saved > 1) { saved = clock.t; const add = metres; metres = 0; rideUI.setState((u) => ({ metres: u.metres + add })); }
      }
      show(dt);
    },
    retune() { phys.configure({ season: ctx.season() }); rider?.dress(ctx.season()); },
    dispose() { offs.forEach((f) => f()); keys.dispose(); bixi.dispose(); rider?.dispose(); ctx.scene.remove(root); },
  } satisfies RideModule);
};

/** on the map or in the data the bike rolls to a stop by itself */
const idle = { ...NO_CONTROLS, brake: 0.45 };
