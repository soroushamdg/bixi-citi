/** Parish churches: a steep nave from the footprint, a front with portals and a rose, silver steeples. */
import { KIND, MAT, type RGB } from "../../core/mesh";
import { Face, type Sty } from "./face";
import { bays } from "./layout";
import type { Site } from "./houses";
import type { Wall } from "./plan";
import { gable, gableRoof, type Ring } from "./roof";
import { stoop } from "./stairs";
import { foundation, SASH, wall, type Row } from "./wall";

const TIN: Sty = { mat: MAT.metalSheet, rgb: [226, 230, 232] };
const DARK: Sty = { mat: MAT.metalPaint, rgb: [40, 40, 42] };

export interface Towers { front: Wall; list: Array<{ l: number; size: number; body: number; tip: number }>; }
/** the wall under the gable that faces the street, and the towers on it; both levels of detail use this */
export function towersOf(p: { walls: Wall[]; rx: number; rz: number; h: number; eave: number; area: number; rand: number }): Towers | null {
  let front: Wall | null = null, best = -1;
  for (const w of p.walls) {
    const across = Math.abs(w.ax * -p.rz + w.az * p.rx), v = across > 0.85 ? w.L * (w.use === "front" ? 3 : w.use === "party" ? 0.1 : 1) : 0;
    if (v > best) { best = v; front = w; }
  }
  if (!front || best <= 0 || front.L < 5) return null;
  const L = front.L, twin = L > 15 && p.area > 420, size = twin ? Math.min(6.2, L * 0.27) : Math.min(5, L * 0.42), body = Math.max(p.h * 0.98, p.eave + 5), tip = body + size * (p.rand < 0.6 ? 3.1 : 1.5);
  return { front, list: twin ? [{ l: size / 2 - 0.4, size, body, tip }, { l: L - size / 2 + 0.4, size, body, tip }] : [{ l: L / 2, size, body, tip }] };
}

export function church(s: Site, rings: Ring[], face: (w: Wall) => Face): void {
  const { p, k, b } = s, { look } = p, T = towersOf(p), stone = look.front, H = p.eave;
  const g = gable(rings[0], p.rx, p.rz, p.base + H, 1.15, p.h - H);
  gableRoof(b.mesh("bld"), rings, g, p.rand < 0.5 ? { mat: MAT.slate, rgb: [235, 235, 240] } : TIN, stone, p.rand);
  for (const w of p.walls) {
    const f = face(w), L = w.L, isFront = w === T?.front, along = Math.abs(w.ax * p.rx + w.az * p.rz) > 0.8;
    foundation(k, f, look.base, w.g0, w.g1, p.plinth);
    const rows: Row[] = [{ y0: p.plinth, y1: H, o: [], a0: 0.8 }];
    const tallH = Math.min(H - p.plinth - 1.2, 7.5);
    if (w.use !== "party" && !isFront && L > 3 && tallH > 1.6) {
      const list = bays(0.6, L - 0.6, 4.4, 1.5, 0.5);
      for (const q of list) rows[0].o.push({ t: "win", l0: q.l0, l1: q.l1, y0: H - 0.8 - tallH, y1: H - 0.8, arch: (q.l1 - q.l0) * 0.5, head: 2, recess: 0.35, sash: SASH.steel, trim: [58, 54, 50], sill: true, home: p.home, room: 2 });
      if (along && list.length > 1) { // buttresses with sloping heads
        f.set(stone);
        const step = L / list.length;
        for (let i = 0; i <= list.length; i++) {
          const l = Math.min(L - 0.35, Math.max(0.35, i * step)), t = H * 0.86, y0 = Math.min(w.g0, w.g1) - 0.3;
          f.set(stone).box(l - 0.35, l + 0.35, y0, t * 0.62, 0, 0.95, "flr", 1, 0.6).box(l - 0.35, l + 0.35, t * 0.62, t, 0, 0.55, "flr");
          f.set(look.stone).quad([l - 0.38, t * 0.6, 1], [l + 0.38, t * 0.6, 1], [l + 0.38, t * 0.68, 0.5], [l - 0.38, t * 0.68, 0.5]).quad([l - 0.38, t - 0.05, 0.6], [l + 0.38, t - 0.05, 0.6], [l + 0.38, t + 0.35, 0], [l - 0.38, t + 0.35, 0]);
        }
      }
    }
    wall(k, f, stone, 0, L, rows);
    f.set(look.stone).box(0, L, H - 0.3, H, 0, 0.22, "ftb");
    if (isFront && T) frontOf(s, f, w, T, g.ridge - p.base);
  }
}

function frontOf(s: Site, f: Face, w: Wall, T: Towers, ridge: number): void {
  const { p } = s, c = w.L / 2, gr = (w.g0 + w.g1) / 2, twin = T.list.length > 1, room = Math.min(w.setback, 6) - 0.1;
  for (const t of T.list) tower(s, f, t, gr, twin);
  if (twin) {
    const free = w.L - T.list[0].size * 2 + 0.8, D = 0.35;
    // the centre, a step forward of the nave wall
    portal(s, f, c, Math.min(2.4, free * 0.32), Math.min(5.2, p.eave * 0.5), gr, room);
    const r = Math.min(2.6, free * 0.26), y = Math.max(p.eave * 0.5 + r + 2.2, Math.min(p.eave * 0.92, ridge - r - 2));
    rose(s, f, c, y, r, D);
  }
}
function portal(s: Site, f: Face, c: number, w: number, h: number, g: number, room: number): void {
  const { p } = s, y0 = p.plinth, half = w / 2;
  // stepped arches around the doors
  for (let i = 2; i >= 0; i--) {
    const e = 0.24 * i, d = 0.18 + 0.14 * i;
    f.set(i % 2 ? p.look.stone : p.look.front);
    f.box(c - half - e - 0.24, c - half - e, y0, y0 + h - half, 0, d, "flr").box(c + half + e, c + half + e + 0.24, y0, y0 + h - half, 0, d, "flr");
    const N = 10, R = half + e, R2 = R + 0.24, yc = y0 + h - half;
    for (let j = 0; j < N; j++) {
      const a = Math.PI - (j / N) * Math.PI, z = Math.PI - ((j + 1) / N) * Math.PI, P = (t: number, r: number, dd: number) => [c + Math.cos(t) * r, yc + Math.sin(t) * r * 1.12, dd];
      f.quad(P(a, R, d), P(z, R, d), P(z, R2, d), P(a, R2, d)).quad(P(a, R2, d), P(z, R2, d), P(z, R2, 0), P(a, R2, 0)).quad(P(a, R, 0), P(z, R, 0), P(z, R, d), P(a, R, d), 0.6);
    }
  }
  const col = p.look.door, top = y0 + Math.min(3.1, h - half), hinge: RGB = [col[0] * 0.65, col[1] * 0.65, col[2] * 0.65];
  f.m.style(MAT.woodPaint, col); f.rect(c - half, c + half, y0, top, 0.04, 0.55, 0.7);
  f.m.style(MAT.woodPaint, hinge); for (const q of [-1, 1]) for (const [a, z] of [[0.2, 1.3], [1.5, 2.8]]) f.rect(c + (q < 0 ? -half + 0.12 : 0.1), c + (q < 0 ? -0.1 : half - 0.12), y0 + a, Math.min(top - 0.1, y0 + z), 0.045, 0.6);
  f.set(DARK).rect(c - 0.02, c + 0.02, y0, top, 0.05);
  f.set(p.look.stone); { const N = 8, yc = top, P: number[][] = [[c - half, yc, 0.03]]; for (let j = 0; j <= N; j++) { const a = Math.PI - (j / N) * Math.PI; P.push([c + Math.cos(a) * half, Math.max(yc, y0 + h - half + Math.sin(a) * half * 1.12), 0.03]); } for (let j = 1; j < P.length - 1; j++) f.tri3([c, yc, 0.03], P[j + 1], P[j], 0.6); }
  stoop(s.k, f, c - half - 1, c + half + 1, y0, g, Math.max(0.3, room), { land: 1.2, sty: { mat: MAT.limestone, rgb: [214, 210, 202] } });
}
function rose(s: Site, f: Face, c: number, y: number, r: number, d: number): void {
  const N = 16, P = (t: number, q: number, dd: number) => [c + Math.cos(t) * q, y + Math.sin(t) * q, dd], { look } = s.p, da = (Math.PI * 2) / N;
  f.m.style(MAT.plain, [120, 96, 150], { kind: KIND.window, rand: 0.4 }).shade(0.8);
  const o = f.m.n; f.m.vert(f.X(c, 0.02), f.base + y, f.Z(c, 0.02), f.nx, 0, f.nz, 0.5, 0.8);
  for (let i = 0; i <= N; i++) { const q = P(i * da, r, 0.02); f.m.vert(f.X(q[0], 0.02), f.base + q[1], f.Z(q[0], 0.02), f.nx, 0, f.nz, 0.5 + Math.cos(i * da) * 0.45, 0.8 + Math.sin(i * da) * 0.75); }
  for (let i = 0; i < N; i++) f.m.tri(o, o + 1 + i, o + 2 + i);
  f.set(look.stone);
  for (let i = 0; i < N; i++) {
    const a = i * da, z = a + da;
    f.quad(P(a, r, d), P(z, r, d), P(z, r + 0.4, d * 0.6), P(a, r + 0.4, d * 0.6)).quad(P(a, r, 0.02), P(z, r, 0.02), P(z, r, d), P(a, r, d), 0.6).quad(P(a, r + 0.4, d * 0.6), P(z, r + 0.4, d * 0.6), P(z, r + 0.4, 0), P(a, r + 0.4, 0));
    f.quad(P(a, r * 0.24, 0.08), P(z, r * 0.24, 0.08), P(z, r * 0.36, 0.08), P(a, r * 0.36, 0.08));
    if (i % 2 === 0) { const e = 0.045 / r; f.quad(P(a - e * 2.4, r * 0.34, 0.07), P(a + e * 2.4, r * 0.34, 0.07), P(a + e, r, 0.07), P(a - e, r, 0.07)); }
  }
}

function tower(s: Site, f: Face, t: Towers["list"][number], g: number, twin: boolean): void {
  const { p, k } = s, { look } = p, S = t.size, h = S / 2, out = twin ? 0.5 : 0.9, stages = [p.plinth, p.eave * 0.52, p.eave, t.body];
  // four faces; the back ones rise out of the roof
  const F = [f.sub(t.l - h, out, 0, S), f.sub(t.l + h, out, -Math.PI / 2, S), f.sub(t.l + h, out - S, Math.PI, S), f.sub(t.l - h, out - S, Math.PI / 2, S)];
  F.forEach((q, i) => {
    foundation(k, q, look.base, g, g, p.plinth);
    const rows: Row[] = [], m = h;
    for (let j = 0; j < 3; j++) {
      const y0 = stages[j], y1 = stages[j + 1], H = y1 - y0, w = Math.min(1.5, S * 0.3), o: Row["o"] = [];
      if (j === 0 && i === 0 && !twin) o.length = 0;
      else if (H > 3) { if (j === 2) for (const c of [m - S * 0.2, m + S * 0.2]) o.push({ t: "none", l0: c - S * 0.12, l1: c + S * 0.12, y0: y0 + H * 0.25, y1: y1 - H * 0.16, arch: S * 0.12 }); else if (j === 1 || i === 0) o.push({ t: "win", l0: m - w / 2, l1: m + w / 2, y0: y0 + H * 0.3, y1: y1 - H * 0.2, arch: w / 2, head: 2, sill: true, recess: 0.3, sash: SASH.steel, trim: [58, 54, 50], home: p.home, room: 2 }); }
      rows.push({ y0, y1, o, a0: j ? 0.95 : 0.8 });
    }
    wall(k, q, look.front, 0, S, rows);
    // belfry louvres
    const L2 = rows[2].o;
    for (const o of L2) { q.set(DARK).rect(o.l0, o.l1, o.y0, o.y1, -0.35, 0.5); q.set(look.stone).side(o.l0, -0.35, 0, o.y0, o.y1 - (o.arch ?? 0), 1, 0.7).side(o.l1, -0.35, 0, o.y0, o.y1 - (o.arch ?? 0), -1, 0.7); q.m.style(MAT.woodPaint, [118, 112, 102]); for (let y = o.y0 + 0.1; y < o.y1 - 0.4; y += 0.42) q.quad([o.l0, y, -0.08], [o.l1, y, -0.08], [o.l1, y + 0.3, -0.33], [o.l0, y + 0.3, -0.33], 0.7); }
    q.set(look.stone);
    for (const y of [stages[1], stages[2]]) q.box(-0.12, S + 0.12, y - 0.15, y + 0.12, 0, 0.14, "ftb");
    q.extrude(-0.3, S + 0.3, [[0, t.body - 0.5], [0.12, t.body - 0.45], [0.3, t.body - 0.2], [0.34, t.body], [0, t.body + 0.06]], "");
    q.set(look.front).box(-0.18, 0.5, g - 0.3, stages[2] + (t.body - stages[2]) * 0.4, 0, 0.2, "flrt", 1, 0.7).box(S - 0.5, S + 0.18, g - 0.3, stages[2] + (t.body - stages[2]) * 0.4, 0, 0.2, "flrt", 1, 0.7);
  });
  if (!twin) portal(s, f.sub(0, out, 0, f.L), t.l, Math.min(2.2, S * 0.5), Math.min(4.6, stages[1] - 0.4), g, Math.min(s.p.walls.find((q) => q.use === "front")?.setback ?? 2, 6) - out - 0.1);
  const A = f.sub(t.l, out - h, 0, 1);
  spire(A, t.body, h, t.tip, TIN);
  for (const q of [-1, 1]) for (const r of [-1, 1]) { const a = q * (h + 0.05), d = r * (h + 0.05); A.set(look.stone).box(a - 0.35, a + 0.35, t.body, t.body + 1, d - 0.35, d + 0.35, "fklr"); A.set(TIN); pyramid(A, a, d, 0.42, t.body + 1, t.body + 2.6); }
  s.seg(f.X(t.l - h, out), f.Z(t.l - h, out), f.X(t.l + h, out), f.Z(t.l + h, out), f.base + t.body);
}
function pyramid(f: Face, l: number, d: number, r: number, y0: number, y1: number): void {
  const P = [[l - r, y0, d + r], [l + r, y0, d + r], [l + r, y0, d - r], [l - r, y0, d - r]];
  for (let i = 0; i < 4; i++) f.tri3(P[i], P[(i + 1) % 4], [l, y1, d]);
}
/** square foot turning into an eight-sided needle, with a cross */
export function spire(f: Face, y: number, h: number, tip: number, sty: Sty, sides = 8): void {
  const o = h + 0.3, foot = y + (tip - y) * 0.13, r = h * 0.8, ring = Array.from({ length: sides }, (_, i) => { const a = Math.PI / sides - Math.PI / 2 - (i * Math.PI * 2) / sides + Math.PI; return [Math.cos(a) * r, foot, Math.sin(a) * r]; });
  f.set(sty);
  for (let i = 0; i < sides; i++) f.tri3(ring[i], ring[(i + 1) % sides], [0, tip, 0]);
  const c = [[-o, y, o], [o, y, o], [o, y, -o], [-o, y, -o]];
  if (sides === 8) {
    // broaches: each corner of the square meets one side, each side of the square meets another
    const key = (q: number[]) => Math.atan2(q[0], q[2]);
    const R = [...ring].sort((a, b) => key(a) - key(b));
    for (let i = 0; i < 8; i++) {
      const a = R[i], b = R[(i + 1) % 8], m = [(a[0] + b[0]) / 2, 0, (a[2] + b[2]) / 2], diag = Math.abs(Math.abs(m[0]) - Math.abs(m[2])) < r * 0.3;
      if (diag) { const q = c.reduce((u, v) => (Math.hypot(u[0] - m[0], u[2] - m[2]) < Math.hypot(v[0] - m[0], v[2] - m[2]) ? u : v)); f.tri3(a, q, b); f.tri3(q, a, b); }
      else { const q = [...c].sort((u, v) => Math.hypot(u[0] - m[0], u[2] - m[2]) - Math.hypot(v[0] - m[0], v[2] - m[2])).slice(0, 2).sort((u, v) => Math.hypot(u[0] - a[0], u[2] - a[2]) - Math.hypot(v[0] - a[0], v[2] - a[2])); f.quad(q[0], q[1], b, a); }
    }
  } else for (let i = 0; i < 4; i++) f.quad(c[i], c[(i + 1) % 4], ring[(i + 1) % 4], ring[i]);
  f.m.style(MAT.metalPaint, [196, 172, 96]).shade(1);
  f.box(-0.05, 0.05, tip - 0.2, tip + 1.5, -0.05, 0.05, "fklrt").box(-0.4, 0.4, tip + 0.85, tip + 0.95, -0.05, 0.05, "fklrtb");
}

