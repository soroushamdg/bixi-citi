/** Plexes, greystones and brick rows: fronts, bay windows, crowns and the wooden backs on the alley. */
import { STYLE } from "@/lib/ride/format";
import type { BuildCtx } from "../../core/build";
import { MAT, type RGB } from "../../core/mesh";
import { IRON, type Face, type Sty } from "./face";
import { bays, mirrorUnit, plexUnit, splitUnits, type PlexUnit } from "./layout";
import { clearDepth, pick, type Occupancy, type Plan, type Wall } from "./plan";
import { shopfront } from "./shops";
import { SLATE } from "./roof";
import { balconies, brackets, deck, flight, railing, spiral, stoop } from "./stairs";
import { blank, cornice, foundation, opening, SASH, wall, type Kit, type Open, type Row, type Sash } from "./wall";

export interface Site { b: BuildCtx; occ: Occupancy; self: number; k: Kit; p: Plan; seg: (x0: number, z0: number, x1: number, z1: number, y: number) => void }

/** floor levels above the base, ground floor first, then the underside of the crown */
export function levels(p: Plan): number[] {
  const top = p.eave - p.parapet, y = [p.plinth];
  if (p.shops && p.n > 1) {
    const g = Math.min(4.4, Math.max(3.5, p.fh * 1.16)), rest = (top - p.plinth - g) / (p.n - 1);
    for (let i = 0; i < p.n; i++) y.push(p.plinth + g + rest * i);
  } else for (let i = 1; i <= p.n; i++) y.push(p.plinth + p.fh * i);
  y[p.n] = top;
  return y;
}
const at = (w: Wall, l: number) => w.g0 + ((w.g1 - w.g0) * l) / w.L;

/** window opening of a floor between y and y1 */
export const tall = (y: number, y1: number, sill = 0.62, max = 2.05): [number, number] => { const H = y1 - y, s = Math.min(sill, H * 0.25), t = Math.min(H - 0.45, s + max); return [y + s, y + Math.max(s + 0.8, t)]; };

interface Taste { sash: Sash; arch: number; head: 0 | 1 | 2 | 3; prefer: number; wide: boolean; wood: boolean; crown: "bracket" | "simple" | "brick" }
const taste = (s: Site): Taste => {
  const r = s.p.rnd, stone = s.p.g.s === STYLE.greystone, late = s.p.g.y > 1918;
  return {
    sash: r() < 0.6 ? SASH.hung : r() < 0.6 ? SASH.casement : SASH.single, arch: stone ? (r() < 0.4 ? 0.18 : 0) : !late && r() < 0.35 ? 0.13 : 0, head: stone ? (r() < 0.5 ? 3 : 1) : r() < 0.75 ? 1 : 2,
    prefer: r(), wide: late ? r() < 0.75 : r() < 0.35, wood: r() < (late ? 0.18 : 0.4), crown: r() < 0.5 ? "bracket" : late && r() < 0.75 ? "brick" : r() < 0.5 ? "bracket" : "simple",
  };
};

export function houseFront(s: Site, f: Face, w: Wall, main: boolean): void {
  const { p, k, b } = s, { rnd, look } = p, t = taste(s), y = levels(p), n = p.n, stone = p.g.s === STYLE.greystone, row = p.g.s === STYLE.brickRow;
  // a wooden porch and its stairs get the same paint
  if (t.wood) look.iron = look.trim = porch(look.trim, p.rand);
  const L = w.L, reach = Math.min(w.setback, 9), room = L > 3 ? Math.min(reach, clearDepth(b, s.occ, s.self, w, 0.3, L - 0.3, Math.min(6.5, reach)) + 0.1) : 0;
  const rows: Row[] = Array.from({ length: n }, (_, i) => ({ y0: y[i], y1: i === n - 1 ? (p.roof === "flat" ? p.h : p.eave) : y[i + 1], o: [], a0: i ? 0.95 : 0.8, a1: i === n - 1 ? 0.6 : 0.92 }));
  const basement: Array<[number, number]> = [], late: Array<() => void> = [];
  const win = (i: number, l0: number, l1: number, extra: Partial<Open> = {}): Open => {
    const [y0, y1] = tall(y[i], y[i + 1]);
    return { t: "win", l0, l1, y0, y1, sash: l1 - l0 > 1.5 ? (t.sash === SASH.single ? SASH.triple : SASH.wide) : t.sash, arch: l1 - l0 < 1.5 ? t.arch : 0, head: t.head, sill: true, home: (p.home + i * 5) & 63, room: Math.floor(rnd() * 4), ...extra };
  };
  const door = (i: number, l0: number, l1: number, Y: number, c: RGB, civic = 0, glass = rnd() < 0.72): Open => {
    const H = Math.min(y[i + 1] - Y - 0.3, 2.62);
    return { t: "door", l0, l1, y0: Y, y1: Y + H, transom: H > 2.35 ? H - 2.08 : 0, door: c, head: i === 0 ? t.head : 1, home: (p.home + i * 5) & 63, room: glass ? 1 : 3, civic };
  };
  const shopsHere = w.shops.map((q) => ({ q, a: Math.max(0.08, q.at), z: Math.min(L - 0.08, q.at + q.w) })).filter((v) => v.z - v.a > 1.8);
  const g = (l: number) => at(w, l);

  /* the flank of a corner house, or a scrap of wall: windows only */
  const flank = !main || L < 3;
  if (flank || shopsHere.length) {
    const free: Array<[number, number]> = [];
    let l = 0;
    for (const v of shopsHere) { if (v.a - l > 1.15) free.push([l, v.a]); l = Math.max(l, v.z); }
    if (L - l > 1.15) free.push([l, L]);
    for (const v of shopsHere) {
      rows[0].o.push({ t: "none", l0: v.a, l1: v.z, y0: y[0] - 0.001, y1: y[1] - 0.12 });
      late.push(() => shopfront(b, k, f, v.q, v.a, v.z, y[1] - 0.12, g, w.setback));
    }
    for (let i = 0; i < n; i++) {
      if (i === 0 && shopsHere.length) {
        for (const [a, z] of free) {
          const c = a + Math.min((z - a) / 2, 0.85), Y = Math.max(g(c) + 0.06, y[0]);
          rows[0].o.push(door(0, c - 0.45, c + 0.45, Y, look.door, w.civic, true));
          if (Y - g(c) > 0.12) late.push(() => { stoop(k, f, c - 0.6, c + 0.6, Y, g(c), Math.max(0.35, w.setback)); });
          if (z - a > 3) for (const q of bays(a + 1.5, z - 0.2, 2.2, 1.1)) rows[0].o.push(win(0, q.l0, q.l1));
        }
      } else for (const q of bays(0.35, L - 0.35, main ? 2.05 : 2.7, 1.05, 0.6)) rows[i].o.push(win(i, q.l0, q.l1));
    }
    if (shopsHere.length && n > 1 && !flank && w.setback > 0.5 && rnd() < 0.25) { /* little iron balcony over the shop */
      const c = L * 0.5; late.push(() => { deck(k, f, c - 1.2, c + 1.2, 0.8, y[1] + 0.05); railing(k, f, c - 1.2, c + 1.2, 0.8, y[1] + 0.05); brackets(k, f, c - 1.2, c + 1.2, 0.8, y[1] - 0.15); });
    }
    if (flank && !shopsHere.length && p.plinth > 0.6) for (const q of bays(0.5, L - 0.5, 2.7, 0.8)) basement.push([q.l0, q.l1]);
  } else {
    const us = splitUnits(L, stone ? 6.9 : row ? 7.2 : 7.6), twist = rnd() < 0.5 ? 1 : 0;
    let l = 0;
    us.forEach((uw, ui) => {
      const L0 = l, gc = g(L0 + uw / 2), flip = (ui + twist) % 2 === 1, civic = w.civic ? w.civic + ui * 4 : 0;
      l += uw;
      const c0 = ui ? pick(DOORS, rnd()) : look.door;
      if (stone) { stoneUnit(s, f, w, t, rows, y, L0, uw, flip, room, civic, c0, late, win, door); return; }
      let u: PlexUnit = plexUnit({ w: uw, room: row ? Math.min(room, 0.7) : room, prefer: t.prefer, wide: t.wide, floorY: y.slice(0, n).map((v) => v - gc) });
      if (flip) u = mirrorUnit(u);
      const top = u.balconies.reduce((m, q) => Math.max(m, q.floor), 0);
      u.floors.forEach((slots, i) => {
        let c = 0;
        const doors = slots.filter((q) => q.t === "door");
        for (const q of slots) rows[i].o.push(q.t === "door" ? door(i, L0 + q.l0, L0 + q.l1, i ? y[i] + 0.02 : y[0], c++ && rnd() < 0.5 ? look.trim : c0, i < 2 ? civic + (i ? 2 : 0) + (c - 1) * 2 : 0) : win(i, L0 + q.l0, L0 + q.l1));
        if (i === 0) {
          if (p.plinth > 0.62) for (const q of slots) if (q.t === "win") basement.push([L0 + (q.l0 + q.l1) / 2 - 0.42, L0 + (q.l0 + q.l1) / 2 + 0.42]);
          if (doors.length) {
            const a = L0 + doors[0].l0 - 0.18, z = L0 + doors[doors.length - 1].l1 + 0.18, gd = g((a + z) / 2);
            late.push(() => {
              const D = stoop(k, f, a, z, y[0], gd, Math.max(0.3, room - 0.1), { land: 0.6, rail: y[0] - gd > 0.45 });
              if (D > 0.5) for (const q of [a, z]) s.seg(f.X(q, 0), f.Z(q, 0), f.X(q, D), f.Z(q, D), f.base + y[0]);
              if (b.season === "autumn" && rnd() < 0.3) pumpkin(f, a + 0.25, gd + (D > 0.9 ? 0.18 : y[0] - gd) + 0.02, D > 0.9 ? D - 0.16 : 0.3, rnd);
            });
          }
        }
      });
      const roofY = t.wood && top > 0 && top === n - 1 ? Math.min(y[top] + 2.75, y[n] - 0.35) : null;
      late.push(() => {
        balconies(k, f, L0, u.balconies, y, u.flight, gc, t.wood, roofY);
        if (u.flight) flight(k, f, L0, u.flight, y[1], s.seg);
      });
    });
  }

  if (!shopsHere.length) foundation(k, f, look.base, w.g0, w.g1, y[0], basement);
  else { // only between and beside the shopfronts
    let l = 0;
    for (const v of [...shopsHere, { a: L, z: L }]) { if (v.a - l > 0.01) f.set(look.base).strip(l, v.a, Math.min(y[0], g(l)) - 0.35, Math.min(y[0], g(v.a)) - 0.35, y[0], y[0], 0, 0.55, 0.75); l = Math.max(l, v.z); }
  }
  wall(k, f, look.front, 0, L, rows);
  late.forEach((q) => q());
  crown(s, f, w, t, stone, y);
}
/** porches are painted soberly; only a few owners match them to brightly coloured windows */
const porch = (c: RGB, r: number): RGB => (Math.max(...c) - Math.min(...c) < 26 || r > 0.86 ? c : pick<RGB>([[232, 230, 222], [222, 216, 200], [198, 198, 192], [62, 78, 68], [104, 84, 66]], r / 0.86));
const DOORS: RGB[] = [[150, 34, 32], [30, 78, 60], [28, 60, 110], [214, 158, 40], [36, 118, 122], [96, 44, 88], [206, 92, 36], [40, 42, 46], [122, 70, 38], [236, 232, 222], [70, 108, 148]];

function pumpkin(f: Face, l: number, y: number, d: number, rnd: () => number): void {
  const r = 0.13 + rnd() * 0.06, n = 7;
  f.m.style(MAT.plain, [232, 112, 24]);
  const ring = (h: number, q: number) => Array.from({ length: n }, (_, i) => { const a = (-i / n) * Math.PI * 2; return [l + Math.cos(a) * r * q, y + h * r * 1.5, d + Math.sin(a) * r * q]; });
  const A = ring(0, 0.6), B = ring(0.5, 1.05), C = ring(1, 0.45);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; f.quad(A[i], A[j], B[j], B[i], 0.75); f.quad(B[i], B[j], C[j], C[i]); f.tri3(C[i], C[j], [l, y + r * 1.42, d]); }
  f.m.style(MAT.plain, [86, 92, 44]); f.box(l - 0.015, l + 0.015, y + r * 1.4, y + r * 1.85, d - 0.015, d + 0.015, "fklrt");
}

/** one greystone: raised entrance at one side, a bay window at the other */
function stoneUnit(
  s: Site, f: Face, w: Wall, t: Taste, rows: Row[], y: number[], L0: number, uw: number, flip: boolean, room: number, civic: number, c0: RGB, late: Array<() => void>,
  win: (i: number, l0: number, l1: number, e?: Partial<Open>) => Open, door: (i: number, l0: number, l1: number, Y: number, c: RGB, civic?: number, glass?: boolean) => Open,
): void {
  const { p, k, b } = s, { rnd } = p, n = p.n, X = (a: number) => L0 + (flip ? uw - a : a), span = (a: number, z: number): [number, number] => (flip ? [X(z), X(a)] : [X(a), X(z)]);
  const doors = n > 1 && uw > 6.3 ? 2 : 1, dz = 0.45 + doors * 1.0 + 0.1, proj = Math.min(0.85, room - 0.5), hasBay = proj > 0.5 && uw > 5 && rnd() < 0.72;
  for (let i = 0; i < doors; i++) { const [a, z] = span(0.45 + i * 1.02, 0.45 + i * 1.02 + 0.92); rows[0].o.push(door(0, a, z, y[0], i ? DOORS[Math.floor(rnd() * DOORS.length)] : c0, civic ? civic + i * 2 : 0)); }
  const mid = dz / 2 + 0.2;
  for (let i = 1; i < n; i++) {
    const balcony = room > 1.2 && i === 1 && rnd() < 0.55;
    if (balcony) {
      const [a, z] = span(mid - 0.45, mid + 0.45), [q0, q1] = span(0.15, dz + 0.1), D = Math.min(1.1, room - 0.2);
      rows[i].o.push(door(i, a, z, y[i] + 0.02, k.look.trim));
      late.push(() => { deck(k, f, q0, q1, D, y[i]); railing(k, f, q0, q1, D, y[i], t.wood ? { kind: IRON.turned, rgb: k.look.trim, h: 0.95 } : {}); brackets(k, f, q0, q1, D, y[i] - 0.2); });
    } else for (const q of doors > 1 ? [mid - 0.55, mid + 0.55] : [mid]) { const [a, z] = span(q - 0.42, q + 0.42); rows[i].o.push(win(i, a, z)); }
  }
  const [b0, b1] = span(dz + 0.45, uw - 0.35);
  if (hasBay) {
    const floors = n > 2 && rnd() < 0.3 ? n - 1 : n, top = floors === n ? Math.min(y[n] + 0.1, p.eave - 0.3) : y[floors] + 0.25, turret = floors === n && p.roof === "flat" && rnd() < 0.22;
    for (let i = 0; i < floors; i++) rows[i].o.push({ t: "none", l0: b0 + 0.05, l1: b1 - 0.05, y0: y[i], y1: i === floors - 1 ? Math.min(top - 0.02, rows[i].y1) : y[i + 1] });
    for (let i = floors; i < n; i++) for (const q of bays(b0, b1, 1.75, 1.05)) rows[i].o.push(win(i, q.l0, q.l1));
    const g = at(w, (b0 + b1) / 2);
    late.push(() => bayWindow(s, f, b0, b1, proj, y.slice(0, floors + 1), top + (turret ? 1.1 : 0), g, t, turret));
    s.seg(f.X(b0, 0), f.Z(b0, 0), f.X(b0 + proj, proj), f.Z(b0 + proj, proj), f.base + top);
    s.seg(f.X(b0 + proj, proj), f.Z(b0 + proj, proj), f.X(b1 - proj, proj), f.Z(b1 - proj, proj), f.base + top);
    s.seg(f.X(b1 - proj, proj), f.Z(b1 - proj, proj), f.X(b1, 0), f.Z(b1, 0), f.base + top);
  } else for (let i = 0; i < n; i++) for (const q of bays(b0, b1, 1.85, 1.1)) rows[i].o.push(win(i, q.l0, q.l1));
  const [a, z] = span(0.27, dz), gd = at(w, (a + z) / 2);
  late.push(() => {
    const D = stoop(k, f, a, z, y[0], gd, Math.max(0.3, room - 0.1), { rail: true, land: 0.8, sty: { mat: MAT.limestone, rgb: [214, 210, 202] } });
    if (D > 0.5) for (const q of [a, z]) s.seg(f.X(q, 0), f.Z(q, 0), f.X(q, D), f.Z(q, D), f.base + y[0]);
    if (b.season === "autumn" && rnd() < 0.3) pumpkin(f, a + 0.25, y[0] + 0.01, 0.3, rnd);
  });
}

/** three-sided bay from the ground to `top`, floors at y; `turret` ends it in a slate cone above the cornice */
function bayWindow(s: Site, f: Face, l0: number, l1: number, proj: number, y: number[], top: number, g: number, t: Taste, turret: boolean): void {
  const { k, p } = s, { look, rnd } = p, slant = proj * Math.SQRT2, n = y.length - 1, W = l1 - l0 - proj * 2;
  const faces: Array<[Face, number]> = [[f.sub(l0, 0, Math.PI / 4, slant), slant], [f.sub(l0 + proj, proj, 0, W), W], [f.sub(l1 - proj, proj, -Math.PI / 4, slant), slant]];
  for (const [q, L] of faces) {
    foundation(k, q, look.base, g, g, y[0]);
    const rows: Row[] = [];
    for (let i = 0; i < n; i++) {
      const [a, z] = tall(y[i], y[i + 1]), m = L > 2 ? 0.28 : L * 0.2;
      rows.push({ y0: y[i], y1: i === n - 1 ? top : y[i + 1], a0: 0.9, a1: i === n - 1 ? 0.65 : 0.95, o: L < 0.65 ? [] : [{ t: "win", l0: m, l1: L - m, y0: a, y1: z, sash: L > 2 ? SASH.wide : SASH.hung, head: t.head === 3 ? 1 : t.head, sill: true, home: (p.home + i * 5) & 63, room: Math.floor(rnd() * 4) }] });
    }
    wall(k, q, look.front, 0, L, rows);
    for (let i = 1; i < n; i++) q.set(look.stone).box(-0.02, L + 0.02, y[i] - 0.1, y[i] + 0.06, 0, 0.05, "ftb");
    cornice(k, q, "bracket", -0.04, L + 0.04, top, { caps: "", h: 0.55, out: 0.26 });
  }
  const o = 0.24, ring: Array<[number, number]> = [[l0 - o, turret ? -0.6 : 0], [l0 + proj - o * 0.4, proj + o], [l1 - proj + o * 0.4, proj + o], [l1 + o, turret ? -0.6 : 0]];
  const c = (l0 + l1) / 2;
  f.m.style(turret ? MAT.slate : MAT.metalSheet, turret ? look.slate ?? SLATE : [150, 158, 156], { rand: f.rand });
  if (!turret) { // a low tin roof back to the wall
    const H = top + 0.45, a = [l0 + proj * 0.8, H, 0], z = [l1 - proj * 0.8, H, 0], P = ring.map(([l, d]) => [l, top, d]);
    f.tri3(P[0], P[1], a).quad(P[1], P[2], z, a).tri3(P[2], P[3], z);
  } else {
    ring.push([l1 - proj, -proj - 0.9], [l0 + proj, -proj - 0.9]);
    const H = top + Math.min(3.4, (l1 - l0) * 0.95), P = ring.map(([l, d]) => [l, top, d]);
    for (let i = 0; i < P.length; i++) f.tri3(P[i], P[(i + 1) % P.length], [c, H, -0.1]);
    f.m.style(MAT.metalPaint, [120, 150, 136]); f.box(c - 0.03, c + 0.03, H - 0.1, H + 0.6, -0.13, -0.07, "fklrt");
    // its walls stand free above the roof behind the cornice
    f.set(look.back);
    f.quad([l1, top - 2, 0], [l1 - proj, top - 2, -proj - 0.6], [l1 - proj, top, -proj - 0.6], [l1, top, 0], 0.8).quad([l1 - proj, top - 2, -proj - 0.6], [l0 + proj, top - 2, -proj - 0.6], [l0 + proj, top, -proj - 0.6], [l1 - proj, top, -proj - 0.6], 0.8).quad([l0 + proj, top - 2, -proj - 0.6], [l0, top - 2, 0], [l0, top, 0], [l0 + proj, top, -proj - 0.6], 0.8);
  }
}

/** what tops the front: bracketed cornice, brick parapet with its raised middle, a stone course */
function crown(s: Site, f: Face, w: Wall, t: Taste, stone: boolean, y: number[]): void {
  const { p, k } = s, { look } = p, L = w.L, n = p.n;
  const flat = p.roof === "flat", top = flat ? p.h : p.eave;
  if (stone && L > 3) for (let i = 1; i < n; i++) f.set(look.stone).box(0, L, y[i] - 0.09, y[i] + 0.05, 0, 0.045, "ftb");
  if (!flat) { cornice(k, f, "bracket", 0, L, top, { h: 0.55, out: 0.34 }); return; }
  if (t.crown === "brick") {
    cornice(k, f, "brick", 0, L, top - 0.04);
    f.set(look.stone).box(-0.02, L + 0.02, top - 0.02, top + 0.1, -0.28, 0.06, "ftkblr");
    const units = splitUnits(L, 7.6), uw = units[0], kind = p.rand;
    if (L > 4) units.forEach((_, i) => {
      const c = uw * (i + 0.5), h = Math.min(1.35, uw * 0.24), up = 0.55 + kind * 0.35;
      // the raised middle: stepped or bowed, with a date stone
      f.set(look.front);
      if (kind < 0.5) { f.box(c - h, c + h, top + 0.1, top + 0.1 + up, -0.24, 0, "fklr"); f.set(look.stone).box(c - h - 0.05, c + h + 0.05, top + 0.1 + up, top + 0.2 + up, -0.28, 0.06, "ftkblr"); }
      else {
        const N = 8;
        for (let j = 0; j < N; j++) {
          const a = c - h + (2 * h * j) / N, z = c - h + (2 * h * (j + 1)) / N, q = (v: number) => top + 0.1 + up * Math.sin((Math.PI * (v - c + h)) / (2 * h));
          f.set(look.front).strip(a, z, top + 0.05, top + 0.05, q(a), q(z)); f.quad([z, top + 0.05, -0.24], [a, top + 0.05, -0.24], [a, q(a), -0.24], [z, q(z), -0.24]);
          f.set(look.stone).quad([a, q(a) + 0.09, 0.05], [z, q(z) + 0.09, 0.05], [z, q(z) + 0.09, -0.28], [a, q(a) + 0.09, -0.28]).strip(a, z, q(a) - 0.02, q(z) - 0.02, q(a) + 0.09, q(z) + 0.09, 0.05);
        }
      }
      f.set(look.stone).box(c - 0.42, c + 0.42, top - 0.22, top + 0.18, 0, 0.035, "ftblr");
    });
  } else cornice(k, f, t.crown, 0, L, top, { h: t.crown === "bracket" ? Math.min(1, 0.7 + p.parapet * 0.25) : 0.45 });
}

/* ---------- backs ---------- */

export function houseBack(s: Site, f: Face, w: Wall): void {
  const { p, k, b } = s, { rnd, look } = p, y = levels(p), n = p.n, L = w.L;
  k.detail = 1;
  const full = p.roof === "gable" ? p.eave : p.h, clear = L > 3 ? clearDepth(b, s.occ, s.self, w, 0.3, L - 0.3, 3.4) : 0;
  const rows: Row[] = Array.from({ length: n }, (_, i) => ({ y0: y[i], y1: i === n - 1 ? full : y[i + 1], o: [], a0: i ? 0.95 : 0.75, a1: 0.95 }));
  // under a mansard the back wall has one more floor
  if (p.roof === "mansard") { rows[n - 1].y1 = p.eave; rows.push({ y0: p.eave, y1: p.h, o: L > 2 ? bays(0.4, L - 0.4, 2.6, 0.95, 0.6).map((q) => ({ t: "win", l0: q.l0, l1: q.l1, y0: p.eave + 0.5, y1: Math.min(p.h - 0.35, p.eave + 2) })) : [] }); }
  const after: Array<() => void> = [], wood = rnd() < 0.72, rail = wood ? IRON.boards : IRON.bars, metal = pick<RGB>([[30, 31, 33], [96, 98, 100], [150, 152, 152], [30, 31, 33]], rnd());
  const paintC = pick<RGB>([[222, 218, 208], [148, 118, 88], [118, 122, 118], [206, 200, 188], [128, 62, 52], [70, 96, 82], [186, 182, 172], [92, 104, 120]], rnd()), D = Math.min(1.6, clear);
  let l = 0;
  if (L < 2.6) { if (L > 1.4) rows.forEach((r, i) => { if (i < n) { const [a, z] = tall(y[i], y[i + 1], 0.9, 1.5); r.o.push({ t: "win", l0: L / 2 - 0.4, l1: L / 2 + 0.4, y0: a, y1: z, sill: true }); } }); }
  else for (const uw of splitUnits(L, 7.2)) {
    const L0 = l, flip = rnd() < 0.5, X = (a: number, z: number): [number, number] => (flip ? [L0 + uw - z, L0 + uw - a] : [L0 + a, L0 + z]);
    l += uw;
    const gallery = D > 0.95 && uw > 3.4, hasShed = gallery && rnd() < 0.42 && uw > 5, span = X(0.2, hasShed ? uw * 0.55 : uw - (clear > 2.2 ? 1.75 : 0.2)), g = at(w, L0 + uw / 2);
    for (let i = 0; i < n; i++) {
      const [d0, d1] = X(0.7, 1.58), H = Math.min(2.4, y[i + 1] - y[i] - 0.3), [a, z] = tall(y[i], y[i + 1], 0.9, 1.5);
      // no gallery, no doors into thin air
      if (i && !gallery) { rows[i].o.push({ t: "win", l0: d0, l1: d1, y0: a, y1: z, sill: true, arch: p.g.y < 1925 ? 0.12 : 0, home: (p.home + i * 5) & 63, room: 2 }); }
      else if (y[i] > g - 0.3) rows[i].o.push({ t: "door", l0: d0, l1: d1, y0: y[i], y1: y[i] + H, transom: H > 2.3 ? 0.3 : 0, door: pick(DOORS, rnd()), home: (p.home + i * 5) & 63, room: 2 });
      for (const q of bays(1.9, (hasShed ? uw * 0.55 : uw) - 0.2, 2, 0.95)) { const [q0, q1] = X(q.l0, q.l1); if (a > at(w, q0) + 0.1) rows[i].o.push({ t: "win", l0: q0, l1: q1, y0: a, y1: z, sill: true, arch: p.g.y < 1925 ? 0.12 : 0, home: (p.home + i * 5) & 63, room: (i + 1) & 3 }); }
    }
    if (!gallery) continue;
    after.push(() => {
      const [a, z] = span, first = y[0] - g > 0.4 ? 0 : 1;
      for (let i = first; i < n; i++) {
        deck(k, f, a, z, D, y[i] - 0.02, { fascia: paintC, t: 0.22 });
        const open = clear > 2.2 && !hasShed, side = flip ? "l" : "r";
        railing(k, f, a, z, D, y[i] - 0.02, { kind: rail, rgb: wood ? paintC : metal, h: 1.02, skip: hasShed ? side : open ? side : "" });
      }
      f.m.style(MAT.woodPaint, paintC);
      const top = Math.min(y[n - 1] + 2.7, p.h - 0.4);
      const posts = z - a > 3.6 ? [a + 0.08, (a + z) / 2, z - 0.08] : [a + 0.08, z - 0.08];
      for (const q of posts) f.box(q - 0.06, q + 0.06, g - 0.25, top, D - 0.16, D - 0.04, "fklr", 0.95, 0.7);
      // sheet-metal roof over the top gallery
      f.m.style(MAT.metalSheet, [176, 178, 176]);
      f.quad([a - 0.1, top, D + 0.15], [z + 0.1, top, D + 0.15], [z + 0.1, top + 0.35, 0], [a - 0.1, top + 0.35, 0]);
      f.m.style(MAT.woodPaint, paintC); f.rect(a - 0.1, z + 0.1, top - 0.16, top, D + 0.15); f.quad([a - 0.1, top - 0.02, 0], [z + 0.1, top - 0.02, 0], [z + 0.1, top - 0.02, D + 0.15], [a - 0.1, top - 0.02, D + 0.15], 0.45);
      if (hasShed) { // the "tambour": a clad shed as high as the house, holding stairs and firewood
        const [q0, q1] = X(uw * 0.55, uw - 0.15), clad: Sty = pick([{ mat: MAT.metalSheet, rgb: [196, 196, 190] as RGB }, { mat: MAT.woodPaint, rgb: paintC }, { mat: MAT.wood, rgb: [190, 180, 170] as RGB }, { mat: MAT.panel, rgb: [206, 204, 196] as RGB }], rnd()), S = Math.min(2.1, clear), T = y[n - 1] + 2.75;
        f.set(clad).box(q0, q1, g - 0.35, T, 0, S, "flr", 1, 0.6);
        f.m.style(MAT.roofTar, [255, 255, 255]); f.quad([q0 - 0.06, T, S + 0.1], [q1 + 0.06, T, S + 0.1], [q1 + 0.06, T + 0.3, 0], [q0 - 0.06, T + 0.3, 0]);
        f.m.style(MAT.woodPaint, look.trim); f.rect(q0 - 0.06, q1 + 0.06, T - 0.14, T, S + 0.1); f.box(q0 - 0.06, q1 + 0.06, T - 0.14, T, 0, S + 0.1, "blr");
        const F = f.sub(0, S, 0, L), c = (q0 + q1) / 2;
        for (let i = 0; i < n; i++) if (i || rnd() < 0.5) opening(k, F, clad, { t: "win", l0: c - 0.35, l1: c + 0.35, y0: y[i] + 1.1, y1: y[i] + 2, recess: -0.02, sash: SASH.slider, home: (p.home + i * 5) & 63, room: 3 });
        s.seg(f.X(q0, 0), f.Z(q0, 0), f.X(q0, S), f.Z(q0, S), f.base + T); s.seg(f.X(q0, S), f.Z(q0, S), f.X(q1, S), f.Z(q1, S), f.base + T); s.seg(f.X(q1, S), f.Z(q1, S), f.X(q1, 0), f.Z(q1, 0), f.base + T);
      } else if (clear > 2.2 && n > 1) {
        const c = flip ? a - 0.72 : z + 0.72;
        spiral(k, f, c, Math.min(D - 0.1, 1), g, y[n - 1], metal);
        b.cir(f.X(c, 0.9), f.Z(c, 0.9), 0.75, f.base + y[n - 1]);
      }
      // washing line hooks and the meter's conduit
      f.m.style(MAT.metalPaint, [120, 122, 124]); f.box(z - 0.35, z - 0.3, g, p.h - 0.6, 0, 0.05, "flr"); f.box(z - 0.47, z - 0.2, g + 1.3, g + 1.75, 0, 0.14, "fblrt");
    });
  }
  /* nobody planned these walls: tin over the upper floors, whitewash, stucco on the ground floor, units and pipes where they were needed */
  const own = b.rng((p.g.i ^ 0x5bd1e995) | 0), dress = own(), skin: Sty = pick<Sty>([
    { mat: MAT.metalSheet, rgb: [206, 206, 200] }, { mat: MAT.panel, rgb: [204, 198, 184] }, { mat: MAT.woodPaint, rgb: [150, 160, 158] }, { mat: MAT.brickPainted, rgb: [214, 208, 196] },
    { mat: MAT.stucco, rgb: [196, 186, 168] }, { mat: MAT.brickPainted, rgb: [142, 88, 78] }, { mat: MAT.metalSheet, rgb: [128, 136, 138] },
  ], own());
  rows.forEach((q, i) => { if (dress < 0.24 ? i > 0 : dress < 0.38 ? i === n - 1 && n > 1 : dress < 0.52 ? true : dress < 0.62 && i === 0) q.sty = skin; });
  after.push(() => {
    const g = f.fine, low = Math.max(w.g0, w.g1);
    if (L > 3) { const x = own() < 0.5 ? 0.16 : L - 0.26; g.m.style(MAT.metalPaint, own() < 0.5 ? [88, 90, 90] : [186, 184, 176]); g.box(x, x + 0.1, low, p.h - 0.35, 0.01, 0.11, "flr", 1, 0.7); }
    for (const [i, q] of rows.entries()) for (const o of q.o) {
      const at = own();
      if (o.t !== "win") { if (at < 0.5) { g.m.style(MAT.metalPaint, [44, 45, 46]).shade(0.9); g.box(o.l1 + 0.14, o.l1 + 0.26, o.y1 - 0.45, o.y1 - 0.24, 0, 0.12, "fblrt"); } }
      else if (at < 0.13 && o.y0 > low + 1.2) { // window unit
        const c = (o.l0 + o.l1) / 2; g.m.style(MAT.metalPaint, [206, 204, 196]); g.box(c - 0.27, c + 0.27, o.y0 + 0.02, o.y0 + 0.38, -0.1, 0.26, "fblrt"); g.m.style(MAT.metalPaint, [96, 97, 96]); g.rect(c - 0.23, c + 0.23, o.y0 + 0.07, o.y0 + 0.33, 0.263);
      } else if (at < 0.24 && i) { g.m.style(MAT.metalPaint, [150, 150, 146]); g.box(o.l1 + 0.2, o.l1 + 0.34, o.y0 - 0.35, o.y0 - 0.21, 0, 0.09, "fblrt"); } // dryer vent
    }
  });
  foundation(k, f, look.base, w.g0, w.g1, y[0]);
  wall(k, f, look.back, 0, L, rows);
  after.forEach((q) => q());
  k.detail = 2;
}

/** a side wall over a gap or a neighbour's yard: few openings */
export function houseSide(s: Site, f: Face, w: Wall): void {
  const { p, k, b } = s, y = levels(p), n = p.n, L = w.L, open = L > 2.2 && clearDepth(b, s.occ, s.self, w, 0.2, L - 0.2, 1.4) > 0.9;
  const top = p.roof === "flat" || p.roof === "false" ? (p.roof === "false" ? p.eave : p.h) : p.eave;
  if (!open) { blank(k, f, p.look.back, w.g0, w.g1, top); return; }
  k.detail = 1;
  const rows: Row[] = Array.from({ length: n }, (_, i) => {
    const [a, z] = tall(y[i], y[i + 1], 0.9, 1.45);
    return { y0: y[i], y1: i === n - 1 ? top : y[i + 1], a0: i ? 1 : 0.75, o: bays(0.8, L - 0.8, 4.2, 0.9, 0.5).filter((q) => a > at(w, (q.l0 + q.l1) / 2) + 0.15).map((q) => ({ t: "win" as const, l0: q.l0, l1: q.l1, y0: a, y1: z, sill: true, home: (p.home + i * 5) & 63, room: i & 3 })) };
  });
  foundation(k, f, p.look.base, w.g0, w.g1, y[0]);
  wall(k, f, p.look.back, 0, L, rows);
  k.detail = 2;
}
