/** LOD 1: the whole tile as one flat mosaic. Traced from a raster with every border shared, so nothing overlaps and nothing can flicker. */
import { MARK, SURF } from "@/lib/ride/format";
import { RIDE_TILE } from "@/lib/ride/geo";
import { KERB, SURF_CELL, SURF_N, type BuildCtx } from "../../core/build";
import { MAT, type Mat, type MeshWriter, type RGB } from "../../core/mesh";
import { Drape } from "./drape";
import { outlines, triangulate } from "./geom";
import { look, m, noise, RAISED } from "./plan";
import { fill } from "./raster";
import { HOLDS, shade } from "./surfaces";

const PAINTED = 250, WET = 251;
export function distant(b: BuildCtx, w: MeshWriter) {
  const t = b.tile, n = SURF_N, lab = new Uint8Array(n * n), looks = new Map<string, number>(), by: Array<{ mat: Mat; col: RGB; up: boolean }> = [];
  const id = (mat: Mat, col: RGB, up: boolean) => {
    const k = `${mat},${col},${up}`;
    let i = looks.get(k);
    if (i === undefined) { looks.set(k, (i = by.length)); by.push({ mat, col, up }); }
    return i;
  };
  id(MAT.grass, [220, 210, 186], true);
  for (const q of t.surf) fill(lab, n, SURF_CELL, q.r.map(m), q.s === SURF.water ? WET : id(...look(q.s, q.p), !!RAISED[q.s]));
  const road = id(MAT.asphalt, [228, 226, 224], false);
  for (const k of t.mark) if (k.k === MARK.zebra) {
    const [x0, y0, x1, y1] = k.p.map((v) => v / 100), L = Math.hypot(x1 - x0, y1 - y0) || 1, W = k.w / 200, nx = (-(y1 - y0) / L) * W, ny = ((x1 - x0) / L) * W;
    fill(lab, n, SURF_CELL, [[x0 - nx, y0 - ny, x1 - nx, y1 - ny, x1 + nx, y1 + ny, x0 + nx, y0 + ny]], PAINTED, road);
  }
  const { arcs, rings } = outlines(lab, n, SURF_CELL, 0.55), D = new Drape(b.h, 8), ox = t.u * RIDE_TILE, oy = t.w * RIDE_TILE;
  const upOf = (l: number) => l < by.length && by[l].up;
  for (const [l, rs] of rings) {
    if (l === WET) continue;
    // a crossing seen from afar: half paint, half road
    const { mat, col, up } = l === PAINTED ? { mat: MAT.concrete as Mat, col: [226, 226, 222] as RGB, up: false } : by[l], lift = up ? KERB : 0;
    D.pieces(rs, (r) => triangulate(r, (p, idx) => {
      const v = w.n;
      for (let i = 0; i < p.length; i += 2) {
        const x = p[i], y = p[i + 1], N = D.normal(x, y), X = x + ox, Y = y + oy;
        shade(w, mat, col, 0.9 + 0.13 * noise(X / 23, Y / 23) + 0.035, 1, up ? HOLDS : 0);
        w.vert(x, D.h(x, y) + lift, -y, N[0], N[1], N[2], x, y);
      }
      for (let i = 0; i < idx.length; i += 3) w.tri(v + idx[i], v + idx[i + 1], v + idx[i + 2]);
    }));
  }
  // kerb faces and quay walls: without them the city shows its underside from above
  shade(w, MAT.concrete, [222, 218, 210], 0.85, 0.8);
  for (const a of arcs) {
    if (a.l === 0xffff || a.r === 0xffff) continue;
    const L = upOf(a.l), R = upOf(a.r), wl = a.l === WET, wr = a.r === WET;
    if (L === R && !wl && !wr) continue;
    const flip = wl || (!wr && R);
    for (let i = 0; i + 3 < a.p.length; i += 2) {
      const [x0, y0, x1, y1] = flip ? [a.p[i + 2], a.p[i + 3], a.p[i], a.p[i + 1]] : [a.p[i], a.p[i + 1], a.p[i + 2], a.p[i + 3]];
      wall(w, D, x0, y0, x1, y1, (flip ? R : L) ? KERB : 0, wl || wr ? -3 : 0);
    }
  }
  return D;
}
/** vertical strip under a line, facing right of it */
function wall(w: MeshWriter, D: Drape, x0: number, y0: number, x1: number, y1: number, top: number, bottom: number) {
  const L = Math.hypot(x1 - x0, y1 - y0) || 1, nx = (y1 - y0) / L, ny = -(x1 - x0) / L, h0 = D.h(x0, y0), h1 = D.h(x1, y1);
  const b = w.vert(x0, h0 + bottom, -y0, nx, 0, -ny, 0, 0);
  w.vert(x1, h1 + bottom, -y1, nx, 0, -ny, L, 0); w.vert(x1, h1 + top, -y1, nx, 0, -ny, L, 0.2); w.vert(x0, h0 + top, -y0, nx, 0, -ny, 0, 0.2);
  w.tri(b, b + 1, b + 2).tri(b, b + 2, b + 3);
}
/** a hidden curtain round the tile, so differences between neighbours' detail never open a gap */
export function skirt(w: MeshWriter, D: Drape, col: RGB = [150, 146, 140]) {
  const T = RIDE_TILE, n = D.n, c = D.c;
  shade(w, MAT.asphalt, col, 1, 0.6);
  for (let i = 0; i < n; i++) {
    const a = i * c, e = a + c;
    for (const [x0, y0, x1, y1] of [[a, 0, e, 0], [T, a, T, e], [e, T, a, T], [0, e, 0, a]]) wall(w, D, x0, y0, x1, y1, 0, -0.6);
  }
}
