/** Polygon booleans on millimetre integers, so results are exact and neighbours share their edges. */
import C, { type Path, type PolyNode } from "clipper-lib";
import type { Ring } from "../city/geom";

export type Paths = Path[];
const S = 1000;
export const toPath = (r: Ring): Path => r.map(([x, y]) => ({ X: Math.round(x * S), Y: Math.round(y * S) }));
export const fromPath = (p: Path): Ring => p.map((q) => [q.X / S, q.Y / S]);
export const rectPath = (x0: number, y0: number, x1: number, y1: number): Path => toPath([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);

function run(op: number, a: Paths, b: Paths, fill = C.PolyFillType.pftNonZero): Paths {
  if (!a.length) return [];
  const c = new C.Clipper(), out: Paths = [];
  c.AddPaths(a, C.PolyType.ptSubject, true);
  if (b.length) c.AddPaths(b, C.PolyType.ptClip, true);
  c.Execute(op, out, fill, C.PolyFillType.pftNonZero);
  return out;
}
export const union = (a: Paths) => run(C.ClipType.ctUnion, a, []);
/** rings with holes given in any direction */
export const evenOdd = (a: Paths) => run(C.ClipType.ctUnion, a, [], C.PolyFillType.pftEvenOdd);
export const minus = (a: Paths, b: Paths) => (b.length ? run(C.ClipType.ctDifference, a, b) : a);
export const both = (a: Paths, b: Paths) => run(C.ClipType.ctIntersection, a, b);

export function grow(a: Paths, d: number, round = false): Paths {
  if (!a.length) return a;
  const o = new C.ClipperOffset(2.5, 40), out: Paths = [];
  o.AddPaths(a, round ? C.JoinType.jtRound : C.JoinType.jtMiter, C.EndType.etClosedPolygon);
  o.Execute(out, d * S);
  return out;
}
/** a line with width */
export function stroke(line: Ring, width: number, round = true): Paths {
  const o = new C.ClipperOffset(2, 60), out: Paths = [];
  o.AddPaths([toPath(line)], round ? C.JoinType.jtRound : C.JoinType.jtMiter, round ? C.EndType.etOpenRound : C.EndType.etOpenButt);
  o.Execute(out, (width / 2) * S);
  return out;
}
export const areaOf = (p: Path) => C.Clipper.Area(p) / (S * S);

/** Douglas–Peucker that never moves a corner lying on the tile's frame, so tiles still meet. */
export function simplify(p: Path, tol: number, frame?: { x0: number; y0: number; x1: number; y1: number }): Path {
  const n = p.length, t2 = (tol * S) ** 2;
  if (n < 5) return p;
  const keep = new Uint8Array(n + 1);
  if (frame) {
    const x0 = frame.x0 * S, x1 = frame.x1 * S, y0 = frame.y0 * S, y1 = frame.y1 * S;
    for (let i = 0; i < n; i++) if (Math.abs(p[i].X - x0) < 2 || Math.abs(p[i].X - x1) < 2 || Math.abs(p[i].Y - y0) < 2 || Math.abs(p[i].Y - y1) < 2) keep[i] = 1;
  }
  let far = 0, fd = -1;
  for (let i = 1; i < n; i++) { const d = (p[i].X - p[0].X) ** 2 + (p[i].Y - p[0].Y) ** 2; if (d > fd) { fd = d; far = i; } }
  keep[0] = keep[far] = keep[n] = 1;
  const at = (i: number) => p[i % n];
  const cut = (a: number, b: number) => {
    const A = at(a), B = at(b), dx = B.X - A.X, dy = B.Y - A.Y, L = dx * dx + dy * dy;
    let m = -1, k = -1;
    for (let i = a + 1; i < b; i++) {
      const q = at(i), t = L ? Math.max(0, Math.min(1, ((q.X - A.X) * dx + (q.Y - A.Y) * dy) / L)) : 0;
      const d = (q.X - A.X - t * dx) ** 2 + (q.Y - A.Y - t * dy) ** 2;
      if (d > m) { m = d; k = i; }
    }
    if (m > t2) { keep[k] = 1; cut(a, k); cut(k, b); }
  };
  let last = 0;
  for (let i = 1; i <= n; i++) if (keep[i]) { const a = last; last = i; cut(a, i); }
  const out: Path = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(p[i]);
  return out.length > 2 ? out : p;
}

/** Outer rings (counter-clockwise) each with their holes (clockwise). */
export function polygons(a: Paths): Paths[] {
  if (!a.length) return [];
  const c = new C.Clipper(), tree = new C.PolyTree(), out: Paths[] = [];
  c.AddPaths(a, C.PolyType.ptSubject, true);
  c.Execute(C.ClipType.ctUnion, tree, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
  const walk = (n: PolyNode) => {
    for (const o of n.Childs()) {
      out.push([o.Contour(), ...o.Childs().map((h) => h.Contour())]);
      for (const h of o.Childs()) walk(h);
    }
  };
  walk(tree);
  return out.map((rs) => rs.map((r, i) => (C.Clipper.Area(r) > 0 === (i === 0) ? r : r.slice().reverse())));
}
