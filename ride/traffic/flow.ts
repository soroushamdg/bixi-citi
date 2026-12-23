/** How much traffic, of which kinds, and where it may appear and vanish. Invented, shaped like a city day. */
import { KIND, SPECS } from "../models/cars/spec";
import type { Link, Net } from "./net";
import { isLong, type Car, type Sim } from "./sim";
import { tileKey, type Tuner } from "./tune";
import { RIDE_TILE } from "@/lib/ride/geo";

const HOUR = [0.3, 0.2, 0.14, 0.1, 0.12, 0.25, 0.5, 0.85, 1, 0.85, 0.75, 0.78, 0.85, 0.82, 0.85, 0.95, 1.08, 1.12, 1, 0.8, 0.68, 0.6, 0.52, 0.42];
export const busy = (minute: number) => { const h = (minute / 60) % 24, i = Math.floor(h), f = h - i; return HOUR[i] * (1 - f) + HOUR[(i + 1) % 24] * f; };
/** cars wanted on 100 m of one lane at the busiest hour, by class of street */
const PER = [0, 3.1, 2.6, 1.9, 0.55];

export interface When { minute: number; season: "summer" | "autumn" | "winter"; snow: number }
/** relative numbers of each kind on the move */
function weight(kind: number, cls: number, w: When): number {
  const h = w.minute / 60, day = h > 6.5 && h < 18.5, big = cls <= 3;
  switch (kind) {
    case KIND.hatch: return 16; case KIND.sedan: return 20; case KIND.suv: return 28; case KIND.minivan: return 6; case KIND.pickup: return 7; case KIND.ev: return 9;
    case KIND.taxi: return h > 20 || h < 4 ? 8 : 3; case KIND.police: return 0.9;
    case KIND.van: return day ? 6 : 1.5; case KIND.boxTruck: return big && day ? 3 : 0.3;
    case KIND.bus: return big && h > 5.3 ? 3 : 0; case KIND.school: return w.season !== "summer" && ((h > 6.8 && h < 9) || (h > 14.3 && h < 16.8)) ? (big ? 2 : 0.6) : 0;
    case KIND.garbage: return big && h > 6.5 && h < 13 ? 0.8 : 0; case KIND.plow: return w.snow > 0.2 && big ? 4 : 0;
    case KIND.scooter: return w.season === "summer" ? 5 : 0;
  }
  return 0;
}

export class Flow {
  target = 0;
  private near: Link[] = []; private want: number[] = []; private sum = 0; private nx = Infinity; private nz = 0; private hour = -1; private o = [0, 0, 0, 0]; private wait = 0;
  constructor(readonly net: Net, readonly sim: Sim, readonly tuner: Tuner, readonly rnd: () => number) {}

  /** streets within reach of a place, and how many cars they would carry */
  private survey(x: number, z: number, when: When, max: number) {
    this.nx = x; this.nz = z; this.hour = when.minute; this.near.length = this.want.length = 0; this.sum = 0;
    const seen = new Set<Link>(), R = 280, b = busy(when.minute);
    for (let u = Math.floor((x - R) / RIDE_TILE); u <= Math.floor((x + R) / RIDE_TILE); u++) for (let w = Math.floor((-z - R) / RIDE_TILE); w <= Math.floor((-z + R) / RIDE_TILE); w++)
      for (const l of this.tuner.byTile.get(tileKey(u, w)) ?? []) {
        if (seen.has(l)) continue; seen.add(l);
        let inside = 0; const k = 8;
        for (let i = 0; i < k; i++) { this.net.place(l, ((i + 0.5) / k) * l.length, 0, this.o); if (Math.hypot(this.o[0] - x, this.o[1] - z) < R) inside++; }
        const n = (((l.length * inside) / k) * l.n * (PER[l.cls] ?? 0) * b) / 100;
        if (n <= 0) continue;
        this.near.push(l); this.want.push(n); this.sum += n;
      }
    this.target = Math.min(max, this.sum);
  }

  private kind(cls: number, when: When): number {
    let sum = 0; for (let k = 0; k < SPECS.length; k++) sum += weight(k, cls, when);
    let r = this.rnd() * sum;
    for (let k = 0; k < SPECS.length; k++) if ((r -= weight(k, cls, when)) < 0) return k;
    return KIND.suv;
  }

  /** one try to put a car on the road; `ok` says whether nobody would see it appear */
  private spawn(when: When, ok: (x: number, z: number) => boolean): boolean {
    let r = this.rnd() * this.sum, i = 0;
    while (i < this.near.length - 1 && (r -= this.want[i]) > 0) i++;
    const l = this.near[i];
    if (!l) return false;
    const kind = this.kind(l.cls, when), sh = SPECS[kind], long = isLong(sh);
    if (long && (l.cls > 3 || l.length < sh.L + 22)) return false;
    const lane = long ? 0 : Math.floor(this.rnd() * l.n), s = l.s0 + sh.L + this.rnd() * (l.s1 - l.s0 - sh.L - 6);
    if (s < l.s0 + sh.L || s > l.s1 - 3) return false;
    this.net.place(l, s, l.off[lane], this.o);
    if (!ok(this.o[0], this.o[1])) return false;
    const v = l.limit * 0.6;
    if (!this.sim.free(l, lane, s, sh.L, v)) return false;
    this.sim.add(kind, sh, l, lane, s, v, this.rnd());
    return true;
  }

  /** everything at once: after a teleport, before anybody looks */
  fill(x: number, z: number, when: When, max: number) {
    this.survey(x, z, when, max);
    for (let i = 0; i < 900 && this.sim.cars.length < this.target; i++) this.spawn(when, (a, b) => { const d = Math.hypot(a - x, b - z); return d > 16 && d < 270; });
  }

  /** `seen` is true for a place on screen and not behind a house */
  keep(dt: number, x: number, z: number, when: When, max: number, seen: (x: number, z: number, r: number) => boolean) {
    if (Math.hypot(x - this.nx, z - this.nz) > 35 || Math.abs(when.minute - this.hour) > 20) this.survey(x, z, when, max);
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = 0.12;
    const cars = this.sim.cars, over = cars.length > this.target * 1.12 + 2;
    for (let i = cars.length - 1; i >= 0; i--) {
      const c: Car = cars[i], stuck = !c.conn || c.wait > 100;
      if (c.far > 300 || (c.far > 60 && (over || stuck || c.far > 230) && !seen(c.x, c.z, c.shape.L))) { this.sim.remove(c); if (over) break; }
    }
    if (cars.length >= this.target) return;
    for (let k = 0; k < 5; k++) if (this.spawn(when, (a, b) => { const d = Math.hypot(a - x, b - z); return d < 275 && d > 55 && (d > 215 || !seen(a, b, 8)); })) return;
  }
}
