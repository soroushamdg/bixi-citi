/**
 * Drivers. Each follows a lane, keeps its distance (IDM), books its way across a junction before entering,
 * stops at red and at ARRÊT, waits for people, and gives bicycles room before passing. Pure logic: no three.js,
 * no drawing, no garbage once running. Everything invented; nothing here is data.
 */
import type { Conn, Junction, Link, Net } from "./net";

/** what the simulation needs to know of a vehicle's shape: length, width, wheelbase, front overhang */
export interface Shape { L: number; W: number; wb: number; fo: number }
export interface Car {
  id: number; kind: number; shape: Shape; seed: number; colour: number;
  link: Link; lane: number; /** along the link, or the connector while on it: where the front axle is */ s: number;
  conn: Conn | null; across: boolean; booked: boolean;
  /** metres right of the lane's middle, and where it is going */
  lat: number; v: number; a: number;
  x: number; z: number; rx: number; rz: number; hx: number; hz: number; steer: number; spin: number;
  /** −1 left, 1 right, 2 both */
  blink: number; brake: number;
  temper: number; arrive: number; stopped: boolean; wait: number; behind: number;
  /** seconds left at a bus stop; the stop served last on this link */
  dwell: number; served: number;
  /** about to leave a parking space: seconds until it dares */
  leaving: number; alive: boolean;
  /** distance to the eye, refreshed by the module */
  far: number;
}
/** people and bicycles near the road, refreshed every frame by whoever moves them */
export class Movers {
  n = 0;
  readonly x: Float32Array; readonly z: Float32Array; readonly vx: Float32Array; readonly vz: Float32Array; readonly kind: Uint8Array;
  constructor(readonly max = 220) { this.x = new Float32Array(max); this.z = new Float32Array(max); this.vx = new Float32Array(max); this.vz = new Float32Array(max); this.kind = new Uint8Array(max); }
  /** kind: 0 the player, 1 a cyclist, 2 somebody on foot */
  add(x: number, z: number, vx: number, vz: number, kind: number) { if (this.n >= this.max) return; const i = this.n++; this.x[i] = x; this.z[i] = z; this.vx[i] = vx; this.vz[i] = vz; this.kind[i] = kind; }
}

const T = 1.25, GAP = 1.9, COMFORT = 2.1;
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const isLong = (c: Shape) => c.L > 7.5;

export class Sim {
  readonly cars: Car[] = [];
  readonly movers = new Movers();
  t = 0;
  /** a driver lost patience with somebody in the way */
  onHonk: ((c: Car) => void) | null = null;
  private lanes = new Map<number, Car[]>(); private used: Car[][] = [];
  private inside = new Map<number, Car[]>(); private usedJ: Car[][] = [];
  private pool: Car[] = []; private next = 1; private o = new Float32Array(4); private honk = 0; private rs = 1;
  constructor(readonly net: Net, readonly stopsOf: (l: Link) => readonly number[] | undefined = () => undefined) {}

  private rnd() { let t = (this.rs = (this.rs + 0x6d2b79f5) | 0); t = Math.imul(t ^ (t >>> 15), 1 | t); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  private lane(l: Link, k: number): Car[] { const key = l.id * 4 + k; let a = this.lanes.get(key); if (!a) this.lanes.set(key, (a = [])); return a; }
  private box(j: Junction): Car[] { let a = this.inside.get(j.id); if (!a) this.inside.set(j.id, (a = [])); return a; }

  /* ---------- where next ---------- */
  private choose(c: Car) {
    const l = c.link, outs = l.to.out, long = isLong(c.shape);
    let best: Conn | null = null, bw = 0;
    for (let i = 0; i < outs.length; i++) {
      const b = outs[i];
      if (b === l.twin) continue; // nobody turns round in the road
      const dh = Math.sin(b.heading0 - l.heading1), ahead = Math.cos(b.heading0 - l.heading1), turn = ahead > 0.75 ? 0 : dh > 0 ? 1 : -1;
      let w = turn === 0 ? 5 : 1.4;
      if (ahead < -0.8) w = 0.01;
      if (l.n > 1) { if (turn > 0 && c.lane > 0) w = 0; if (turn < 0 && c.lane < l.n - 1) w = 0; }
      w *= [0.3, 1.5, 1.5, 1.2, 0.7][b.cls] ?? 0.2;
      if (long && b.cls >= 4) w *= 0.03;
      if (b.length < c.shape.L + 9) w *= 0.15;
      if (!b.to.out.length || (b.to.out.length === 1 && b.to.out[0] === b.twin)) w *= 0.02;
      w *= 0.35 + this.rnd();
      if (w > bw) { bw = w; best = this.net.conn(l, c.lane, b, turn > 0 ? 0 : turn < 0 ? b.n - 1 : Math.min(c.lane, b.n - 1)); }
    }
    // a lane that only offers a turn the street does not have: take whatever there is
    if (!best) for (const b of outs) if (b !== l.twin) { best = this.net.conn(l, c.lane, b, 0); break; }
    c.conn = best;
  }

  /* ---------- coming and going ---------- */
  add(kind: number, shape: Shape, l: Link, lane: number, s: number, v: number, colour: number): Car {
    const c = this.pool.pop() ?? ({} as Car);
    this.net.place(l, s, l.off[lane], this.o);
    const [x, z, hx, hz] = this.o;
    Object.assign(c, { id: this.next++, kind, shape, seed: this.rnd(), colour, link: l, lane, s, conn: null, across: false, booked: false, lat: 0, v, a: 0, x, z, rx: x - hx * shape.wb, rz: z - hz * shape.wb, hx, hz, steer: 0, spin: this.rnd() * 6, blink: 0, brake: 0, temper: 0.86 + this.rnd() * 0.2, arrive: 0, stopped: false, wait: 0, behind: 0, dwell: 0, served: -1, leaving: 0, alive: true, far: 0 });
    this.choose(c);
    this.cars.push(c);
    return c;
  }
  /** would a car of this length fit here without touching or surprising anybody? */
  free(l: Link, lane: number, s: number, L: number, v: number): boolean {
    this.net.place(l, s, l.off[lane], this.o);
    for (const c of this.cars) {
      if (Math.hypot(c.x - this.o[0], c.z - this.o[1]) < (L + c.shape.L) / 2 + 2.5 && (c.across || c.link !== l.twin)) return false;
      if (c.link !== l || c.across || (c.lane !== lane && Math.abs(c.lat) < 0.8)) continue;
      const d = c.s - s;
      if (d > -(L + 7 + c.v * 1.8) && d < c.shape.L + 7 + v * 1.8) return false;
    }
    return true;
  }
  /** a parked car wants out: it stands at (s, off right of the middle line) */
  pullOut(kind: number, shape: Shape, l: Link, s: number, off: number, colour: number, seed: number): Car {
    const c = this.add(kind, shape, l, 0, s, 0, colour);
    c.seed = seed; c.lat = off - l.off[0]; c.leaving = 2.8 + this.rnd() * 2.5; c.blink = off > 0 ? -1 : 1;
    this.net.place(l, s, off, this.o);
    c.x = this.o[0]; c.z = this.o[1]; c.rx = c.x - c.hx * shape.wb; c.rz = c.z - c.hz * shape.wb;
    return c;
  }
  remove(c: Car) { const i = this.cars.indexOf(c); if (i >= 0) { this.cars.splice(i, 1); c.alive = false; this.pool.push(c); } }
  clear() { for (const c of this.cars) { c.alive = false; this.pool.push(c); } this.cars.length = 0; }

  /** a lane moved (the street was measured): keep cars where they are and let them drift over */
  relane(l: Link, before: Float32Array) {
    for (const c of this.cars) {
      if (c.across || c.link !== l) { if (c.conn && (c.conn.a === l || c.conn.b === l)) { if (c.across) { const k = c.conn; c.conn = { ...k, lb: Math.min(k.lb, k.b.n - 1), la: Math.min(k.la, k.a.n - 1) }; } else c.conn = this.net.conn(c.link, c.lane, c.conn.b, Math.min(c.conn.lb, c.conn.b.n - 1)); } continue; }
      const old = before[Math.min(c.lane, before.length - 1)] + c.lat;
      c.lane = Math.min(c.lane, l.n - 1); c.lat = old - l.off[c.lane];
      if (c.conn) c.conn = this.net.conn(l, c.lane, c.conn.b, Math.min(c.conn.lb, c.conn.b.n - 1));
    }
  }

  /* ---------- one step ---------- */
  step(dt: number, t: number) {
    this.t = t; this.honk -= dt;
    if (dt <= 0) return;
    for (const a of this.used) a.length = 0;
    for (const a of this.usedJ) a.length = 0;
    this.used.length = this.usedJ.length = 0;
    const cars = this.cars;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (c.leaving > 0) continue;
      if (!c.across) {
        const a = this.lane(c.link, c.lane);
        if (!a.length) this.used.push(a);
        // sorted from the front of the street back
        let k = a.length; a.push(c); while (k && a[k - 1].s < c.s) { a[k] = a[k - 1]; k--; } a[k] = c;
      }
      if (c.across || c.booked) { const b = this.box(c.link.to); if (!b.length) this.usedJ.push(b); b.push(c); }
    }
    for (let i = 0; i < cars.length; i++) this.think(cars[i], dt);
    for (let i = cars.length - 1; i >= 0; i--) this.move(cars[i], dt);
  }

  private follow(c: Car, gap: number, vl: number): number {
    // brakes harder than comfort only when it must
    const acc = isLong(c.shape) ? 0.95 : 1.55, dv = c.v - vl, star = GAP + Math.max(0, c.v * T + (c.v * dv) / (2 * Math.sqrt(acc * COMFORT)));
    return acc * (1 - (star / Math.max(gap, 0.05)) ** 2);
  }

  private think(c: Car, dt: number) {
    const { net, movers: M } = this, sh = c.shape, half = sh.W / 2, l = c.link, front = c.s + sh.fo;
    if (c.leaving > 0) { this.dare(c, dt); return; }
    const acc = isLong(sh) ? 0.95 : 1.55;
    let want = (c.across ? Math.min(c.conn!.vmax, l.limit) : l.limit) * c.temper * (isLong(sh) ? 0.9 : 1);
    const conn = c.conn;
    if (!c.across && conn) { const d = Math.max(0, l.s1 - c.s); want = Math.min(want, Math.sqrt(conn.vmax * conn.vmax + 2 * 1.5 * d)); }
    // the next line may come up before there is time to look at it
    if (conn && (c.across || c.booked)) want = Math.min(want, 0.6 + Math.sqrt(2 * 1.7 * Math.max(0, (c.across ? conn.length : l.s1 + conn.length) - front + conn.b.s1 - conn.b.s0)));
    let a = acc * (1 - (c.v / Math.max(want, 0.1)) ** 4), held = false;
    if (a < -2.2) a = -2.2;

    /* the car in front */
    let gap = Infinity, vl = 0, lead: Car | null = null;
    const see = (o: Car, g: number) => { if (g < gap) { gap = g; vl = o.v; lead = o; } };
    if (!c.across) {
      const a0 = this.lane(l, c.lane);
      for (let i = a0.indexOf(c) - 1; i >= 0; i--) { see(a0[i], a0[i].s + sh0(a0[i]) - front); break; }
      // somebody still half in this lane
      if (l.n > 1) for (let k = 0; k < l.n; k++) if (k !== c.lane) { const b = this.lane(l, k); for (const o of b) if (o.s > c.s && Math.abs(l.off[k] + o.lat - l.off[c.lane] - c.lat) < half + o.shape.W / 2 + 0.25) see(o, o.s + sh0(o) - front); }
    }
    const jn = l.to, inside = this.box(jn), toLine = (c.across ? 0 : l.s1) - front;
    if (conn) {
      for (const o of inside) {
        if (o === c || !o.across || !o.conn) continue;
        const ahead = c.across ? o.s - c.s : 1;
        if (ahead <= 0) continue;
        const tail = o.s + sh0(o), g = (c.across ? -front : l.s1 - front) + tail;
        if (o.conn === conn || (o.conn.a === l && o.conn.la === c.lane && tail < Math.min(9, o.conn.length * 0.6)) || (o.conn.b === conn.b && o.conn.lb === conn.lb && c.across && ahead > 1)) see(o, g);
      }
      if (c.across || c.booked) {
        const b = this.lane(conn.b, conn.lb), o = b.length ? b[b.length - 1] : null;
        if (o && o !== c) see(o, (c.across ? conn.length - front : l.s1 - front + conn.length) + o.s + sh0(o) - conn.b.s0);
      }
    }
    if (gap < 80) a = Math.min(a, this.follow(c, gap, vl));

    /* the junction */
    if (c.booked && jn.signal && toLine > (c.v * c.v) / 6.5 + 1) {
      // held up on the way: the light may have changed
      const m = net.phase(jn, l.heading1, this.t).main;
      if (m === "red" || m === "yellow") { c.booked = false; const k = inside.indexOf(c); if (k >= 0) inside.splice(k, 1); }
    }
    if (!c.across && conn && !c.booked) {
      const stopping = (c.v * c.v) / (2 * COMFORT) + 2.5 + c.v * 0.35;
      if (toLine < stopping + 14) {
        const ok = this.mayGo(c, conn, jn, toLine);
        if (ok && toLine < stopping + 1) { c.booked = true; if (!inside.length) this.usedJ.push(inside); inside.push(c); }
        else if (!ok || toLine < stopping) { if (toLine > -1.2) { a = Math.min(a, this.follow(c, toLine + GAP - 0.6, 0)); held = true; } }
      }
      if (c.v < 0.25 && toLine < 2.5 && !c.stopped) { c.stopped = true; c.arrive = this.t; }
    } else if (!conn && toLine < 30) a = Math.min(a, this.follow(c, toLine + 1, 0));

    /* a bus at its stop */
    if (sh.L > 11 && !c.across) {
      const st = this.stopsOf(l);
      if (c.dwell > 0) { c.dwell -= dt; a = Math.min(a, -3); held = true; }
      else if (st) for (let i = 0; i < st.length; i++) {
        const d = st[i] - front;
        if (i <= c.served || d < -3 || d > 45) continue;
        a = Math.min(a, this.follow(c, d + GAP, 0));
        if (d < 1.4 && c.v < 0.3) { c.dwell = 7 + c.seed * 8; c.served = i; }
        break;
      }
    }

    /* people and bicycles */
    let shift = 0, blocked = false;
    if (c.far < 150) {
      const hx = c.hx, hz = c.hz, cx = c.x, cz = c.z, turny = c.across ? Math.abs(conn!.turn) > 0 : toLine < 9 && c.booked && conn !== null && conn.turn !== 0;
      for (let i = 0; i < M.n; i++) {
        const dx = M.x[i] - cx, dz = M.z[i] - cz;
        if (dx > 34 || dx < -34 || dz > 34 || dz < -34) continue;
        const f = dx * hx + dz * hz, o = -dx * hz + dz * hx, vf = M.vx[i] * hx + M.vz[i] * hz, vo = -M.vx[i] * hz + M.vz[i] * hx, foot = M.kind[i] === 2, r = foot ? 0.35 : 0.45;
        const g = f - sh.fo - (foot ? 0.4 : 0.85);
        if (f < -sh.wb - 1 || g > 9 + c.v * 2.6) continue;
        if (turny) {
          if (this.onPath(c, M.x[i], M.z[i], half + r + 0.35) || this.onPath(c, M.x[i] + M.vx[i] * 0.9, M.z[i] + M.vz[i] * 0.9, half + r + 0.35)) { if (f > 0) { a = Math.min(a, this.follow(c, Math.max(0.1, Math.hypot(dx, dz) - sh.fo - 1.3), 0)); blocked = true; } }
          continue;
        }
        if (g < -0.4 && f < sh.fo) { // alongside: do not squeeze
          if (Math.abs(o) < half + r + 0.75) shift = Math.min(shift, o > 0 ? o - (half + r + 0.75) : shift);
          continue;
        }
        const tt = clamp(g / Math.max(c.v - Math.max(vf, 0), 1.2), 0, 2.6), o1 = o + vo * tt, clear = half + r + (foot ? 0.55 : 0.5 + clamp(c.v * 0.045, 0, 0.6));
        const near = Math.min(Math.abs(o), Math.abs(o1)), cross = o * o1 < 0;
        if (!cross && near >= clear) continue;
        if (foot || Math.abs(vo) > 1.1) { if (Math.abs(vo) > 0.25 || near < half + r + 0.1) { a = Math.min(a, this.follow(c, Math.max(0.1, g), 0)); blocked = true; } continue; }
        // a bicycle: pass if there is room on the left, otherwise wait behind
        const need = clear - o, room = c.across ? 0 : this.roomLeft(c, f);
        if (o > -0.2 && need <= room && !(toLine < 22 && !c.across)) { shift = Math.min(shift, -need); if (g < 5 && Math.abs(o) < half + r + 0.3) a = Math.min(a, this.follow(c, Math.max(0.2, g), Math.max(0, vf))); }
        else { a = Math.min(a, this.follow(c, Math.max(0.1, g), Math.max(0, vf))); if (vf < 1.2) blocked = true; }
      }
    }
    const rate = Math.min(1.15, 0.2 * c.v), goal = c.across ? 0 : c.dwell > 0 || shift !== 0 ? c.lat + shift : 0;
    c.lat += clamp((goal - c.lat) * 1.6, -rate, rate) * dt;

    /* a slower one in front and a free lane beside it */
    if (!c.across && !c.booked && l.n > 1 && lead && gap < 16 && vl < want * 0.45 && toLine > 45 && Math.abs(c.lat) < 0.3 && c.wait < 8 && (lead as Car).booked === false) this.change(c);

    c.wait = c.v < 0.15 ? c.wait + dt : 0;
    c.behind = blocked && c.v < 0.4 ? c.behind + dt : Math.max(0, c.behind - dt * 2);
    if (c.behind > 7 && this.honk <= 0 && !held) { this.honk = 25; c.behind = -12; this.onHonk?.(c); }
    c.a = clamp(a, -7.5, acc);
    if (gap < 0.6) c.a = Math.min(c.a, -7.5);

    /* lights */
    const turn = conn && conn.turn !== 0 && Math.abs(conn.turn) < 2 && (c.across || toLine < 38) ? conn.turn : conn?.turn === 2 && toLine < 30 ? -1 : 0;
    c.blink = c.dwell > 0 ? 1 : turn || (c.lat < -0.9 && shift === 0 && c.leaving < 0 ? -1 : 0);
    if (c.leaving < 0 && Math.abs(c.lat) < 0.3) c.leaving = 0;
    c.brake = c.a < -0.55 || c.v < 0.12 ? 1 : 0;
  }

  /** is a point on the way this car takes through the junction? */
  private onPath(c: Car, x: number, z: number, r: number): boolean {
    const k = c.conn!, p = k.p, s = c.across ? c.s : 0;
    for (let i = 1; i < k.at.length; i++) {
      if (k.at[i] < s || k.at[i] > s + 13) continue;
      const dx = p[i * 2] - x, dz = p[i * 2 + 1] - z;
      if (dx * dx + dz * dz < r * r) return true;
    }
    const b = k.b, left = k.length - s;
    if (left < 11) for (let d = 1; d < 11 - left; d += 2) { this.net.place(b, b.s0 + d, b.off[k.lb], this.o); const dx = this.o[0] - x, dz = this.o[1] - z; if (dx * dx + dz * dz < r * r) return true; }
    return false;
  }

  /** metres this car may move to the left at the moment without meeting anybody */
  private roomLeft(c: Car, ahead: number): number {
    const l = c.link, half = c.shape.W / 2, here = l.off[c.lane] + c.lat;
    if (c.lane < l.n - 1) return here - l.off[c.lane + 1] - half - 1.15 > 0 ? here - l.off[c.lane + 1] - half - 1.15 : 0;
    if (l.oneway) return here - half + l.inL - 0.3;
    const near = here - half - 0.25; // up to the middle line
    // over the line only with nobody coming
    const tw = l.twin;
    if (!tw) return near;
    const need = ahead + 25 + c.v * 6, back = l.length - c.s;
    for (let k = 0; k < tw.n; k++) for (const o of this.lane(tw, k)) if (o.s < back + 6 && o.s > back - need - o.v * 4) return near;
    if (l.length - c.s < ahead + 28) return near;
    return near + Math.min(1.5, l.inL - 0.6);
  }

  private change(c: Car) {
    const l = c.link;
    for (const d of [1, -1]) {
      const k = c.lane + d;
      if (k < 0 || k >= l.n) continue;
      let ok = true;
      for (const o of this.lane(l, k)) { const g = o.s - c.s; if (g > -(c.shape.L + 5 + o.v * 1.6) && g < o.shape.L + 9 + c.v) { ok = false; break; } }
      const b = c.conn?.b;
      if (!ok || !b || (c.conn!.turn !== 0)) continue;
      c.lat += l.off[c.lane] - l.off[k]; c.lane = k;
      c.conn = this.net.conn(l, k, b, Math.min(k, b.n - 1));
      return;
    }
  }

  private dare(c: Car, dt: number) {
    c.brake = 1; c.v = 0; c.a = 0;
    c.leaving -= dt;
    if (c.leaving > 0) return;
    c.leaving = 0.7;
    const l = c.link;
    if (l.s1 - c.s < 14 || !this.free(l, 0, c.s, c.shape.L + 5, 5)) return;
    const M = this.movers;
    for (let i = 0; i < M.n; i++) { // nobody riding up from behind, nobody just ahead
      const dx = M.x[i] - c.x, dz = M.z[i] - c.z, f = dx * c.hx + dz * c.hz, o = Math.abs(-dx * c.hz + dz * c.hx);
      if (o < 5 && f > -26 && f < 12) return;
    }
    c.leaving = -1;
  }

  /** green, room beyond, and nobody whose way we would cut */
  private mayGo(c: Car, k: Conn, j: Junction, toLine: number): boolean {
    const net = this.net, sh = c.shape;
    if (j.signal) {
      const m = net.phase(j, c.link.heading1, this.t).main;
      if (m === "red" || (m === "arrow" && k.turn !== 0)) return false;
      if (m === "yellow" && (toLine > (c.v * c.v) / 10 + 0.3 || c.v < 1) && !(k.turn < 0 && toLine < 2)) return false;
      // still lit when the wheels get there?
      const acc = isLong(sh) ? 0.8 : 1.3, eta = (Math.sqrt(c.v * c.v + 2 * acc * Math.max(0, toLine + sh.fo)) - c.v) / acc;
      if (toLine > (c.v * c.v) / 10 + 0.3 && net.phase(j, c.link.heading1, this.t + eta + 0.4).main === "red") return false;
    } else if (c.link.stop && !(c.stopped && this.t - c.arrive > 0.7)) return false;
    if (toLine < -sh.L) return true;
    /* room on the other side */
    const inside = this.box(j), b = this.lane(k.b, k.lb), last = b.length ? b[b.length - 1] : null;
    let room = last ? last.s + sh0(last) - k.b.s0 + Math.min(last.v * 1.6, 9) : 1e9;
    for (const o of inside) if (o.conn && o.conn.b === k.b && o.conn.lb === k.lb) { if (room > 1e8) room = k.b.s1 - k.b.s0; room -= o.shape.L + 2.5; }
    if (room < sh.L + 2.2) return false;
    for (const o of inside) if (o !== c && o.conn && net.clashes(k, o.conn)) return false;
    /* who has priority */
    for (const f of j.in) {
      if (f === c.link) continue;
      let lit = true;
      if (j.signal) {
        const m = net.phase(j, f.heading1, this.t).main;
        lit = m === "green" || m === "arrow" || m === "yellow";
        if (!lit || k.turn >= 0) continue; // on green only a left turn waits for the other side
      }
      for (let q = 0; q < f.n; q++) {
        const a = this.lane(f, q), o = a.length ? a[0] : null;
        if (!o || !o.conn || o.booked || !net.clashes(k, o.conn)) continue;
        const d = f.s1 - o.s - o.shape.fo;
        if (j.signal) { if (o.conn.turn < 0 ? o.id < c.id && d < 3 && o.v < 1 && c.v < 1 : d < 10 + o.v * 4.5 && (o.v > 0.6 || d < 6) && o.wait < 6) return false; }
        else if (f.stop) { if (c.link.stop && o.stopped && (o.arrive < c.arrive || (o.arrive === c.arrive && o.id < c.id)) && o.wait < 9) return false; }
        else if ((c.link.stop || k.turn < 0) && d < 7 + o.v * 4.2 && o.wait < 5) return false;
      }
    }
    return true;
  }

  private move(c: Car, dt: number) {
    if (c.leaving > 0) return;
    const v0 = c.v;
    c.v = Math.max(0, c.v + c.a * dt);
    if (c.a < 0 && c.v < 0.05) c.v = 0;
    const d = (v0 + c.v) * 0.5 * dt;
    c.s += d; c.spin += d;
    if (!c.across && c.conn && c.s >= c.link.s1) { c.s -= c.link.s1; c.across = true; c.booked = false; }
    else if (!c.across && !c.conn && c.s >= c.link.length - 1) { c.s = c.link.length - 1; c.v = 0; }
    if (c.across && c.s >= c.conn!.length) {
      const k = c.conn!;
      c.s = c.s - k.length + k.b.s0; c.link = k.b; c.lane = Math.min(k.lb, k.b.n - 1); c.across = false; c.booked = false; c.stopped = false; c.served = -1; c.lat = 0;
      this.choose(c);
    }
    const o = this.o;
    if (c.across) { this.net.along(c.conn!, c.s, o); o[0] -= o[3] * c.lat; o[1] += o[2] * c.lat; } else this.net.place(c.link, c.s, c.link.off[c.lane] + c.lat, o);
    // the front axle goes where the path goes, the rear is towed
    c.x = o[0]; c.z = o[1];
    let dx = c.x - c.rx, dz = c.z - c.rz; const q = Math.hypot(dx, dz) || 1; dx /= q; dz /= q;
    c.rx = c.x - dx * c.shape.wb; c.rz = c.z - dz * c.shape.wb;
    c.hx = dx; c.hz = dz;
    const st = Math.asin(clamp(dx * o[3] - dz * o[2], -0.6, 0.6));
    c.steer += (st - c.steer) * Math.min(1, dt * 8);
  }
}
/** from the front axle to the rear bumper, negative */
const sh0 = (o: Car) => o.shape.fo - o.shape.L;
