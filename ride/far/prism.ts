/** From prisms to triangles, in the world material's own format, so far walls carry the same windows as near ones. */
import { STYLE } from "@/lib/ride/format";
import { KIND, MAT, MeshWriter, type Mat, type MeshData, type RGB } from "../core/mesh";
import { BAY } from "../build/bld/blocks";
import { triangulate } from "../build/street/geom";
import { LONE, ROOF, type Prism } from "./format";

/** `tile`: per vertex, the mask index (−1 − index for a building of its own) and the ground level in decimetres */
export interface CityMesh { mesh: MeshData; tile: Int16Array }

const ROOFS: Record<number, [Mat, RGB]> = { [ROOF.tar]: [MAT.roofTar, [255, 255, 255]], [ROOF.white]: [MAT.roofTar, [255, 255, 255]], [ROOF.metal]: [MAT.metalSheet, [206, 210, 212]], [ROOF.slate]: [MAT.slate, [226, 218, 208]], [ROOF.church]: [MAT.metalSheet, [226, 230, 232]] };

export function buildChunk(list: Prism[], fine: boolean): CityMesh {
  const m = new MeshWriter(true), tile: number[] = [];
  for (const p of list) { const n0 = m.n; prism(m, p, fine); const g = Math.round(p.base * 10); const id = p.roof & LONE ? -1 - p.tile : p.tile; for (let i = n0; i < m.n; i++) tile.push(id, g); }
  return { mesh: m.finish(), tile: new Int16Array(tile) };
}

function prism(m: MeshWriter, p: Prism, fine: boolean) {
  const { r, base, h, n } = p, k = r.length, rand = (p.rand + 0.5) / 255, st = p.extra & 15, glass = p.mat === 255, lo = base - p.foot, top = base + h;
  const H = 2.6 + 0.2 * (p.extra >> 4), B = BAY[st] ?? 3, mat = (glass ? MAT.panel : p.mat) as Mat;
  const code = glass ? [0, 1, 2, 3][p.rand & 3] | (((p.rand >> 2) % 4) << 2) | ((p.rand >> 4) % 3 === 0 ? 16 : 0) : p.extra;
  let best = 0, bi = 0;
  for (let i = 0; i < k; i += 2) {
    const x0 = r[i], y0 = r[i + 1], x1 = r[(i + 2) % k], y1 = r[(i + 3) % k], L = Math.hypot(x1 - x0, y1 - y0);
    if (L < 0.05) continue;
    if (L > best) { best = L; bi = i; }
    // outlines run counter-clockwise on the map: outside is right of the edge
    const nx = (y1 - y0) / L, nz = (x1 - x0) / L, plain = L < 1.6 || st === STYLE.church && !fine;
    m.style(mat, p.rgb, { kind: plain ? KIND.solid : glass ? KIND.curtain : KIND.facade, rand, extra: plain ? 0 : code });
    const u = plain ? L : glass ? Math.max(1, Math.round(L / 1.5)) : B * Math.max(1, Math.round(L / B)), vt = glass ? n : plain ? h : n * H, v0 = glass ? 0 : (-p.foot * vt) / h;
    m.shade(0.72);
    const a = m.vert(x0, lo, -y0, nx, 0, nz, 0, v0); m.vert(x1, lo, -y1, nx, 0, nz, u, v0);
    m.shade(1); m.vert(x1, top, -y1, nx, 0, nz, u, vt); m.vert(x0, top, -y0, nx, 0, nz, 0, vt);
    m.tri(a, a + 1, a + 2).tri(a, a + 2, a + 3);
  }
  const [rm, rc] = ROOFS[p.roof & 7] ?? ROOFS[0], ax = (r[(bi + 2) % k] - r[bi]) / (best || 1), ay = (r[(bi + 3) % k] - r[bi + 1]) / (best || 1);
  if ((p.roof & 7) === ROOF.church) { nave(m, p, ax, ay, rm, rc, mat, rand); return; }
  const ox = r[bi] * ax + r[bi + 1] * ay, oy = r[bi + 1] * ax - r[bi] * ay;
  triangulate([r], (pts, idx) => {
    // metres along and across the longest front, so that lots and their roofs line up with the street
    m.style(rm, rc, { rand, ao: 1 });
    const v = m.n;
    for (let i = 0; i < pts.length; i += 2) m.vert(pts[i], top, -pts[i + 1], 0, 1, 0, pts[i] * ax + pts[i + 1] * ay - ox, pts[i + 1] * ax - pts[i] * ay - oy);
    for (let i = 0; i < idx.length; i += 3) m.tri(v + idx[i], v + idx[i + 1], v + idx[i + 2]);
  });
  if (fine && h > 12 && best > 14) { // plant room, as the streets' own distant houses have
    let cx = 0, cy = 0; for (let i = 0; i < k; i += 2) { cx += (r[i] * 2) / k; cy += (r[i + 1] * 2) / k; }
    const s = Math.min(9, best * 0.3) / 2;
    m.style(mat, p.rgb, { rand }).box([cx, 0, -cy], ax, -ay, -s, s, top, top + 3, -s, s, "b");
  }
}
/** steep roof along the long side, a steeple over one end */
function nave(m: MeshWriter, p: Prism, ax: number, ay: number, rm: Mat, rc: RGB, mat: Mat, rand: number) {
  const { r } = p; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
  for (let i = 0; i < r.length; i += 2) { const a = r[i] * ax + r[i + 1] * ay, b = -r[i] * ay + r[i + 1] * ax; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
  const y0 = p.base + p.h, W = (b1 - b0) * 0.78, c = (b0 + b1) / 2, y1 = y0 + W * 0.55, at = (a: number, b: number, y: number): [number, number, number] => [a * ax - b * ay, y, -(a * ay + b * ax)];
  m.style(rm, rc, { rand });
  m.quad(at(a0, c - W / 2, y0), at(a1, c - W / 2, y0), at(a1, c, y1), at(a0, c, y1)).quad(at(a1, c + W / 2, y0), at(a0, c + W / 2, y0), at(a0, c, y1), at(a1, c, y1));
  m.style(mat, p.rgb, { rand });
  const s = Math.min(3.2, W * 0.16), tb = y1 + 3;
  m.quad(at(a1, c - W / 2, y0), at(a1, c + W / 2, y0), at(a1, c, y1), at(a1, c, y1)).quad(at(a0, c + W / 2, y0), at(a0, c - W / 2, y0), at(a0, c, y1), at(a0, c, y1));
  const o = at(a1 - s, c, 0);
  m.box([o[0], 0, o[2]], ax, -ay, -s, s, p.base, tb, -s, s, "bt");
  m.style(MAT.metalSheet, [226, 230, 232], { rand });
  const q = [[-s, -s], [s, -s], [s, s], [-s, s]].map(([a, b]) => at(a1 - s + a, c + b, tb)), tip = at(a1 - s, c, tb + s * 6);
  for (let i = 0; i < 4; i++) m.quad(q[i], q[(i + 1) % 4], tip, tip);
}
