/** Other people on bicycles: along bike paths, lanes and quiet streets, stopping at red. Movement here, drawing in ridden.ts. */
import { BIKE, ROAD } from "@/lib/ride/format";
import type { Graph } from "../core/types";
import type { Junction, Link, Net } from "../traffic/net";
import type { Sim } from "../traffic/sim";

export interface Cyclist {
  edge: number; dir: 1 | -1; s: number; line: Float32Array; length: number;
  x: number; z: number; heading: number; v: number; pace: number; lean: number; crank: number; dodge: number;
  far: number; look: number; own: number; seed: number;
}
/** how much somebody on a bike likes an edge */
const LIKE: Record<number, number> = { [ROAD.primary]: 0.25, [ROAD.secondary]: 0.5, [ROAD.tertiary]: 0.8, [ROAD.residential]: 1, [ROAD.bikeway]: 7, [ROAD.path]: 0.5 };

export class Cyclists {
  readonly list: Cyclist[] = [];
  private p = [0, 0]; private near: Junction[] = [];
  constructor(readonly graph: Graph, readonly net: Net, readonly sim: Sim, readonly rnd: () => number) {}

  like(e: number): number { const q = this.graph.file.e[e]; return (LIKE[q[2]] ?? 0) * (q[6] >= BIKE.lane ? 5 : q[6] === BIKE.shared ? 1.8 : 1); }
  private open(e: number, dir: number) { const w = this.graph.file.e[e][5]; return !w || w === dir; }
  /** the traffic lights that matter here; call when the rider has moved a block */
  around(x: number, z: number, r = 330) { this.near = this.net.junctions.filter((j) => j.signal && Math.abs(j.x - x) < r && Math.abs(j.z - z) < r); }

  /** metres right of the middle line */
  private side(c: Cyclist): number {
    const q = this.graph.file.e[c.edge];
    if (q[2] >= ROAD.bikeway) return q[5] ? 0.15 : 0.75;
    const links = this.net.byEdge[c.edge];
    let l: Link | undefined;
    for (const k of links) if (Math.cos(k.heading0 - c.heading) > 0.3) l = k;
    if (!l) return links[0] ? -(links[0].inL - 0.5) : 2.2; // against a one-way street: on the other side of it
    if (l.bikeR < Infinity) return (l.bikeR + Math.min(l.kerbR, l.parkR < l.bikeR ? Infinity : l.parkR)) / 2;
    return l.inR - 0.42;
  }
  private along(c: Cyclist, s: number): [number, number] {
    const l = c.line, n = l.length, fw = c.dir > 0;
    let d = Math.max(0, s);
    for (let i = 0; i + 3 < n; i += 2) {
      const a = fw ? i : n - 2 - i, b = fw ? i + 2 : n - 4 - i, dx = l[b] - l[a], dz = l[b + 1] - l[a + 1], q = Math.hypot(dx, dz) || 1;
      if (d <= q || i + 5 >= n) { const o = this.side(c) + c.dodge, k = d / q; this.p[0] = l[a] + dx * k - (dz / q) * o; this.p[1] = l[a + 1] + dz * k + (dx / q) * o; return this.p as [number, number]; }
      d -= q;
    }
    return this.p as [number, number];
  }
  spawn(edge: number, dir: 1 | -1, s: number, look: number): Cyclist | null {
    if (!this.open(edge, dir)) return null;
    const line = this.graph.line(edge), n = line.length, h = dir > 0 ? Math.atan2(line[2] - line[0], line[1] - line[3]) : Math.atan2(line[n - 4] - line[n - 2], line[n - 1] - line[n - 3]);
    const c: Cyclist = { edge, dir, s, line, length: this.graph.length(edge), x: 0, z: 0, heading: h, v: 4, pace: 4.1 + this.rnd() * 2.6, lean: 0, crank: this.rnd() * 6, dodge: 0, far: 0, look, own: this.rnd(), seed: this.rnd() };
    const [x, z] = this.along(c, s); c.x = x; c.z = z;
    const [ax, az] = this.along(c, s + 1.5); c.heading = Math.atan2(ax - x, z - az);
    this.list.push(c);
    return c;
  }

  private next(c: Cyclist): boolean {
    const f = this.graph.file, node = c.dir > 0 ? f.e[c.edge][1] : f.e[c.edge][0];
    let best = -1, bd: 1 | -1 = 1, bw = 0;
    for (const e of this.graph.out(node)) {
      if (e === c.edge) continue;
      const dir = f.e[e][0] === node ? 1 : -1, l = this.graph.line(e), n = l.length;
      if (!this.open(e, dir)) continue;
      const h = dir > 0 ? Math.atan2(l[2] - l[0], l[1] - l[3]) : Math.atan2(l[n - 4] - l[n - 2], l[n - 1] - l[n - 3]), k = Math.cos(h - c.heading);
      if (k < -0.6) continue;
      const w = this.like(e) * (k > 0.8 ? 3 : 1) * (0.35 + this.rnd());
      if (w > bw) { bw = w; best = e; bd = dir; }
    }
    if (best < 0) return false;
    c.s = Math.max(0, c.s - c.length); c.edge = best; c.dir = bd; c.line = this.graph.line(best); c.length = this.graph.length(best);
    return true;
  }

  /** removes those who reached a dead end; `t` runs the lights; the player is one more bicycle */
  step(dt: number, t: number, px: number, pz: number, pvx: number, pvz: number) {
    const L = this.list, M = this.sim.movers;
    for (let i = L.length - 1; i >= 0; i--) {
      const c = L[i], fx = Math.sin(c.heading), fz = -Math.cos(c.heading);
      let want = c.pace, dodge = 0;
      const see = (x: number, z: number, vx: number, vz: number, wide: number, solid: boolean) => {
        const dx = x - c.x, dz = z - c.z, f = dx * fx + dz * fz, o = -dx * fz + dz * fx;
        if (f < 0.6 || f > 4 + c.v * 2 || Math.abs(o) > wide) return;
        const vf = Math.max(0, vx * fx + vz * fz), gap = Math.max(0, f - 2.4);
        // round a slower one if there is time, else sit behind
        if (solid && vf < c.pace * 0.75) dodge = Math.min(dodge, o - wide - 0.25);
        want = Math.min(want, vf + gap * (solid ? 0.9 : 0.6));
      };
      for (const j of this.near) {
        const dx = j.x - c.x, dz = j.z - c.z, f = dx * fx + dz * fz, o = -dx * fz + dz * fx, d = f - j.r - 0.8;
        if (d < -2.5 || (d < -0.4 && c.v > 1.4) || d > 24 || Math.abs(o) > j.r + 5) continue;
        const m = this.net.phase(j, c.heading, t).main;
        if (m === "red" || (m === "yellow" && d > c.v)) want = Math.min(want, d < 0.5 ? 0 : Math.sqrt(2 * 1.6 * Math.max(0, d)));
      }
      if (c.far < 160) {
        for (let k = 0; k < L.length; k++) if (k !== i && Math.abs(L[k].x - c.x) < 18 && Math.abs(L[k].z - c.z) < 18) see(L[k].x, L[k].z, Math.sin(L[k].heading) * L[k].v, -Math.cos(L[k].heading) * L[k].v, 0.6, true);
        see(px, pz, pvx, pvz, 0.7, true);
        for (let k = 0; k < M.n; k++) if (M.kind[k] === 2) see(M.x[k], M.z[k], 0, 0, 0.9, false);
        for (const q of this.sim.cars) if (Math.abs(q.x - c.x) < 22 && Math.abs(q.z - c.z) < 22) { const b = q.shape.L - q.shape.fo - 1; see(q.x, q.z, q.hx * q.v, q.hz * q.v, q.shape.W / 2 + 0.25, false); see(q.x - q.hx * b, q.z - q.hz * b, q.hx * q.v, q.hz * q.v, q.shape.W / 2 + 0.25, false); }
      }
      c.v = Math.max(0, c.v + Math.max(-3.4, Math.min(1.1, (want - c.v) * (want < c.v ? 5 : 1.5))) * dt);
      c.dodge += Math.max(-0.9 * dt, Math.min(0.9 * dt, Math.max(-1.8, dodge) - c.dodge));
      const go = c.v * dt; c.s += go;
      if (c.s >= c.length && !this.next(c)) { L.splice(i, 1); continue; }
      // steer for a point a little ahead: corners come out round
      const ahead = 1.6 + c.v * 0.45, [ax, az] = this.along(c, Math.min(c.length + 3, c.s + ahead)), e = Math.atan2(ax - c.x, c.z - az) - c.heading, turn = Math.atan2(Math.sin(e), Math.cos(e));
      const w = Math.max(-1.6, Math.min(1.6, (2 * Math.sin(turn) * c.v) / ahead)); c.heading += w * dt;
      c.lean += (Math.max(-0.4, Math.min(0.4, (w * c.v) / 9.81)) - c.lean) * Math.min(1, dt * 5);
      c.x += Math.sin(c.heading) * go; c.z -= Math.cos(c.heading) * go;
      if (want > c.v - 0.4 && c.v > 0.4) c.crank += (go / 5.4) * Math.PI * 2 * (c.seed < 0.5 ? 1 : 1.15);
      // left behind by its own path (a jump in the map): give up when nobody can tell
      if (Math.hypot(ax - c.x, az - c.z) > 14) L.splice(i, 1);
    }
  }
}
