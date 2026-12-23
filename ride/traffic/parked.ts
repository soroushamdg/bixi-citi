/**
 * Cars standing along the kerbs. A slot is taken or free by its place, the hour and the kind of street around it, always
 * the same answer; nothing here is counted from data.
 */
import { RIDE_TILE } from "@/lib/ride/geo";
import { KIND, SPECS } from "../models/cars/spec";

export interface Row {
  n: number;
  x: Float32Array; y: Float32Array; z: Float32Array; hx: Float32Array; hz: Float32Array; pitch: Float32Array; seed: Float32Array; hue: Float32Array; len: Float32Array;
  /** kind, or 255 when the slot is free */
  kind: Uint8Array;
  /** behind houses, when last looked at */
  hid: Uint8Array;
}
export const EMPTY = 255;

/** a stable 0…1 number from a place */
export const hash = (a: number, b: number, c = 0) => { let t = (Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ Math.imul(c | 0, 83492791)) | 0; t = Math.imul(t ^ (t >>> 15), 0x2c1b3c6d); t = Math.imul(t ^ (t >>> 12), 0x297a2d39); return ((t ^ (t >>> 15)) >>> 0) / 4294967296; };

const MIX: Array<[kind: number, weight: number]> = [[KIND.suv, 30], [KIND.sedan, 21], [KIND.hatch, 23], [KIND.ev, 9], [KIND.minivan, 5], [KIND.pickup, 5], [KIND.van, 3], [KIND.taxi, 1]];
const pick = (u: number, room: number) => {
  let sum = 0; for (const [k, w] of MIX) if (SPECS[k].L < room) sum += w;
  let r = u * sum;
  for (const [k, w] of MIX) if (SPECS[k].L < room && (r -= w) < 0) return k;
  return KIND.hatch;
};
/** share of slots taken: people come home in the evening, shops fill the middle of the day */
export const taken = (minute: number) => 0.77 + 0.07 * Math.cos(((minute - 60) / 1440) * Math.PI * 2) + 0.03 * Math.cos(((minute - 1080) / 1440) * Math.PI * 4);

export function layRow(u: number, w: number, park: ArrayLike<ArrayLike<number>>, groundY: (x: number, z: number) => number): Row {
  const n = park.length, f = () => new Float32Array(n), r: Row = { n, x: f(), y: f(), z: f(), hx: f(), hz: f(), pitch: f(), seed: f(), hue: f(), len: f(), kind: new Uint8Array(n), hid: new Uint8Array(n) };
  for (let i = 0; i < n; i++) {
    const p = park[i], x = u * RIDE_TILE + p[0] / 100, z = -w * RIDE_TILE - p[1] / 100, a = (p[2] * Math.PI) / 180 + (hash(p[0], p[1], 5) - 0.5) * 0.035, hx = Math.sin(a), hz = -Math.cos(a);
    // nobody parks to the centimetre
    const j = (hash(p[0], p[1], 6) - 0.5) * 0.4, o = (hash(p[0], p[1], 7) - 0.5) * 0.16;
    r.x[i] = x + hx * j - hz * o; r.z[i] = z + hz * j + hx * o; r.hx[i] = hx; r.hz[i] = hz; r.len[i] = p[3] / 100;
    r.y[i] = groundY(r.x[i], r.z[i]); r.pitch[i] = Math.atan2(groundY(r.x[i] + hx * 1.4, r.z[i] + hz * 1.4) - groundY(r.x[i] - hx * 1.4, r.z[i] - hz * 1.4), 2.8);
  }
  return r;
}
/** who stands there at this hour */
export function fillRow(r: Row, park: ArrayLike<ArrayLike<number>>, u: number, w: number, minute: number) {
  const share = taken(minute), shift = Math.floor(minute / 240), T = u * 4099 + w;
  for (let i = 0; i < r.n; i++) {
    const p = park[i], own = hash(p[0], p[1], T);
    // a quarter of the cars change over every four hours, the rest stay
    const e = hash(p[0], p[1], T + 31) < 0.25 ? shift + 1 : 0;
    r.kind[i] = own < share ? pick(hash(p[0], p[1], T + 77 + e), r.len[i] - 0.35) : EMPTY;
    r.seed[i] = hash(p[0], p[1], T + 11 + e); r.hue[i] = hash(p[0], p[1], T + 13 + e);
  }
}

/** numbers of the bodies others bump into (World.body): parked cars and driving ones */
export const PARKED = 4_000_000, MOVING = 5_000_000;
export const isParked = (ref: number | undefined) => ref !== undefined && ref >= PARKED && ref < MOVING;
