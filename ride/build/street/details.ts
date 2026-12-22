/** What makes a Montréal street a Montréal street: repairs on repairs, tar, holes, iron covers, drains and leaves. */
import { SURF, TREE } from "@/lib/ride/format";
import { RIDE_TILE } from "@/lib/ride/geo";
import { KERB, type BuildCtx } from "../../core/build";
import { MAT, type MeshWriter, type RGB } from "../../core/mesh";
import { triangulate, type Ring } from "./geom";
import { hash, noise, type Plan, type Poly } from "./plan";
import { shade } from "./surfaces";

export interface Hole { x: number; y: number; r: number; rim: Ring }
const T = RIDE_TILE;
const drivable = (s: number) => s === SURF.road || s === SURF.alley || s === SURF.greenAlley || s === SURF.parking;

/** random spots on the low, paved ground: about `per` square metres each */
function spots(P: Plan, rng: () => number, per: number, ok: (q: Poly) => boolean, f: (x: number, y: number, q: Poly, i: number) => void) {
  const n = Math.round((T * T) / per);
  for (let k = 0; k < n; k++) {
    const x = 1 + rng() * (T - 2), y = 1 + rng() * (T - 2), i = P.at(x, y);
    if (i >= 0 && ok(P.polys[i])) f(x, y, P.polys[i], i);
  }
}
const alone = (P: Plan, x: number, y: number, r: number, i: number) => {
  for (let k = 0; k < 8; k++) if (P.at(x + Math.cos(k * 0.785) * r, y + Math.sin(k * 0.785) * r) !== i) return false;
  return true;
};

export function findHoles(P: Plan, rng: () => number): Hole[] {
  const holes: Hole[] = [];
  spots(P, rng, 330, (q) => drivable(q.s) && (q.mat === MAT.asphalt || q.mat === MAT.asphaltWorn), (x, y, q, i) => {
    // main streets are patched sooner; alleys keep theirs
    if (rng() > (q.s === SURF.road ? 0.55 : 1)) return;
    const r = 0.17 + rng() * rng() * 0.38;
    if (x < r + 1 || y < r + 1 || x > T - r - 1 || y > T - r - 1 || !alone(P, x, y, r + 0.75, i) || holes.some((h) => Math.hypot(h.x - x, h.y - y) < h.r + r + 0.6)) return;
    const n = 11, a = rng() * 3, st = 0.65 + rng() * 0.35, rim: Ring = [];
    for (let k = 0; k < n; k++) {
      const t = (k / n) * Math.PI * 2, R = r * (0.82 + 0.25 * rng());
      const u = Math.cos(t) * R, v = Math.sin(t) * R * st;
      rim.push(x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a));
    }
    holes.push({ x, y, r, rim });
  });
  return holes;
}
/** open the road where the holes are: each rim becomes a hole of its polygon */
export function cutHoles(P: Plan, holes: Hole[]) {
  for (const h of holes) {
    const r: Ring = [];
    for (let i = h.rim.length - 2; i >= 0; i -= 2) r.push(h.rim[i], h.rim[i + 1]);
    P.polys[P.at(h.x, h.y)].rings.push(r);
  }
}
export function potholes(P: Plan, w: MeshWriter, holes: Hole[]) {
  for (const h of holes) {
    const n = h.rim.length / 2, q = P.polys[P.at(h.x, h.y)], depth = 0.03 + Math.min(0.05, h.r * 0.13), b = w.n;
    const lvl = (k: number, dy: number, s: number, mat: number, c: RGB, tone: number, ao: number) => {
      const X = h.x + (h.rim[k * 2] - h.x) * s, Y = h.y + (h.rim[k * 2 + 1] - h.y) * s, d = Math.hypot(X - h.x, Y - h.y) || 1, sl = dy < -0.01 && s > 0.7 ? 0.75 : 0.1;
      shade(w, mat as 0, c, tone, ao);
      w.vert(X, P.D.h(X, Y) + dy, -Y, (-(X - h.x) / d) * sl, 1 - sl * 0.4, ((Y - h.y) / d) * sl, X, Y);
    };
    for (let k = 0; k < n; k++) {
      lvl(k, 0.004, 1.16 + 0.12 * hash(k, Math.floor(h.x * 9)), q.mat, q.tint, P.tone(h.x, h.y), 1);
      lvl(k, 0.004, 1, q.mat, q.tint, 0.72, 0.9);
      lvl(k, 0, 1, MAT.gravel, [150, 142, 132], 0.8, 0.7);
      lvl(k, -depth, 0.78, MAT.gravel, [168, 158, 146], 0.8, 0.6);
    }
    shade(w, MAT.gravel, [176, 168, 156], 0.85, 0.65);
    const c = w.vert(h.x, P.D.h(h.x, h.y) - depth * 1.15, -h.y, 0, 1, 0, h.x, h.y);
    for (let k = 0; k < n; k++) {
      const a = b + k * 4, d = b + ((k + 1) % n) * 4;
      w.tri(a, d, d + 1).tri(a, d + 1, a + 1).tri(a + 2, d + 2, d + 3).tri(a + 2, d + 3, a + 3).tri(a + 3, d + 3, c);
    }
  }
}

export function repairs(P: Plan, w: MeshWriter, rng: () => number, holes: Hole[]) {
  const D = P.D;
  const clear = (x: number, y: number, r: number) => holes.every((h) => Math.hypot(h.x - x, h.y - y) > h.r + r);
  const same = (r: Ring, i: number) => { for (let k = 0; k < r.length; k += 2) if (P.at(r[k], r[k + 1]) !== i) return false; return true; };
  /** poured tar: a thin, shiny, wandering bead */
  const snake = (pts: number[], width: number, i: number) => {
    const n = pts.length / 2;
    let prev = -1;
    for (let k = 0; k < n; k++) {
      const x = pts[k * 2], y = pts[k * 2 + 1], a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1);
      const ex = pts[b * 2] - pts[a * 2], ey = pts[b * 2 + 1] - pts[a * 2 + 1], l = Math.hypot(ex, ey) || 1, W = width * (0.55 + 0.7 * noise(x * 3, y * 3)) * 0.5;
      const nx = (-ey / l) * W, ny = (ex / l) * W;
      if (P.at(x, y) !== i) { prev = -1; continue; }
      shade(w, MAT.rubber, [92, 92, 96], 0.8);
      const v = w.vert(x + nx, D.h(x + nx, y + ny) + 0.005, -(y + ny), 0, 1, 0, x + nx, y + ny);
      w.vert(x - nx, D.h(x - nx, y - ny) + 0.005, -(y - ny), 0, 1, 0, x - nx, y - ny);
      if (prev >= 0) w.tri(prev, prev + 1, v + 1).tri(prev, v + 1, v);
      prev = v;
    }
  };
  // patches: squared off along the street, darker when new, with a sealed joint
  spots(P, rng, 95, (q) => drivable(q.s) && (q.mat === MAT.asphalt || q.mat === MAT.asphaltWorn), (x, y, q, i) => {
    const g = P.near(x, y, 14), dx = g?.dx ?? 1, dy = g?.dy ?? 0, trench = rng() < 0.16;
    const L = trench ? 3 + rng() * 5 : 0.7 + rng() * rng() * 7, W = trench ? 0.6 + rng() * 0.5 : 0.6 + rng() * 1.8;
    const [ax, ay] = trench ? [-dy, dx] : [dx, dy], sk = (rng() - 0.5) * 0.08;
    const c = (l: number, d: number) => [x + ax * l - ay * d + ax * d * sk, y + ay * l + ax * d + ay * d * sk];
    const r = [...c(-L / 2, -W / 2), ...c(L / 2, -W / 2), ...c(L / 2, W / 2), ...c(-L / 2, W / 2)];
    if (!same(r, i) || !same(c(0, 0), i) || !clear(x, y, Math.hypot(L, W) / 2)) return;
    const fresh = rng(), k = fresh < 0.55 ? 0.66 + rng() * 0.16 : 1.06 + rng() * 0.1, mat = fresh < 0.7 ? MAT.asphalt : MAT.asphaltWorn;
    D.pieces([r], (o) => triangulate(o, (p, idx) => {
      const b = w.n;
      for (let v = 0; v < p.length; v += 2) { shade(w, mat, q.tint, k * P.tone(p[v], p[v + 1])); w.vert(p[v], D.h(p[v], p[v + 1]) + 0.003, -p[v + 1], 0, 1, 0, p[v] + 7.3, p[v + 1] + 3.1); }
      for (let v = 0; v < idx.length; v += 3) w.tri(b + idx[v], b + idx[v + 1], b + idx[v + 2]);
    }));
    if (rng() < 0.75) {
      const e: number[] = [];
      for (let s = 0; s <= 4; s++) {
        const a = (s % 4) * 2, d = ((s + 1) % 4) * 2, m = s === 4 ? 1 : Math.max(1, Math.round(Math.hypot(r[d] - r[a], r[d + 1] - r[a + 1]) / 0.5));
        for (let t = 0; t < m; t++) e.push(r[a] + ((r[d] - r[a]) * t) / m + (rng() - 0.5) * 0.015, r[a + 1] + ((r[d + 1] - r[a + 1]) * t) / m + (rng() - 0.5) * 0.015);
      }
      snake(e, 0.045, i);
    }
  });
  // crack sealing: long ones with the street, short ones across it
  spots(P, rng, 110, (q) => (q.s === SURF.road || q.s === SURF.alley) && (q.mat === MAT.asphalt || q.mat === MAT.asphaltWorn), (x, y, _q, i) => {
    const g = P.near(x, y, 16), across = rng() < 0.45, step = 0.32, n = Math.round((across ? 3 + rng() * 6 : 4 + rng() * 14) / step);
    let a = Math.atan2(g?.dy ?? 0, g?.dx ?? 1) + (across ? Math.PI / 2 : 0) + (rng() < 0.5 ? Math.PI : 0), X = x, Y = y;
    const a0 = a, pts: number[] = [];
    for (let k = 0; k < n; k++) {
      if (P.at(X, Y) !== i || !clear(X, Y, 0.1)) break;
      pts.push(X, Y);
      a += (rng() - 0.5) * 0.75; a += (a0 - a) * 0.3;
      X += Math.cos(a) * step; Y += Math.sin(a) * step;
    }
    if (pts.length > 8) snake(pts, 0.05 + rng() * 0.03, i);
  });
}

const IRON: RGB = [112, 104, 96];
/** round covers with the city's ring of studs, and grated drains along the kerb */
export function covers(P: Plan, w: MeshWriter, rng: () => number, holes: Hole[]) {
  const D = P.D, put: number[] = [];
  const disc = (x: number, y: number, r: number, h: number, n: number, mat: number, c: RGB, k: number, ao = 1) => {
    shade(w, mat as 0, c, k, ao);
    const b = w.vert(x, D.h(x, y) + h, -y, 0, 1, 0, x, y);
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, X = x + Math.cos(a) * r, Y = y + Math.sin(a) * r; w.vert(X, D.h(X, Y) + h, -Y, 0, 1, 0, X, Y); }
    for (let i = 0; i < n; i++) w.tri(b, b + 1 + i, b + 1 + ((i + 1) % n));
  };
  spots(P, rng, 210, (q) => q.s === SURF.road || q.s === SURF.alley, (x, y, q, i) => {
    const g = P.near(x, y, 9);
    if (g && g.d < 1.1) return;
    if (!alone(P, x, y, 0.8, i) || holes.some((h) => Math.hypot(h.x - x, h.y - y) < h.r + 0.8)) return;
    for (let k = 0; k < put.length; k += 2) if (Math.hypot(put[k] - x, put[k + 1] - y) < 5 && rng() > 0.12) return;
    put.push(x, y);
    const R = rng() < 0.75 ? 0.34 : 0.13, tone = 0.8 + rng() * 0.35;
    disc(x, y, R * 1.32, 0.0045, 18, q.mat, q.tint, 0.62);
    disc(x, y, R * 1.08, 0.006, 20, MAT.metalPaint, IRON, tone * 0.62, 0.7);
    disc(x, y, R, 0.0075, 20, MAT.metalPaint, IRON, tone);
    if (R < 0.2) return;
    const a0 = rng() * 3;
    shade(w, MAT.metalPaint, IRON, tone * 0.5, 0.6);
    for (const [r, n, a, b] of [[0.29, 16, 0.6, 0.045], [0.205, 11, 0.6, 0.045], [0.115, 6, 0.62, 0.045]]) for (let k = 0; k < n; k++) {
      const t0 = a0 + (k / n) * Math.PI * 2, t1 = t0 + (a / n) * Math.PI * 2, c = (t: number, q: number) => { const X = x + Math.cos(t) * q, Y = y + Math.sin(t) * q; return w.vert(X, D.h(X, Y) + 0.0095, -Y, 0, 1, 0, X, Y); };
      const v = c(t0, r - b / 2); c(t0, r + b / 2); c(t1, r + b / 2); c(t1, r - b / 2);
      w.tri(v, v + 1, v + 2).tri(v, v + 2, v + 3);
    }
  });
  for (const k of P.kerbs) {
    if (k.low !== SURF.road) continue;
    let next = 4 + rng() * 12, run = 0;
    for (let i = 0; i + 3 < k.p.length; i += 2) {
      const ex = k.p[i + 2] - k.p[i], ey = k.p[i + 3] - k.p[i + 1], L = Math.hypot(ex, ey);
      for (; next < run + L; next += 28 + rng() * 14) {
        const t = (next - run) / L, x = k.p[i] + ex * t, y = k.p[i + 1] + ey * t, dx = ex / L, dy = ey / L;
        if (P.lift(x - dy * 0.05, y + dx * 0.05) < 0.14 || t * L < 0.5 || (1 - t) * L < 0.5 || x < 1 || y < 1 || x > T - 1 || y > T - 1) continue;
        // right of the kerb line is the road
        const c = (l: number, d: number) => [x + dx * l + dy * d, y + dy * l - dx * d];
        const box = (l0: number, l1: number, d0: number, d1: number, h: number, tone: number, ao = 1) => {
          shade(w, MAT.metalPaint, IRON, tone, ao);
          D.patch(w, [...c(l0, d1), ...c(l1, d1), ...c(l1, d0), ...c(l0, d0)], h);
        };
        box(-0.36, 0.36, 0.02, 0.48, 0.0065, 0.85);
        for (let s = 0; s < 6; s++) box(-0.3 + s * 0.105, -0.245 + s * 0.105, 0.08, 0.42, 0.0085, 0.16, 0.3);
      }
      run += L;
    }
  }
}

const FALL: Record<number, RGB[]> = {
  [TREE.maple]: [[214, 96, 34], [196, 58, 30], [226, 140, 40]], [TREE.silverMaple]: [[222, 178, 58], [206, 156, 66], [190, 170, 90]],
  [TREE.honeyLocust]: [[230, 188, 52], [216, 166, 44]], [TREE.ginkgo]: [[240, 206, 60]], [TREE.oak]: [[150, 88, 48], [170, 102, 52]],
  [TREE.linden]: [[204, 170, 66], [168, 128, 60]], [TREE.ash]: [[206, 160, 60], [160, 98, 66]],
};
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const PLAIN: RGB[] = [[204, 156, 58], [176, 112, 50], [150, 96, 54]];
/** Fallen leaves: drifts against the kerb, stragglers on the road and pavement, thickest under real trees. */
export function leaves(P: Plan, w: MeshWriter, rng: () => number) {
  const cell = 10, N = T / cell + 2, near = new Map<number, number[]>();
  for (const [k, x, y] of P.tile.tree) {
    if (k === TREE.spruce || k === TREE.pine) continue;
    const q = Math.floor(x / 100 / cell) + 1 + N * (Math.floor(y / 100 / cell) + 1), l = near.get(q);
    if (l) l.push(k, x / 100, y / 100); else near.set(q, [k, x / 100, y / 100]);
  }
  /** how many leaves fall here, 0…1, and from what */
  let kind = 0;
  const fall = (x: number, y: number) => {
    let s = 0, b = 1e9;
    const ci = Math.floor(x / cell) + 1, cj = Math.floor(y / cell) + 1;
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
      const l = near.get(i + N * j);
      if (!l) continue;
      for (let q = 0; q < l.length; q += 3) { const d = Math.hypot(l[q + 1] - x, l[q + 2] - y); if (d < 10) s += 1 - d / 10; if (d < b) { b = d; kind = l[q]; } }
    }
    return Math.min(1, s);
  };
  const one = (x: number, y: number, lift: number) => {
    const c = FALL[kind] ?? PLAIN, col = c[Math.floor(rng() * c.length)], a = rng() * 6.3, s = 0.035 + rng() * 0.035, h = P.D.h(x, y) + lift + 0.007, k = 0.75 + rng() * 0.4, cu = rng() * 0.018;
    shade(w, MAT.plain, col, k);
    const ca = Math.cos(a) * s, sa = Math.sin(a) * s, tip = 1.35;
    const b = w.vert(x + ca * tip, h + cu, -(y + sa * tip), 0.1, 0.98, 0, 0, 0);
    w.vert(x - sa * 0.95 - ca * 0.1, h, -(y + ca * 0.95 - sa * 0.1), 0, 1, 0, 0, 0); w.vert(x - ca * 0.9, h + cu * 0.6, -(y - sa * 0.9), 0, 1, 0, 0, 0); w.vert(x + sa * 0.95 - ca * 0.1, h, -(y - ca * 0.95 - sa * 0.1), 0, 1, 0, 0, 0);
    w.tri(b, b + 1, b + 2).tri(b, b + 2, b + 3);
  };
  let left = 3000;
  for (const k of P.kerbs) {
    if (k.low === SURF.rail || k.low === SURF.parking) continue;
    let prev = -1;
    for (let i = 0; i + 3 < k.p.length; i += 2) {
      const x0 = k.p[i], y0 = k.p[i + 1], ex = k.p[i + 2] - x0, ey = k.p[i + 3] - y0, L = Math.hypot(ex, ey), n = Math.max(1, Math.round(L / 0.55));
      if (L < 0.02) continue;
      const dx = ex / L, dy = ey / L;
      let f = 0;
      for (let s = 0; s <= n; s++) {
        const x = x0 + (ex * s) / n, y = y0 + (ey * s) / n;
        if (s % 6 === 0) f = fall(x, y);
        // drifts come and go along the gutter, and their edge is ragged
        const X0 = x + P.ox, Y0 = y + P.oy, g = f * smooth(0.36, 0.72, noise(X0 / 3.1, Y0 / 3.1) * 0.65 + noise(X0 / 0.8, Y0 / 0.8) * 0.35);
        const W = g < 0.06 ? 0 : 0.03 + g * (0.1 + 0.34 * rng());
        if (W > 0 && P.lift(x - dy * 0.05, y + dx * 0.05) > 0.1) {
          const c = (FALL[kind] ?? PLAIN)[1 % (FALL[kind] ?? PLAIN).length], q = 0.8 + rng() * 0.25;
          shade(w, MAT.leaves, [168 + c[0] * 0.24, 176 + c[1] * 0.26, 158 + c[2] * 0.2], q, 0.85);
          const v = w.n;
          for (const [d, h] of [[0.004, 0.012 + g * 0.05], [W * 0.5, 0.01 + g * 0.018], [W, 0.005]]) { const X = x + dy * d, Y = y - dx * d; w.vert(X, P.D.h(X, Y) + h, -Y, dy * 0.25, 0.96, dx * 0.25, X, Y); }
          if (prev >= 0) for (let e = 0; e < 2; e++) w.tri(prev + e, prev + e + 1, v + e + 1).tri(prev + e, v + e + 1, v + e);
          prev = v;
        } else prev = -1;
        // loose ones: thick at the drift's edge, few out in the lane, some up on the pavement
        for (let q = (0.25 + g * 1.6) * f * 1.5 * rng(); q > 0.25 && left > 0; q -= 0.5) {
          const u = rng(), d = u < 0.55 ? W * 0.8 + rng() * 0.3 : u < 0.8 ? rng() * rng() * 3.2 : -rng() * 2.2, t = (rng() - 0.5) * 0.5, X = x + dy * d + dx * t, Y = y - dx * d + dy * t;
          if (X < 0 || Y < 0 || X > T || Y > T) continue;
          const up = P.at(X, Y) < 0 || P.polys[P.at(X, Y)].up;
          if ((d < 0) !== up || (d < 0 && d > -0.18)) continue;
          one(X, Y, up ? P.lift(X, Y) : 0); left--;
        }
      }
    }
  }
  // lawns and squares under the trees
  for (const [k, x, y] of P.tile.tree) {
    if (k === TREE.spruce || k === TREE.pine) continue;
    for (let q = 0; q < 26 && left > 0; q++) {
      const a = rng() * 6.3, r = Math.sqrt(rng()) * 5, X = x / 100 + Math.cos(a) * r, Y = y / 100 + Math.sin(a) * r, i = P.at(X, Y);
      if (X < 0 || Y < 0 || X > T || Y > T || i < 0 || P.polys[i].s === SURF.water) continue;
      kind = k; one(X, Y, P.polys[i].up ? P.lift(X, Y) : 0); left--;
    }
  }
}

/** Ponds and river: the walls and bed under the water, and the water itself for the far module. */
export function water(b: BuildCtx, P: Plan, w: MeshWriter) {
  const out: number[] = [];
  for (const q of P.polys) {
    if (q.s !== SURF.water) continue;
    let y0 = q.z;
    if (!Number.isFinite(y0)) { y0 = Infinity; for (const r of q.rings) for (let i = 0; i < r.length; i += 2) y0 = Math.min(y0, b.h(r[i], r[i + 1]) - 0.25); }
    P.D.pieces(q.rings, (r) => triangulate(r, (p, idx) => {
      for (let i = 0; i < idx.length; i++) out.push(p[idx[i] * 2], y0, -p[idx[i] * 2 + 1]);
      if (b.lod) return;
      const v = w.n;
      shade(w, MAT.soil, [120, 122, 100], 0.8, 0.6);
      for (let i = 0; i < p.length; i += 2) w.vert(p[i], y0 - 0.7, -p[i + 1], 0, 1, 0, p[i], p[i + 1]);
      for (let i = 0; i < idx.length; i += 3) w.tri(v + idx[i], v + idx[i + 1], v + idx[i + 2]);
    }));
    for (const r of q.rings) shore(P, w, r, y0);
  }
  if (out.length) b.extra.water = new Float32Array(out);
}

/** The wall round open water, with a coping stone on top. Water lies left of the ring. */
function shore(P: Plan, w: MeshWriter, r: Ring, y0: number) {
  const n = r.length, at = (i: number) => (i + n) % n, dir = (i: number) => { const j = at(i + 2), l = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]) || 1; return [(r[j] - r[i]) / l, (r[j + 1] - r[i + 1]) / l]; };
  // mitred, pointing at the water
  const mitre = (i: number) => { const [ax, ay] = dir(at(i - 2)), [bx, by] = dir(i), k = Math.max(0.5, 1 + ax * bx + ay * by); return [-(ay + by) / k, (ax + bx) / k]; };
  let wet = 0, len = 0;
  for (let i = 0; i < n; i += 2) {
    const j = at(i + 2), l = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]), [dx, dy] = dir(i), o = P.at((r[i] + r[j]) / 2 + dy * 0.6, (r[i + 1] + r[j + 1]) / 2 - dx * 0.6);
    len += l; if (o >= 0 && P.polys[o].s === SURF.water) wet += l;
  }
  // a basin inside a pond stands on its own rim, which reaches down to the pond's bed
  const basin = wet > len / 2;
  for (let i = 0; i < n; i += 2) {
    const j = at(i + 2), ax = r[i], ay = r[i + 1], bx = r[j], by = r[j + 1], L = Math.hypot(bx - ax, by - ay), rim = (v: number, u: number) => (Math.abs(v) < 1e-3 && Math.abs(u) < 1e-3) || (Math.abs(v - T) < 1e-3 && Math.abs(u - T) < 1e-3);
    if (L < 0.01 || rim(ax, bx) || rim(ay, by)) continue;
    const nx = -(by - ay) / L, ny = (bx - ax) / L, m0 = mitre(i), m1 = mitre(j);
    let prev = -1;
    for (const t of P.D.cuts(ax, ay, bx, by)) {
      const x = ax + (bx - ax) * t, y = ay + (by - ay) * t, o = P.at(x - nx * 0.3, y - ny * 0.3), u = L * t, v = w.n;
      const top = basin ? y0 + 0.12 : P.D.h(x, y) + (o < 0 || P.polys[o].up ? KERB : 0) + 0.02;
      const X = x - (m0[0] + (m1[0] - m0[0]) * t) * 0.4, Y = y - (m0[1] + (m1[1] - m0[1]) * t) * 0.4;
      shade(w, MAT.granite, [168, 164, 156], 0.75, 0.7); w.vert(x, y0 - 0.7, -y, nx, 0, -ny, u, 0);
      shade(w, MAT.granite, [176, 172, 164], 0.95); w.vert(x, top, -y, nx, 0, -ny, u, top - y0 + 0.7);
      w.vert(x, top, -y, 0, 1, 0, u, 0); w.vert(X, top, -Y, 0, 1, 0, u, 0.4);
      w.vert(X, top, -Y, -nx, 0, ny, u, 0); w.vert(X, basin ? y0 - 1.8 : top - 0.17, -Y, -nx, 0, ny, u, basin ? 1.9 : 0.17);
      if (prev >= 0) for (const k of [0, 2, 4]) w.tri(prev + k, v + k + 1, v + k).tri(prev + k, prev + k + 1, v + k + 1);
      prev = v;
    }
  }
}
