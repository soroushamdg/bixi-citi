/** What a tile's ground is, worked out once and shared by the steps that draw it. */
import { PAVE, SURF, type Flat, type RideTile, type Surface } from "@/lib/ride/format";
import { RIDE_TILE } from "@/lib/ride/geo";
import { KERB } from "../../core/build";
import { MAT, type Mat, type RGB } from "../../core/mesh";
import { Drape } from "./drape";
import type { Ring } from "./geom";
import { fill } from "./raster";

/** Surfaces that stand a kerb above the carriageway. Must match RAISED in ride/core/world.ts. */
export const RAISED = new Uint8Array(32);
for (const s of [SURF.none, SURF.sidewalk, SURF.island, SURF.plaza, SURF.grass, SURF.path, SURF.wood, SURF.sand, SURF.pitch]) RAISED[s] = 1;

/** fine raster used to ask "what is there": 0 = nothing mapped, else polygon index + 1 */
export const FINE = 0.25, FN = RIDE_TILE / FINE;

export interface Poly { s: number; p: number; rings: Ring[]; up: boolean; z: number; mat: Mat; tint: RGB }
export interface Kerb {
  /** points with the raised side on the left */
  p: number[]; closed: boolean;
  /** surface below and above; polygon index below (−1 none) */
  low: number; high: number; poly: number;
}
/** a dropped kerb: middle of its edge, unit vector along it, inward normal, half width, how deep it slopes */
export interface Ramp { x: number; y: number; tx: number; ty: number; nx: number; ny: number; w: number; d: number; plate: boolean }
export const FLARE = 0.55, LOW = 0.012;

export const m = (r: Flat): Ring => r.map((v) => v / 100);

export function look(s: number, p: number): [Mat, RGB] {
  const paving: Record<number, [Mat, RGB]> = {
    [PAVE.asphalt]: [MAT.asphalt, [226, 224, 222]], [PAVE.concrete]: [MAT.sidewalk, [244, 242, 238]], [PAVE.paver]: [MAT.paver, [236, 228, 220]],
    [PAVE.stone]: [MAT.granite, [224, 222, 218]], [PAVE.cobble]: [MAT.cobble, [232, 228, 224]], [PAVE.brick]: [MAT.paver, [232, 178, 156]], [PAVE.gravel]: [MAT.gravel, [236, 226, 208]],
  };
  switch (s) {
    case SURF.road: return p === PAVE.asphalt ? [MAT.asphalt, [228, 226, 224]] : p === PAVE.concrete ? [MAT.concrete, [205, 202, 196]] : paving[p];
    case SURF.alley: return p === PAVE.asphalt || p === PAVE.concrete ? [MAT.asphaltWorn, [236, 230, 220]] : paving[p];
    case SURF.greenAlley: return p === PAVE.asphalt || p === PAVE.concrete ? [MAT.asphaltWorn, [226, 226, 208]] : paving[p];
    case SURF.bikeway: return p === PAVE.asphalt ? [MAT.asphalt, [252, 248, 244]] : paving[p];
    case SURF.path: return p === PAVE.gravel ? [MAT.sand, [214, 204, 188]] : p === PAVE.asphalt ? [MAT.asphalt, [250, 246, 240]] : paving[p];
    case SURF.grass: return [MAT.grass, [236, 232, 214]];
    case SURF.wood: return [MAT.forest, [240, 236, 228]];
    case SURF.sand: return [MAT.sand, [240, 234, 222]];
    case SURF.pitch: return p === PAVE.asphalt ? [MAT.asphalt, [168, 196, 172]] : [MAT.grass, [246, 240, 214]];
    case SURF.parking: return p === PAVE.asphalt ? [MAT.asphaltWorn, [228, 226, 224]] : paving[p];
    case SURF.water: return [MAT.soil, [150, 150, 130]];
    case SURF.rail: return [MAT.gravel, [190, 180, 172]];
    default: return paving[p] ?? paving[0];
  }
}

/** smooth 0…1 noise in world metres, the same on both sides of a tile edge */
export function noise(x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b;
}
export function hash(i: number, j: number): number {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Direction and offset of the kerb that a piece of pavement belongs to. */
export interface Frame { dx: number; dy: number; nx: number; ny: number; off: number }

export class Plan {
  readonly polys: Poly[];
  readonly fine = new Uint16Array(FN * FN);
  readonly D: Drape;
  readonly kerbs: Kerb[] = [];
  readonly ramps: Ramp[] = [];
  readonly ox: number; readonly oy: number;
  constructor(readonly tile: RideTile, h: (x: number, y: number) => number) {
    this.ox = tile.u * RIDE_TILE; this.oy = tile.w * RIDE_TILE;
    this.D = new Drape(h, 32);
    this.polys = tile.surf.map((q: Surface) => {
      const [mat, tint] = look(q.s, q.p);
      return { s: q.s, p: q.p, rings: q.r.map(m), up: !!RAISED[q.s], z: q.z != null ? q.z / 100 : NaN, mat, tint };
    });
    this.polys.forEach((q, i) => fill(this.fine, FN, FINE, q.rings, i + 1));
  }
  /** polygon index at a point, −1 where nothing is mapped or outside the tile */
  at(x: number, y: number): number {
    const i = Math.floor(x / FINE), j = Math.floor(y / FINE);
    return i < 0 || j < 0 || i >= FN || j >= FN ? -1 : this.fine[j * FN + i] - 1;
  }
  surf(x: number, y: number): number { const k = this.at(x, y); return k < 0 ? SURF.none : this.polys[k].s; }
  /** slow stains and fading: brightness factor at a tile position */
  tone(x: number, y: number): number {
    const X = x + this.ox, Y = y + this.oy;
    return 0.9 + 0.13 * noise(X / 23, Y / 23) + 0.07 * noise(X / 7.3 + 40, Y / 7.3);
  }

  /** every line where raised ground meets low ground */
  findKerbs() {
    const T = RIDE_TILE, e = 1e-6;
    this.polys.forEach((q, qi) => {
      if (q.s === SURF.water) return;
      for (const r of q.rings) {
        const n = r.length / 2;
        // the class of each edge: what lies on its other side, −1 when there is no kerb
        const cls: number[] = [], pts: number[] = [];
        for (let i = 0; i < n; i++) {
          const x0 = r[i * 2], y0 = r[i * 2 + 1], k = (i + 1) % n, x1 = r[k * 2], y1 = r[k * 2 + 1], L = Math.hypot(x1 - x0, y1 - y0);
          const rim = (Math.abs(x0) < e && Math.abs(x1) < e) || (Math.abs(y0) < e && Math.abs(y1) < e) || (Math.abs(x0 - T) < e && Math.abs(x1 - T) < e) || (Math.abs(y0 - T) < e && Math.abs(y1 - T) < e);
          const parts = rim || L < 2.5 ? 1 : Math.ceil(L / 2.5), ox = (y1 - y0) / (L || 1), oy = -(x1 - x0) / (L || 1);
          let last = -2;
          for (let a = 0; a < parts; a++) {
            const t = (a + 0.5) / parts, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
            let c = -1;
            if (!rim) {
              let o = this.at(x + ox * 0.2, y + oy * 0.2);
              if (o < 0 || o === qi) o = this.at(x + ox * 0.42, y + oy * 0.42);
              if (o !== qi && x + ox * 0.42 > 0 && x + ox * 0.42 < T && y + oy * 0.42 > 0 && y + oy * 0.42 < T) {
                if (q.up) { if (o >= 0 && !this.polys[o].up && this.polys[o].s !== SURF.water) c = o; }
                else if (o < 0) c = 0;
              }
            }
            if (c !== last) { pts.push(x0 + ((x1 - x0) * a) / parts, y0 + ((y1 - y0) * a) / parts); cls.push(c); last = c; }
          }
        }
        this.chain(pts, cls, q, qi);
      }
    });
  }
  private chain(pts: number[], cls: number[], q: Poly, qi: number) {
    const n = cls.length;
    let s = 0;
    const same = (a: number, b: number) => (a < 0 || b < 0 ? a === b : !q.up || this.polys[a].s === this.polys[b].s);
    for (; s < n && same(cls[s], cls[(s + n - 1) % n]); s++);
    const put = (from: number, len: number, closed: boolean) => {
      const c = cls[from % n];
      if (c < 0) return;
      const p: number[] = [];
      for (let k = 0; k <= len; k++) { const i = (from + k) % n; p.push(pts[i * 2], pts[i * 2 + 1]); }
      if (q.up) this.kerbs.push({ p, closed, low: this.polys[c].s, high: q.s, poly: c });
      else {
        // seen from the low side: turn it round
        const o: number[] = [];
        for (let k = p.length - 2; k >= 0; k -= 2) o.push(p[k], p[k + 1]);
        this.kerbs.push({ p: o, closed, low: q.s, high: SURF.none, poly: qi });
      }
    };
    if (s === n) { put(0, n, true); return; }
    for (let i = 0; i < n; ) {
      let len = 1;
      while (i + len < n && same(cls[(s + i + len) % n], cls[(s + i) % n])) len++;
      put(s + i, len, false);
      i += len;
    }
  }

  /** nearest kerb segment beside a carriageway or track */
  private hash = new Map<number, number[]>();
  private segs: number[] = [];
  private frames: Frame[] = [];
  index() {
    const S = this.segs;
    for (const k of this.kerbs) for (let i = 0; i + 3 < k.p.length; i += 2) {
      const [x0, y0, x1, y1] = [k.p[i], k.p[i + 1], k.p[i + 2], k.p[i + 3]];
      if (Math.hypot(x1 - x0, y1 - y0) < 0.05) continue;
      S.push(x0, y0, x1, y1, k.low, k.high);
    }
    // main directions of the tile, so slabs along one street share one lattice
    const bins = new Float32Array(180), ang: number[] = [], len: number[] = [];
    for (let i = 0; i < S.length; i += 6) {
      const dx = S[i + 2] - S[i], dy = S[i + 3] - S[i + 1], a = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 180;
      ang.push(a); len.push(Math.hypot(dx, dy)); bins[Math.floor(a) % 180] += Math.hypot(dx, dy);
    }
    const dirs: number[] = [], free = bins.slice();
    for (let c = 0; c < 10; c++) {
      let best = 0, at = 0;
      for (let a = 0; a < 180; a++) { let s = 0; for (let k = -3; k <= 3; k++) s += free[(a + k + 180) % 180]; if (s > best) { best = s; at = a; } }
      if (best < 8) break;
      let sx = 0, w = 0;
      for (let k = -3; k <= 3; k++) { const v = free[(at + k + 180) % 180]; sx += v * k; w += v; }
      dirs.push(at + 0.5 + sx / w);
      for (let k = -7; k <= 7; k++) free[(at + k + 180) % 180] = 0;
    }
    const offs: number[][] = dirs.map(() => []);
    for (let i = 0, q = 0; i < S.length; i += 6, q++) {
      let c = -1, bd = 10;
      dirs.forEach((d, k) => { const e = Math.abs(((ang[q] - d + 270) % 180) - 90); if (e < bd) { bd = e; c = k; } });
      const a = ((c < 0 ? ang[q] : dirs[c]) * Math.PI) / 180, sx = S[i + 2] - S[i], sy = S[i + 3] - S[i + 1];
      const dx = Math.cos(a), dy = Math.sin(a), sg = dx * sx + dy * sy < 0 ? -1 : 1, nx = -dy * sg, ny = dx * sg;
      let off = ((S[i] + S[i + 2]) * nx + (S[i + 1] + S[i + 3]) * ny) / 2;
      if (c >= 0) { const near = offs[c].find((o) => Math.abs(o - off) < 0.4); if (near !== undefined) off = near; else offs[c].push(off); }
      this.frames.push({ dx, dy, nx, ny, off });
      const steps = Math.max(1, Math.ceil(len[q] / 6));
      let prev = -1;
      for (let k = 0; k <= steps; k++) {
        const key = Math.floor((S[i] + (sx * k) / steps) / 8) + 64 * Math.floor((S[i + 1] + (sy * k) / steps) / 8);
        if (key === prev) continue;
        prev = key;
        const l = this.hash.get(key);
        if (l) l.push(q); else this.hash.set(key, [q]);
      }
    }
  }
  near(x: number, y: number, max: number, ok?: (low: number, high: number) => boolean): { f: Frame; d: number; x: number; y: number; dx: number; dy: number } | null {
    const S = this.segs, R = Math.ceil(max / 8), ci = Math.floor(x / 8), cj = Math.floor(y / 8);
    let best = max, at = -1, bx = 0, by = 0;
    for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++)
      for (const q of this.hash.get(i + 64 * j) ?? []) {
        const k = q * 6;
        if (ok && !ok(S[k + 4], S[k + 5])) continue;
        const ex = S[k + 2] - S[k], ey = S[k + 3] - S[k + 1], t = Math.max(0, Math.min(1, ((x - S[k]) * ex + (y - S[k + 1]) * ey) / (ex * ex + ey * ey)));
        const px = S[k] + ex * t, py = S[k + 1] + ey * t, d = Math.hypot(px - x, py - y);
        if (d < best) { best = d; at = q; bx = px; by = py; }
      }
    if (at < 0) return null;
    const k = at * 6, ex = S[k + 2] - S[k], ey = S[k + 3] - S[k + 1], l = Math.hypot(ex, ey);
    return { f: this.frames[at], d: best, x: bx, y: by, dx: ex / l, dy: ey / l };
  }

  addRamp(x: number, y: number, dx: number, dy: number, w: number, d: number, plate: boolean) {
    for (const r of this.ramps) if (Math.hypot(r.x - x, r.y - y) < r.w + w + FLARE * 2 + 0.05) return;
    this.ramps.push({ x, y, tx: dx, ty: dy, nx: -dy, ny: dx, w, d, plate });
  }
  /** height of raised ground over the road: a full kerb, less at dropped kerbs */
  lift = (x: number, y: number): number => {
    let l = KERB;
    for (const r of this.ramps) {
      const ex = x - r.x, ey = y - r.y;
      if (Math.abs(ex) + Math.abs(ey) > 9) continue;
      const t = Math.abs(ex * r.tx + ey * r.ty), s = ex * r.nx + ey * r.ny;
      if (s > r.d || t > r.w + FLARE || s < -0.7) continue;
      const a = Math.min(1, (r.w + FLARE - t) / FLARE), b = Math.min(1, (r.d - s) / (r.d - 0.1));
      l = Math.min(l, KERB - (KERB - LOW) * a * b);
    }
    return l;
  };
}
