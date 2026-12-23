/**
 * Everybody else: walkers, people who wait, sit and chat, dogs, strollers and cyclists. Made up from the hour, the season
 * and the kind of street, never counted from data. Drivers and riders learn where people are through traffic's `movers`.
 */
import * as THREE from "three";
import type { ModuleFactory, RideModule, TileState } from "../core/types";
import { CLIP, STRIDE, WEAR, type Clip } from "../people/body";
import { createCrowd, lookOf, type Crowd, type Look } from "../people/crowd";
import { fits, LINES } from "../people/lines";
import { createPets } from "../people/pets";
import { createRidden, type Ridden } from "../people/ridden";
import { presence, stills, type Still, type Why } from "../people/still";
import { canon, Walks, type Walker } from "../people/walks";
import { Cyclists } from "../people/wheels";
import type { Link } from "../traffic/net";
import { tileKey } from "../traffic/tune";
import type { Traffic } from "./traffic";

/** ids of moving bodies; cars start elsewhere */
const FOOT = 6_000_000, WHEEL = 6_100_000, STILL = 6_200_000;
const DETAIL = { low: 7, standard: 12, high: 18, film: 32 }, REACH = { low: 70, standard: 110, high: 150, film: 200 };
const HOUR = [0.16, 0.12, 0.1, 0.05, 0.03, 0.06, 0.2, 0.5, 0.8, 0.62, 0.6, 0.72, 0.95, 0.9, 0.78, 0.8, 0.95, 1.1, 1.05, 0.9, 0.72, 0.55, 0.42, 0.28];
const RIDERS = [0.12, 0.08, 0.06, 0.05, 0.05, 0.12, 0.4, 0.9, 1.15, 0.8, 0.55, 0.6, 0.7, 0.65, 0.65, 0.8, 1.1, 1.25, 1, 0.7, 0.5, 0.36, 0.28, 0.2];
/** people on 100 m of one sidewalk at the busiest hour, by class of street, before shops */
const PER = [0, 1.6, 1.8, 1.5, 0.7];
const at = (t: number[], minute: number) => { const h = (minute / 60) % 24, i = Math.floor(h); return t[i] + (t[(i + 1) % 24] - t[i]) * (h - i); };
const FURS = [0x2a2019, 0x8a5a30, 0xc9a877, 0xd8d2c6, 0x3b3a38, 0x5e3d25].map((h) => new THREE.Color(h)), PRAMS = [0x1f2a38, 0x3a3f36, 0x5b2226, 0x4a4d52].map((h) => new THREE.Color(h));
const PAINTS = [0x1c1d1f, 0x2f5a52, 0x8c1f22, 0xd8d6cf, 0x34567c, 0xb98c3a, 0x5b6b72].map((h) => new THREE.Color(h)), RED = new THREE.Color("#c8102e"), BLUE = new THREE.Color("#0a5fb4");

export const createPeople: ModuleFactory = (ctx) => {
  const { world, clock, player, bus, light } = ctx, traffic = ctx.get<Traffic>("traffic");
  if (!traffic) return { name: "people" }; // the pavements hang on the road network
  const { net, sim, tuner, movers } = traffic, rnd = ctx.rng(4711), walks = new Walks(net, sim, world, rnd), bikes = new Cyclists(ctx.graph, net, sim, rnd);
  const tiles = new Map<number, { still: Still[]; shops: number[] }>(), busy = new Map<Link, [number, number]>();
  let crowd: Crowd | null = null, ridden: Ridden | null = null, pets: ReturnType<typeof createPets> | null = null;
  let looks: Look[] = [], kids: Look[] = [], fresh = true, nx = Infinity, nz = 0, asked = -1, target = 0, targetB = 0, wait = 0, quiet = 6, listen = 0;
  const sides: Array<{ l: Link; side: 1 | -1; w: number }> = []; let sum = 0;
  const lanes: Array<{ e: number; w: number }> = []; let sumB = 0;
  const said: number[] = [];

  const dress = () => { const r = ctx.rng(99), s = ctx.season(); looks = Array.from({ length: 160 }, () => lookOf(r, s)); kids = Array.from({ length: 16 }, () => { const l = lookOf(r, s); return { ...l, height: 0.6 + r() * 0.18, girth: 0.012, woman: 0, wear: l.wear & ~(1 << WEAR.coat) }; }); };
  dress();

  /* ---------- how many, and where ---------- */
  const shopsOn = (l: Link): [number, number] => {
    let q = busy.get(l);
    if (q) return q;
    q = [0, 0]; const o = [0, 0, 0, 0], seen = new Set<number>(); let whole = true;
    for (let s = 0; s <= l.length; s += 60) {
      net.place(l, s, 0, o);
      for (const dx of [-30, 30]) for (const dz of [-30, 30]) {
        const key = tileKey(Math.floor((o[0] + dx) / 200), Math.floor(-(o[1] + dz) / 200));
        if (seen.has(key)) continue; seen.add(key);
        const t = tiles.get(key);
        if (!t) { whole = false; continue; }
        for (let i = 0; i < t.shops.length; i += 2) { const p = net.project(l, t.shops[i], t.shops[i + 1]); if (Math.abs(p.off) < 17 && p.s > 1 && p.s < l.length - 1) q[p.off > 0 ? 0 : 1]++; }
      }
    }
    q[0] = (q[0] / l.length) * 100; q[1] = (q[1] / l.length) * 100;
    if (whole) busy.set(l, q);
    return q;
  };
  const survey = (x: number, z: number) => {
    nx = x; nz = z; asked = clock.minute; sides.length = lanes.length = 0; sum = sumB = 0;
    const seen = new Set<Link>(), o = [0, 0, 0, 0], season = ctx.season(), k = at(HOUR, clock.minute) * (season === "winter" ? 0.62 : season === "summer" ? 1.15 : 1), R = 130;
    for (let u = Math.floor((x - R) / 200); u <= Math.floor((x + R) / 200); u++) for (let w = Math.floor((-z - R) / 200); w <= Math.floor((-z + R) / 200); w++) for (const q of tuner.byTile.get(tileKey(u, w)) ?? []) {
      const l = canon(q);
      if (seen.has(l)) continue; seen.add(l);
      let inside = 0; for (let i = 0; i < 8; i++) { net.place(l, ((i + 0.5) / 8) * l.length, 0, o); const d = Math.hypot(o[0] - x, o[1] - z); if (d < R) inside += 2.4 / (1 + (d / 55) ** 2); } // most where they are seen
      if (!inside) continue;
      const shops = shopsOn(l);
      for (const side of [1, -1] as const) if (walks.strip(l, side)) { const n = ((PER[l.cls] ?? 0.5) + Math.min(9, shops[side > 0 ? 0 : 1] * 0.75)) * l.length * (inside / 800) * k; sides.push({ l, side, w: n }); sum += n; }
    }
    target = Math.min(sum, 92 * ctx.q.crowd * (ctx.q.level === "standard" ? 1.15 : 1));
    const B = 220, got = new Set<number>();
    for (let gx = -B; gx <= B; gx += 40) for (let gz = -B; gz <= B; gz += 40) {
      const n = ctx.graph.nearest(x + gx, z + gz, 30, (e) => bikes.like(e) > 0);
      if (!n || got.has(n.edge)) continue; got.add(n.edge);
      const w = bikes.like(n.edge) * ctx.graph.length(n.edge); lanes.push({ e: n.edge, w }); sumB += w;
    }
    targetB = Math.min(sumB / 420, 17 * ctx.q.crowd * (ctx.q.level === "standard" ? 1.2 : 1)) * at(RIDERS, clock.minute) * (season === "winter" ? 0.2 : season === "summer" ? 1.15 : 0.9);
    bikes.around(x, z);
  };

  const frustum = new THREE.Frustum(), M = new THREE.Matrix4(), ball = new THREE.Sphere();
  const seen = (x: number, z: number) => { const y = world.groundY(x, z); ball.center.set(x, y + 1, z); ball.radius = 1.3; return frustum.intersectsSphere(ball) && !world.hidden(x, z, 1, y + 2); };

  const someone = (x: number, z: number, ok: (x: number, z: number) => boolean): boolean => {
    let r = rnd() * sum, i = 0; while (i < sides.length - 1 && (r -= sides[i].w) > 0) i++;
    const q = sides[i], o = [0, 0, 0, 0];
    if (!q) return false;
    const st = walks.strip(q.l, q.side); if (!st) return false;
    const lo = Math.max(2, q.l.s0), hi = q.l.s1; if (hi - lo < 6) return false;
    const s = lo + rnd() * (hi - lo); net.place(q.l, s, q.side * st.mid, o);
    if (Math.hypot(o[0] - x, o[1] - z) > 128 || !ok(o[0], o[1])) return false;
    const u = rnd(), day = clock.minute > 420 && clock.minute < 1290;
    const clip: Clip = u < 0.13 ? CLIP.walkPhone : u < 0.18 && day ? CLIP.push : u < 0.26 ? CLIP.leash : u < 0.42 ? CLIP.carry : CLIP.walk;
    // some walk in twos, some of those hold a child's pace
    const mate = clip === CLIP.walk && st.half > 0.55 && rnd() < 0.42 ? (day && rnd() < 0.25 ? 1000 + Math.floor(rnd() * kids.length) : Math.floor(rnd() * looks.length)) : -1, look = Math.floor(rnd() * looks.length), old = looks[look].hair.r > 0.2 && looks[look].hair.b > 0.2;
    walks.spawn(q.l, q.side, rnd() < 0.5 ? 1 : -1, s, look, clip, mate, (mate >= 1000 ? 0.95 : old ? 1.02 : 1.2 + rnd() * 0.42) * (clip === CLIP.walkPhone ? 0.88 : 1));
    return true;
  };
  const wheeler = (ok: (x: number, z: number) => boolean) => {
    let r = rnd() * sumB, i = 0; while (i < lanes.length - 1 && (r -= lanes[i].w) > 0) i++;
    if (!lanes[i]) return;
    const e = lanes[i].e, c = bikes.spawn(e, rnd() < 0.5 ? 1 : -1, rnd() * ctx.graph.length(e), Math.floor(rnd() * looks.length));
    if (c && !ok(c.x, c.z)) bikes.list.pop();
  };

  /* ---------- drawing ---------- */
  const order: Walker[] = [], byFar = (a: Walker, b: Walker) => a.far - b.far;
  const talkers: Array<{ x: number; y: number; z: number; why: Why | null; d: number }> = Array.from({ length: 6 }, () => ({ x: 0, y: 0, z: 0, why: null, d: Infinity })); let nTalk = 0;
  const hear = (x: number, y: number, z: number, why: Why | null) => { const d = Math.hypot(x - player.pos.x, z - player.pos.z); if (d < 5.5 && nTalk < talkers.length) { const t = talkers[nTalk++]; t.x = x; t.y = y; t.z = z; t.why = why; t.d = d; } };
  const person = (l: Look, clip: Clip, phase: number, x: number, y: number, z: number, h: number, wear: number, d: number, edge: number, far: boolean) => {
    if (d > edge !== far) return;
    if (d > 7) { ball.center.set(x, y + 0.9, z); ball.radius = d < 30 ? 3.2 : 1.2; if (!frustum.intersectsSphere(ball) || (d > 22 && world.hidden(x, z, 0.5, y + 1.9))) return; }
    crowd!.add(l, clip, phase, x, y, z, h, wear, d);
  };
  const draw = () => {
    if (!crowd || !ridden || !pets) return;
    const e = ctx.camera.position, far = REACH[ctx.q.level], night = light.night.value, shadow = Math.min(38, ctx.q.shadowRange * 0.5), season = ctx.season();
    crowd.near = DETAIL[ctx.q.level]; crowd.begin(); ridden.begin(night); pets.begin(); nTalk = 0;
    order.length = 0; for (const w of walks.list) order.push(w); order.sort(byFar);
    const u0 = Math.floor((e.x - far) / 200), u1 = Math.floor((e.x + far) / 200), w0 = Math.floor((-e.z - far) / 200), w1 = Math.floor((-e.z + far) / 200);
    for (let pass = 0; pass < 2; pass++) {
      for (const w of order) {
        if (w.far > far) break;
        const l = looks[w.look], ground = w.mode === 3 && w.far > 14 ? world.groundY(w.x, w.z) : world.surfaceAt(w.x, w.z).y, standing = w.mode === 2 || w.v < 0.12, hx = Math.sin(w.heading), hz = -Math.cos(w.heading);
        const hold = w.clip === CLIP.push || w.clip === CLIP.leash, clip: Clip = standing && !hold ? (w.clip === CLIP.walkPhone ? CLIP.phone : w.mate >= 0 ? CLIP.talk : CLIP.idle) : (w.clip as Clip), phase = standing && !hold ? clock.t * 0.13 + w.seed * 7 : w.gone / (STRIDE * l.height);
        const wear = l.wear | (w.clip === CLIP.walkPhone ? 1 << WEAR.phone : w.clip === CLIP.carry ? 1 << WEAR.bag : 0);
        person(l, clip, phase, w.x, ground, w.z, w.heading, wear, w.far, shadow, pass > 0);
        if (w.mate >= 0) {
          const m = w.mate >= 1000 ? kids[w.mate - 1000] : looks[w.mate], x = w.x + hz * 0.66, z = w.z - hx * 0.66; // on the left
          person(m, standing ? CLIP.idle : CLIP.walk, standing ? clock.t * 0.12 : w.gone / (STRIDE * m.height) + 0.4, x, ground, z, w.heading, m.wear, w.far, shadow, pass > 0);
        }
        if (pass) continue;
        if (w.far < 45 && w.clip === CLIP.leash) { const k = l.height; pets.add(0, w.x - hz * 0.69 * k + hx * 0.95 * k, ground, w.z + hx * 0.69 * k + hz * 0.95 * k, w.heading, standing ? 0 : w.gone * 6.5, FURS[Math.floor(w.seed * FURS.length)], k); }
        if (w.far < 45 && w.clip === CLIP.push) pets.add(1, w.x + hx * 0.43 * l.height, ground, w.z + hz * 0.43 * l.height, w.heading, 0, PRAMS[Math.floor(w.seed * PRAMS.length)], l.height);
        if (w.far < 9 && (w.mate >= 0 || w.clip === CLIP.walkPhone)) hear(w.x, ground + 1.6, w.z, null);
      }
      for (let u = u0; u <= u1; u++) for (let w = w0; w <= w1; w++) {
        const t = tiles.get(tileKey(u, w)); if (!t) continue;
        for (const s of t.still) {
          const d = Math.hypot(s.x - e.x, s.z - e.z);
          if (d > far * 0.8 || s.need > presence(s.why, clock.minute, season)) continue;
          const l = looks[s.look % looks.length];
          // coats and skirts do not bend to a chair
          person(l, s.clip, clock.t * s.rate + s.phase, s.x, s.y, s.z, s.heading, (s.clip === CLIP.sit || s.clip === CLIP.drink ? l.wear & ~(1 << WEAR.backpack | 1 << WEAR.coat | 1 << WEAR.skirt) : l.wear) | (s.clip === CLIP.sit ? 0 : s.wear), d, shadow, pass > 0);
          if (!pass && s.talks && d < 9) hear(s.x, s.y + 1.3, s.z, s.why);
        }
      }
      if (!pass) crowd.cast();
    }
    crowd.end();
    for (const c of bikes.list) {
      if (c.far > far * 1.3) continue;
      const y = world.surfaceAt(c.x, c.z).y;
      if (c.far > 8) { ball.center.set(c.x, y + 0.9, c.z); ball.radius = c.far < 40 ? 3.5 : 1.4; if (!frustum.intersectsSphere(ball) || (c.far > 25 && world.hidden(c.x, c.z, 0.9, y + 1.8))) continue; }
      const fx = Math.sin(c.heading) * 0.55, fz = -Math.cos(c.heading) * 0.55, own = c.own > (season === "winter" ? 0 : 0.42);
      ridden.add(c.x, y, c.z, c.heading, c.lean, Math.atan2(world.groundY(c.x + fx, c.z + fz) - world.groundY(c.x - fx, c.z - fz), 1.1), c.crank, own, own ? PAINTS[Math.floor(c.seed * PAINTS.length)] : c.seed < 0.35 ? BLUE : RED, c.far, looks[c.look]);
      if (night > 0.25 && c.far < 40) light.flash(c.x + fx * 4, y + 0.8, c.z + fz * 4, 0.1 * night, 0.1 * night, 0.09 * night, 6);
    }
    ridden.end(); pets.end();
  };

  /* somebody's sentence, now and then */
  const overhear = () => {
    if (!nTalk || quiet > 0 || !player.riding) return;
    let t = talkers[0]; for (let i = 1; i < nTalk; i++) if (talkers[i].d < t.d) t = talkers[i];
    const own = t.why && rnd() < 0.65;
    for (let k = 0; k < 40; k++) {
      const i = Math.floor(rnd() * LINES.length), l = LINES[i];
      if (said.includes(i) || !fits(l, clock.minute, ctx.season(), t.why) || (own && !l.why)) continue;
      said.push(i); if (said.length > 45) said.shift();
      quiet = 26 + rnd() * 30;
      bus.emit("say", { text: l.t, pos: new THREE.Vector3(t.x, t.y, t.z) });
      return;
    }
    quiet = 4;
  };

  const off = bus.on("teleport", () => { fresh = true; });
  const self: RideModule & { walks: Walks; bikes: Cyclists; readonly drawn: unknown } = {
    name: "people", walks, bikes, get drawn() { return crowd && { ...crowd.drawn, tris: crowd.tris }; },
    async init(progress) {
      crowd = await createCrowd(light); progress(0.6);
      ridden = await createRidden(26, light); pets = createPets(light);
      crowd.group.userData.shadowTo = ridden.group.userData.shadowTo = 1; pets.group.userData.shadowTo = 0;
      ctx.scene.add(crowd.group, ridden.group, pets.group); progress(1);
    },
    onTile(t: TileState) {
      const key = tileKey(t.u, t.w);
      if (tiles.has(key)) return;
      const shops: number[] = [], X = t.u * 200, Z = -t.w * 200;
      for (const b of t.data.bld) for (const [e, a, w, trade] of b.sh ?? []) { if (trade === "vacant" || trade === "office") continue; const r = b.r[0], n = r.length, j = (e * 2 + 2) % n, dx = r[j] - r[e * 2], dy = r[j + 1] - r[e * 2 + 1], d = Math.hypot(dx, dy) || 1, k = (a + w / 2) / d; shops.push(X + (r[e * 2] + dx * k) / 100, Z - (r[e * 2 + 1] + dy * k) / 100); }
      tiles.set(key, { still: stills(t, tuner.stops.get(key) ?? [], world), shops }); nx = Infinity;
    },
    offTile(t) { tiles.delete(tileKey(t.u, t.w)); },
    update() {
      const p = player.pos, e = ctx.camera.position, dt = clock.dt;
      if (fresh || Math.hypot(p.x - nx, p.z - nz) > 30 || Math.abs(clock.minute - asked) > 15) { if (fresh) { walks.clear(); bikes.list.length = 0; } survey(p.x, p.z); }
      if (fresh && sides.length) {
        fresh = false;
        const near = (x: number, z: number) => Math.hypot(x - p.x, z - p.z) > 5;
        for (let i = 0; i < 700 && walks.list.length < target * 0.8; i++) someone(p.x, p.z, near);
        for (let i = 0; i < 150 && bikes.list.length < targetB; i++) wheeler((x, z) => Math.hypot(x - p.x, z - p.z) > 14);
      }
      walks.step(dt, clock.t, p.x, p.z, player.vel.x, player.vel.z);
      bikes.step(dt, clock.t, p.x, p.z, player.vel.x, player.vel.z);
      for (let i = 0; i < walks.list.length; i++) {
        const w = walks.list[i]; w.far = Math.hypot(w.x - e.x, w.z - e.z);
        if (w.mode === 3) movers.add(w.x, w.z, Math.sin(w.heading) * w.v, -Math.cos(w.heading) * w.v, 2);
        if (Math.abs(w.x - p.x) < 25 && Math.abs(w.z - p.z) < 25) world.body(FOOT + i, "person", w.x, w.z, w.heading, 0.2, 0.25);
      }
      for (let i = 0; i < bikes.list.length; i++) {
        const c = bikes.list[i]; c.far = Math.hypot(c.x - e.x, c.z - e.z);
        movers.add(c.x, c.z, Math.sin(c.heading) * c.v, -Math.cos(c.heading) * c.v, 1);
        if (Math.abs(c.x - p.x) < 45 && Math.abs(c.z - p.z) < 45) world.body(WHEEL + i, "person", c.x, c.z, c.heading, 0.85, 0.25);
      }
      const t = tiles.get(tileKey(Math.floor(p.x / 200), Math.floor(-p.z / 200)));
      if (t) for (let i = 0; i < t.still.length; i++) { const s = t.still[i]; if (Math.abs(s.x - p.x) < 12 && Math.abs(s.z - p.z) < 12 && s.need <= presence(s.why, clock.minute, ctx.season())) world.body(STILL + i, "person", s.x, s.z, s.heading, 0.2, 0.25); }
      quiet -= dt; listen -= dt;
      if (listen <= 0) { listen = 0.35; overhear(); }
    },
    late() {
      const cam = ctx.camera, p = cam.position;
      cam.updateMatrixWorld(); frustum.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      wait -= clock.dt;
      if (wait <= 0 && !fresh) {
        wait = 0.15;
        const over = walks.list.length > target + 3, overB = bikes.list.length > targetB + 1;
        for (let i = walks.list.length - 1; i >= 0; i--) { const w = walks.list[i]; if (w.far > 150 || (w.far > (over ? 25 : 118) && !seen(w.x, w.z))) { walks.remove(i); break; } }
        for (let i = bikes.list.length - 1; i >= 0; i--) { const c = bikes.list[i]; if (c.far > 280 || (c.far > (overB ? 50 : 210) && !seen(c.x, c.z))) { bikes.list.splice(i, 1); break; } }
        if (walks.list.length < target) for (let k = 0; k < 4; k++) if (someone(p.x, p.z, (x, z) => { const d = Math.hypot(x - p.x, z - p.z); return d > 100 || (d > 18 && !seen(x, z)); })) break;
        if (bikes.list.length < targetB) wheeler((x, z) => { const d = Math.hypot(x - p.x, z - p.z); return d > 150 || (d > 35 && !seen(x, z)); });
      }
      draw();
    },
    retune() { dress(); fresh = true; },
    dispose() { off(); crowd?.dispose(); ridden?.dispose(); pets?.dispose(); },
  };
  return self;
};
