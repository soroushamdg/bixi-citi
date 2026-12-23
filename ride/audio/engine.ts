/** The mixing desk: takes the state of the ride once a frame and turns it into sound. Knows nothing of three.js or tiles. */
import type { Surf } from "../../lib/ride/format";
import type { Season } from "../../lib/ride/store";
import { SURF } from "../../lib/ride/format";
import * as M from "./mix";
import { Bank, Knob, Loop, Spot } from "./nodes";
import type { Near, SpotKind } from "./places";

export interface Frame {
  dt: number; paused: boolean; sound: boolean; volume: number; hrtf: boolean;
  minute: number; season: Season;
  speed: number; cadence: number; crank: number; airborne: boolean; skid: boolean; ebike: boolean;
  surface: Surf; pave: number;
  /** ears: position, unit forward */
  x: number; y: number; z: number; fx: number; fy: number; fz: number;
  vx: number; vz: number;
  place: M.Place;
  near: Record<SpotKind, Near>;
  tree: { x: number; z: number; ok: boolean };
  /** distances to walls: ahead, right, behind, left */
  walls: Float32Array;
}
const CARS = 6, SHOTS = 10;
interface CarVoice { id: number; kind: M.CarKind; spot: Spot; motors: Record<"car.engine" | "bus.engine" | "car.ev", Loop>; tyres: Loop; free: number; seen: boolean }
interface CarSlot { id: number; d: number; x: number; y: number; z: number; vx: number; vz: number; kind: M.CarKind }
const MOTOR = { car: "car.engine", moto: "car.engine", ev: "car.ev", bus: "bus.engine", truck: "bus.engine" } as const;
/** standing sources: loop, level, how it is muffled, reach in metres */
const STANDING = { cafe: ["bed.cafe", 0.9, 14_000, 45], bar: ["bar.music", 0.75, 420, 40], works: ["works", 1, 14_000, 110], metro: ["metro.rumble", 0.9, 300, 25] } as const;
type Standing = keyof typeof STANDING;

export type Engine = ReturnType<typeof createEngine>;
export function createEngine(ac: BaseAudioContext, bank: Bank, hrtf0: boolean) {
  /* buses: bike and street go dry to the glue compressor and wet through the room */
  const gain = (v: number, to?: AudioNode) => { const g = ac.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const out = gain(0, ac.destination);
  const clip = ac.createWaveShaper(), curve = new Float32Array(1025);
  for (let i = 0; i < 1025; i++) { const x = i / 512 - 1, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.24 * Math.tanh((a - 0.7) / 0.24)); }
  clip.curve = curve;
  clip.connect(out);
  const glue = ac.createDynamicsCompressor();
  glue.threshold.value = -14; glue.ratio.value = 6; glue.knee.value = 10; glue.attack.value = 0.004; glue.release.value = 0.22;
  glue.connect(gain(0.62)).connect(clip);
  const master = gain(1, glue), room = ac.createConvolver(), wet = gain(0.03, master);
  room.normalize = false;
  room.connect(wet);
  const bikeBus = gain(1, master), street = gain(1, master), bedBus = gain(1, master);
  bikeBus.connect(gain(0.5, room)); street.connect(room);
  const kOut = new Knob(out.gain, 0.12, 0), kWet = new Knob(wet.gain, 0.25, 0.03), kBeds = new Knob(bedBus.gain, 0.3, 1);

  const L = (n: string, tau?: number, cut?: number, to: AudioNode = bikeBus) => new Loop(bank, n, to, tau, cut);
  const tyres = Object.fromEntries(M.TYRES.map((k) => [k, L(`tyre.${k}`, 0.07)])) as Record<M.Tyre, Loop>;
  const leaves = L("over.leaves"), snow = L("over.snow"), skid = L("tyre.skid", 0.03), chain = L("bike.chain", 0.09), motor = L("bike.motor", 0.12), squeal = L("bike.squeal", 0.07), wind = L("bike.wind", 0.2, 600);
  const beds = Object.fromEntries(M.BEDS.map((k) => [k, L(`bed.${k}`, 1.1, 0, bedBus)])) as Record<M.Bed, Loop>;
  const bikeLoops = [...Object.values(tyres), leaves, snow, skid, chain, motor, squeal, wind];
  const levels = Object.fromEntries(M.BEDS.map((k) => [k, 0])) as Record<M.Bed, number>;

  /* places in space */
  const cars: CarVoice[] = Array.from({ length: CARS }, () => {
    const spot = new Spot(ac, street, hrtf0, 4.5, 1.25);
    const m = (n: string) => new Loop(bank, n, spot.in, 0.1);
    return { id: -1, kind: "car", spot, motors: { "car.engine": m("car.engine"), "bus.engine": m("bus.engine"), "car.ev": m("car.ev") }, tyres: m("car.tyres"), free: 0, seen: false };
  });
  const standing = Object.fromEntries((Object.keys(STANDING) as Standing[]).map((k) => {
    const spot = new Spot(ac, street, hrtf0, 4, 1.3);
    return [k, { spot, loop: new Loop(bank, STANDING[k][0], spot.in, 0.4), x: 0, z: 0, hush: 0 }];
  })) as Record<Standing, { spot: Spot; loop: Loop; x: number; z: number; hush: number }>;
  const shots = Array.from({ length: SHOTS }, () => new Spot(ac, street, hrtf0, 6, 1));
  const lasting = [...cars.map((c) => c.spot), ...Object.values(standing).map((s) => s.spot)], spots = [...lasting, ...shots];

  const one = (name: string, to: AudioNode, g: number, rate: number, when: number) => {
    const b = bank.get(name);
    if (!b) return 0;
    const s = ac.createBufferSource(), v = ac.createGain();
    s.buffer = b; s.playbackRate.value = rate; v.gain.value = g;
    s.connect(v).connect(to);
    s.onended = () => { s.disconnect(); v.disconnect(); };
    s.start(when);
    return b.duration / rate;
  };
  /** a sound the bike makes */
  const shot = (name: string, g = 1, rate = 1, wait = 0) => { one(name, bikeBus, g, rate, ac.currentTime + wait); };
  /** a sound somewhere; dropped when all ten places are taken or it is out of earshot */
  const ears = { x: 0, y: 0, z: 0 };
  const shotAt = (name: string, x: number, y: number, z: number, g = 1, rate = 1, wait = 0, blocked = 0) => {
    const t = ac.currentTime, d = Math.hypot(x - ears.x, z - ears.z);
    if (d > 400) return false;
    const s = shots.find((k) => k.until < t);
    if (!s) return false;
    s.blocked = blocked;
    s.at(x, y, z, t, true);
    s.air(d, t);
    const len = one(name, s.in, g, rate, t + 0.008 + wait);
    s.until = len ? t + wait + len + 0.1 : 0;
    return len > 0;
  };

  /* nearest cars this frame, sorted by distance; slots are reused */
  const slots: CarSlot[] = Array.from({ length: CARS }, () => ({ id: -1, d: Infinity, x: 0, y: 0, z: 0, vx: 0, vz: 0, kind: "car" as const }));
  const car = (id: number, x: number, y: number, z: number, vx: number, vz: number, kind: M.CarKind) => {
    const d = Math.hypot(x - ears.x, z - ears.z);
    if (d > 90 || d >= slots[CARS - 1].d) return;
    let i = CARS - 1;
    const s = slots[i];
    for (; i > 0 && slots[i - 1].d > d; i--) slots[i] = slots[i - 1];
    slots[i] = s;
    s.id = id; s.d = d; s.x = x; s.y = y; s.z = z; s.vx = vx; s.vz = vz; s.kind = kind;
  };
  const setCar = (c: CarVoice, s: CarSlot, f: Frame, t: number) => {
    const inv = 1 / Math.max(1, s.d);
    const rate = M.doppler((-(s.vx - f.vx) * (s.x - f.x) - (s.vz - f.vz) * (s.z - f.z)) * inv);
    const v = Math.hypot(s.vx, s.vz), edge = 1 - M.ramp(s.d, 65, 90);
    c.spot.at(s.x, s.y + 0.6, s.z, t);
    c.spot.air(s.d, t);
    c.motors[MOTOR[s.kind]].set(M.carEngineGain(s.kind, v) * edge, t, M.carEngineRate(s.kind, v) * rate);
    c.tyres.set(M.carTyreGain(s.kind, v) * edge * (f.season === "winter" ? 0.7 : 1), t, (0.75 + v / 45) * rate);
  };
  const quietCar = (c: CarVoice, t: number) => { c.motors["car.engine"].set(0, t); c.motors["bus.engine"].set(0, t); c.motors["car.ev"].set(0, t); c.tyres.set(0, t); };

  /* memory between frames */
  let surface = -1 as Surf | -1, slab = 0, tick = 0, gear = 1, gearAt = 0, lastV = 0, decel = 0, half = 0, minute = -1, bird = 4, squirrel = 25, chime = 40, chirp = 0, sinceBell = 0, bellsLeft = 0, muteFor = 0;
  let still = false;

  const PAST = 0.14;
  const freewheel = (f: Frame, t: number) => {
    const hz = f.airborne ? M.freewheelHz(Math.max(f.speed, lastV), f.cadence) : M.freewheelHz(f.speed, f.cadence);
    if (!hz || f.skid) { tick = 0; return; }
    if (tick < t) tick = t + 0.005;
    const g = M.freewheelGain(f.speed);
    // scheduled ahead so an uneven frame does not make the wheel stutter
    for (let n = 0; tick < t + PAST && n < 24; n++) { one(`bike.tick${n & 3}`, bikeBus, g * (0.8 + Math.random() * 0.3), 0.93 + Math.random() * 0.14, tick); tick += 1 / hz; }
  };

  const bikeSounds = (f: Frame, t: number) => {
    const v = Math.abs(f.speed), ground = !f.airborne;
    const kind = M.tyreFor(f.surface, f.pave);
    for (const k of M.TYRES) tyres[k].set(ground && k === kind ? M.tyreGain(k, v) * (f.season === "winter" ? 0.6 : 1) : 0, t, k === "cobble" ? M.knockRate(v) : M.tyreRate(v));
    const go = ground ? M.clamp01(v / 9) ** 0.8 : 0;
    leaves.set(0.42 * go * M.leafCover(f.season, f.surface, f.place.trees), t, M.tyreRate(v));
    snow.set(0.6 * go * M.snowCover(f.season, f.surface), t, M.tyreRate(v));
    skid.set(f.skid && ground && v > 0.5 ? 0.6 * M.ramp(v, 0.5, 5) : 0, t, 0.8 + v / 25);
    wind.set(M.windGain(v), t, 0.85 + v / 40, M.windCut(v));
    chain.set(M.chainGain(f.cadence), t, Math.max(0.3, Math.abs(f.cadence) / (Math.PI * 2)));
    motor.set(M.motorGain(f.ebike, v, f.cadence), t, M.motorRate(v));
    // a wall or a teleport is not braking
    const a = f.dt > 0 ? (lastV - v) / f.dt : 0;
    decel += ((a > 25 ? 0 : a) - decel) * Math.min(1, f.dt * 9);
    squeal.set(ground && !f.skid ? M.squealGain(decel, v) : 0, t, 1 - 0.06 * M.clamp01(1 - v / 3));
    freewheel(f, t);

    if (surface >= 0 && f.surface !== surface && ground && v > 1 && M.isRaised(f.surface) !== M.isRaised(surface as Surf)) shot("kerb", 0.3 + 0.5 * M.clamp01(v / 8), 0.95 + Math.random() * 0.1);
    surface = f.surface;
    // sidewalk slabs are cast a metre and a half long
    if (ground && f.surface === SURF.sidewalk && kind === "concrete") { slab += v * f.dt; if (slab > 1.5) { slab %= 1.5; shot("slab", 0.16 * M.clamp01(v / 6), 0.95 + Math.random() * 0.1); } }
    gearAt -= f.dt;
    const g = M.gearFor(v, gear);
    if (g !== gear && gearAt <= 0) { if (f.cadence > 0.4) shot("gear", 0.2, 0.96 + Math.random() * 0.08); gear = g; gearAt = 0.7; }
    // the bottom bracket gives a small knock at each half turn under load
    const h = Math.floor(f.crank / Math.PI);
    if (h !== half) { half = h; if (f.cadence > 1) shot("slab", 0.05, 1.5); }
    lastV = v;
  };

  const city = (f: Frame, t: number) => {
    M.bedLevels(f.place, f.minute, f.season, levels);
    for (const k of M.BEDS) beds[k].set(levels[k], t);
    // wind in the ears hides the city a little
    kBeds.set(1 - 0.35 * M.ramp(Math.abs(f.speed), 4, 12), t);

    const hours: Record<Standing, number> = HOURS;
    hours.cafe = M.cafeHours(f.minute, f.season); hours.bar = M.barHours(f.minute); hours.works = M.worksHours(f.minute); hours.metro = M.metroHours(f.minute);
    for (const k in standing) {
      const s = standing[k as Standing], [, level, cut, reach] = STANDING[k as Standing], n = f.near[k as Standing];
      const d = Math.hypot(s.x - f.x, s.z - f.z), same = n.x === s.x && n.z === s.z;
      // move to a nearer source only once the old one has faded
      if (!same && n.d < reach) { s.loop.set(0, t); s.hush += f.dt || 0.016; if (s.hush > 1.4 || d > reach) { s.x = n.x; s.z = n.z; s.hush = 0; s.spot.blocked = 0; s.spot.at(n.x, f.y - 1.4 + n.y, n.z, t, true); } continue; }
      s.hush = 0;
      s.loop.set(d < reach ? level * hours[k as Standing] * (1 - M.ramp(d, reach * 0.6, reach)) : 0, t);
      s.spot.air(d, t, cut);
    }

    for (let i = 0; i < CARS; i++) cars[i].seen = false;
    for (const s of slots) if (s.id >= 0) for (const c of cars) if (c.id === s.id) { c.seen = true; setCar(c, s, f, t); s.id = -1; break; }
    for (const c of cars) if (!c.seen) { quietCar(c, t); if (c.id >= 0) { c.id = -1; c.free = t + 0.45; } }
    for (const s of slots) if (s.id >= 0) for (const c of cars) if (c.id < 0 && c.free < t) { c.id = s.id; c.kind = s.kind; c.spot.blocked = 0; c.spot.at(s.x, s.y + 0.6, s.z, t, true); setCar(c, s, f, t); break; }

    /* now and then */
    bird -= f.dt;
    if (bird <= 0) {
      const perMin = M.birdsPerMinute(f.place, f.minute, f.season);
      const a = Math.random() * 6.28, r = 14 + Math.random() * 22, tr = f.tree.ok && Math.random() < 0.8;
      if (Math.random() < perMin / 15) {
        const u = Math.random(), gull = f.place.water > 0.15 && u < 0.65;
        const who = gull ? "bird.gull" : f.season === "winter" ? (u < 0.45 ? "bird.dee" : u < 0.7 ? "bird.crow" : "bird.sparrow")
          : f.season === "autumn" ? (u < 0.4 ? "bird.sparrow" : u < 0.62 ? "bird.dee" : u < 0.8 ? "bird.crow" : "bird.chickadee")
          : u < 0.32 ? "bird.sparrow" : u < 0.6 ? "bird.robin" : u < 0.78 ? "bird.cardinal" : u < 0.92 ? "bird.chickadee" : "bird.crow";
        shotAt(who, tr && !gull ? f.tree.x : f.x + Math.sin(a) * r, f.y + (gull ? 18 : 6), tr && !gull ? f.tree.z : f.z + Math.cos(a) * r, (gull ? 0.5 : 0.34) * (0.6 + Math.random() * 0.5), 0.94 + Math.random() * 0.12);
      }
      bird = 2.5 + Math.random() * 3;
    }
    squirrel -= f.dt;
    if (squirrel <= 0) { squirrel = 30 + Math.random() * 60; if (f.tree.ok && f.place.green > 0.3 && M.day(f.minute) > 0.5) shotAt("squirrel", f.tree.x, f.y + 3, f.tree.z, 0.4); }
    chime -= f.dt;
    if (f.near.metro.d < 18 && chime <= 0 && M.metroHours(f.minute)) { chime = 70 + Math.random() * 50; shotAt("metro.chime", f.near.metro.x, f.y - 3, f.near.metro.z, 0.22); }
    // an audible crossing speaks for eight seconds of every fifty
    chirp += f.dt;
    if (chirp > 1.05) { chirp = 0; const n = f.near.signal; if (n.d < 40 && (t + Math.abs(n.x) * 0.37) % 50 < 8.5) shotAt("signal", n.x, f.y + 1.5, n.z, 0.24); }

    if (minute >= 0) { const s = M.strokes(minute, f.minute); if (s) { bellsLeft = s; sinceBell = 9; } }
    minute = f.minute;
    sinceBell += f.dt;
    if (bellsLeft && sinceBell > 2.3 && f.near.church.d < 380) { const n = f.near.church; bellsLeft--; sinceBell = 0; shotAt("church", n.x, f.y + n.y, n.z, 7); }
  };
  const HOURS: Record<Standing, number> = { cafe: 0, bar: 0, works: 0, metro: 0 };

  let hrtf = hrtf0;
  const pos = ac.listener;
  const lk = pos.positionX ? [pos.positionX, pos.positionY, pos.positionZ, pos.forwardX, pos.forwardY, pos.forwardZ].map((p, i) => new Knob(p, 0.02, i === 5 ? -1 : 0)) : null;
  return {
    shot, shotAt, car,
    /** cars and standing sources, for the caller's line-of-sight rays */
    lasting,
    ready(name: string) { if (name === "impulse") room.buffer = bank.get(name) ?? null; },
    /** forget speed and surface: the bike was put somewhere else */
    moved() { surface = -1; lastV = 0; decel = 0; muteFor = 0.1; },
    update(f: Frame) {
      const t = ac.currentTime;
      ears.x = f.x; ears.y = f.y; ears.z = f.z;
      if (lk) { lk[0].set(f.x, t); lk[1].set(f.y, t); lk[2].set(f.z, t); lk[3].set(f.fx, t); lk[4].set(f.fy, t); lk[5].set(f.fz, t); }
      // Firefox has no listener AudioParams
      else { pos.setPosition(f.x, f.y, f.z); pos.setOrientation(f.fx, f.fy, f.fz, 0, 1, 0); }
      if (f.hrtf !== hrtf) { hrtf = f.hrtf; for (const s of spots) s.pan.panningModel = hrtf ? "HRTF" : "equalpower"; }
      kOut.set(M.volumeGain(f.sound, f.volume) * (f.paused ? M.DUCK : 1), t);
      kWet.set(M.wetness(f.walls[0], f.walls[1], f.walls[2], f.walls[3]), t);
      if (f.paused) {
        // the city murmurs on under the menu; the bike and passing cars hold still
        if (!still) { still = true; for (const l of bikeLoops) l.set(0, t); for (const c of cars) quietCar(c, t); }
      } else {
        still = false;
        muteFor -= f.dt;
        if (muteFor > 0) lastV = Math.abs(f.speed);
        bikeSounds(f, t);
        city(f, t);
      }
      for (const s of slots) { s.id = -1; s.d = Infinity; }
    },
    dispose() {
      for (const l of [...bikeLoops, ...Object.values(beds)]) l.dispose();
      for (const c of cars) { c.tyres.dispose(); for (const m of Object.values(c.motors)) m.dispose(); }
      for (const s of Object.values(standing)) s.loop.dispose();
      for (const s of spots) s.dispose();
      room.buffer = null;
      out.disconnect();
    },
  };
}
