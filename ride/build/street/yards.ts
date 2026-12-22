/** The ground between buildings and pavement: small front lawns, paved courts, planting beds, back yards. */
import { STYLE, type RideBuilding } from "@/lib/ride/format";
import { KERB, mulberry } from "../../core/build";
import { MAT, type Mat, type MeshWriter, type RGB } from "../../core/mesh";
import { area, outlines, type Ring } from "./geom";
import { FINE, FN, type Plan } from "./plan";
import { fill } from "./raster";
import { layFace, shade } from "./surfaces";

const YARD = { none: 0, lawn: 1, dry: 2, paver: 3, concrete: 4, bed: 5, gravel: 6, deck: 7, tar: 8 } as const;
export const YARD_LOOK: Array<[Mat, RGB]> = [
  [MAT.grass, [230, 226, 206]], [MAT.grass, [232, 228, 206]], [MAT.grass, [214, 196, 156]], [MAT.paver, [232, 222, 212]], [MAT.concrete, [226, 222, 214]],
  [MAT.soil, [196, 176, 156]], [MAT.gravel, [226, 218, 206]], [MAT.wood, [226, 206, 180]], [MAT.asphaltWorn, [224, 220, 214]],
];
const cm = (v: number) => v / 100;

/** what each building does with its ground, outwards from edge k by d metres */
function court(b: RideBuilding, k: number, d0: number, d1: number, t0 = 0, t1 = 1, min = 1.2): Ring | null {
  const r = b.r[0], n = r.length / 2, j = (k + 1) % n, ax = cm(r[k * 2]), ay = cm(r[k * 2 + 1]), bx = cm(r[j * 2]), by = cm(r[j * 2 + 1]), L = Math.hypot(bx - ax, by - ay);
  if (L < min) return null;
  const nx = (by - ay) / L, ny = -(bx - ax) / L, p = (t: number, d: number) => [ax + (bx - ax) * t + nx * d, ay + (by - ay) * t + ny * d];
  return [...p(t0, d0), ...p(t0, d1), ...p(t1, d1), ...p(t1, d0)];
}

/** marks yards on a fine raster: 0 = not a yard */
export function yardMap(P: Plan): Uint8Array {
  const n = FN, lab = new Uint8Array(n * n), F = P.fine, up = new Uint8Array(P.polys.length + 1);
  P.polys.forEach((q, i) => { up[i + 1] = q.up ? 1 : 0; });
  for (let k = 0; k < lab.length; k++) if (!F[k]) lab[k] = YARD.lawn;
  const put = (r: Ring | null, y: number) => { if (r) fill(lab, n, FINE, [r], y, YARD.lawn); };
  for (const b of P.tile.bld) {
    if (b.lm) continue;
    const rng = mulberry(b.i), home = b.s <= STYLE.modernLow, front = new Set(b.f.map((f) => f[0])), party = new Set(b.p ?? []);
    for (const [k, back] of b.f) {
      const d = Math.min(9, cm(back)) + 0.3, q = rng();
      if (back < 25) continue;
      if (home && d < 7) {
        // a walk to the door, then lawn, bed or paving on either side
        const c = 0.3 + rng() * 0.4;
        put(court(b, k, -0.3, d, c - 0.12, c + 0.12, 4), q < 0.5 ? YARD.concrete : YARD.paver);
        if (q < 0.34) put(court(b, k, -0.3, d), YARD.bed);
        else if (q < 0.52) put(court(b, k, -0.3, d), YARD.paver);
        else if (q > 0.72) put(court(b, k, -0.3, 0.8), YARD.bed);
      } else put(court(b, k, -0.3, d), b.sh?.length || q < 0.55 ? YARD.concrete : YARD.paver);
    }
    // one kind of back yard per building, along its longer rear walls
    const m = b.r[0].length / 2, q = rng(), d = 2 + rng() * 3.5, kind = home ? [YARD.paver, YARD.concrete, YARD.deck, YARD.gravel, YARD.lawn, YARD.concrete, YARD.dry][Math.floor(q * 7)] : q < 0.6 ? YARD.tar : YARD.concrete;
    for (let k = 0; k < m; k++) if (!front.has(k) && !party.has(k)) {
      put(court(b, k, -0.3, home ? d : d + 2, 0, 1, 3), kind);
      if (home && q * 7 % 1 < 0.35) put(court(b, k, d, d + (q < 0.5 ? 3 : 1.2), 0, 1, 3), q < 0.5 ? YARD.dry : YARD.bed);
    }
  }
  // keep clear of low ground (a strip along the edge covers the gap), reach under raised pavement
  const src = lab.slice();
  for (let j = 1; j < n - 1; j++) for (let i = 1, k = j * n + 1; i < n - 1; i++, k++) {
    if (src[k]) { if ((F[k - 1] && !up[F[k - 1]]) || (F[k + 1] && !up[F[k + 1]]) || (F[k - n] && !up[F[k - n]]) || (F[k + n] && !up[F[k + n]])) lab[k] = 0; }
    else if (F[k] && up[F[k]]) lab[k] = src[k - 1] || src[k + 1] || src[k - n] || src[k + n];
  }
  return lab;
}

export function yards(P: Plan, w: MeshWriter) {
  const lab = yardMap(P), { arcs, rings } = outlines(lab, FN, FINE, 0.3), D = P.D;
  for (const [l, rs] of rings) {
    if (!l) continue;
    const [mat, col] = YARD_LOOK[l], laid = l === YARD.paver || l === YARD.deck || l === YARD.concrete;
    D.pieces(rs.filter((r) => Math.abs(area(r)) > 0.2), (r) => {
      const f = laid ? P.near(r[0][0], r[0][1], 16)?.f ?? null : null;
      layFace(P, w, r, mat, col, KERB - 0.012, f);
    });
  }
  // edging where planting meets paving: a low concrete or timber lip
  const soft = (l: number) => l === YARD.lawn || l === YARD.bed || l === YARD.dry;
  for (const a of arcs) {
    if (!a.l || !a.r || a.l > 8 || a.r > 8 || soft(a.l) === soft(a.r)) continue;
    const s = soft(a.l) ? 1 : -1, wood = (a.l + a.r) % 3 === 0;
    for (let i = 0; i + 3 < a.p.length; i += 2) {
      const [x0, y0, x1, y1] = [a.p[i], a.p[i + 1], a.p[i + 2], a.p[i + 3]], L = Math.hypot(x1 - x0, y1 - y0);
      if (L < 0.4 || P.at((x0 + x1) / 2, (y0 + y1) / 2) >= 0) continue;
      const nx = (-(y1 - y0) / L) * s * 0.07, ny = ((x1 - x0) / L) * s * 0.07, H = KERB + 0.05;
      shade(w, wood ? MAT.wood : MAT.concrete, wood ? [170, 140, 110] : [214, 208, 198], 0.95);
      const v = (x: number, y: number, h: number, X: number, U: number, u: number, t: number) => w.vert(x, D.h(x, y) + h, -y, (-nx / 0.07) * X, U, (ny / 0.07) * X, u, t);
      const b = v(x0, y0, KERB - 0.03, 1, 0, 0, 0); v(x1, y1, KERB - 0.03, 1, 0, L, 0); v(x1, y1, H, 1, 0, L, 0.08); v(x0, y0, H, 1, 0, 0, 0.08);
      v(x0, y0, H, 0, 1, 0, 0.1); v(x1, y1, H, 0, 1, L, 0.1); v(x1 + nx, y1 + ny, H, 0, 1, L, 0.17); v(x0 + nx, y0 + ny, H, 0, 1, 0, 0.17);
      for (const o of s > 0 ? [0, 4] : []) w.tri(b + o, b + o + 1, b + o + 2).tri(b + o, b + o + 2, b + o + 3);
      for (const o of s > 0 ? [] : [0, 4]) w.tri(b + o, b + o + 2, b + o + 1).tri(b + o, b + o + 3, b + o + 2);
    }
  }
}
