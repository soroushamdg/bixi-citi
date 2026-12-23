/**
 * What the houses hide. From the eye, every one of BINS directions remembers how high the walls reach, by distance; anything
 * whose top stays under that line cannot be seen. In a street of row houses this leaves out all back yards and the next
 * streets over, for a fraction of a millisecond of work. Pure: no three.js.
 */
export const BINS = 2048;
/** a box is compared with walls nearer than the last of these that it lies beyond (m) */
const RINGS = [4, 5.2, 6.8, 8.8, 11.5, 15, 19, 25, 32, 42, 55, 72, 95, 140], R = RINGS.length, REACH = RINGS[R - 1];
/** lower walls may be fences one can see through */
export const SOLID = 4.5;
const DX = new Float32Array(BINS), DZ = new Float32Array(BINS);
for (let i = 0; i < BINS; i++) { const a = ((i + 0.5) / BINS) * 2 * Math.PI - Math.PI; DX[i] = Math.cos(a); DZ[i] = Math.sin(a); }
const bin = (x: number, z: number) => ((Math.atan2(z, x) + Math.PI) / (2 * Math.PI)) * BINS;

export class Horizon {
  /** slope (height over distance) up to which direction × ring is blocked */
  private rise = new Float32Array(BINS * R).fill(-Infinity);
  private x = 0; private y = 0; private z = 0;
  /** changes whenever answers may */
  stamp = 0;
  on = false;

  begin(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; this.rise.fill(-Infinity); this.stamp++; this.on = true; }
  /** a wall from the ground to y = top, in world x, z */
  wall(ax: number, az: number, bx: number, bz: number, top: number) {
    ax -= this.x; az -= this.z; bx -= this.x; bz -= this.z;
    const ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez;
    if (L2 < 0.25) return;
    const k = Math.max(0, Math.min(1, -(ax * ex + az * ez) / L2)), nx = ax + ex * k, nz = az + ez * k, near = Math.sqrt(nx * nx + nz * nz);
    if (near > REACH || near < 0.3) return;
    let a = bin(ax, az), b = bin(bx, bz);
    if (a > b) { const t = a; a = b; b = t; }
    // the short way round
    if (b - a > BINS / 2) { const t = a; a = b; b = t + BINS; }
    const c = ax * ez - az * ex, rise = this.rise;
    for (let i = Math.ceil(a - 0.5); i <= b - 0.5; i++) {
      const j = i >= BINS ? i - BINS : i < 0 ? i + BINS : i, den = DX[j] * ez - DZ[j] * ex;
      if (den > -1e-6 && den < 1e-6) continue;
      const d = c / den;
      if (!(d > 0) || d > REACH) continue;
      let r = 0; while (RINGS[r] < d) r++;
      const s = (top - this.y) / d, o = j * R + r;
      if (s > rise[o]) rise[o] = s;
    }
  }
  /** nearer walls also hide what is farther */
  end() { const a = this.rise; for (let i = 0; i < BINS; i++) for (let r = 1, o = i * R + 1; r < R; r++, o++) if (a[o - 1] > a[o]) a[o] = a[o - 1]; }

  /** true when nothing of the box can be seen; heights are absolute */
  hides(x0: number, z0: number, x1: number, z1: number, top: number): boolean {
    if (!this.on) return false;
    x0 -= this.x; x1 -= this.x; z0 -= this.z; z1 -= this.z;
    const nx = x0 > 0 ? x0 : x1 < 0 ? x1 : 0, nz = z0 > 0 ? z0 : z1 < 0 ? z1 : 0, near = Math.sqrt(nx * nx + nz * nz);
    let r = R - 1; while (r >= 0 && RINGS[r] > near) r--;
    if (r < 0) return false;
    const up = top - this.y, fx = Math.max(-x0, x1), fz = Math.max(-z0, z1);
    // seen from above, the far edge is the highest in the picture
    const s = up > 0 ? up / near : up / Math.sqrt(fx * fx + fz * fz);
    // the two corners that bound the box as seen from outside it
    let lo = Infinity, hi = -Infinity;
    const m = bin((x0 + x1) / 2, (z0 + z1) / 2);
    for (let k = 0; k < 4; k++) { let b = bin(k & 1 ? x1 : x0, k & 2 ? z1 : z0) - m; if (b > BINS / 2) b -= BINS; else if (b < -BINS / 2) b += BINS; if (b < lo) lo = b; if (b > hi) hi = b; }
    const a = this.rise;
    for (let i = Math.floor(m + lo) - 1, e = Math.ceil(m + hi) + 1; i <= e; i++) if (a[(((i % BINS) + BINS) % BINS) * R + r] <= s) return false;
    return true;
  }
}
