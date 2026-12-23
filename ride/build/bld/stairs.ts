/** Balconies, outside stairs, galleries and stoops: the part of Montréal that hangs off the front. */
import { MAT, type RGB } from "../../core/mesh";
import { IRON, type Face, type Iron, type Sty } from "./face";
import { flightAt, STAIR_W, type Balcony, type Flight } from "./layout";
import type { Kit } from "./wall";

const DECK: RGB = [168, 160, 150];

/** railing around an open box l0…l1 × 0…d at height y; gaps are [l0, l1] on the front or side doors "l" / "r" */
export function railing(k: Kit, f: Face, l0: number, l1: number, d: number, y: number, o: { kind?: Iron; h?: number; rgb?: RGB; skip?: string; gap?: [number, number] } = {}): void {
  const kind = o.kind ?? (k.look.rail as Iron), h = o.h ?? 1, c = o.rgb ?? k.look.iron, skip = o.skip ?? "", i = k.iron, e = 0.04;
  if (!skip.includes("l")) i.panel(f, l0 + e, 0, y, l0 + e, d - e, y, h, kind, c);
  if (!skip.includes("r")) i.panel(f, l1 - e, d - e, y, l1 - e, 0, y, h, kind, c);
  if (!skip.includes("f")) {
    if (o.gap) { i.panel(f, l0 + e, d - e, y, o.gap[0], d - e, y, h, kind, c); i.panel(f, o.gap[1], d - e, y, l1 - e, d - e, y, h, kind, c); }
    else i.panel(f, l0 + e, d - e, y, l1 - e, d - e, y, h, kind, c);
  }
}

/** slab with a painted fascia; y is the walking surface */
export function deck(k: Kit, f: Face, l0: number, l1: number, d: number, y: number, o: { t?: number; fascia?: RGB; top?: Sty } = {}): void {
  const t = o.t ?? 0.2;
  f.set(o.top ?? { mat: MAT.wood, rgb: DECK }).flat(l0, l1, 0, d, y, 1, 0.7, 1);
  f.m.style(o.top ? o.top.mat : MAT.woodPaint, o.fascia ?? k.look.trim, { rand: f.rand });
  f.rect(l0, l1, y - t, y, d).side(l0, 0, d, y - t, y, -1).side(l1, 0, d, y - t, y, 1).flat(l0, l1, 0, d, y - t, -1, 0.4, 0.6);
}

/** a stack of front balconies with posts, brackets and the little roof on top */
export function balconies(k: Kit, f: Face, L0: number, list: Balcony[], y: number[], flight: Flight | null, ground: number, wood: boolean, roof: number | null): void {
  const c = k.look.trim;
  list = [...list].sort((a, b) => a.floor - b.floor);
  list.forEach((b, i) => {
    const l0 = L0 + b.l0, l1 = L0 + b.l1, Y = y[b.floor], first = i === 0, next = list[i + 1];
    deck(k, f, l0, l1, b.depth, Y);
    const p0 = flight && first ? flight.pieces[0] : null;
    let skip = "", gap: [number, number] | undefined;
    if (p0) {
      if (p0.td > 0.5) gap = [L0 + p0.l - STAIR_W / 2, L0 + p0.l + STAIR_W / 2];
      else skip = p0.tl > 0 ? "r" : "l";
    }
    railing(k, f, l0, l1, b.depth, Y, { skip, gap, kind: wood ? IRON.turned : undefined, rgb: wood ? c : undefined, h: wood ? 0.95 : 1 });
    // beside the stairs the end is only half open
    if (skip) { const l = p0!.tl > 0 ? l1 - 0.04 : l0 + 0.04, d = p0!.d + STAIR_W / 2; if (b.depth - d > 0.1) k.iron.panel(f, l, d, Y, l, b.depth - 0.04, Y, wood ? 0.95 : 1, wood ? IRON.turned : (k.look.rail as Iron), wood ? c : k.look.iron); }
    // what carries it
    if (first) {
      if (flight || b.depth > 1.15) {
        f.m.style(MAT.metalPaint, wood ? c : k.look.iron);
        for (const l of [l0 + 0.08, l1 - 0.08]) f.box(l - 0.045, l + 0.045, ground - 0.2, Y - 0.2, b.depth - 0.14, b.depth - 0.05, "fklr", 0.8);
      } else brackets(k, f, l0, l1, b.depth, Y - 0.2);
    }
    const top = next ? y[next.floor] - 0.2 : roof;
    if (top !== null && (wood || next)) {
      f.m.style(wood ? MAT.woodPaint : MAT.metalPaint, wood ? c : k.look.iron);
      const s = wood ? 0.06 : 0.03, d = next ? Math.min(b.depth, next.depth) : b.depth;
      for (const l of [Math.max(l0, L0 + (next?.l0 ?? b.l0)) + 0.08, Math.min(l1, L0 + (next?.l1 ?? b.l1)) - 0.08]) f.box(l - s, l + s, Y, top, d - 0.1 - s, d - 0.1 + s, "fklr", 0.9);
      if (wood) k.iron.panel(f, l0 + 0.1, d - 0.1, top - 0.32, l1 - 0.1, d - 0.1, top - 0.32, 0.32, IRON.fret, c);
    }
    if (!next && roof !== null) {
      // tin roof with a gentle fall
      const D = b.depth + 0.12, r = roof;
      f.m.style(MAT.metalSheet, [170, 172, 172]);
      f.quad([l0 - 0.1, r + 0.12, D], [l1 + 0.1, r + 0.12, D], [l1 + 0.1, r + 0.42, 0], [l0 - 0.1, r + 0.42, 0]);
      f.m.style(MAT.woodPaint, c);
      f.rect(l0 - 0.1, l1 + 0.1, r, r + 0.12, D).flat(l0 - 0.1, l1 + 0.1, 0, D, r, -1, 0.4, 0.6);
      f.quad([l0 - 0.1, r, 0], [l0 - 0.1, r, D], [l0 - 0.1, r + 0.12, D], [l0 - 0.1, r + 0.42, 0]);
      f.quad([l1 + 0.1, r, D], [l1 + 0.1, r, 0], [l1 + 0.1, r + 0.42, 0], [l1 + 0.1, r + 0.12, D]);
    }
  });
}
export function brackets(k: Kit, f: Face, l0: number, l1: number, d: number, y: number): void {
  f.m.style(MAT.metalPaint, k.look.iron);
  const n = Math.max(1, Math.round((l1 - l0) / 1.4));
  for (let i = 0; i <= n; i++) {
    const l = l0 + 0.1 + ((l1 - l0 - 0.2) * i) / n;
    f.extrude(l - 0.03, l + 0.03, [[0, y - 0.55], [0.06, y - 0.5], [d * 0.45, y - 0.2], [d * 0.85, y - 0.07], [d * 0.85, y]], "lr", 0.85);
  }
}

/** the flight itself: open treads between steel stringers, with ironwork on both sides */
export function flight(k: Kit, f: Face, L0: number, s: Flight, top: number, seg: (x0: number, z0: number, x1: number, z1: number, y: number) => void): void {
  const { m, base } = f, w = STAIR_W / 2, run = s.steps * s.tread;
  const at = (q: number, side: number): [number, number] => { const [l, d, tl, td] = flightAt(s, q); return [L0 + l - td * side * w, d + tl * side * w]; };
  /* treads */
  const tread: Sty = k.look.rail === 2 ? { mat: MAT.wood, rgb: [178, 166, 152] } : { mat: MAT.metalPaint, rgb: k.look.iron };
  for (let i = 0; i + 1 < s.steps; i++) {
    const y = top - (i + 1) * s.rise, q0 = i * s.tread, q1 = (i + 1) * s.tread + 0.03;
    const a = at(q0, 1), b = at(q0, -1), c = at(q1, -1), e = at(q1, 1);
    f.set(tread);
    const X = (p: readonly [number, number]) => [f.X(p[0], p[1]), base + y, f.Z(p[0], p[1])] as const;
    const p0 = X(b), p1 = X(a), p2 = X(e), p3 = X(c), n = m.n, t = 0.045;
    m.shade(1);
    m.vert(...p0, 0, 1, 0, 0, 0); m.vert(...p1, 0, 1, 0, STAIR_W, 0); m.vert(...p2, 0, 1, 0, STAIR_W, s.tread); m.vert(...p3, 0, 1, 0, 0, s.tread);
    m.shade(0.55);
    for (const q of [p0, p1, p2, p3]) m.vert(q[0], q[1] - t, q[2], 0, -1, 0, 0, 0);
    // nosing
    const [, , tl, td] = flightAt(s, q1), nx = f.ax * tl + f.nx * td, nz = f.az * tl + f.nz * td;
    m.shade(0.95);
    m.vert(p2[0], p2[1] - t, p2[2], nx, 0, nz, 0, 0); m.vert(p3[0], p3[1] - t, p3[2], nx, 0, nz, STAIR_W, 0);
    m.vert(p3[0], p3[1], p3[2], nx, 0, nz, STAIR_W, t); m.vert(p2[0], p2[1], p2[2], nx, 0, nz, 0, t);
    m.tri(n, n + 1, n + 2).tri(n, n + 2, n + 3).tri(n + 4, n + 6, n + 5).tri(n + 4, n + 7, n + 6).tri(n + 8, n + 9, n + 10).tri(n + 8, n + 10, n + 11);
  }
  /* stringers and railings follow the pieces: one panel when straight, six in a turn */
  const slope = s.rise / s.tread, yAt = (q: number) => top - q * slope;
  let q0 = 0;
  for (const p of s.pieces) {
    const cuts = p.r ? 6 : 1;
    for (const side of [1, -1]) {
      let u = q0;
      for (let i = 0; i < cuts; i++) {
        const a = q0 + (p.len * i) / cuts, b = q0 + (p.len * (i + 1)) / cuts, A = at(a + 1e-4, side), B = at(b - 1e-4, side);
        k.iron.panel(f, A[0], A[1], yAt(a) - 0.3, B[0], B[1], yAt(b) - 0.3, 0.3, IRON.plate, k.look.iron);
        const drop = (q: number) => Math.max(yAt(q), top - run * slope + s.rise * 0.4);
        u = k.iron.panel(f, A[0], A[1], drop(a), B[0], B[1], drop(b), 0.95, k.look.rail as Iron, k.look.iron, u);
      }
    }
    q0 += p.len;
  }
  // newels at the foot
  f.m.style(MAT.metalPaint, k.look.iron);
  for (const side of [1, -1]) { const [l, d] = at(run - 0.02, side), y = top - run * slope; f.box(l - 0.028, l + 0.028, y - 0.3, y + 1.1, d - 0.028, d + 0.028, "fklrt"); }
  // a slab under the last step
  { const a = at(run - 0.1, 1), b = at(run - 0.1, -1), c = at(run + 0.25, 1), e = at(run + 0.25, -1), L = [a[0], b[0], c[0], e[0]], D = [a[1], b[1], c[1], e[1]], y = top - run * slope; f.set({ mat: MAT.concrete, rgb: [214, 210, 202] }).box(Math.min(...L), Math.max(...L), y - 0.4, y + 0.02, Math.min(...D), Math.max(...D), "ftlrk", 0.9); }
  /* it stops a bike only where it is low enough */
  const low = Math.max(0, run - 2.1 / slope), S = (q: number, side: number) => { const [l, d] = at(q, side); return [f.X(l, d), f.Z(l, d)] as const; };
  for (const side of [1, -1]) {
    let a = S(low, side);
    for (let i = 1; i <= 4; i++) { const b = S(low + ((run - low) * i) / 4, side); seg(a[0], a[1], b[0], b[1], base + top); a = b; }
  }
}

/** solid steps from a door sill at y down to the ground, up to `room` deep; returns their depth */
export function stoop(k: Kit, f: Face, l0: number, l1: number, y: number, ground: number, room: number, o: { rail?: boolean; land?: number; sty?: Sty } = {}): number {
  const drop = y - ground;
  if (drop < 0.05) return 0;
  const n = Math.max(1, Math.round(drop / 0.18)), land = n === 1 ? 0 : Math.min(o.land ?? 0.35, Math.max(0, room - n * 0.24)), t = Math.min(0.28, Math.max(0.12, (room - land) / n));
  f.set(o.sty ?? { mat: MAT.concrete, rgb: [216, 212, 204] });
  for (let i = 0; i < n; i++) {
    const top = y - (drop * i) / n, d0 = i === 0 ? 0 : land + i * t, d1 = land + (i + 1) * t;
    f.rect(l0, l1, i === n - 1 ? ground - 0.3 : top - drop / n, top, d1, 0.8, 1).flat(l0, l1, d0, d1, top, 1, i ? 0.95 : 0.8);
    f.side(l0, d0, d1, ground - 0.3, top, -1, 0.95, 0.6).side(l1, d0, d1, ground - 0.3, top, 1, 0.95, 0.6);
  }
  const D = land + n * t;
  if (o.rail && n > 2) {
    const s = -drop / (n * t);
    for (const l of [l0 + 0.05, l1 - 0.05]) {
      const u = k.iron.panel(f, l, 0.02, y, l, land, y, 0.92, k.look.rail as Iron, k.look.iron);
      k.iron.panel(f, l, land, y, l, D, y + s * (D - land), 0.92, k.look.rail as Iron, k.look.iron, u);
      f.m.style(MAT.metalPaint, k.look.iron).shade(1);
      f.box(l - 0.022, l + 0.022, ground - 0.1, ground + 1.05, D - 0.045, D, "fklrt");
    }
  }
  return D;
}

/** a spiral service stair on a pole beside a rear gallery */
export function spiral(k: Kit, f: Face, l: number, d: number, y0: number, y1: number, rgb: RGB): void {
  const R = 0.72, turn = Math.PI / 7, rise = 0.2, n = Math.floor((y1 - y0) / rise);
  f.m.style(MAT.metalPaint, rgb);
  f.box(l - 0.05, l + 0.05, y0 - 0.2, y1 + 0.95, d - 0.05, d + 0.05, "fklr");
  const p = (a: number, r: number): [number, number] => [l + Math.cos(a) * r, d + Math.sin(a) * r];
  let u = 0;
  const a0 = -Math.PI / 2 - n * turn;
  for (let i = 0; i < n; i++) {
    const a = a0 + i * turn, b = a + turn, y = y0 + (i + 1) * rise, [al, ad] = p(a, R), [bl, bd] = p(b, R);
    f.m.style(MAT.metalPaint, rgb);
    f.tri3([l, y, d], [bl, y, bd], [al, y, ad], 0.9).tri3([l, y - 0.03, d], [al, y - 0.03, ad], [bl, y - 0.03, bd], 0.5);
    u = k.iron.panel(f, al, ad, y - rise * 0.5, bl, bd, y + rise * 0.5, 0.95, IRON.bars, rgb, u);
  }
}
