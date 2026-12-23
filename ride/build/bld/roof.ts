/** Roofs: tar and gravel behind a parapet, mansards, gables; and what stands on them. */
import earcut from "earcut";
import { MAT, type MeshWriter, type RGB } from "../../core/mesh";
import { Face, IRON, type Sty } from "./face";
import type { Kit } from "./wall";
import type { Plan } from "./plan";

/** the photographed slate is bluish; under a blue sky it needs warming to read as grey */
export const SLATE: RGB = [226, 218, 208];

/** ring in tile-local x, z (z = −north): outer rings run clockwise in x–z seen with z down, i.e. counter-clockwise on a map */
export type Ring = Array<[x: number, z: number]>;

export const ringsOf = (p: Plan): Ring[] => p.g.r.map((r) => {
  const o: Ring = [];
  for (let i = 0; i < r.length; i += 2) {
    const x = r[i] / 100, z = -r[i + 1] / 100, q = o[o.length - 1];
    if (!q || Math.abs(q[0] - x) + Math.abs(q[1] - z) > 0.015) o.push([x, z]);
  }
  return o;
});
/** area on the map: positive for outer rings */
export const areaOf = (r: Ring): number => { let a = 0; for (let i = r.length - 1, j = 0; j < r.length; i = j++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return a / 2; };

/** move every edge towards the building by its own distance; null when the shape is too thin for it */
export function inset(r: Ring, by: (edge: number) => number): Ring | null {
  const n = r.length, out: Ring = [];
  const N = (k: number): [number, number, number] => { const a = r[k], b = r[(k + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1; return [dx / L, dz / L, by(k)]; };
  for (let k = 0; k < n; k++) {
    const [ax, az, da] = N((k + n - 1) % n), [bx, bz, db] = N(k), [px, pz] = r[k];
    // inward normal of a direction (x, z) is (z, −x)
    const cr = ax * bz - az * bx;
    if (Math.abs(cr) < 0.08) { const d = Math.max(da, db); out.push([px + bz * d, pz - bx * d]); continue; }
    // the two moved lines cross at p + s·a … solved from both offsets
    const s = Math.max(-3, Math.min(3, (db - da * (ax * bx + az * bz)) / cr)), D = Math.max(da, db) * 3;
    let x = az * da + ax * s, z = -ax * da + az * s;
    const L = Math.hypot(x, z);
    if (L > D && L > 0) { x *= D / L; z *= D / L; }
    out.push([px + x, pz + z]);
  }
  const a0 = areaOf(r), a1 = areaOf(out);
  if (a0 > 0 ? a1 < a0 * 0.3 || a1 > a0 : a1 >= a0 && by(0) > 0) return null;
  // every edge must still run its own way
  for (let k = 0; k < n; k++) {
    const p = r[k], q = r[(k + 1) % n], c = out[k], d = out[(k + 1) % n];
    if ((q[0] - p[0]) * (d[0] - c[0]) + (q[1] - p[1]) * (d[1] - c[1]) < 0) return null;
  }
  return out;
}

const triangles = (rings: Ring[]): { p: Ring; t: number[] } => {
  const flat: number[] = [], holes: number[] = [], p: Ring = [];
  rings.forEach((r, i) => { if (i) holes.push(p.length); for (const q of r) { p.push(q); flat.push(q[0], q[1]); } });
  return { p, t: earcut(flat, holes.length ? holes : undefined) };
};
/** a flat or sloping lid over rings; dir −1 looks down */
export function lid(m: MeshWriter, rings: Ring[], y: number | ((x: number, z: number) => number), dir: 1 | -1 = 1, ao = 1): void {
  const { p, t } = triangles(rings);
  if (!t.length) return;
  const h = typeof y === "number" ? () => y : y;
  let nx = 0, ny: number = dir, nz = 0;
  if (typeof y !== "number") {
    const [x, z] = p[0], e = 0.5, gx = (h(x + e, z) - h(x, z)) / e, gz = (h(x, z + e) - h(x, z)) / e, L = Math.hypot(gx, 1, gz);
    nx = (-gx / L) * dir; ny = dir / L; nz = (-gz / L) * dir;
  }
  m.shade(ao);
  const i0 = m.n, steep = Math.abs(ny) < 0.95;
  // slates run down the slope: v along the fall line
  const fl = Math.hypot(nx, nz) || 1, fx = nx / fl, fz = nz / fl;
  for (const [x, z] of p) m.vert(x, h(x, z), z, nx, ny, nz, steep ? x * -fz + z * fx : x, steep ? -(x * fx + z * fz) / Math.abs(ny) : -z);
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i], t[i + 1], t[i + 2]], A = p[a], B = p[b], C = p[c];
    // y of (B−A)×(C−A)
    const up = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]);
    if (up * dir > 0) m.tri(i0 + a, i0 + b, i0 + c); else m.tri(i0 + a, i0 + c, i0 + b);
  }
}
/** a band of quads between two rings with the same points: from r0 at y0 to r1 at y1, seen from outside r0 → above r1 */
export function skirt(m: MeshWriter, r0: Ring, y0: number, r1: Ring, y1: number, a0 = 1, a1 = 1, only?: (k: number) => boolean): void {
  const n = r0.length;
  let u = 0;
  for (let k = 0; k < n; k++) {
    const q = (k + 1) % n, A = r0[k], B = r0[q], C = r1[q], D = r1[k], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (L < 1e-3 || (only && !only(k))) { u += L; continue; }
    const ex = (B[0] - A[0]) / L, ez = (B[1] - A[1]) / L, wx = D[0] - A[0], wz = D[1] - A[1], wy = y1 - y0;
    let nx = -ez * wy, ny = ez * wx - ex * wz, nz = ex * wy;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const V = Math.hypot(wy, wx * -ez + wz * ex);
    m.shade(a0);
    const i = m.vert(A[0], y0, A[1], nx, ny, nz, u, 0);
    m.vert(B[0], y0, B[1], nx, ny, nz, u + L, 0);
    m.shade(a1);
    m.vert(C[0], y1, C[1], nx, ny, nz, u + L + (C[0] - B[0]) * ex + (C[1] - B[1]) * ez, V);
    m.vert(D[0], y1, D[1], nx, ny, nz, u + (D[0] - A[0]) * ex + (D[1] - A[1]) * ez, V);
    m.tri(i, i + 1, i + 2).tri(i, i + 2, i + 3);
    u += L;
  }
}

export interface FlatRoof { inner: Ring[]; y: number }
/** coping, the inside of the parapet and the roof itself. top and y are absolute */
export function flatRoof(k: Kit, m: MeshWriter, rings: Ring[], top: number, deep: number, o: { cope?: Sty; roof?: Sty; w?: number } = {}): FlatRoof {
  const t = o.w ?? 0.24, cope = o.cope ?? { mat: MAT.metalPaint, rgb: [150, 152, 152] as RGB }, tar = o.roof ?? { mat: MAT.roofTar, rgb: [255, 255, 255] as RGB };
  const inner = rings.map((r) => inset(r, () => t));
  const st = (s: Sty) => m.style(s.mat, s.rgb, { rand: k.p.rand });
  if (inner.some((r) => !r)) { st(tar); lid(m, rings, top); return { inner: rings, y: top }; }
  const R = inner as Ring[], y = top - deep;
  st(cope);
  rings.forEach((r, i) => skirt(m, r, top, R[i], top));
  st(k.look.back);
  R.forEach((r) => skirt(m, r, top, r, y, 0.95, 0.6));
  st(tar);
  lid(m, R, y, 1, 0.92);
  return { inner: R, y };
}

const inside = (r: Ring, x: number, z: number): boolean => {
  let c = false;
  for (let i = r.length - 1, j = 0; j < r.length; i = j++) if (r[i][1] > z !== r[j][1] > z && x < r[i][0] + ((z - r[i][1]) / (r[j][1] - r[i][1])) * (r[j][0] - r[i][0])) c = !c;
  return c;
};
const clearOf = (rings: Ring[], x: number, z: number, r: number): boolean => {
  if (!inside(rings[0], x, z) || rings.some((q, i) => i > 0 && inside(q, x, z))) return false;
  for (const q of rings) for (let i = q.length - 1, j = 0; j < q.length; i = j++) {
    const ex = q[j][0] - q[i][0], ez = q[j][1] - q[i][1], t = Math.max(0, Math.min(1, ((x - q[i][0]) * ex + (z - q[i][1]) * ez) / (ex * ex + ez * ez || 1)));
    if (Math.hypot(x - q[i][0] - ex * t, z - q[i][1] - ez * t) < r) return false;
  }
  return true;
};

/** hatches, skylights, turbine and "Maximum" vents, chimneys, air conditioners, now and then a terrace */
export function roofThings(k: Kit, main: Face, roof: FlatRoof, o: { kind: "house" | "block" | "tower" }): void {
  const { p } = k, { rnd } = p, m = main.m;
  // a frame along the main front, so everything stands square to the street
  const L = main.L, spots: Array<[number, number, number]> = [];
  let depth = 0;
  for (const [x, z] of roof.inner[0]) depth = Math.max(depth, -((x - main.ox) * main.nx + (z - main.oz) * main.nz));
  const lo = roof.inner[0].reduce((s, [x, z]) => Math.min(s, (x - main.ox) * main.ax + (z - main.oz) * main.az), 1e9), hi = roof.inner[0].reduce((s, [x, z]) => Math.max(s, (x - main.ox) * main.ax + (z - main.oz) * main.az), -1e9);
  const f = new Face(m, main.ox, main.oz, main.ax, main.az, L, roof.y, p.rand);
  const place = (r: number): [number, number] | null => {
    for (let t = 0; t < 6; t++) {
      const l = lo + rnd() * (hi - lo), d = -(0.08 + rnd() * 0.88) * depth;
      if (spots.every(([a, b, q]) => Math.hypot(a - l, b - d) > q + r + 0.2) && clearOf(roof.inner, f.X(l, d), f.Z(l, d), r + 0.15)) { spots.push([l, d, r]); return [l, d]; }
    }
    return null;
  };
  const galv: RGB = [205, 208, 208];
  const vent = () => {
    const s = place(0.4);
    if (!s) return;
    const [l, d] = s;
    // the square galvanised ventilator on nearly every flat roof in town
    m.style(MAT.metalSheet, galv, { rand: p.rand });
    f.box(l - 0.17, l + 0.17, 0, 0.75, d - 0.17, d + 0.17, "fklr", 1, 0.6).box(l - 0.27, l + 0.27, 0.62, 0.95, d - 0.27, d + 0.27, "fklrtb");
  };
  const pipe = () => { const s = place(0.15); if (s) { m.style(MAT.metalPaint, [70, 70, 72]); f.box(s[0] - 0.05, s[0] + 0.05, 0, 0.5 + rnd() * 0.4, s[1] - 0.05, s[1] + 0.05, "fklrt"); } };
  const chimney = () => {
    const s = place(0.45);
    if (!s) return;
    const [l, d] = s, h = 1 + rnd() * 0.8;
    f.set(k.look.back).box(l - 0.28, l + 0.28, 0, h, d - 0.4, d + 0.4, "fklr", 1, 0.6);
    m.style(MAT.concrete, [200, 196, 190]); f.box(l - 0.34, l + 0.34, h, h + 0.1, d - 0.46, d + 0.46, "fklrtb");
    m.style(MAT.brickRed, [225, 160, 130]); f.box(l - 0.1, l + 0.1, h + 0.1, h + 0.42, d - 0.1, d + 0.1, "fklrt");
  };
  const hatch = () => {
    const s = place(0.75);
    if (!s) return;
    const [l, d] = s;
    if (rnd() < 0.5) { m.style(MAT.metalSheet, [190, 192, 192]); f.box(l - 0.45, l + 0.45, 0, 0.45, d - 0.5, d + 0.5, "fklrt", 1, 0.6); }
    else { // skylight over the stairwell
      m.style(MAT.metalPaint, [120, 122, 124]); f.box(l - 0.6, l + 0.6, 0, 0.35, d - 0.6, d + 0.6, "fklr", 1, 0.6);
      m.style(MAT.metalPaint, [176, 200, 210]);
      for (const [a, b, c, e] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]]) f.tri3([l + a * 0.6, 0.35, d + b * 0.6], [l + c * 0.6, 0.35, d + e * 0.6], [l, 0.75, d]);
    }
  };
  const ac = (S = 1) => {
    const s = place(0.6 * S);
    if (!s) return;
    const [l, d] = s;
    m.style(MAT.metalPaint, [196, 198, 196], { rand: p.rand });
    f.box(l - 0.45 * S, l + 0.45 * S, 0.12, 0.12 + 0.75 * S, d - 0.4 * S, d + 0.4 * S, "fklrt", 1, 0.7);
    m.style(MAT.metalPaint, [70, 74, 78]); f.rect(l - 0.36 * S, l + 0.36 * S, 0.2, 0.12 + 0.62 * S, d + 0.4 * S + 0.01).flat(l - 0.3 * S, l + 0.3 * S, d - 0.28 * S, d + 0.28 * S, 0.13 + 0.75 * S);
  };
  if (o.kind === "house") {
    const units = Math.min(4, Math.max(1, Math.round(p.area / 95)));
    for (let i = 0; i < units; i++) { vent(); hatch(); if (rnd() < 0.7) pipe(); if (rnd() < 0.55) chimney(); if (rnd() < 0.3) ac(); }
    if (rnd() < 0.12 && depth > 9 && hi - lo > 5) {
      const l = (lo + hi) / 2, d = -depth * 0.72;
      if (clearOf(roof.inner, f.X(l - 2, d), f.Z(l - 2, d), 0.3) && clearOf(roof.inner, f.X(l + 2, d - 3), f.Z(l + 2, d - 3), 0.3)) {
        m.style(MAT.wood, [205, 180, 150]); f.box(l - 2, l + 2, 0.02, 0.22, d - 3, d, "fklrt");
        for (const [a, b, c, e] of [[-2, 0, 2, 0], [2, 0, 2, -3], [2, -3, -2, -3], [-2, -3, -2, 0]]) k.iron.panel(f, l + a, d + b, 0.22, l + c, d + e, 0.22, 1.05, IRON.boards, [178, 150, 120]);
      }
    }
  } else {
    const n = Math.min(9, 2 + Math.floor(p.area / 260));
    for (let i = 0; i < n; i++) { ac(i < 3 ? 1.6 + rnd() * 1.6 : 1); if (i % 2) vent(); if (i % 3 === 0) hatch(); }
    if (p.area > 260 && o.kind === "block") {
      // stair and lift head
      const s = place(2.6);
      if (s) { f.set(k.look.back).box(s[0] - 1.6, s[0] + 1.6, 0, 2.6, s[1] - 2.1, s[1] + 2.1, "fklr", 1, 0.65); m.style(MAT.roofTar, [235, 235, 235]); f.flat(s[0] - 1.6, s[0] + 1.6, s[1] - 2.1, s[1] + 2.1, 2.6); m.style(MAT.metalPaint, [92, 96, 98]); f.rect(s[0] - 0.5, s[0] + 0.5, 0, 2.1, s[1] + 2.11); }
    }
  }
}

/** keep the part of a polygon where a·x + b·z ≥ c */
export function clipHalf(r: Ring, a: number, b: number, c: number): Ring {
  const o: Ring = [], n = r.length;
  for (let i = 0; i < n; i++) {
    const p = r[i], q = r[(i + 1) % n], dp = a * p[0] + b * p[1] - c, dq = a * q[0] + b * q[1] - c;
    if (dp >= 0) o.push(p);
    if (dp * dq < 0) { const t = dp / (dp - dq); o.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  }
  return o;
}

export interface Gable { h: (x: number, z: number) => number; ridge: number; eave: number; /** ridge direction and a point on it */ ax: number; az: number; px: number; pz: number }
/** a pitched roof over any footprint: height falls away from a ridge through the middle */
export function gable(r: Ring, ax: number, az: number, eave: number, pitch: number, max = 1e9): Gable {
  let lo = 1e9, hi = -1e9;
  for (const [x, z] of r) { const t = x * -az + z * ax; lo = Math.min(lo, t); hi = Math.max(hi, t); }
  const mid = (lo + hi) / 2, half = (hi - lo) / 2, rise = Math.min(max, half * pitch), s = rise / (half || 1), ridge = eave + rise;
  return { ridge, eave, ax, az, px: -az * mid, pz: ax * mid, h: (x, z) => ridge - Math.abs(x * -az + z * ax - mid) * s };
}
/** both slopes of a gable roof, and the triangles of wall it leaves open */
export function gableRoof(m: MeshWriter, rings: Ring[], g: Gable, roof: Sty, wall: Sty, rand: number, over = 0.06): void {
  const nx = -g.az, nz = g.ax, c = g.px * nx + g.pz * nz;
  m.style(roof.mat, roof.rgb, { rand });
  for (const s of [1, -1]) {
    const half = rings.map((r) => clipHalf(r, nx * s, nz * s, c * s)).filter((r) => r.length > 2);
    if (half.length) lid(m, half, (x, z) => g.h(x, z) + over);
  }
  m.style(wall.mat, wall.rgb, { rand });
  for (const r of rings) for (let k = 0; k < r.length; k++) {
    const A = r[k], B = r[(k + 1) % r.length], ha = g.h(A[0], A[1]), hb = g.h(B[0], B[1]);
    const da = A[0] * nx + A[1] * nz - c, db = B[0] * nx + B[1] * nz - c, pts: Array<[number, number, number]> = [[A[0], ha, A[1]]];
    if (da * db < 0) { const t = da / (da - db); pts.push([A[0] + (B[0] - A[0]) * t, g.ridge, A[1] + (B[1] - A[1]) * t]); }
    pts.push([B[0], hb, B[1]]);
    for (let i = 0; i + 1 < pts.length; i++) {
      const p = pts[i], q = pts[i + 1];
      if (p[1] - g.eave < 0.02 && q[1] - g.eave < 0.02) continue;
      const L = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1, ex = (q[0] - p[0]) / L, ez = (q[2] - p[2]) / L, u = (p[0] - A[0]) * ex + (p[2] - A[1]) * ez;
      m.shade(1);
      const j = m.vert(p[0], g.eave, p[2], -ez, 0, ex, u, 0); m.vert(q[0], g.eave, q[2], -ez, 0, ex, u + L, 0);
      m.vert(q[0], q[1] + over, q[2], -ez, 0, ex, u + L, q[1] - g.eave); m.vert(p[0], p[1] + over, p[2], -ez, 0, ex, u, p[1] - g.eave);
      m.tri(j, j + 1, j + 2).tri(j, j + 2, j + 3);
    }
  }
}
