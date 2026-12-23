/** The big shapes: every polygon of the plan, dropped kerbs cut into the pavement, and the kerbs themselves. */
import { SURF, PAVE } from "@/lib/ride/format";
import { KERB, type BuildCtx } from "../../core/build";
import { MAT, type Mat, type MeshWriter, type RGB } from "../../core/mesh";
import { area, carve, split, triangulate, type Ring } from "./geom";
import { FLARE, type Frame, type Plan, type Poly, type Ramp, noise } from "./plan";

const tint: [number, number, number] = [0, 0, 0];
/** style with a brightness factor; no allocation per vertex beyond the call */
export const shade = (w: MeshWriter, mat: Mat, c: RGB, k: number, ao = 1, extra = 0) => {
  tint[0] = Math.min(255, c[0] * k); tint[1] = Math.min(255, c[1] * k); tint[2] = Math.min(255, c[2] * k);
  w.style(mat, tint, { ao, extra });
};

/** `extra` of raised ground: snow stays on it even where it is paved like a road, since no plough comes by */
export const HOLDS = 2;
/** paved surfaces laid in slabs or rows that should run with the street */
const LAID = (q: Poly) => q.mat === MAT.sidewalk || q.mat === MAT.paver || q.mat === MAT.cobble || q.mat === MAT.granite;

export function layFace(P: Plan, w: MeshWriter, rings: Ring[], mat: Mat, col: RGB, lift: number | ((x: number, y: number) => number), f: Frame | null, extra = 0) {
  triangulate(rings, (p, idx) => {
    const base = w.n, D = P.D;
    for (let i = 0; i < p.length; i += 2) {
      const x = p[i], y = p[i + 1], N = D.normal(x, y);
      shade(w, mat, col, P.tone(x, y), 1, extra);
      const u = f ? x * f.dx + y * f.dy : x, v = f ? x * f.nx + y * f.ny - f.off : y;
      w.vert(x, D.h(x, y) + (typeof lift === "number" ? lift : lift(x, y)), -y, N[0], N[1], N[2], u, v);
    }
    for (let i = 0; i < idx.length; i += 3) w.tri(base + idx[i], base + idx[i + 1], base + idx[i + 2]);
  });
}

const centre = (r: Ring) => { let x = 0, y = 0; for (let i = 0; i < r.length; i += 2) { x += r[i]; y += r[i + 1]; } return [(x * 2) / r.length, (y * 2) / r.length] as const; };

export function surfaces(P: Plan, w: MeshWriter) {
  for (const q of P.polys) {
    if (q.s === SURF.water) continue;
    const laid = LAID(q), street = (low: number) => low === SURF.road || low === SURF.bikeway;
    const draw = (rings: Ring[], lift: number | ((x: number, y: number) => number)) =>
      P.D.pieces(rings, (r) => {
        let f: Frame | null = null;
        if (laid) {
          const [x, y] = centre(r[0]);
          // slabs count from the kerb of the street, or from any edge where there is no street
          f = (P.near(x, y, 7, street) ?? P.near(x, y, 24))?.f ?? null;
        }
        layFace(P, w, r, q.mat, q.tint, lift, f, q.up ? HOLDS : 0);
      });
    if (!q.up) { draw(q.rings, 0); continue; }
    let parts: Ring[][] = [q.rings];
    for (const r of P.ramps) {
      const W = r.w + FLARE, a = -0.6, next: Ring[][] = [];
      const c = (t: number, s: number) => [r.x + r.tx * t + r.nx * s, r.y + r.ty * t + r.ny * s];
      const box = [...c(-W, a), ...c(W, a), ...c(W, r.d), ...c(-W, r.d)];
      for (const part of parts) {
        if (!near(part, r)) { next.push(part); continue; }
        const { inner, outer } = carve(part, box);
        next.push(...outer);
        if (!inner.length) continue;
        // planar pieces: middle, two flares, and a flat lip along the gutter
        let bits = [inner];
        for (const [nx, ny, at] of [[r.tx, r.ty, -r.w], [r.tx, r.ty, r.w], [r.nx, r.ny, 0.1]]) bits = bits.flatMap((b) => split(b, nx, ny, nx * r.x + ny * r.y + at)).filter((b) => b.length);
        for (const b of bits) draw(b, P.lift);
      }
      parts = next;
    }
    for (const part of parts) draw(part, KERB);
  }
}
const near = (rings: Ring[], r: Ramp) => {
  const p = rings.find((q) => area(q) > 0) ?? rings[0];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
  const R = r.w + FLARE + r.d;
  return r.x > x0 - R && r.x < x1 + R && r.y > y0 - R && r.y < y1 + R;
};

const STONE: RGB = [236, 233, 226];
/** Kerbs with a rounded top, and the dark, damp strip of road beside them. */
export function kerbs(P: Plan, w: MeshWriter, season: BuildCtx["season"]) {
  const D = P.D;
  for (const k of P.kerbs) {
    const p = k.p, n = p.length / 2;
    if (n < 2) continue;
    const poly = P.polys[k.poly], soft = k.low === SURF.alley || k.low === SURF.greenAlley || k.low === SURF.rail;
    const granite = !soft && (poly.p === PAVE.cobble || poly.p === PAVE.stone || poly.p === PAVE.paver);
    const mat: Mat = granite ? MAT.granite : MAT.concrete, wide = granite ? 0.2 : 0.16, verge = k.high === SURF.none;
    const gut = soft ? 0.35 : 0.55;
    // mitred offsets, pointing at the raised side
    const mx = new Float64Array(n), my = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = i > 0 ? i - 1 : k.closed ? n - 2 : i, b = i > 0 ? i : k.closed ? n - 1 : i + 1;
      const c = i < n - 1 ? i : k.closed ? 0 : i - 1, d = i < n - 1 ? i + 1 : k.closed ? 1 : i;
      const e0x = p[b * 2] - p[a * 2], e0y = p[b * 2 + 1] - p[a * 2 + 1], e1x = p[d * 2] - p[c * 2], e1y = p[d * 2 + 1] - p[c * 2 + 1];
      const l0 = Math.hypot(e0x, e0y) || 1, l1 = Math.hypot(e1x, e1y) || 1;
      const x = -e0y / l0 - e1y / l1, y = e0x / l0 + e1x / l1, l = Math.hypot(x, y) || 1, cos = Math.max(0.45, ((x * -e0y) / l0 + (y * e0x) / l0) / l);
      mx[i] = x / l / cos; my[i] = y / l / cos;
    }
    let run = 0, joint = 1.1;
    for (let i = 0; i + 1 < n; i++) {
      const x0 = p[i * 2], y0 = p[i * 2 + 1], ex = p[i * 2 + 2] - x0, ey = p[i * 2 + 3] - y0, L = Math.hypot(ex, ey);
      if (L < 1e-4) continue;
      const nx = -ey / L, ny = ex / L, ts = D.cuts(x0, y0, x0 + ex, y0 + ey);
      for (const r of P.ramps) {
        if (Math.abs(r.x - x0 - ex / 2) + Math.abs(r.y - y0 - ey / 2) > L + 5) continue;
        const v = ex * r.tx + ey * r.ty, o = (r.x - x0) * r.tx + (r.y - y0) * r.ty;
        if (Math.abs(v) < 0.5 * L) continue;
        for (const e of [-r.w - FLARE, -r.w, r.w, r.w + FLARE]) { const t = (o + e) / v; if (t > 0.001 && t < 0.999) ts.push(t); }
      }
      ts.sort((a, b) => a - b);
      let a0 = -1, g0 = -1, v0 = -1;
      for (const t of ts) {
        const x = x0 + ex * t, y = y0 + ey * t, h = D.h(x, y), qx = mx[i] + (mx[i + 1] - mx[i]) * t, qy = my[i] + (my[i + 1] - my[i]) * t;
        const up = P.lift(x + nx * 0.02, y + ny * 0.02), u = run + L * t, tone = 0.86 + 0.16 * noise((x + P.ox) / 3, (y + P.oy) / 3), g = soft ? 0.8 : 1;
        const a = w.n, at = (o: number, dy: number, sx: number, sy: number, v: number) => w.vert(x + qx * o, h + dy, -(y + qy * o), -nx * sx, sy, ny * sx, u, v);
        shade(w, mat, STONE, tone * 0.72 * g, 0.55); at(0, -0.06, 1, 0, 0);
        shade(w, mat, STONE, tone * g, 0.95); at(0, Math.max(0.002, up - 0.035), 0.92, 0.38, 0.18);
        shade(w, mat, STONE, tone * 1.04 * g); at(0.035, up + 0.006, 0.2, 0.98, 0.23);
        at(wide, up + 0.006, 0, 1, 0.23 + wide);
        if (a0 >= 0) for (let c = 0; c < 3; c++) w.tri(a0 + c, a + c, a + c + 1).tri(a0 + c, a + c + 1, a0 + c + 1);
        a0 = a;
        if (verge) {
          // yards are traced from a raster and stop short of the kerb: a strip of earth and grass closes the gap
          const v = w.n;
          for (const o of [wide - 0.02, 0.55]) { const X = x + qx * o, Y = y + qy * o; shade(w, MAT.grass, [214, 200, 164], P.tone(X, Y) * (o > 0.3 ? 1 : 0.75)); w.vert(X, D.h(X, Y) + up, -Y, 0, 1, 0, X, Y); }
          if (v0 >= 0) w.tri(v0, v, v + 1).tri(v0, v + 1, v0 + 1);
          v0 = v;
        }
        // gutter: same texture and position as the road, only the dirt differs, so its far edge does not show
        const gx = x - qx * gut, gy = y - qy * gut, b = w.n, road = P.tone(x, y), wet = season === "summer" ? 0.72 : 0.6;
        shade(w, poly.mat, poly.tint, road * wet, 0.7);
        w.vert(x, h + 0.004, -y, 0, 1, 0, x, y);
        shade(w, poly.mat, poly.tint, P.tone(gx, gy));
        w.vert(gx, D.h(gx, gy) + 0.004, -gy, 0, 1, 0, gx, gy);
        if (g0 >= 0) w.tri(g0, g0 + 1, b + 1).tri(g0, b + 1, b);
        g0 = b;
      }
      // saw cuts every three metres or so
      for (; !soft && joint < run + L; joint += 2.9 + noise(joint, k.p[0]) * 0.5) {
        const t = (joint - run) / L, x = x0 + ex * t, y = y0 + ey * t, h = D.h(x, y), up = P.lift(x + nx * 0.02, y + ny * 0.02);
        if (up < 0.05) continue;
        const dx = (ex / L) * 0.004, dy = (ey / L) * 0.004, b = w.n;
        shade(w, mat, [132, 128, 122], 1, 0.6);
        for (const [o, dh, sx, sy] of [[-0.003, 0, 1, 0], [-0.003, up - 0.035, 0.9, 0.4], [0.033, up + 0.009, 0, 1], [wide, up + 0.009, 0, 1]])
          for (const s of [-1, 1]) w.vert(x + dx * s + nx * o, h + dh, -(y + dy * s + ny * o), -nx * sx, sy, ny * sx, s * 0.006, dh);
        for (let c = 0; c < 3; c++) { const q = b + c * 2; w.tri(q, q + 1, q + 3).tri(q, q + 3, q + 2); }
      }
      run += L;
    }
  }
}

/** cast-iron plates with raised studs where the pavement meets a crossing */
export function plates(P: Plan, w: MeshWriter) {
  for (const r of P.ramps) {
    if (!r.plate) continue;
    const at = (t: number, s: number) => [r.x + r.tx * t + r.nx * s, r.y + r.ty * t + r.ny * s] as const;
    const W = r.w - 0.06, s0 = 0.22, s1 = 0.82, rust = noise(r.x, r.y);
    const [cx, cy] = at(0, 0.5);
    if (P.surf(cx, cy) !== SURF.sidewalk && P.surf(cx, cy) !== SURF.island) continue;
    const iron: RGB = [92 + rust * 26, 76 + rust * 8, 66 - rust * 6];
    shade(w, MAT.metalPaint, iron, 0.8);
    P.D.patch(w, [...at(-W, s0), ...at(W, s0), ...at(W, s1), ...at(-W, s1)], (x, y) => P.lift(x, y) + 0.006);
    const nt = Math.round((W * 2) / 0.12), ns = 5;
    for (let i = 0; i < nt; i++) for (let j = 0; j < ns; j++) {
      const t = -W + (W * 2 * (i + 0.5)) / nt, s = s0 + ((s1 - s0) * (j + 0.5)) / ns, [x, y] = at(t, s), h = P.D.h(x, y) + P.lift(x, y) + 0.006, b = w.n, R = 0.026;
      shade(w, MAT.metalPaint, iron, 1.25);
      w.vert(x, h + 0.011, -y, 0, 1, 0, 0, 0);
      shade(w, MAT.metalPaint, iron, 0.75);
      for (let c = 0; c < 4; c++) { const a = (c * Math.PI) / 2, X = Math.cos(a), Y = Math.sin(a); w.vert(x + X * R, h, -(y + Y * R), X * 0.7, 0.7, -Y * 0.7, 0, 0); }
      for (let c = 0; c < 4; c++) w.tri(b, b + 1 + c, b + 1 + ((c + 1) % 4));
    }
  }
}

/** Dropped kerbs: at both ends of every crossing, and where a drive or an alley cuts through the pavement. */
export function findRamps(P: Plan) {
  const road = (low: number, high: number) => low === SURF.road && (high === SURF.sidewalk || high === SURF.island || high === SURF.plaza);
  for (const k of P.tile.mark) {
    if (k.k !== 6 && k.k !== 7) continue;
    const [ax, ay, bx, by] = k.p.map((v) => v / 100);
    for (const [x, y, ox, oy] of [[ax, ay, bx, by], [bx, by, ax, ay]]) {
      const g = P.near(x, y, 3.2, road);
      if (!g) continue;
      const L = Math.hypot(ox - x, oy - y) || 1;
      // the kerb must cross the walker's way, not run beside it
      if (Math.abs(((ox - x) * g.dx + (oy - y) * g.dy) / L) > 0.75) continue;
      P.addRamp(g.x, g.y, g.dx, g.dy, Math.min(0.9, k.w / 200 - 0.2), 1.05, true);
    }
  }
  for (const k of P.kerbs) {
    if (k.closed || k.high !== SURF.sidewalk || (k.low !== SURF.parking && k.low !== SURF.alley && k.low !== SURF.greenAlley)) continue;
    const p = k.p, n = p.length / 2, dx = p[n * 2 - 2] - p[0], dy = p[n * 2 - 1] - p[1], L = Math.hypot(dx, dy);
    if (L < 2.2 || L > 9) continue;
    const x = p[0] + dx / 2, y = p[1] + dy / 2, tx = dx / L, ty = dy / L, w = Math.max(0.8, L / 2 - FLARE);
    P.addRamp(x, y, tx, ty, w, 0.6, false);
    for (let s = 0.8; s < 6; s += 0.25) {
      const q = P.surf(x - ty * s, y + tx * s);
      if (q === SURF.sidewalk || q === SURF.none || q === SURF.grass) continue;
      const g = q === SURF.road ? P.near(x - ty * s, y + tx * s, 1.5, road) : null;
      if (g) P.addRamp(g.x, g.y, g.dx, g.dy, w, 0.8, false);
      break;
    }
  }
}

