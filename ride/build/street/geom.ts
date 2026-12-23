/** Plane geometry for the ground: exact polygon splitting, simplification and outlines of a raster. Units are metres, x east, y north. */
import earcut from "earcut";

/** flat ring [x0, y0, …], not closed; outer rings run counter-clockwise, holes clockwise, so the inside is always on the left */
export type Ring = number[];

export const area = (r: Ring): number => {
  let a = 0;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += r[j] * r[i + 1] - r[i] * r[j + 1];
  return a / 2;
};
export const inside = (r: Ring, x: number, y: number): boolean => {
  let c = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2)
    if (r[i + 1] > y !== r[j + 1] > y && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c;
  return c;
};

/**
 * Cut a region by the line a·x + b·y = c into its low (≤ c) and high side. Rings are re-linked along
 * the cut, so concave regions and holes come out as clean rings with no bridges.
 */
export function split(rings: Ring[], a: number, b: number, c: number): [lo: Ring[], hi: Ring[]] {
  const lo: Ring[] = [], hi: Ring[] = [];
  // open pieces between two crossings; s, e = position along the line
  type Piece = { p: number[]; s: number; e: number; used: boolean };
  const pl: Piece[] = [], ph: Piece[] = [];
  for (const r of rings) {
    const n = r.length;
    let first = -1, anyLo = false, anyHi = false, prev = a * r[n - 2] + b * r[n - 1] > c;
    for (let i = 0; i < n; i += 2) {
      const h = a * r[i] + b * r[i + 1] > c;
      if (h) anyHi = true; else anyLo = true;
      if (h !== prev && first < 0) first = i;
      prev = h;
    }
    if (!anyHi) { lo.push(r); continue; }
    if (!anyLo) { hi.push(r); continue; }
    let cur: Piece | null = null, firstPiece: Piece | null = null, side = false;
    for (let k = 0; k <= n; k += 2) {
      const i = (first + k) % n, j = (i + n - 2) % n, x = r[i], y = r[i + 1], h = a * x + b * y > c;
      if (k === 0 || h !== side) {
        // same arithmetic whichever way the edge runs, so neighbours get identical points
        let x0 = r[j], y0 = r[j + 1], x1 = x, y1 = y;
        if (x0 > x1 || (x0 === x1 && y0 > y1)) { x0 = x; y0 = y; x1 = r[j]; y1 = r[j + 1]; }
        const d0 = a * x0 + b * y0 - c, d1 = a * x1 + b * y1 - c, t = d0 / (d0 - d1);
        const px = b === 0 ? c / a : x0 + (x1 - x0) * t, py = a === 0 ? c / b : y0 + (y1 - y0) * t, at = -b * px + a * py;
        if (cur) { cur.p.push(px, py); cur.e = at; }
        if (k === n) break;
        cur = { p: [px, py], s: at, e: 0, used: false };
        (h ? ph : pl).push(cur);
        firstPiece ??= cur;
        side = h;
      }
      if (k < n) cur!.p.push(x, y);
    }
  }
  const link = (ps: Piece[], dir: 1 | -1, out: Ring[]) => {
    if (!ps.length) return;
    // along the cut the inside lies between an end and the next start
    const ends = [...ps].sort((u, v) => dir * (u.e - v.e)), starts = [...ps].sort((u, v) => dir * (u.s - v.s));
    const next = new Map<Piece, Piece>();
    ends.forEach((p, i) => next.set(p, starts[i]));
    for (const p of ps) {
      if (p.used) continue;
      const r: Ring = [];
      for (let q = p; !q.used; q = next.get(q)!) {
        q.used = true;
        for (let i = 0; i < q.p.length; i += 2) {
          const m = r.length;
          if (m && Math.abs(r[m - 2] - q.p[i]) < 1e-7 && Math.abs(r[m - 1] - q.p[i + 1]) < 1e-7) continue;
          r.push(q.p[i], q.p[i + 1]);
        }
      }
      const m = r.length;
      if (m > 2 && Math.abs(r[m - 2] - r[0]) < 1e-7 && Math.abs(r[m - 1] - r[1]) < 1e-7) r.length -= 2;
      if (r.length >= 6 && Math.abs(area(r)) > 1e-6) out.push(r);
    }
  };
  link(pl, 1, lo);
  link(ph, -1, hi);
  return [lo, hi];
}

/** Take the convex counter-clockwise ring `cut` out of a region. */
export function carve(rings: Ring[], cut: Ring): { inner: Ring[]; outer: Ring[][] } {
  const outer: Ring[][] = [];
  let rest = rings;
  for (let i = 0; i < cut.length && rest.length; i += 2) {
    const j = (i + 2) % cut.length, ex = cut[j] - cut[i], ey = cut[j + 1] - cut[i + 1];
    // right of the edge is outside
    const [lo, hi] = split(rest, ey, -ex, ey * cut[i] - ex * cut[i + 1]);
    if (hi.length) outer.push(hi);
    rest = lo;
  }
  return { inner: rest, outer };
}

/** Triangles of a small region: calls tri(ring index offsets) through flat vertex list. */
export function triangulate(rings: Ring[], out: (pts: number[], idx: ArrayLike<number>) => void) {
  if (rings.length === 1) {
    const r = rings[0], n = r.length;
    if (n < 6 || area(r) <= 0) return;
    if (n === 6) return out(r, TRI);
    let convex = n <= 32;
    for (let i = 0; i < n && convex; i += 2) {
      const j = (i + 2) % n, k = (i + 4) % n;
      if ((r[j] - r[i]) * (r[k + 1] - r[j + 1]) - (r[j + 1] - r[i + 1]) * (r[k] - r[j]) < -1e-9) convex = false;
    }
    return out(r, convex ? fan(n / 2) : earcut(r));
  }
  const outer = rings.filter((r) => area(r) > 0), holes = rings.filter((r) => area(r) <= 0);
  for (const o of outer) {
    const mine = outer.length === 1 ? holes : holes.filter((h) => inside(o, (h[0] + h[2]) / 2, (h[1] + h[3]) / 2));
    if (!mine.length) { triangulate([o], out); continue; }
    const pts = [...o], at: number[] = [];
    for (const h of mine) { at.push(pts.length / 2); for (const v of h) pts.push(v); }
    out(pts, earcut(pts, at));
  }
}
const TRI = [0, 1, 2], FANS: number[][] = [];
const fan = (n: number) => (FANS[n] ??= Array.from({ length: (n - 2) * 3 }, (_, i) => (i % 3 === 0 ? 0 : Math.floor(i / 3) + (i % 3))));

/** Douglas–Peucker on an open polyline; ends stay. */
export function simplify(p: number[], tol: number): number[] {
  const n = p.length / 2;
  if (n < 3) return p;
  const keep = new Uint8Array(n), st = [0, n - 1];
  keep[0] = keep[n - 1] = 1;
  while (st.length) {
    const b = st.pop()!, a = st.pop()!;
    const ax = p[a * 2], ay = p[a * 2 + 1], ex = p[b * 2] - ax, ey = p[b * 2 + 1] - ay, L = ex * ex + ey * ey;
    let best = tol * tol, at = -1;
    for (let i = a + 1; i < b; i++) {
      const qx = p[i * 2] - ax, qy = p[i * 2 + 1] - ay, t = L ? Math.max(0, Math.min(1, (qx * ex + qy * ey) / L)) : 0;
      const d = (qx - ex * t) ** 2 + (qy - ey * t) ** 2;
      if (d > best) { best = d; at = i; }
    }
    if (at > 0) { keep[at] = 1; st.push(a, at, at, b); }
  }
  const o: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) o.push(p[i * 2], p[i * 2 + 1]);
  return o;
}

export interface Arc { p: number[]; l: number; r: number }
/**
 * Outline a label raster (n × n cells of `cell` metres, row 0 south). Every border between two labels is
 * walked and simplified once, so the regions on both sides share it exactly. Outside the raster is label 0xffff.
 */
export function outlines(lab: Uint8Array | Uint16Array, n: number, cell: number, tol: number): { arcs: Arc[]; rings: Map<number, Ring[]> } {
  const OUT = 0xffff, m = n + 1;
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= n || j >= n ? OUT : lab[j * n + i]);
  // borders leaving each grid corner: bit 0 east, 1 north, 2 west, 3 south
  const E = new Uint8Array(m * m), done = new Uint8Array(m * m);
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const k = j * m + i, c = j * n + i, rim = i === 0 || j === 0 || i === n || j === n;
      if (!rim && lab[c] === lab[c - 1] && lab[c] === lab[c - n]) continue;
      const ne = at(i, j), se = at(i, j - 1), nw = at(i - 1, j);
      if (i < n && ne !== se) { E[k] |= 1; E[k + 1] |= 4; }
      if (j < n && ne !== nw) { E[k] |= 2; E[k + m] |= 8; }
    }
  const deg = (e: number) => (e & 1) + ((e >> 1) & 1) + ((e >> 2) & 1) + (e >> 3);
  const node = (k: number) => deg(E[k]) !== 2 || k === 0 || k === n || k === n * m || k === m * m - 1;
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1], arcs: Arc[] = [];
  const walk = (k0: number, d0: number) => {
    let k = k0, d = d0;
    const p = [(k % m) * cell, Math.floor(k / m) * cell], i = k % m, j = Math.floor(k / m);
    const l = d === 0 ? at(i, j) : d === 1 ? at(i - 1, j) : d === 2 ? at(i - 1, j - 1) : at(i, j - 1);
    const r = d === 0 ? at(i, j - 1) : d === 1 ? at(i, j) : d === 2 ? at(i - 1, j) : at(i - 1, j - 1);
    for (;;) {
      done[k] |= 1 << d;
      k += DX[d] + DY[d] * m;
      done[k] |= 1 << (d ^ 2);
      p.push((k % m) * cell, Math.floor(k / m) * cell);
      if (k === k0 || node(k)) break;
      const e = E[k] & ~(1 << (d ^ 2));
      d = e & 1 ? 0 : e & 2 ? 1 : e & 4 ? 2 : 3;
    }
    if (k === k0) {
      // closed: simplify in two halves from the farthest point
      let far = 0, fi = 0;
      for (let q = 2; q < p.length; q += 2) { const dd = (p[q] - p[0]) ** 2 + (p[q + 1] - p[1]) ** 2; if (dd > far) { far = dd; fi = q; } }
      const a = simplify(p.slice(0, fi + 2), tol), b = simplify(p.slice(fi), tol);
      arcs.push({ p: a.concat(b.slice(2)), l, r });
    } else arcs.push({ p: simplify(p, tol), l, r });
  };
  const live: number[] = [];
  for (let k = 0; k < E.length; k++) if (E[k]) live.push(k);
  for (let pass = 0; pass < 2; pass++)
    for (const k of live) {
      if (pass === 0 && !node(k)) continue;
      for (let d = 0; d < 4; d++) if (E[k] & (1 << d) && !(done[k] & (1 << d))) walk(k, d);
    }
  // each label's rings: its borders joined end to start, region on the left
  const by = new Map<number, Map<number, number[][]>>(), rings = new Map<number, Ring[]>();
  const add = (label: number, p: number[]) => {
    if (label === OUT) return;
    let q = by.get(label); if (!q) by.set(label, (q = new Map()));
    const key = p[0] * 65536 + p[1], l = q.get(key);
    if (l) l.push(p); else q.set(key, [p]);
  };
  const back = (p: number[]) => { const o: number[] = []; for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i], p[i + 1]); return o; };
  for (const a of arcs) { add(a.l, a.p); add(a.r, back(a.p)); }
  for (const [label, q] of by) {
    const out: Ring[] = [];
    for (const list of q.values())
      while (list.length) {
        const r: Ring = [], first = list.pop()!;
        const x0 = first[0], y0 = first[1];
        for (let p = first; ; ) {
          for (let i = 0; i < p.length - 2; i++) r.push(p[i]);
          const x = p[p.length - 2], y = p[p.length - 1];
          if (x === x0 && y === y0) break;
          const nx = q.get(x * 65536 + y)?.pop();
          if (!nx) break;
          p = nx;
        }
        if (r.length >= 6 && Math.abs(area(r)) > cell * cell) out.push(r);
      }
    rings.set(label, out);
  }
  return { arcs, rings };
}
