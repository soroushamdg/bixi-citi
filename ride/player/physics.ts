/**
 * How the bike moves. Pure: numbers in, numbers out, fixed steps of 1/120 s, no three.js and no DOM, so tests can ride
 * it for minutes in milliseconds. Real forces where they are felt (pedal power, air, rolling, slope, brakes, grip) and a
 * calm hand on everything that would throw a rider off.
 */
import { SURF, type Surf } from "../../lib/ride/format";
import type { Season } from "@/lib/ride/store";
import type { Hit, RideEvents } from "../core/types";

export const STEP = 1 / 120, G = 9.81, WHEELBASE = 1.12;

export interface Ground {
  surfaceAt(x: number, z: number): { y: number; s: Surf };
  collide(x: number, z: number, r: number, y?: number, skip?: number): Hit[];
}
export interface Controls {
  /** 0…1; −1…1, right positive */
  pedal: number; steer: number; brake: number;
  sprint: boolean; hop: boolean; skid: boolean; wheelie: boolean; noHands: boolean;
}
export const NO_CONTROLS: Controls = { pedal: 0, steer: 0, brake: 0, sprint: false, hop: false, skid: false, wheelie: false, noHands: false };
export type Emit = <K extends "hop" | "land" | "crash" | "skid" | "surface" | "trick">(k: K, e: Omit<RideEvents[K], "pos">) => void;

/** rolling resistance, grip, roughness (0…1) by surface */
const TABLE: Record<Surf, [crr: number, mu: number, rough: number]> = {
  [SURF.none]: [0.030, 0.55, 0.45], [SURF.road]: [0.0070, 0.85, 0.06], [SURF.sidewalk]: [0.0080, 0.80, 0.10], [SURF.island]: [0.0090, 0.80, 0.12],
  [SURF.alley]: [0.0110, 0.76, 0.42], [SURF.greenAlley]: [0.0170, 0.66, 0.55], [SURF.bikeway]: [0.0062, 0.86, 0.03], [SURF.path]: [0.0125, 0.64, 0.22],
  [SURF.plaza]: [0.0100, 0.74, 0.34], [SURF.grass]: [0.042, 0.50, 0.50], [SURF.parking]: [0.0075, 0.83, 0.08], [SURF.water]: [0.25, 0.4, 0.1],
  [SURF.wood]: [0.050, 0.46, 0.70], [SURF.sand]: [0.105, 0.36, 0.30], [SURF.pitch]: [0.033, 0.56, 0.25], [SURF.rail]: [0.020, 0.55, 0.85],
};
const PLOUGHED = new Set<Surf>([SURF.road, SURF.bikeway, SURF.parking]);
export function footing(s: Surf, season: Season, wet = 0): { crr: number; mu: number; rough: number } {
  let [crr, mu, rough] = TABLE[s] ?? TABLE[0];
  if (season === "autumn") mu *= PLOUGHED.has(s) ? 0.96 : 0.88; // leaves
  if (season === "winter") { const main = PLOUGHED.has(s); crr += main ? 0.004 : 0.022; mu *= main ? 0.66 : 0.52; rough *= main ? 1.2 : 0.7; }
  return { crr, mu: mu * (1 - 0.22 * wet), rough };
}

/** metres per turn of the cranks: a 7-speed hub on the classic, 3 wide steps on the e-bike */
const GEARS = { classic: [2.2, 2.7, 3.2, 3.8, 4.5, 5.3, 6.2], ebike: [3.0, 4.4, 6.4] };
export const BIKE = {
  classic: { mass: 95, cda: 0.55, power: 205, sprint: 455, assist: 0 },
  ebike: { mass: 106, cda: 0.56, power: 185, sprint: 430, assist: 330 },
  /** the motor stops helping here, as the law says */
  assistTo: 32 / 3.6,
} as const;

export interface Sim {
  x: number; y: number; z: number;
  /** where the bike points, and how far its path swings away from that (skids) */
  heading: number; slip: number;
  /** m/s along its path */
  v: number; vy: number;
  /** −1…1 how much of the possible turn is used, and its rate */
  turn: number; turnV: number;
  lean: number; steer: number; pitch: number; wheelie: number; wheelieV: number;
  crank: number; cadence: number; gear: number; assist: number; battery: number;
  airborne: boolean; air: number; airYaw: number;
  surface: Surf; rough: number; skidding: boolean;
  /** arms and frame giving over a bump, metres down, and its rate */
  dip: number; dipV: number;
  charge: number; stagger: number; swing: number;
  foot: number; noHands: number; brakeF: number; brakeR: number; stand: number;
  /** what the wheels feel this step, m/s² along the path */
  accel: number;
}
export const newSim = (): Sim => ({
  x: 0, y: 0, z: 0, heading: 0, slip: 0, v: 0, vy: 0, turn: 0, turnV: 0, lean: 0, steer: 0, pitch: 0, wheelie: 0, wheelieV: 0, crank: 0.9, cadence: 0, gear: 0, assist: 0, battery: 0.86,
  airborne: false, air: 0, airYaw: 0, surface: SURF.road, rough: 0, skidding: false, dip: 0, dipV: 0, charge: 0, stagger: 0, swing: 0, foot: 1, noHands: 0, brakeF: 0, brakeR: 0, stand: 0, accel: 0,
});

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ease = (v: number, to: number, rate: number, dt: number) => v + (to - v) * (1 - Math.exp(-rate * dt));
export const wrap = (a: number) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
/** the tightest circle at walking pace, and the most a rider dares to lean */
const R_MIN = 1.65, LEAN_MAX = 0.56;
export const maxCurve = (v: number, mu: number) => Math.min(1 / R_MIN, (G * Math.min(Math.tan(LEAN_MAX), mu * 0.72)) / Math.max(0.01, v * v));

export function createPhysics(ground: Ground, emit: Emit) {
  let s = newSim();
  let ebike = false, season: Season = "autumn", wet = 0;
  let hopHeld = false, reverseT = 0, crashCool = 0, stillT = 0, skidT = 0, skidMax = 0, wheelieT = 0, wheelieKind = 0, noHandsT = 0, trackT = 0, kerbHop = false, shift = 0, wheelieLock = false, vGround = 0;
  const trick = (name: string, score: number) => emit("trick", { name, score: Math.round(score) });

  function step(c: Controls, dt = STEP) {
    const B = ebike ? BIKE.ebike : BIKE.classic, f = footing(s.surface, season, wet), speed = Math.abs(s.v);
    s.rough = f.rough;
    const limp = s.stagger > 0 ? 0.35 : 1;
    s.stagger = Math.max(0, s.stagger - dt); crashCool = Math.max(0, crashCool - dt); shift = Math.max(0, shift - dt);

    const sh = Math.sin(s.heading), ch = -Math.cos(s.heading), half = WHEELBASE / 2;
    const gf = ground.surfaceAt(s.x + sh * half, s.z + ch * half), gr = ground.surfaceAt(s.x - sh * half, s.z - ch * half);
    const hy = (gf.y + gr.y) / 2, slope = clamp(Math.atan2(gf.y - gr.y, WHEELBASE), -0.6, 0.6);

    /* pedals and gears */
    const gears = ebike ? GEARS.ebike : GEARS.classic, pedalling = c.pedal > 0 && s.v > -0.4 && !s.airborne && s.stagger < 0.3 ? clamp(c.pedal, 0, 1) : 0;
    const sprint = pedalling > 0 && c.sprint;
    if (shift === 0 && !s.airborne) {
      const rpm = (speed / gears[s.gear]) * 60, up = sprint ? 96 : 80, down = sprint ? 66 : 53;
      if (rpm > up && s.gear < gears.length - 1) { s.gear++; shift = 0.32; } else if (rpm < down && s.gear > 0) { s.gear--; shift = 0.22; }
    }
    const spin = (Math.max(0, s.v) / gears[s.gear]) * 2 * Math.PI;
    s.cadence = ease(s.cadence, pedalling ? Math.max(spin, 1.1) : 0, pedalling ? 9 : 5, dt);
    s.crank = (s.crank + s.cadence * dt) % (2 * Math.PI);
    s.stand = ease(s.stand, (sprint && s.foot < 0.3) || s.airborne || s.charge > 0 ? (sprint ? 1 : 0.55) : 0, 6, dt);
    let drive = 0;
    if (pedalling) {
      const rpm = (spin * 60) / (2 * Math.PI), good = clamp(1 - ((rpm - 78) / 105) ** 2, 0.45, 1), W = (sprint ? B.sprint : B.power) * pedalling * good * (shift > 0.12 ? 0.6 : 1)
        // a harder push away from lights, on the flat only: hills stay hills
        * (1 + 1.7 * clamp(1 - speed / 7.5, 0, 1) * clamp(1 - slope / 0.05, 0, 1));
      // legs press twice a turn: felt at low speed, smooth at high
      const beat = 1 + 0.22 * Math.cos(2 * (s.crank - Math.PI / 2)) * clamp(1 - speed / 7, 0, 1);
      drive = Math.min(W / Math.max(speed, 0.9), sprint ? 300 : 205) * beat;
    }
    let help = 0;
    if (ebike && pedalling && s.battery > 0.001) {
      const fade = clamp((BIKE.assistTo - s.v) / 0.7, 0, 1);
      help = Math.min((B.assist * pedalling) / Math.max(speed, 1.4), 190) * fade;
      s.battery = Math.max(0, s.battery - (help * speed * dt) / 1.8e6);
    }
    s.assist = ease(s.assist, help > 0 ? clamp((help * Math.max(speed, 1.4)) / BIKE.ebike.assist, 0, 1) : 0, 6, dt);

    /* along the path */
    const grip = f.mu * G, balancing = c.wheelie && speed < 1.2 && !pedalling;
    const wantBrake = c.brake * limp, stoppie = c.wheelie && wantBrake > 0.3 && s.v > 1.2 && !s.airborne;
    s.brakeF = ease(s.brakeF, wantBrake, 14, dt); s.brakeR = ease(s.brakeR, Math.max(wantBrake, c.skid ? 1 : 0), 14, dt);
    let a = 0;
    const v0 = s.v;
    if (!s.airborne) {
      const gearDir = Math.sign(s.v);
      a += (Math.min(drive + help, grip * B.mass * 0.6)) / B.mass - G * Math.sin(slope);
      const roll = f.crr * G * Math.cos(slope) + (0.5 * 1.2 * B.cda * (1 - 0.14 * (pedalling ? 0 : clamp(speed / 12, 0, 1))) * s.v * s.v) / B.mass;
      let stop = roll;
      const locked = c.skid && s.v > 0.4;
      if (locked) stop += grip * 0.40 * (1 + 0.5 * Math.min(1, Math.abs(s.slip)));
      stop += Math.min(grip * 0.82, 0.60 * G) * (s.brakeF * 0.68 + (locked ? 0 : s.brakeR * 0.32));
      if (balancing || (speed < 0.25 && !pedalling)) stop += 1.6; // feet and balance hold it on a hill
      // stopping forces never turn the bike round
      const push = a * dt, hold = stop * dt;
      if (Math.abs(s.v + push) <= hold && !pedalling) { a = -s.v / dt; s.v = 0; }
      else { s.v += push - (gearDir || Math.sign(push)) * hold; if (v0 * s.v < 0 && !pedalling) s.v = 0; a = (s.v - v0) / dt; }
      // held brake at a standstill walks the bike back
      reverseT = c.brake > 0.5 && !c.wheelie && !c.pedal && (speed < 0.08 || reverseT > 0.3) ? reverseT + dt : 0;
      if (reverseT > 0.3) { s.v = v0 + (-1.1 - v0) * 6 * dt; a = 0; }
    } else s.v -= ((0.5 * 1.2 * B.cda * s.v * Math.abs(s.v)) / B.mass) * dt;
    s.v = clamp(s.v, -1.5, 23);
    s.accel = ease(s.accel, clamp(a, -9, 5), 10, dt);

    /* balance and turning */
    const hands = 1 - 0.6 * s.noHands, wish = clamp(c.steer, -1, 1) * limp * hands, quick = (s.airborne ? 3 : 7.2 - clamp(speed / 16, 0, 1) * 2.4) * (1 - 0.45 * s.noHands);
    const rate = s.turnV;
    s.turnV += (quick * quick * (wish - s.turn) - 1.75 * quick * s.turnV) * dt;
    s.turn = clamp(s.turn + s.turnV * dt, -1.15, 1.15);
    const top = maxCurve(speed, f.mu), curve = clamp(s.turn, -1, 1) * top;
    const swingOut = c.skid && s.v > 1.2 && !s.airborne;
    if (s.airborne) { const y = s.turn * 2.1 * dt; s.heading += y; s.slip += y; s.airYaw += y; }
    else {
      // the wheels first go a hair the other way: that is how a bike starts to lean
      const path = (curve - rate * top * 0.045 * clamp((speed - 2.5) / 4, 0, 1)) * s.v * dt;
      s.heading += path;
      if (swingOut) {
        const kick = (s.turn * 2.5 + Math.sign(s.slip || s.turn || 1) * 0.10) * clamp(speed / 4, 0.3, 1) * dt;
        if (Math.abs(s.slip + kick) < 1.35) { s.heading += kick; s.slip += kick; }
      } else {
        // tyres bite again: the path swings to where the bike points, and pays for the angle
        const back = s.slip * (1 - Math.exp(-(3.2 + 5 * f.mu) * dt));
        s.v *= 1 - Math.min(0.5, Math.abs(back) * 0.42);
        s.slip -= back;
      }
    }
    s.heading = wrap(s.heading);
    const leanTo = clamp(Math.atan((s.v * s.v * curve) / G), -0.62, 0.62) * (swingOut ? 0.55 : 1) + (swingOut ? s.slip * 0.16 : 0);
    s.lean = ease(s.lean, s.airborne ? s.turn * 0.2 : leanTo - 0.115 * s.foot * (Math.abs(s.v) < 0.6 ? 1 : 0), 13, dt);
    s.steer = ease(s.steer, clamp(Math.atan(WHEELBASE * curve) * 1.15 - rate * 0.05 * clamp(speed / 6, 0, 1) - s.slip * 0.55, -0.75, 0.75) + (balancing ? Math.sin(trackT * 5.2) * 0.09 + Math.sin(trackT * 3.1) * 0.06 : 0), 18, dt);

    /* move, then push out of whatever is there */
    const dir = s.heading - s.slip, dx = Math.sin(dir), dz = -Math.cos(dir), px = s.x, pz = s.z;
    s.x += dx * s.v * dt; s.z += dz * s.v * dt;
    collide(dx, dz, dt);
    if (ground.surfaceAt(s.x + sh * half * Math.sign(s.v || 1), s.z + ch * half * Math.sign(s.v || 1)).s === SURF.water && s.surface !== SURF.water && !s.airborne) { s.x = px; s.z = pz; knock(Math.abs(s.v), "wall"); s.v *= -0.15; }

    /* up and down */
    const g2 = ground.surfaceAt(s.x, s.z), h = s.airborne ? Math.max(g2.y, hy - 0.05) : hy;
    if (c.hop && !s.airborne && s.stagger < 0.2) { hopHeld = true; s.charge = Math.min(1, s.charge + dt / 0.42); }
    const jump = hopHeld && !c.hop && !s.airborne;
    s.vy -= G * dt;
    const fall = s.y + s.vy * dt;
    if (jump) {
      const power = s.charge; hopHeld = false; s.charge = 0;
      s.airborne = true; s.air = 0; s.airYaw = 0; kerbHop = false;
      s.vy = 1.95 + 1.35 * power + Math.max(0, s.v * Math.sin(slope)) * 0.5; s.y = Math.max(s.y, h) + 0.005;
      emit("hop", { power });
    } else if (s.airborne) {
      s.air += dt; s.y = fall; hopHeld = false; s.charge = 0;
      if (g2.y - h > -0.02 && g2.y > vGround + 0.09) kerbHop = true;
      if (s.y <= h && s.vy < 0) land(-s.vy, h);
    } else {
      const climb = (h - s.y) / dt;
      if (fall > h + 0.035 && speed > 2.2) { s.airborne = true; s.air = 0; s.airYaw = 0; s.y = fall; kerbHop = false; }
      else {
        // a kerb: the arms and the tyres take it, the bike loses a little pace
        const jolt = climb - s.vy;
        if (jolt > 0.45) { s.dipV += Math.min(1.1, jolt * 0.35); s.v *= 1 - Math.min(0.02, jolt * 0.004); }
        s.y = h; s.vy = clamp(climb, -1.6, 0.75 + Math.abs(s.v) * Math.max(0, Math.sin(slope)) * 0.5);
        vGround = h;
      }
    }
    s.pitch = ease(s.pitch, s.airborne ? clamp(s.vy * 0.05, -0.16, 0.16) : slope, s.airborne ? 5 : 16, dt);
    s.dipV += (-s.dip * 420 - s.dipV * 24) * dt; s.dip = clamp(s.dip + s.dipV * dt, -0.03, 0.075);

    /* surface under the rider */
    if (g2.s !== s.surface && !s.airborne) { emit("surface", { from: s.surface, to: g2.s }); s.surface = g2.s; }

    /* front wheel up, rear wheel up */
    if (!c.wheelie) wheelieLock = false;
    const lift = c.wheelie && !wheelieLock && s.stagger === 0 && !balancing && !s.airborne;
    if (stoppie) { s.wheelieV += ((-0.52 * clamp(s.v / 4, 0.3, 1) - s.wheelie) * 60 - s.wheelieV * 11) * dt; }
    else if (lift && s.v > 1) {
      // an upside-down pendulum: pulling wins until the balance point, then it runs away
      s.wheelieV += (6.6 - 5.4 * (1 - s.wheelie / 0.80) - s.wheelieV * 2.2 - (c.brake > 0.1 ? 14 : 0)) * dt;
    } else s.wheelieV += (s.wheelie > 0 ? -7.5 * (1.15 - s.wheelie / 0.95) - s.wheelieV * 1.6 : -s.wheelie * 120 - s.wheelieV * 18) * dt;
    s.wheelie += s.wheelieV * dt;
    if (s.wheelie > 1.02) { wheelieLock = true; s.wheelieV = -1.6; s.stagger = 0.7; s.v *= 0.72; s.wheelie = 1.0; wheelieT = 0; emit("crash", { impact: 1.5, with: "prop" }); }
    if (s.wheelie < 0 && !stoppie && s.wheelieV < 0 && s.wheelie > -0.02) { s.wheelie = 0; s.wheelieV = 0; }
    if (s.wheelie <= 0 && s.wheelieV < -0.9 && !stoppie && !s.airborne) { s.dipV += Math.min(0.9, -s.wheelieV * 0.35); s.wheelieV = 0; s.wheelie = 0; }

    /* feet and hands */
    const still = speed < 0.3 && !pedalling && !s.airborne;
    stillT = still ? stillT + dt : 0;
    s.foot = ease(s.foot, (still && stillT > 0.12 && !balancing) || s.v < -0.2 ? 1 : 0, 7, dt);
    const free = c.noHands && speed > 1.6 && s.stagger === 0 && c.brake < 0.1 && !c.hop && !c.skid && !c.wheelie && !s.airborne;
    s.noHands = ease(s.noHands, free ? 1 : 0, 7, dt);
    s.swing = s.stagger > 0 ? Math.sin(s.stagger * 14) * Math.min(1, s.stagger) : ease(s.swing, 0, 8, dt);

    /* what the crowd saw */
    const slide = !s.airborne && ((c.skid && s.v > 1.4) || (Math.abs(s.slip) > 0.22 && s.v > 1.5));
    if (slide !== s.skidding) { s.skidding = slide; emit("skid", { on: slide }); if (!slide) { if (skidT > 0.55) trick(skidMax > 0.75 ? "Powerslide" : "Skid", 40 * skidT + 120 * skidMax); skidT = skidMax = 0; } }
    if (slide) { skidT += dt; skidMax = Math.max(skidMax, Math.abs(s.slip)); }
    const w = s.wheelie > 0.2 ? 1 : s.wheelie < -0.15 ? 2 : 0;
    if (w) { wheelieT += dt; wheelieKind = w; } else if (wheelieT > 0) { if (wheelieT > 0.6 && s.stagger === 0) trick(wheelieKind === 1 ? "Wheelie" : "Stoppie", (wheelieKind === 1 ? 60 : 90) * wheelieT * (1 + wheelieT * 0.15)); wheelieT = 0; }
    if (s.noHands > 0.8) noHandsT += dt; else if (noHandsT > 0) { if (noHandsT > 2) trick("No hands", 25 * noHandsT); noHandsT = 0; }
    if (balancing && !s.airborne) trackT += dt; else if (trackT > 0) { if (trackT > 2) trick("Track stand", 20 * trackT); trackT = 0; }
  }

  function land(impact: number, h: number) {
    const air = s.air, yaw = Math.abs(s.airYaw);
    s.airborne = false; s.y = h; s.vy = 0; s.dipV += Math.min(1.7, impact * 0.42); s.wheelieV = 0; s.wheelie = Math.max(0, s.wheelie);
    emit("land", { impact, air });
    // down sideways: the tyres catch, no fall
    if (Math.abs(s.slip) > 1.3) { s.v *= -0.2; s.slip = 0; s.stagger = 0.5; }
    if (air > 0.38 && s.stagger < 0.4) {
      const name = yaw > 2.4 ? "Half turn" : yaw > 0.5 ? "Whip" : kerbHop ? "Kerb hop" : air > 0.85 ? "Big air" : "Bunny hop";
      trick(name, 100 * air + 70 * yaw + (kerbHop ? 30 : 0));
    }
    s.air = 0; kerbHop = false;
  }
  function knock(impact: number, what: Hit["kind"]) {
    if (impact < 1.4 || crashCool > 0) return;
    crashCool = 0.9;
    emit("crash", { impact, with: what });
    if (impact > 3.2) { s.stagger = clamp(0.45 + impact * 0.07, 0.5, 1.15); s.dipV += 0.8; s.wheelie = Math.max(0, s.wheelie); s.wheelieV = 0; }
    else s.dipV += 0.4;
  }
  /** three circles: both wheels and the rider. The deepest hit decides, twice. */
  function collide(dx: number, dz: number, dt: number) {
    for (let pass = 0; pass < 3; pass++) {
      const sh = Math.sin(s.heading), ch = -Math.cos(s.heading);
      let best: Hit | null = null;
      for (let k = 0; k < 3; k++) {
        const o = k === 0 ? 0.56 : k === 1 ? 0 : -0.5, r = k === 1 ? 0.34 : 0.24, hits = ground.collide(s.x + sh * o, s.z + ch * o, r, s.y + 0.12);
        if (hits.length && (!best || hits[0].depth > best.depth)) best = hits[0];
      }
      if (!best || best.depth <= 0) return;
      const { nx, nz } = best;
      s.x += nx * (best.depth + 0.001); s.z += nz * (best.depth + 0.001);
      const into = -(dx * nx + dz * nz) * s.v;
      if (into <= 0) continue;
      if (pass === 0) knock(into, best.kind);
      // keep what runs along the wall, turn the bike that way
      const tx = dx * s.v + nx * into, tz = dz * s.v + nz * into, along = Math.hypot(tx, tz), headOn = into / Math.max(0.01, Math.abs(s.v));
      if (headOn > 0.92 || along < 0.25) { s.v = headOn > 0.5 && into > 1.4 ? -Math.sign(s.v) * Math.min(0.9, into * 0.12) : 0; s.slip = 0; return; }
      const sgn = s.v >= 0 ? 1 : -1, to = Math.atan2(tx * sgn, -tz * sgn);
      s.heading = wrap(s.heading + wrap(to - s.heading + s.slip) * Math.min(1, 0.25 + 12 * dt)); s.slip *= 0.8;
      s.v = sgn * along * (1 - Math.min(0.25, into * 0.03));
      dx = tx / along * sgn; dz = tz / along * sgn;
    }
  }

  return {
    get s() { return s; }, step, knock,
    configure(o: { ebike?: boolean; season?: Season; wet?: number }) { if (o.ebike !== undefined && o.ebike !== ebike) { ebike = o.ebike; s.gear = 0; } season = o.season ?? season; wet = o.wet ?? wet; },
    /** a jolt from outside: a pothole, a tram rail */
    bump(k: number) { s.dipV += k; s.v *= 1 - 0.02 * k; },
    place(x: number, z: number, heading: number) {
      const keep = { battery: s.battery, crank: s.crank };
      s = { ...newSim(), ...keep, x, z, heading: wrap(heading) };
      const sh = Math.sin(heading) * 0.56, ch = -Math.cos(heading) * 0.56, a = ground.surfaceAt(x + sh, z + ch), b = ground.surfaceAt(x - sh, z - ch);
      s.y = (a.y + b.y) / 2; s.pitch = clamp(Math.atan2(a.y - b.y, WHEELBASE), -0.6, 0.6); s.surface = ground.surfaceAt(x, z).s; vGround = s.y;
      hopHeld = false; reverseT = crashCool = stillT = skidT = skidMax = wheelieT = noHandsT = trackT = 0;
    },
  };
}
export type Physics = ReturnType<typeof createPhysics>;
