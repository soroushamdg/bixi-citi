/**
 * Turns a Spec into triangles. Every kind gets the same list of vertices and the same index, only in other places, so
 * one instanced draw shows all kinds: the shapes live in a texture and the vertex shader picks a row (see fleet.ts).
 *
 * The body is one skin lofted along the car: each ring runs from the sill up over the belt line, the glass and the roof
 * to the middle, mirrored. Wheel arches are cut by lifting the ring's foot. Everything small is a bevelled block.
 */
import { BELT_R, CODE, plan, roofAt, soft, TOP_R, wheelsOf, type Block, type Spec } from "./spec";

export interface ShapeMesh { /** x, y, z (forward −z, middle of the car at 0) and packed normal; then code, colour, roughness + metal, wheel centre */ data: Float32Array; index: Uint16Array; verts: number }

type V3 = [number, number, number];
const pack = (x: number, y: number, z: number) => {
  const d = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let a = x / d, b = z / d;
  if (y < 0) [a, b] = [(1 - Math.abs(b)) * (a < 0 ? -1 : 1), (1 - Math.abs(a)) * (b < 0 ? -1 : 1)];
  return Math.round((a * 0.5 + 0.5) * 1023) * 1024 + Math.round((b * 0.5 + 0.5) * 1023);
};

const NEAR = { front: 8, rear: 7, stations: 47, low: [0, 0.13, 0.3, 0.48, 0.66, 0.84, 1], up: [[0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.62, 2], [0, 2]], round: 18, wheels: 6, blocks: 18 } as const;
const FAR = { front: 4, rear: 4, stations: 15, low: [0, 0.5, 1], up: [[1, 0], [1, 1], [0, 2]], round: 7, wheels: 4, blocks: 4 } as const;
const FOOT = 0.07;

export function shape(p: Spec, near: boolean): ShapeMesh {
  const Q = near ? NEAR : FAR, out: number[] = [], idx: number[] = [], zOf = (s: number) => s - p.L / 2;
  const vert = (x: number, y: number, z: number, n: V3, code: number, color = 0, rough = 0.5, metal = 0, wheel = 0) => { out.push(x, y, z, pack(...n), code, color, Math.min(0.99, rough) + Math.round(metal * 10), wheel); return out.length / 8 - 1; };

  /* ---------- the skin ---------- */
  const L = p.end ?? p.L, axles = p.single ? [] : wheelsOf(p).filter((a) => a < L + 0.2), Ra = p.R + FOOT, foot = (s: number) => { let y = p.clear; for (const a of axles) { const d = Math.abs(s - a); if (d < Ra) y = Math.max(y, p.R + Math.sqrt(Ra * Ra - d * d)); } return y; };
  const curve = (n: number, k: number, c: number) => Array.from({ length: n }, (_, i) => { const f = (Math.PI / 2) * (i / n) ** 0.82; return c * (1 - Math.cos(f) ** (2 / k)); });
  const head = curve(Q.front, p.nf, p.cf), rear = curve(Q.rear, p.nr, p.cr).map((d) => L - d).reverse();
  // in between: corners of the silhouette, points round the arches, then the widest gaps
  const mid = new Map<number, number>();
  const want = (s: number, w: number) => { if (s > head[head.length - 1] + 0.02 && s < rear[0] - 0.02) mid.set(Math.round(s * 1000) / 1000, w); };
  for (const [s] of p.top) { want(s, 3); if (near) { want(s - TOP_R, 2); want(s + TOP_R, 2); } }
  for (const a of axles) for (const k of near ? [-1, -0.97, -0.82, -0.55, -0.2, 0.2, 0.55, 0.82, 0.97, 1] : [-1, -0.55, 0.55, 1]) want(a + k * Ra * 1.0001, 4);
  const need = Q.stations - Q.front - Q.rear;
  const ms = [...mid.keys()].sort((a, b) => a - b);
  while (ms.length > need) { let b = -1, bw = Infinity; for (let i = 0; i < ms.length; i++) { const g = (ms[i + 1] ?? rear[0]) - (ms[i - 1] ?? head[head.length - 1]), w = g * mid.get(ms[i])!; if (w < bw) { bw = w; b = i; } } ms.splice(b, 1); }
  while (ms.length < need) { const e = [head[head.length - 1], ...ms, rear[0]]; let b = 1; for (let i = 1; i < e.length; i++) if (e[i] - e[i - 1] > e[b] - e[b - 1]) b = i; ms.splice(b - 1, 0, (e[b] + e[b - 1]) / 2); }
  const S = [...head, ...ms, ...rear], NS = S.length, NR = Q.low.length + Q.up.length;
  const point = (s: number, j: number): V3 => {
    const w = plan(p, s), yb = foot(s), belt = Math.max(soft(p.belt, s, BELT_R), yb + 0.03), top = Math.max(soft(p.top, s, TOP_R), belt + 0.015), g = top - belt;
    let x: number, y: number;
    if (j < Q.low.length) {
      const v = Q.low[j]; y = yb + (belt - yb) * v;
      x = w * soft(p.side, (y - p.clear) / Math.max(0.1, belt - p.clear), 0.08);
      for (const a of axles) x += w * p.flare * Math.exp(-(((Math.hypot(s - a, y - p.R) - Ra) / 0.09) ** 2));
    } else {
      const [t, part] = Q.up[j - Q.low.length], xb = w * soft(p.side, 1) - 0.012, xr = w * roofAt(p, g), rc = Math.min(0.13, g * 0.55), crown = Math.min(0.045, g * 0.35);
      if (part === 0) { y = belt + (g - rc) * t; x = xb + (xr - xb) * ((g - rc) / g) * t - (g > 0.3 ? 0 : 0) + Math.sin(t * Math.PI) * 0.012 * Math.min(1, g * 2); }
      else if (part < 2) { const a = part * (Math.PI / 2) * 0.86, x1 = xb + (xr - xb) * ((g - rc) / g); y = belt + g - rc + Math.sin(a) * (rc - crown * 0.8); x = x1 - (x1 - (xr - rc * 0.7)) * (1 - Math.cos(a)); }
      else { x = (xr - rc * 0.7) * t; y = belt + g - crown * 0.8 + crown * 0.8 * (1 - t * t); }
    }
    // the front and back lean with height
    let zs = s;
    if (s < p.cf) zs += soft(p.nose, y, 0.05) * (1 - s / p.cf) ** 1.2;
    if (s > L - p.cr) zs -= soft(p.tail, y, 0.05) * (1 - (L - s) / p.cr) ** 1.2;
    return [x, y, zOf(zs)];
  };
  const P: V3[][] = S.map((s) => Array.from({ length: NR }, (_, j) => point(s, j)));
  const flip = (q: V3): V3 => [-q[0], q[1], q[2]];
  const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a: V3): V3 => { const d = Math.hypot(...a) || 1; return [a[0] / d, a[1] / d, a[2] / d]; };
  for (const side of [1, -1]) {
    const base = out.length / 8;
    for (let i = 0; i < NS; i++) for (let j = 0; j < NR; j++) {
      const a = i ? P[i - 1][j] : flip(P[1][j]), b = i < NS - 1 ? P[i + 1][j] : flip(P[NS - 2][j]), c = j ? P[i][j - 1] : P[i][0], d = j < NR - 1 ? P[i][j + 1] : flip(P[i][NR - 2]);
      let n = cross(sub(d, c), sub(b, a));
      if (Math.hypot(...n) < 1e-7) n = i < 2 ? [0, j > NR - 3 ? 1 : 0, -1] : i > NS - 3 ? [0, j > NR - 3 ? 1 : 0, 1] : [0, 1, 0];
      n = unit(n);
      if (i === 0 || i === NS - 1) n[0] = 0;
      const q = P[i][j];
      vert(q[0] * side, q[1], q[2], [n[0] * side, n[1], n[2]], CODE.skin);
    }
    for (let i = 0; i < NS - 1; i++) for (let j = 0; j < NR - 1; j++) {
      const a = base + i * NR + j, b = a + 1, c = a + NR, d = c + 1;
      if (side > 0) idx.push(a, b, d, a, d, c); else idx.push(a, d, b, a, c, d);
    }
    // the dark underneath: from the lip in, up into the arch and across
    const u = out.length / 8, inner = 0.27, rows = near ? 4 : 2;
    for (let i = 0; i < NS; i++) {
      const [x, y, z] = P[i][0], xi = Math.max(0, Math.min(x, p.W / 2 - inner)), yc = p.clear + 0.02;
      if (near) { vert(x * side, y, z, [0, -1, 0], CODE.under); vert(xi * side, y, z, [side * 0.5, -0.8, 0], CODE.under); vert(xi * side, yc, z, [side, 0, 0], CODE.under); vert(0, yc, z, [0, -1, 0], CODE.under); }
      else { vert(x * side, y, z, [0, -1, 0], CODE.under); vert(0, yc, z, [0, -1, 0], CODE.under); }
    }
    for (let i = 0; i < NS - 1; i++) for (let j = 0; j < rows - 1; j++) {
      const a = u + i * rows + j, b = a + 1, c = a + rows, d = c + 1;
      if (side > 0) idx.push(a, d, b, a, c, d); else idx.push(a, b, d, a, d, c);
    }
  }

  /* ---------- wheels ---------- */
  const m = Q.round, wheel = (side: number, s: number, hw: number, on: boolean) => {
    const R = on ? p.R : 0, z = zOf(s), x0 = side * (p.single ?? p.W / 2 - 0.035), k = on ? 1 : 0, ro = 0.66;
    // tyre: outer shoulder, tread, inner shoulder; rim: lip, dish, hub
    const prof: Array<[r: number, x: number, nx: number, nr: number, code: number]> = near
      ? [[ro, 0.012, 1, 0, CODE.tyre], [0.86, 0, 0.95, 0.3, CODE.tyre], [0.985, 0.03, 0.45, 0.9, CODE.tyre], [1, 0.07, 0, 1, CODE.tyre], [0.985, hw * 2 - 0.03, -0.45, 0.9, CODE.tyre], [ro, hw * 2, -1, 0, CODE.tyre], [ro, 0.012, 0.9, -0.4, CODE.rim], [ro * 0.9, 0.035, 0.8, -0.6, CODE.rim], [ro * 0.3, 0.022, 1, 0.05, CODE.rim], [0.02, 0.016, 1, 0, CODE.rim]]
      : [[1, 0, 0.6, 0.8, CODE.tyre], [1, hw * 2, -0.3, 1, CODE.tyre], [1, 0.0, 1, 0, CODE.tyre], [0.02, 0.0, 1, 0, CODE.tyre]];
    const base = out.length / 8, np = prof.length;
    for (let i = 0; i < m; i++) { const a = ((i + (near ? 0 : 0.5)) / m) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a); for (const [r, x, nx, nr, code] of prof) vert((x0 - side * x) * k, p.R * k + c * r * R, z * k + sn * r * R, [nx * side, c * nr, sn * nr], code, 0, 0.9, 0, z); }
    for (let i = 0; i < m; i++) for (let j = 0; j < np - 1; j++) {
      if (near ? j === 5 : j === 1) continue;
      const a = base + i * np + j, b = a + 1, c = base + ((i + 1) % m) * np + j, d = c + 1;
      // the tyre's profile runs outwards and across, the rim's towards the hub: they wind the other way round
      if (side > 0 !== (near ? j < 5 : j < 1)) idx.push(a, d, b, a, c, d); else idx.push(a, b, d, a, d, c);
    }
  };
  const ws = wheelsOf(p);
  for (let k = 0; k < Q.wheels / 2; k++) for (const side of [1, -1]) wheel(side, ws[Math.min(k, ws.length - 1)], k && p.dual ? p.tyre * 2 : p.tyre, k < ws.length);

  /* ---------- blocks ---------- */
  const list: Array<Block & { m: number }> = [];
  for (const b of p.blocks) { if (!near && !b.far) continue; list.push({ ...b, m: 1 }); if (b.pair) list.push({ ...b, m: -1 }); }
  if (list.length > Q.blocks) { if (near) throw new Error(`${p.name}: ${list.length} blocks`); list.sort((a, b) => b.half[0] * b.half[1] * b.half[2] - a.half[0] * a.half[1] * a.half[2]); list.length = Q.blocks; }
  for (let k = 0; k < Q.blocks; k++) {
    const b = list[k], h = b?.half ?? [0, 0, 0], e = near ? Math.min(b?.bevel ?? 0, ...h) : 0, c = Math.cos(b?.tilt ?? 0), sn = Math.sin(b?.tilt ?? 0), base = out.length / 8;
    const code = b?.code ?? CODE.plain;
    for (let q = 0; q < 8; q++) for (let ax = 0; ax < 3; ax++) {
      const g: V3 = [q & 1 ? 1 : -1, q & 2 ? 1 : -1, q & 4 ? 1 : -1], n: V3 = [0, 0, 0], v: V3 = [0, 0, 0];
      n[ax] = g[ax];
      for (let i = 0; i < 3; i++) v[i] = g[i] * (h[i] - (i === ax ? 0 : e));
      if (!b) { vert(0, 0.5, 0, [0, 1, 0], 1); continue; }
      vert(b.at[0] * b.m + v[0], b.at[1] + v[1] * c - v[2] * sn, zOf(b.at[2]) + v[1] * sn + v[2] * c, [n[0], n[1] * c - n[2] * sn, n[1] * sn + n[2] * c], code, b.color ?? 0, b.rough ?? 0.5, b.metal ?? 0);
    }
    const V = (q: number, ax: number) => base + q * 3 + ax, tri = (a: number, b1: number, c1: number, o: V3) => {
      // corners know which way is out: order the triangle by it
      const at = (i: number): V3 => { const q = Math.floor((i - base) / 3), ax = (i - base) % 3; return [0, 1, 2].map((d) => (q & (1 << d) ? 1 : -1) * (d === ax ? 1 : 0.8)) as V3; };
      const n = cross(sub(at(b1), at(a)), sub(at(c1), at(a)));
      if (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] >= 0) idx.push(a, b1, c1); else idx.push(a, c1, b1);
    };
    for (let ax = 0; ax < 3; ax++) for (const g of [0, 1]) {
      const u = 1 << ((ax + 1) % 3), w = 1 << ((ax + 2) % 3), o = g << ax, n: V3 = [0, 0, 0]; n[ax] = g ? 1 : -1;
      tri(V(o, ax), V(o | u, ax), V(o | u | w, ax), n); tri(V(o, ax), V(o | u | w, ax), V(o | w, ax), n);
    }
    if (near) {
      for (let ax = 0; ax < 3; ax++) for (const g of [0, 1]) for (const f of [0, 1]) { // edge along ax between faces u and w
        const iu = (ax + 1) % 3, iw = (ax + 2) % 3, o = (g << iu) | (f << iw), q = o | (1 << ax), n: V3 = [0, 0, 0]; n[iu] = g ? 1 : -1; n[iw] = f ? 1 : -1;
        tri(V(o, iu), V(q, iu), V(q, iw), n); tri(V(o, iu), V(q, iw), V(o, iw), n);
      }
      for (let q = 0; q < 8; q++) tri(V(q, 0), V(q, 1), V(q, 2), [q & 1 ? 1 : -1, q & 2 ? 1 : -1, q & 4 ? 1 : -1]);
    }
  }
  return { data: new Float32Array(out), index: new Uint16Array(idx), verts: out.length / 8 };
}
