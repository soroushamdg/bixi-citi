/**
 * People on the pavement: they keep to the sidewalks beside the streets of the traffic net, turn corners, wait for the
 * walking man (or for a gap where there is none) and cross where the crosswalk is. Pure logic, no drawing.
 */
import { MARK, SURF } from "@/lib/ride/format";
import { RIDE_TILE } from "@/lib/ride/geo";
import type { World } from "../core/types";
import type { Junction, Link, Net } from "../traffic/net";
import type { Sim } from "../traffic/sim";

/** one side of a street, seen along the link: middle of the walkable strip and half its width */
export interface Strip { mid: number; half: number }
/** a street as it leaves a junction; `out` 1 when the link runs outwards */
export interface Arm { l: Link; out: 1 | -1; heading: number; /** where the crosswalk lies along the link */ s: number; right: Strip | null; left: Strip | null }

export interface Walker {
  link: Link; side: 1 | -1; dir: 1 | -1; s: number;
  /** offset from the strip's middle, and where it should go */
  lat: number; want: number; own: number;
  /** 0 along a street, 1 to a point, 2 waiting to cross, 3 crossing */
  mode: 0 | 1 | 2 | 3;
  x: number; z: number; heading: number; v: number; pace: number;
  j: Junction | null; corner: number; turn: 1 | -1; left: number; goal: number; goalRight: boolean; tx: number; tz: number; waited: number;
  /** metres walked */ gone: number; far: number; look: number; clip: number; mate: number; seed: number; check: number;
}

const armOf = (A: Arm[], l: Link, dir: number): Arm | null => { for (const q of A) if (q.l === l && q.out > 0 === dir < 0) return q; return null; };
export const canon = (l: Link) => (l.twin && l.twin.id < l.id ? l.twin : l);

export class Walks {
  readonly list: Walker[] = [];
  private strips = new Map<Link, [Strip | null, Strip | null]>(); private armsOf = new Map<Junction, { a: Arm[]; whole: boolean; at: number }>(); private now = 0; private o = [0, 0, 0, 0]; private pool: Walker[] = [];
  constructor(readonly net: Net, readonly sim: Sim, readonly world: Pick<World, "surfaceAt" | "tile" | "collide">, readonly rnd: () => number) {}

  /** sidewalk right (0) and left (1) of a link; null when there is none, or not known yet */
  strip(l: Link, side: 1 | -1): Strip | null {
    let q = this.strips.get(l);
    if (!q) {
      const o = this.o, got: [Strip | null, Strip | null] = [null, null]; let known = 0;
      for (const [k, sg] of [[0, 1], [1, -1]] as const) {
        const a: number[] = [], b: number[] = [];
        for (let i = 0; i < 7; i++) {
          this.net.place(l, l.s0 + ((l.s1 - l.s0) * (i + 0.5)) / 7, 0, o);
          if (!this.world.tile(Math.floor(o[0] / RIDE_TILE), Math.floor(-o[1] / RIDE_TILE))?.data) continue;
          known++;
          let from = -1, to = -1;
          for (let d = 2; d < 16; d += 0.4) { const walk = this.world.surfaceAt(o[0] - o[3] * d * sg, o[1] + o[2] * d * sg).s === SURF.sidewalk; if (walk && from < 0) from = d; if (walk) to = d; else if (from > 0 && d - from > 0.9) break; else if (!walk && from > 0) from = -1; }
          if (from > 0 && to - from > 0.7) { a.push(from); b.push(to); }
        }
        if (a.length < 4) continue;
        const mid = (v: number[]) => v.sort((m, n) => m - n)[v.length >> 1], lo = mid(a), hi = Math.min(mid(b), lo + 4.5);
        got[k] = { mid: (lo + hi) / 2 + 0.1, half: Math.max(0.25, (hi - lo) / 2 - 0.55) };
      }
      if (known < 8) return null;
      this.strips.set(l, (q = got));
    }
    return q[side > 0 ? 0 : 1];
  }

  /** streets around a junction, clockwise */
  arms(j: Junction): Arm[] {
    const had = this.armsOf.get(j);
    // streets that reach into tiles still on their way are looked at again
    if (had && (had.whole || this.now - had.at < 4)) return had.a;
    const a: Arm[] = []; let whole = true;
    const seen = new Set<Link>();
    for (const q of [...j.out, ...j.in]) {
      const l = canon(q);
      if (seen.has(l)) continue; seen.add(l);
      const out = l.from === j ? 1 : -1, heading = out > 0 ? l.heading0 : l.heading1 + Math.PI, r = this.strip(l, 1), f = this.strip(l, -1);
      // the painted crosswalk decides where to cross
      let s = out > 0 ? Math.max(0.5, l.s0 - 2.4) : Math.min(l.length - 0.5, l.s1 + 2.4), bd = 9;
      if (!this.strips.has(l)) whole = false;
      const t = this.world.tile(Math.floor(j.x / RIDE_TILE), Math.floor(-j.z / RIDE_TILE));
      if (t?.data) for (const m of t.data.mark) {
        if (m.k !== MARK.zebra && m.k !== MARK.crossLines) continue;
        const x = t.u * RIDE_TILE + (m.p[0] + m.p[2]) / 200, z = -t.w * RIDE_TILE - (m.p[1] + m.p[3]) / 200;
        if (Math.hypot(x - j.x, z - j.z) > 32) continue;
        const p = this.net.project(l, x, z), d = Math.abs(p.s - s);
        if (Math.abs(p.off) < 3 && d < bd) { bd = d; s = p.s; }
      }
      a.push({ l, out, heading: Math.atan2(Math.sin(heading), Math.cos(heading)), s, right: out > 0 ? r : f, left: out > 0 ? f : r });
    }
    a.sort((p, q) => p.heading - q.heading);
    this.armsOf.set(j, { a, whole, at: this.now });
    return a;
  }
  forget() { this.strips.clear(); this.armsOf.clear(); }

  spawn(l: Link, side: 1 | -1, dir: 1 | -1, s: number, look: number, clip: number, mate: number, pace: number): Walker {
    const w = this.pool.pop() ?? ({} as Walker), st = this.strip(l, side)!;
    // keep right of those who come towards us
    const own = side * dir * Math.min(st.half, 0.45) * (0.5 + 0.7 * this.rnd()) * (this.rnd() < 0.85 ? 1 : -1);
    Object.assign(w, { link: l, side, dir, s, lat: own, want: own, own, mode: 0, x: 0, z: 0, heading: 0, v: pace, pace, j: null, corner: 0, turn: 1, left: 0, goal: 0, goalRight: true, tx: 0, tz: 0, waited: 0, gone: this.rnd() * 9, far: 0, look, clip, mate, seed: this.rnd(), check: this.rnd() * 0.3 });
    this.put(w); w.heading = Math.atan2(this.o[2], -this.o[3]) + (dir < 0 ? Math.PI : 0);
    this.list.push(w);
    return w;
  }
  remove(i: number) { this.pool.push(this.list[i]); this.list.splice(i, 1); }
  clear() { this.pool.push(...this.list); this.list.length = 0; }

  private put(w: Walker) { const st = this.strip(w.link, w.side); this.net.place(w.link, w.s, w.side * (st?.mid ?? w.link.kerbR + 1.5) + w.lat, this.o); w.x = this.o[0]; w.z = this.o[1]; }
  /** kerb end of a crosswalk */
  private kerb(a: Arm, right: boolean) { const sg = (right ? 1 : -1) * a.out, st = right ? a.right : a.left, k = sg > 0 ? a.l.kerbR : a.l.kerbL; this.net.place(a.l, a.s, sg * (st ? Math.min(st.mid, k + 1) : k + 0.8), this.o); }

  /** at a corner: pick a street, and the way round with the fewest crossings */
  private decide(w: Walker, j: Junction) {
    const A = this.arms(j), n = A.length, i = A.findIndex((a) => a.l === w.link && (a.out > 0) === (w.dir < 0)), from = i < 0 ? 0 : i, right = A[from].out * w.side > 0, corner = right ? from : (from + n - 1) % n;
    let best = -1, bw = 0, br = true;
    for (let k = 0; k < n; k++) for (const r of [true, false]) {
      const st = r ? A[k].right : A[k].left;
      if (!st || A[k].l.length < 14 || (k === from && r === right)) continue;
      const c = r ? k : (k + n - 1) % n, cw = (c - corner + n) % n, steps = Math.min(cw, n - cw);
      const ahead = Math.cos(A[k].heading - A[from].heading) < -0.7;
      const q = (k === from ? 0.12 : ahead ? 3 : 1) * [1, 0.55, 0.12, 0.01][Math.min(3, steps)] * (0.3 + this.rnd());
      if (q > bw) { bw = q; best = k; br = r; }
    }
    if (best < 0) { w.dir = -w.dir as 1 | -1; w.own = w.want = -w.own; return; } // a dead end: back again
    const c = br ? best : (best + n - 1) % n, cw = (c - corner + n) % n;
    w.j = j; w.corner = corner; w.goal = best; w.goalRight = br; w.turn = cw <= n - cw ? 1 : -1; w.left = Math.min(cw, n - cw);
    this.next(w);
  }
  private next(w: Walker) {
    const A = this.arms(w.j!), n = A.length;
    if (w.left > 0) {
      // clockwise the next street in our way is the one after this corner, and we stand on its left
      const a = w.turn > 0 ? (w.corner + 1) % n : w.corner;
      this.kerb(A[a], w.turn < 0); w.tx = this.o[0]; w.tz = this.o[1]; w.mode = 1; w.waited = 0;
      return;
    }
    const a = A[w.goal], st = (w.goalRight ? a.right : a.left)!, sg = ((w.goalRight ? 1 : -1) * a.out) as 1 | -1;
    w.link = a.l; w.side = sg; w.dir = a.out; w.own = sg * w.dir * Math.min(st.half, 0.45) * (0.5 + 0.6 * w.seed); w.want = w.lat = w.own;
    w.s = Math.max(1, Math.min(a.l.length - 1, a.s + a.out * 2.5));
    this.net.place(a.l, w.s, sg * st.mid + w.lat, this.o); w.tx = this.o[0]; w.tz = this.o[1]; w.mode = 1; w.j = null;
  }

  /** may somebody step onto this street now? */
  private safe(j: Junction, a: Arm, t: number, px: number, pz: number, pv: number): boolean {
    if (j.signal) return this.net.phase(j, a.heading + Math.PI / 2, t).ped === "walk";
    this.net.place(a.l, a.s, 0, this.o);
    const [x, z] = this.o;
    for (const c of this.sim.cars) { const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz); if (d < 45 && c.v > 0.8 && dx * c.hx + dz * c.hz > 0 && d < 4 + c.v * 3.6 && !(c.link.stop && !c.across && d > 5)) return false; }
    return !(pv > 1.5 && Math.hypot(x - px, z - pz) < 3 + pv * 2);
  }

  /** `p`: where the player is and how fast; people give way a little */
  step(dt: number, t: number, px: number, pz: number, pvx: number, pvz: number) {
    const pv = Math.hypot(pvx, pvz), L = this.list; this.now = t;
    for (let i = 0; i < L.length; i++) {
      const w = L[i];
      let pace = w.pace;
      const dx = w.x - px, dz = w.z - pz, d = Math.hypot(dx, dz);
      // a bicycle coming at somebody on the pavement: stop and lean out of its way
      const near = d < 3 + pv * 1.1 && pv > 0.5 && (dx * pvx + dz * pvz) / (d * pv + 1e-6) > 0.8;
      if (near && w.mode !== 3) pace *= 0.25;
      if (d < 0.9 && pv < 0.5) pace *= 0.4;
      if (w.mode === 2) {
        w.v = 0; w.waited += dt;
        const A = this.arms(w.j!), n = A.length, a = w.turn > 0 ? (w.corner + 1) % n : w.corner;
        this.kerb(A[a], w.turn > 0); const tx = this.o[0], tz = this.o[1];
        this.face(w, tx - w.x, tz - w.z, dt);
        if (w.waited > 0.4 + w.seed * 0.7 && this.safe(w.j!, A[a], t, px, pz, pv)) { w.tx = tx + (w.seed - 0.5) * 1.2; w.tz = tz + (w.seed - 0.5) * 0.6; w.mode = 3; w.corner = (w.corner + w.turn + n) % n; w.left--; }
        continue;
      }
      if (w.mode === 3) pace *= 1.12;
      w.v += (pace - w.v) * Math.min(1, dt * 4);
      const go = w.v * dt; w.gone += go;
      if (w.mode === 1 || w.mode === 3) {
        const ex = w.tx - w.x, ez = w.tz - w.z, e = Math.hypot(ex, ez);
        if (e < Math.max(0.12, go)) {
          if (w.mode === 1 && !w.j) { w.mode = 0; continue; }
          if (w.mode === 1) { w.mode = 2; w.waited = 0; continue; }
          this.next(w); continue;
        }
        w.x += (ex / e) * go; w.z += (ez / e) * go;
        this.face(w, ex, ez, dt);
        continue;
      }
      /* along the street */
      const l = w.link, st = this.strip(l, w.side);
      w.s += go * w.dir;
      const A = this.arms(w.dir > 0 ? l.to : l.from), a = armOf(A, l, w.dir), end = a ? a.s - w.dir * 1.6 : w.dir > 0 ? l.length - 1 : 1;
      if (!st || (w.dir > 0 ? w.s >= end : w.s <= end)) { this.put(w); this.decide(w, w.dir > 0 ? l.to : l.from); continue; }
      w.check -= dt;
      if (w.check <= 0 && w.far < 60) {
        w.check = 0.22;
        w.want = w.own;
        this.net.place(l, w.s + w.dir * 1.1, w.side * st.mid + w.lat, this.o);
        const hits = this.world.collide(this.o[0], this.o[1], 0.34);
        for (const h of hits) if (h.kind === "prop" || h.kind === "wall") { const r = h.nx * -this.o[3] + h.nz * this.o[2]; w.want = Math.max(-st.half - 0.5, Math.min(st.half + 0.5, w.lat + (Math.abs(r) > 0.15 ? Math.sign(r) : -Math.sign(w.lat || 1)) * (h.depth + 0.5))); w.check = 0.6; break; }
        if (near) { const r = (-dx * pvz + dz * pvx) / pv, along = Math.sign(this.o[2] * pvx + this.o[3] * pvz) || 1; w.want = Math.max(-st.half - 0.4, Math.min(st.half + 0.4, w.lat + (r >= 0 ? 1 : -1) * along * 0.7)); }
        else for (let k = 0; k < L.length; k++) { // slower ones ahead are passed
          const q = L[k];
          if (q === w || q.link !== l || q.side !== w.side || q.mode) continue;
          const g = (q.s - w.s) * w.dir;
          if (g > 0 && g < 2.4 && Math.abs(q.lat - w.lat) < 0.55) { const s = w.lat >= q.lat ? 1 : -1, n = q.lat + s * 0.72; w.want = Math.abs(n) <= st.half + 0.35 ? n : q.lat - s * 0.72; break; }
        }
      }
      w.lat += Math.max(-0.6 * dt, Math.min(0.6 * dt, w.want - w.lat));
      const ox = w.x, oz = w.z; this.put(w);
      if (go > 1e-4) this.face(w, w.x - ox, w.z - oz, dt);
    }
  }
  private face(w: Walker, dx: number, dz: number, dt: number) { const a = Math.atan2(dx, -dz) - w.heading; w.heading += Math.atan2(Math.sin(a), Math.cos(a)) * Math.min(1, dt * 6); }
}
