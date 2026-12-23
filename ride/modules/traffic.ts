/**
 * Cars: rows along the kerb and traffic on the move, buses and trucks included. All of it is made up from the hour, the
 * season and the kind of street; no count, plate or timetable comes from data.
 *
 * Other modules: `ctx.get<Traffic>("traffic")` for the road network, the junction clocks and `movers`, where everybody
 * who walks or rides near the road says so each frame in update().
 */
import * as THREE from "three";
import type { ModuleFactory, RideModule, TileState } from "../core/types";
import { createFleet, KIND, paintOf, SPECS, type Fleet } from "../models/cars/fleet";
import type { RideAudio } from "./audio";
import type { PropsModule } from "./props";
import type { Stations } from "./stations";
import { Flow } from "../traffic/flow";
import { Net } from "../traffic/net";
import { EMPTY, fillRow, hash, layRow, type Row } from "../traffic/parked";
import { Movers, Sim, type Car } from "../traffic/sim";
import { tileKey, Tuner } from "../traffic/tune";

export interface Traffic extends RideModule { net: Net; sim: Sim; movers: Movers; tuner: Tuner; /** drawn last frame */ drawn: Fleet["drawn"] }

/** ids of moving bodies; people start elsewhere */
const PARKED = 4_000_000, MOVING = 5_000_000;
const DETAIL = { low: 14, standard: 21, high: 30, film: 55 }, REACH = { low: 90, standard: 135, high: 190, film: 260 };

export const createTraffic: ModuleFactory = (ctx): Traffic => {
  const { world, clock, player, bus, light } = ctx;
  const net = new Net(ctx.graph);
  let tuner: Tuner | null = null;
  const sim = new Sim(net, (l) => tuner!.stopsOf(l));
  const tune = (tuner = new Tuner(net, sim, world)), flow = new Flow(net, sim, tune, ctx.rng(20260707));
  const rows = new Map<number, { t: TileState; r: Row }>(), rnd = ctx.rng(77);
  let fleet: Fleet | null = null, filled = -1, placed = 0, fresh = true, lamps = 0, outIn = 9;

  const when = () => ({ minute: clock.minute, season: ctx.season(), snow: light.snow.value });
  const most = () => Math.round(62 * ctx.q.crowd * (ctx.q.level === "standard" ? 1.2 : 1));
  const fill = (key: number) => { const q = rows.get(key)!; fillRow(q.r, q.t.data.park, q.t.u, q.t.w, clock.minute); clear(q.r); };
  /** nobody parks on a BIXI station */
  const clear = (r: Row) => {
    const s = ctx.get<Stations>("stations");
    if (s?.blocks) for (let i = 0; i < r.n; i++) if (r.kind[i] !== EMPTY && (s.blocks(r.x[i], r.z[i], 1.2) || s.blocks(r.x[i] + r.hx[i] * 1.8, r.z[i] + r.hz[i] * 1.8, 1.2) || s.blocks(r.x[i] - r.hx[i] * 1.8, r.z[i] - r.hz[i] * 1.8, 1.2))) r.kind[i] = EMPTY;
  };

  sim.onHonk = (c) => bus.emit("honk", { pos: new THREE.Vector3(c.x, world.groundY(c.x, c.z) + 0.8, c.z), kind: SPECS[c.kind].sound === "bus" ? "bus" : SPECS[c.kind].sound === "truck" ? "truck" : "car" });

  /* the lights: every lamp at a junction shows what its drivers obey */
  const heads = () => {
    const sig = ctx.get<PropsModule>("props")?.signals;
    if (!sig) return;
    for (const l of sig.list.values()) {
      if (Math.abs(l.x - ctx.camera.position.x) > 320 || Math.abs(l.z - ctx.camera.position.z) > 320) continue;
      const j = net.byNode.get(l.node);
      if (j) sig.setState(l.id, net.phase(j, l.heading, clock.t));
    }
  };

  /* somebody ahead gets into a car and leaves */
  const leave = () => {
    const sx = Math.sin(player.heading), sz = -Math.cos(player.heading);
    for (let k = 0; k < 24; k++) {
      const d = 28 + rnd() * 60, a = (rnd() - 0.5) * 30, x = player.pos.x + sx * d - sz * a, z = player.pos.z + sz * d + sx * a;
      const u = Math.floor(x / 200), w = Math.floor(-z / 200), q = rows.get(tileKey(u, w));
      if (!q || !q.r.n) continue;
      const r = q.r;
      let i = -1, bd = 12;
      for (let j = 0; j < r.n; j++) { if (r.kind[j] === EMPTY || r.kind[j] === KIND.van) continue; const e = Math.hypot(r.x[j] - x, r.z[j] - z); if (e < bd) { bd = e; i = j; } }
      if (i < 0) continue;
      for (const l of tune.byTile.get(tileKey(u, w)) ?? []) {
        if (!l.tuned || l.length < 40) continue;
        const sh = SPECS[r.kind[i]], front = sh.L / 2 - sh.fo, p = net.project(l, r.x[i] + r.hx[i] * front, r.z[i] + r.hz[i] * front);
        if (Math.abs(p.off) > 7 || Math.abs(p.off - l.off[0]) < 1.5 || (p.off < 0 && !l.oneway) || p.s < l.s0 + 6 || p.s > l.s1 - 20) continue;
        if (r.hx[i] * Math.sin(l.heading1) - r.hz[i] * Math.cos(l.heading1) < 0.95) continue;
        sim.pullOut(r.kind[i], sh, l, p.s, p.off, r.hue[i], r.seed[i]);
        r.kind[i] = EMPTY;
        return;
      }
    }
  };

  /* ---------- drawing ---------- */
  const frustum = new THREE.Frustum(), M = new THREE.Matrix4(), ball = new THREE.Sphere(), pos = new THREE.Vector3(), vel = new THREE.Vector3();
  const seen = (x: number, z: number, r: number) => { const y = world.groundY(x, z); ball.center.set(x, y + 1.2, z); ball.radius = r; return frustum.intersectsSphere(ball) && !world.hidden(x, z, Math.min(r, 4), y + 3); };
  const NB = 10, bright: Array<Car | null> = Array.from({ length: NB }, () => null);

  const draw = () => {
    if (!fleet) return;
    const cam = ctx.camera, e = cam.position, night = light.night.value, snow = light.snow.value, season = ctx.season();
    const cover = snow > 0.05 ? 2 : season === "autumn" ? 1 : 0, on = night > 0.12 ? 1 : 0.35;
    const near2 = DETAIL[ctx.q.level] ** 2, far = REACH[ctx.q.level], shadow = Math.min(55, ctx.q.shadowRange * 0.65);
    fleet.begin(cam, clock.t, night, cover, season === "winter" ? 0.75 : 0.14);
    // first those whose shadow shows, then the rest
    for (let pass = 0; pass < 2; pass++) {
      const lo = pass ? shadow : 0, hi = pass ? far : shadow, lo2 = lo * lo, hi2 = hi * hi;
      for (const { t, r } of rows.values()) {
        const cx = (t.u + 0.5) * 200 - e.x, cz = -(t.w + 0.5) * 200 - e.z, dx0 = Math.max(0, Math.abs(cx) - 100), dz0 = Math.max(0, Math.abs(cz) - 100);
        if (dx0 * dx0 + dz0 * dz0 > hi2) continue;
        for (let i = 0; i < r.n; i++) {
          const k = r.kind[i];
          if (k === EMPTY) continue;
          const dx = r.x[i] - e.x, dz = r.z[i] - e.z, d2 = dx * dx + dz * dz;
          if (d2 < lo2 || d2 >= hi2) continue;
          if (d2 > 900 || pass) {
            ball.center.set(r.x[i], r.y[i] + 0.8, r.z[i]); ball.radius = d2 < 3600 ? 7 : 3;
            if (!frustum.intersectsSphere(ball)) continue;
            if ((i + clock.frame) % 3 === 0) r.hid[i] = world.hidden(r.x[i], r.z[i], 2.4, r.y[i] + 2) ? 1 : 0;
            if (r.hid[i]) continue;
          }
          fleet.add(k, r.x[i], r.y[i], r.z[i], r.hx[i], r.hz[i], r.pitch[i], d2 < near2, paintOf(k, r.hue[i]), r.seed[i], r.seed[i] * 5, (r.seed[i] - 0.5) * 0.25, 0, 0, 0, cover === 2 ? snow * (0.55 + 0.45 * r.seed[i]) : cover ? 0.25 + r.seed[i] * 0.75 : 0);
        }
      }
      for (const c of sim.cars) {
        if (c.far < lo || c.far >= (pass ? Math.max(far, 200) : hi)) continue;
        const sh = SPECS[c.kind], back = sh.L / 2 - sh.fo, x = c.x - c.hx * back, z = c.z - c.hz * back, yf = world.groundY(c.x, c.z), yr = world.groundY(c.rx, c.rz), y = yf + ((yr - yf) * back) / sh.wb;
        if (c.far > 30) { ball.center.set(x, y + 1.2, z); ball.radius = sh.L / 2 + 2; if (!frustum.intersectsSphere(ball) || (c.far > 45 && world.hidden(x, z, sh.L / 2, y + sh.H))) continue; }
        const dark = c.leaving > 0.8 ? 0 : on;
        fleet.add(c.kind, x, y, z, c.hx, c.hz, Math.atan2(yf - yr, sh.wb), (x - e.x) ** 2 + (z - e.z) ** 2 < near2 * (sh.L > 8 ? 2 : 1.3), paintOf(c.kind, c.colour), c.seed, c.spin, c.steer, dark, c.brake, c.blink, cover === 2 ? snow * 0.35 : cover && c.leaving ? 0.5 : cover ? 0.05 : 0);
      }
      if (!pass) fleet.cast();
    }
    fleet.end();
  };

  const headlights = () => {
    const night = light.night.value;
    if (night < 0.12) return;
    // the nearest pairs light the road; the rest get painted pools
    bright.fill(null);
    for (const c of sim.cars) {
      if (c.far > 62 || c.leaving > 0.8) continue;
      let i = NB - 1;
      if (bright[i] && bright[i]!.far <= c.far) continue;
      while (i > 0 && (!bright[i - 1] || bright[i - 1]!.far > c.far)) { bright[i] = bright[i - 1]; i--; }
      bright[i] = c;
    }
    for (const c of bright) {
      if (!c) break;
      const f = c.shape.fo, y = world.groundY(c.x, c.z), k = night * Math.min(1, (62 - c.far) / 12);
      light.flash(c.x + c.hx * (f + 4.2), y + 1.0, c.z + c.hz * (f + 4.2), 0.55 * k, 0.52 * k, 0.44 * k, 12);
      if (c.brake) { const b = c.shape.L - f + 0.5; light.flash(c.x - c.hx * b, y + 0.8, c.z - c.hz * b, 0.14 * k, 0.008 * k, 0.005 * k, 4); }
    }
  };

  const restart = () => { sim.clear(); fresh = true; };
  const off = bus.on("teleport", restart);

  const self: Traffic = {
    name: "traffic", net, sim, movers: sim.movers, tuner: tune,
    get drawn() { return fleet?.drawn ?? { near: 0, far: 0 }; },
    async init(progress) {
      fleet = createFleet(light, { half: ctx.q.level === "low" || ctx.q.mobile, near: 48, far: 460 });
      fleet.group.userData.shadowTo = ctx.q.level === "high" || ctx.q.level === "film" ? 2 : 1;
      ctx.scene.add(fleet.group);
      progress(1);
    },
    onTile(t) {
      const key = tileKey(t.u, t.w);
      if (!rows.has(key)) { rows.set(key, { t, r: layRow(t.u, t.w, t.data.park, world.groundY) }); fill(key); }
      tune.arrived(t);
    },
    offTile(t) { rows.delete(tileKey(t.u, t.w)); },
    update() {
      if (filled < 0) filled = clock.minute;
      // another time of day was picked: other cars stand there. The slow clock changes nothing in front of our eyes
      if (Math.abs(clock.minute - filled) > 90) { filled = clock.minute; for (const k of rows.keys()) fill(k); restart(); }
      const p = player.pos, m = sim.movers;
      const at = ctx.get<Stations>("stations")?.placed ?? 0;
      if (at !== placed) { placed = at; for (const q of rows.values()) clear(q.r); }
      tune.work(fresh ? 60 : 1);
      if (fresh) {
        fresh = false;
        flow.fill(p.x, p.z, when(), most());
        // let them find their distances before anybody looks
        m.n = 0; m.add(p.x, p.z, 0, 0, 0);
        for (let i = 0; i < 90; i++) { for (const c of sim.cars) c.far = Math.hypot(c.x - p.x, c.z - p.z); sim.step(0.1, clock.t - 9 + i * 0.1); }
      }
      sim.step(clock.dt, clock.t);
      m.n = 0; m.add(p.x, p.z, player.vel.x, player.vel.z, 0);
      lamps -= clock.dt;
      if (lamps <= 0) { lamps = 0.2; heads(); }
      outIn -= clock.dt;
      if (outIn <= 0) { outIn = 14 + rnd() * 22; leave(); }
      const audio = ctx.get<RideAudio>("audio"), eye = ctx.camera.position;
      for (const c of sim.cars) {
        c.far = Math.hypot(c.x - eye.x, c.z - eye.z);
        if (c.far > 70) continue;
        const back = c.shape.L / 2 - c.shape.fo, x = c.x - c.hx * back, z = c.z - c.hz * back;
        if (c.far < 40) world.body(MOVING + c.id, "car", x, z, Math.atan2(c.hx, -c.hz), c.shape.L / 2, c.shape.W / 2);
        if (audio && c.leaving <= 0.8) { pos.set(x, p.y + 0.6, z); vel.set(c.hx * c.v, 0, c.hz * c.v); audio.car(c.id, pos, vel, SPECS[c.kind].sound); }
      }
      const u0 = Math.floor((p.x - 22) / 200), u1 = Math.floor((p.x + 22) / 200), w0 = Math.floor((-p.z - 22) / 200), w1 = Math.floor((-p.z + 22) / 200);
      for (let u = u0; u <= u1; u++) for (let w = w0; w <= w1; w++) {
        const key = tileKey(u, w), r = rows.get(key)?.r;
        if (!r) continue;
        const base = PARKED + Math.floor(hash(u, w) * 900) * 1000;
        for (let i = 0; i < r.n; i++) if (r.kind[i] !== EMPTY && Math.abs(r.x[i] - p.x) < 22 && Math.abs(r.z[i] - p.z) < 22) { const s = SPECS[r.kind[i]]; world.body(base + i, "car", r.x[i], r.z[i], Math.atan2(r.hx[i], -r.hz[i]), s.L / 2, s.W / 2); }
      }
    },
    late() {
      const cam = ctx.camera;
      cam.updateMatrixWorld();
      frustum.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      flow.keep(clock.dt, cam.position.x, cam.position.z, when(), most(), seen);
      draw();
      headlights();
    },
    retune() { restart(); for (const k of rows.keys()) fill(k); },
    dispose() { off(); fleet?.dispose(); },
  };
  return self;
};
