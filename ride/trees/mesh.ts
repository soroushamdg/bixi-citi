/**
 * Turns grown trees into the vertex store: every tree is a fixed number of quads, four 16-byte
 * vertices each, read by the vertex shader with gl_VertexID. That way one draw call serves all
 * species and variants of a level of detail.
 *
 *   x  position x | y            16 bits each, millimetres from −32.768 m
 *   y  position z | normal oct   16 + 8 + 8
 *   z  u | v                     12 bits at 1/256 | 16 bits at 1/512, minus 1
 *   w  layer 6 | leaf 1 | open 6 | flex 6 | phase 6 | random 7
 */
import { LEAF_LAYER } from "./layers";
import { simplify, type Chain, type Grown, type Spray } from "./grow";

export const STORE_W = 2048;
/** quads per tree */
export const NEAR_Q = 5700, MID_Q = 720, MINI_Q = 150;

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export class Store {
  data: Uint32Array;
  rows: number;
  private at = 0; private end = 0;
  constructor(public quads: number, count: number) { this.rows = Math.ceil((quads * 4 * count) / STORE_W); this.data = new Uint32Array(this.rows * STORE_W * 4); }
  begin(slot: number) { this.at = slot * this.quads * 16; this.end = this.at + this.quads * 16; }
  /** quads still free in this slot */
  get left() { return (this.end - this.at) / 16; }
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, layer: number, leaf: number, open: number, flex: number, phase: number, rnd: number) {
    const D = this.data, q = (a: number) => clamp(Math.round((a + 32.768) * 1000), 0, 65535), s = Math.abs(nx) + Math.abs(ny) + Math.abs(nz) || 1;
    let a = nx / s, b = nz / s;
    if (ny < 0) { const t = (1 - Math.abs(b)) * (a >= 0 ? 1 : -1); b = (1 - Math.abs(a)) * (b >= 0 ? 1 : -1); a = t; }
    const f = (k: number, bits: number) => { const m = (1 << bits) - 1; return clamp(Math.round(k * m), 0, m); };
    D[this.at++] = ((q(x) << 16) | q(y)) >>> 0;
    D[this.at++] = ((q(z) << 16) | (clamp(Math.round((a * 0.5 + 0.5) * 255), 0, 255) << 8) | clamp(Math.round((b * 0.5 + 0.5) * 255), 0, 255)) >>> 0;
    D[this.at++] = ((clamp(Math.round((u + 1) * 256), 0, 4095) << 16) | clamp(Math.round((v + 1) * 512), 0, 65535)) >>> 0;
    D[this.at++] = ((layer << 26) | (leaf << 25) | (f(open, 6) << 19) | (f(flex, 6) << 13) | (f(phase, 6) << 7) | f(rnd, 7)) >>> 0;
  }
}

/** a tapering tube along a chain */
function tube(S: Store, c: number[], sides: number, layer: number, wraps: number, flare: number, g: Grown, phase: number) {
  const n = c.length / 4;
  let ux = 1, uy = 0, uz = 0, v = phase * 7;
  const ring: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1) * 4, b = Math.min(n - 1, i + 1) * 4;
    let tx = c[b] - c[a], ty = c[b + 1] - c[a + 1], tz = c[b + 2] - c[a + 2];
    const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
    if (!i && Math.abs(tx) > 0.9) { ux = 0; uz = 1; }
    const d = ux * tx + uy * ty + uz * tz; ux -= d * tx; uy -= d * ty; uz -= d * tz;
    const m = Math.hypot(ux, uy, uz) || 1; ux /= m; uy /= m; uz /= m;
    const wx = ty * uz - tz * uy, wy = tz * ux - tx * uz, wz = tx * uy - ty * ux, y = c[i * 4 + 1], R = [];
    if (i) v += Math.hypot(c[i * 4] - c[i * 4 - 4], y - c[i * 4 - 3], c[i * 4 + 2] - c[i * 4 - 2]);
    const q = Math.hypot(c[i * 4], c[i * 4 + 2]) / g.r, flex = 0.35 * q * q, open = clamp(0.45 + 0.4 * Math.max(q, y / g.h - 0.3) + 0.35 * Math.exp(-y / 1.5), 0, 1);
    for (let k = 0; k <= sides; k++) {
      const t = ((k % sides) / sides) * Math.PI * 2, e = Math.cos(t), s = Math.sin(t);
      // root flare: the foot spreads into a few buttresses
      const r = c[i * 4 + 3] * (1 + flare * Math.exp(-Math.max(0, y + 0.05) / 0.28) * (0.75 + 0.35 * Math.sin(t * 4 + phase * 9)));
      const nx = ux * e + wx * s, ny = uy * e + wy * s, nz = uz * e + wz * s;
      R.push(c[i * 4] + nx * r, y + ny * r, c[i * 4 + 2] + nz * r, nx, ny, nz, (k / sides) * wraps, v, open, flex);
    }
    ring.push(R);
  }
  for (let i = 0; i + 1 < n; i++) for (let k = 0; k < sides; k++) {
    if (S.left < 1) return;
    for (const [r, j] of [[ring[i], k], [ring[i + 1], k], [ring[i + 1], k + 1], [ring[i], k + 1]] as Array<[number[], number]>) {
      const o = j * 10; S.vert(r[o], r[o + 1], r[o + 2], r[o + 3], r[o + 4], r[o + 5], r[o + 6], r[o + 7] % 100, layer, 0, r[o + 8], r[o + 9], phase, 0);
    }
  }
}

/** a leaf card, bent once across so that it is never a flat board; `reps` repeats the spray for the coarse level */
function card(S: Store, g: { r: number; h: number; base: number }, s: Spray, layer: number, size: number, reps: number, folds: 1 | 2) {
  if (S.left < folds) return;
  const sx = s.dy * s.nz - s.dz * s.ny, sy = s.dz * s.nx - s.dx * s.nz, sz = s.dx * s.ny - s.dy * s.nx, w = size / 2, cy = g.base + (g.h - g.base) * 0.42;
  const flex = 0.2 + 0.5 * s.open, L = size / folds;
  let x = s.x, y = s.y, z = s.z, dx = s.dx, dy = s.dy, dz = s.dz, nx = s.nx, ny = s.ny, nz = s.nz;
  const row = (t: number) => {
    const o: number[][] = [];
    for (const k of [-1, 1]) {
      const px = x + sx * w * k, py = y + sy * w * k, pz = z + sz * w * k;
      // light the crown as one soft body, with a little of the card's own facing
      const ex = px / g.r, ey = (py - cy) / (g.h - cy), ez = pz / g.r, l = Math.hypot(ex, ey, ez) || 1;
      o.push([px, py, pz, (ex / l) * 1.1 + nx * 0.45, (ey / l) * 1.1 + ny * 0.45 + 0.1, (ez / l) * 1.1 + nz * 0.45, (k + 1) / 2 * reps, t * reps, flex * (0.35 + 0.65 * t)]);
    }
    return o;
  };
  let a = row(0);
  for (let f = 1; f <= folds; f++) {
    x += dx * L; y += dy * L; z += dz * L;
    const b = row(f / folds);
    for (const p of [a[0], a[1], b[1], b[0]]) S.vert(p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7], layer, 1, s.open, p[8], (s.rnd * 17) % 1, s.rnd);
    a = b;
    // bend the outer half down about the card's width
    const c = Math.cos(s.bend), q = -Math.sin(s.bend), ox = dx, oy = dy, oz = dz;
    dx = dx * c + nx * q; dy = dy * c + ny * q; dz = dz * c + nz * q;
    nx = nx * c - ox * q; ny = ny * c - oy * q; nz = nz * c - oz * q;
  }
}

/** outline of the grown crown around its axis, for culling and impostors: [half extent, centre height] */
export function bounds(g: Grown): { half: number; cy: number; top: number } {
  let r = g.r, top = g.h;
  for (const s of g.sprays) { r = Math.max(r, Math.hypot(s.x + s.dx * s.size, s.z + s.dz * s.size) * 0.97); top = Math.max(top, s.y + s.dy * s.size); }
  return { half: Math.max(r, top / 2) * 1.03, cy: top / 2, top };
}

/** extra rings low on the trunk, where the roots spread */
function foot(p: number[], i: number): number[] {
  if (i || p.length < 8) return p;
  const out = p.slice(0, 4), at = (y: number) => { const t = (y - p[1]) / (p[5] - p[1]); if (t > 0 && t < 0.95) out.push(...[0, 1, 2, 3].map((k) => p[k] + (p[k + 4] - p[k]) * t)); };
  for (const y of [0, 0.12, 0.3, 0.6, 1.1]) at(y);
  return [...out, ...p.slice(4)];
}

export function writeNear(S: Store, slot: number, g: Grown) {
  S.begin(slot);
  const by = (a: Chain, b: Chain) => b.p[3] - a.p[3], chains = [...g.chains].sort(by);
  const leaves = Math.min(g.sprays.length * 2, S.quads - 600), keep = leaves;
  for (let i = 0; i < chains.length; i++) {
    const r = chains[i].p[3], p = foot(simplify(chains[i].p, r > 0.08 ? 0.035 : 0.06), i), sides = i === 0 ? 11 : r > 0.11 ? 8 : r > 0.05 ? 6 : r > 0.025 ? 4 : 3;
    if (S.left - keep < (p.length / 4) * sides) break;
    tube(S, p, sides, g.sp.bark, Math.max(1, Math.round((r * 6.283) / 0.9)), i === 0 ? 0.55 : 0.18, g, (i * 0.37) % 1);
  }
  for (const s of g.sprays) card(S, g, s, g.kind, s.size, 1, 2);
}
export function writeMid(S: Store, slot: number, g: Grown) {
  S.begin(slot);
  const chains = [...g.chains].sort((a, b) => b.p[3] * b.p.length ** 0.5 - a.p[3] * a.p.length ** 0.5);
  for (let i = 0; i < chains.length && S.left > S.quads * 0.62; i++) {
    const r = chains[i].p[3], p = simplify(chains[i].p, i ? 0.22 : 0.12);
    tube(S, p, i === 0 ? 6 : r > 0.05 ? 4 : 3, g.sp.bark, Math.max(1, Math.round((r * 6.283) / 0.9)), i === 0 ? 0.5 : 0, g, (i * 0.37) % 1);
  }
  // every k-th spray stands for its neighbours: 2 × 2 sprays on a card
  const n = Math.min(S.left, g.sprays.length), k = g.sprays.length / n, grow = Math.min(2, k ** 0.5 * 0.92);
  for (let i = 0; i < n; i++) {
    const s = g.sprays[Math.floor((i + 0.5) * k)], size = s.size * grow, back = (size - s.size) * 0.5;
    card(S, g, { ...s, x: s.x - s.dx * back, y: s.y - s.dy * back, z: s.z - s.dz * back }, g.kind, size, grow > 1.5 ? 2 : 1, 1);
  }
}

/* ---------- small plants ---------- */
export const MINI = { shrub: 0, shrubTall: 1, bed: 2, ivy: 3, sapling: 4 } as const;
export const MINIS = 5;
export function writeMini(S: Store) {
  let a = 7;
  const R = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
  const sp = (x: number, y: number, z: number, d: number[], n: number[], size: number, open: number, bend = 0.5): Spray => {
    const l = Math.hypot(d[0], d[1], d[2]) || 1, dx = d[0] / l, dy = d[1] / l, dz = d[2] / l, k = n[0] * dx + n[1] * dy + n[2] * dz;
    const nx = n[0] - k * dx, ny = n[1] - k * dy, nz = n[2] - k * dz, m = Math.hypot(nx, ny, nz) || 1;
    return { x, y, z, dx, dy, dz, nx: nx / m, ny: ny / m, nz: nz / m, size, bend, open, rnd: R() };
  };
  const bush = (slot: number, r: number, h: number, n: number, layer: number, size: number) => {
    S.begin(slot);
    for (let i = 0; i < n; i++) {
      const t = R() * 6.283, u = R() ** 0.5, y = R(), k = Math.sqrt(Math.max(0, 1 - (y * 1.02 - 0.15) ** 2)) * u;
      card(S, { r, h, base: 0 }, sp(Math.cos(t) * r * k * 0.7, y * h * 0.72, Math.sin(t) * r * k * 0.7, [Math.cos(t) + R() - 0.5, 0.5 + R() * 0.8, Math.sin(t) + R() - 0.5], [R() - 0.5, 1, R() - 0.5], size * (0.8 + R() * 0.4), 0.35 + 0.65 * u * (0.4 + 0.6 * y)), layer, size, 1, 2);
    }
  };
  bush(MINI.shrub, 0.65, 0.85, 75, LEAF_LAYER.shrub, 0.5);
  bush(MINI.shrubTall, 0.7, 1.7, 75, LEAF_LAYER.shrub, 0.62);
  bush(MINI.sapling, 1.1, 2.6, 75, LEAF_LAYER.other, 0.85);
  // a bed of perennials 1.6 × 0.6 m
  S.begin(MINI.bed);
  for (let i = 0; i < 75; i++) { const t = R() * 3.1416; card(S, { r: 1.2, h: 0.8, base: 0 }, sp((R() - 0.5) * 1.5, -0.02, (R() - 0.5) * 0.5, [(R() - 0.5) * 0.5, 1, (R() - 0.5) * 0.5], [Math.cos(t), 0, Math.sin(t)], 0.42 + R() * 0.25, 0.8, -0.2), LEAF_LAYER.flower, 0.42 + R() * 0.25, 1, 2); }
  // ivy climbing a wall in the plane z = 0, facing +z: 3 m wide, 5 m high, ragged at the top
  S.begin(MINI.ivy);
  for (let i = 0; i < 150; i++) {
    const x = (R() - 0.5) * 2.7, top = 4.7 - 1.9 * Math.abs(x) + 1.2 * Math.sin(x * 4), y = Math.max(0.1, R() ** 0.8 * top);
    const s = sp(x, y, 0.05 + R() * 0.1, [(R() - 0.5) * 0.9, 1, 0.05], [(R() - 0.5) * 0.35, 0.1, 1], 0.75, 0.55 + 0.4 * R(), 0);
    card(S, { r: 6, h: 9, base: 0 }, { ...s, y: s.y - 0.35 }, LEAF_LAYER.ivy, 0.75, 1, 1);
  }
}
