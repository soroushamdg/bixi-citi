/** Walls with openings, and what fills the openings: windows, doors, garage doors. */
import { MAT, type RGB } from "../../core/mesh";
import { int, paneSize, WINDOW, type Face, type IronPen, type Sty } from "./face";
import type { Look, Plan } from "./plan";

/** muntin pattern */
export const SASH = { hung: 0, casement: 1, single: 2, slider: 3, small: 4, steel: 5, triple: 6, wide: 7 } as const;
export type Sash = (typeof SASH)[keyof typeof SASH];

export interface Open {
  t: "win" | "door" | "none" | "garage" | "glass";
  l0: number; l1: number; y0: number; y1: number;
  sash?: Sash;
  /** rise of a segmental or round head, metres */
  arch?: number;
  /** above the opening: 0 nothing, 1 stone lintel, 2 brick or stone voussoirs, 3 hood on a stone surround */
  head?: 0 | 1 | 2 | 3;
  sill?: boolean;
  recess?: number;
  /** which dwelling is behind (0…63) and which of its rooms (0…3) */
  home?: number; room?: number;
  door?: RGB; trim?: RGB;
  /** doors: height of the glazed transom */
  transom?: number;
  civic?: number;
}
export interface Row { y0: number; y1: number; o: Open[]; a0?: number; a1?: number; sty?: Sty }

/** everything the parts of one building share */
export interface Kit {
  p: Plan; look: Look; iron: IronPen;
  /** 2 every moulding · 1 frames only · 0 bare panes: for big or hidden walls */
  detail: 0 | 1 | 2;
  sign(f: Face, l: number, y: number, d: number, w: number, h: number, kind: number, value: number, style: number, ink: RGB, board: RGB, night: number, across?: 1 | -1): void;
}

/** pieces of an arched head: flat ones need fewer */
const arcs = (o: Open) => ((o.arch ?? 0) > (o.l1 - o.l0) * 0.25 ? 8 : 4);

/** rows of wall from bottom to top, each with its openings */
export function wall(k: Kit, f: Face, sty: Sty, l0: number, l1: number, rows: Row[]): void {
  for (const r of rows) {
    const s = r.sty ?? sty, a0 = r.a0 ?? 1, a1 = r.a1 ?? 1, H = r.y1 - r.y0, ao = (y: number) => a0 + ((a1 - a0) * (y - r.y0)) / (H || 1);
    if (H < 1e-3) continue;
    f.set(s);
    r.o.sort((a, b) => a.l0 - b.l0);
    let l = l0;
    for (const o of r.o) {
      f.rect(l, o.l0, r.y0, r.y1, 0, a0, a1);
      f.rect(o.l0, o.l1, r.y0, o.y0, 0, a0, ao(o.y0));
      if (!o.arch) f.rect(o.l0, o.l1, o.y1, r.y1, 0, ao(o.y1), a1);
      else {
        const w = o.l1 - o.l0, ARC = arcs(o);
        for (let i = 0; i < ARC; i++) {
          const t0 = i / ARC, t1 = (i + 1) / ARC;
          f.strip(o.l0 + w * t0, o.l0 + w * t1, o.y1 - drop(o.arch, w, t0), o.y1 - drop(o.arch, w, t1), r.y1, r.y1, 0, ao(o.y1), a1);
        }
      }
      l = o.l1;
    }
    f.rect(l, l1, r.y0, r.y1, 0, a0, a1);
    for (const o of r.o) if (o.t !== "none") opening(k, f, s, o);
  }
}

/** how far the head of an arched opening sits below its crown, at t across (0…1) */
function drop(rise: number, w: number, t: number): number {
  const R = (w * w) / (8 * rise) + rise / 2, x = (t - 0.5) * w;
  return R - Math.sqrt(Math.max(0, R * R - x * x));
}

export function opening(k: Kit, wf: Face, wallSty: Sty, o: Open): void {
  const f = wf.fine;
  const { l0, l1, y0, y1 } = o, w = l1 - l0, full = k.detail === 2, r = o.recess ?? (o.t === "door" ? 0.22 : 0.13), arch = o.arch ?? 0, ARC = arcs(o);
  const trim = o.trim ?? k.look.trim, stone = k.look.stone;
  /* the reveal */
  f.set(wallSty);
  f.side(l0, -r, 0, y0, y1 - arch, 1, 0.78).side(l1, -r, 0, y0, y1 - arch, -1, 0.78);
  if (arch) {
    for (let i = 0; i < ARC; i++) {
      const t0 = i / ARC, t1 = (i + 1) / ARC, a = l0 + w * t0, b = l0 + w * t1, ya = y1 - drop(arch, w, t0), yb = y1 - drop(arch, w, t1);
      f.quad([a, ya, 0], [a, ya, -r], [b, yb, -r], [b, yb, 0], 0.6);
    }
  } else f.flat(l0, l1, -r, 0, y1, -1, 0.5, 0.65);
  if (o.t !== "door" || !full) f.flat(l0, l1, -r, 0, y0, 1, 0.75, 0.95);

  /* stone around it */
  if (full && o.head) {
    f.set(o.head === 2 ? wallSty : stone);
    if (arch) {
      const h = o.head === 2 ? 0.24 : 0.28, d = o.head === 2 ? 0.02 : 0.05;
      for (let i = 0; i < ARC; i++) {
        const t0 = i / ARC, t1 = (i + 1) / ARC, a = l0 + w * t0, b = l0 + w * t1, ya = y1 - drop(arch, w, t0), yb = y1 - drop(arch, w, t1);
        f.strip(a, b, ya, yb, ya + h, yb + h, d);
        f.quad([a, ya + h, d], [b, yb + h, d], [b, yb + h, 0], [a, ya + h, 0]);
        f.quad([a, ya, 0], [b, yb, 0], [b, yb, d], [a, ya, d], 0.6);
      }
      if (o.head === 3) { f.box(l0 - 0.16, l0, y1 - arch - 0.05, y1 - arch + 0.2, 0, d + 0.02, "ftblr"); f.box(l1, l1 + 0.16, y1 - arch - 0.05, y1 - arch + 0.2, 0, d + 0.02, "ftblr"); }
    } else {
      const h = o.head === 3 ? 0.3 : 0.24;
      f.box(l0 - 0.14, l1 + 0.14, y1, y1 + h, 0, 0.035, "flr");
      if (o.head === 3) f.box(l0 - 0.2, l1 + 0.2, y1 + h, y1 + h + 0.09, 0, 0.13, "ftblr");
    }
  }
  if (full && o.sill && o.t === "win") f.set(stone).box(l0 - 0.1, l1 + 0.1, y0 - 0.13, y0, 0, 0.07, y0 > 2.6 ? "fblr" : "ftlr");

  if (o.t === "garage") {
    f.m.style(MAT.woodPaint, o.door ?? trim, { rand: f.rand });
    const n = Math.max(2, Math.round((y1 - y0) / 0.55)), h = (y1 - y0) / n;
    for (let i = 0; i < n; i++) f.rect(l0, l1, y0 + i * h, y0 + (i + 1) * h, -r, 0.55, 0.95);
    return;
  }
  const home = o.home ?? k.p.home, room = o.room ?? 0, R = int(((home & 63) << 2) | (room & 3));
  const pane = (a: number, b: number, c: number, d: number, at: number) => {
    f.m.style(MAT.plain, [255, 255, 255], { kind: WINDOW, rand: R, extra: paneSize(b - a, d - c) });
    f.pane(a, b, c, d, at, 0, 0, b - a, d - c, 0.95, 0.65);
  };
  const paint = (c: RGB) => f.m.style(MAT.woodPaint, c, { rand: f.rand });
  if (o.t === "door") {
    const tr = o.transom ?? 0.45, y2 = y1 - arch - (tr ? tr : 0), F = 0.07, d = -r;
    paint(trim);
    // jambs and the bar under the transom
    f.rect(l0, l0 + F, y0, y1 - arch, d + 0.05, 0.6, 0.8).rect(l1 - F, l1, y0, y1 - arch, d + 0.05, 0.6, 0.8);
    f.rect(l0 + F, l1 - F, y2 - 0.04, y2 + 0.05, d + 0.05, 0.75);
    f.rect(l0 + F, l1 - F, y1 - arch - 0.05, y1, d + 0.05, 0.6);
    if (tr) pane(l0 + F, l1 - F, y2 + 0.05, y1 - arch - 0.05, d);
    const a = l0 + F, b = l1 - F, top = y2 - 0.04, H = top - y0, col = o.door ?? k.look.door, glass = room < 3;
    paint(col);
    f.rect(a, b, y0, top, d, 0.6, 0.85);
    // two raised panels below, glass above
    const mid = y0 + H * (glass ? 0.46 : 0.5), c = 0.13;
    if (full) {
      paint([col[0] * 0.72, col[1] * 0.72, col[2] * 0.72]);
      f.rect(a + c, b - c, y0 + 0.2, mid - 0.08, d + 0.006, 0.7);
      paint(col);
      f.rect(a + c + 0.05, b - c - 0.05, y0 + 0.25, mid - 0.13, d + 0.012, 0.9);
    }
    if (glass) pane(a + c, b - c, mid + 0.06, top - 0.14, d + 0.012);
    else if (full) { paint([col[0] * 0.72, col[1] * 0.72, col[2] * 0.72]); f.rect(a + c, b - c, mid + 0.06, top - 0.14, d + 0.006, 0.7); }
    if (full) {
      f.m.style(MAT.metalPaint, [196, 160, 84]); f.box(b - 0.1, b - 0.05, y0 + H * 0.46, y0 + H * 0.53, d, d + 0.06, "ftl");
      f.set(k.look.base).box(l0 - 0.02, l1 + 0.02, y0 - 0.06, y0 + 0.015, -r, 0.05, "ftlr", 0.9);
    }
    if (o.civic && full) k.sign(f, l0 + w / 2 - 0.17, y1 - arch - 0.3, d + 0.056, 0.34, 0.17, 1, o.civic, 0, [246, 244, 238], [26, 34, 40], 0.25);
    return;
  }
  /* windows */
  pane(l0, l1, y0, y1, -r);
  if (k.detail === 0) return;
  const sash = o.sash ?? SASH.hung, F = sash === SASH.steel ? 0.045 : 0.065, d = -r + 0.035, top = y1 - arch;
  paint(trim);
  f.rect(l0, l0 + F, y0, top, d, 0.85, 0.7).rect(l1 - F, l1, y0, top, d, 0.85, 0.7);
  f.rect(l0 + F, l1 - F, y0, y0 + F * 1.2, d, 0.9);
  f.rect(l0 + F, l1 - F, top - F, y1, d, 0.6);
  const V = (t: number, b = 0.035, a = y0 + F, c = top - F) => f.rect(l0 + w * t - b / 2, l0 + w * t + b / 2, a, c, d - 0.005, 0.85, 0.75);
  const Hz = (t: number, b = 0.045, a = l0 + F, c = l1 - F) => { const y = y0 + (top - y0) * t; f.rect(a, c, y - b / 2, y + b / 2, d - 0.003, 0.8); };
  switch (sash) {
    case SASH.hung: Hz(0.5, 0.055); break;
    case SASH.casement: Hz(0.74, 0.06); V(0.5, 0.06, y0 + F, y0 + (top - y0) * 0.74); break;
    case SASH.slider: V(0.5, 0.06); break;
    case SASH.triple: V(0.25, 0.09); V(0.75, 0.09); Hz(0.74, 0.05); break;
    case SASH.wide: V(0.24, 0.1); V(0.76, 0.1); Hz(0.5, 0.05, l0 + F, l0 + w * 0.24); Hz(0.5, 0.05, l0 + w * 0.76, l1 - F); break;
    case SASH.small: V(0.5, 0.06); for (const t of full ? [0.2, 0.4, 0.6, 0.8] : [0.5]) Hz(t, 0.025); if (full) { V(0.27, 0.022); V(0.73, 0.022); } break;
    case SASH.steel: {
      const nx = Math.max(2, Math.round(w / (full ? 0.55 : 1))), ny = Math.max(2, Math.round((top - y0) / (full ? 0.5 : 0.9)));
      for (let i = 1; i < nx; i++) V(i / nx, 0.03);
      for (let i = 1; i < ny; i++) Hz(i / ny, i === Math.round(ny * 0.7) ? 0.06 : 0.03);
      break;
    }
  }
}

/** the strip between the ground and the ground floor, following a slope; basement windows if there is room */
export function foundation(k: Kit, f: Face, sty: Sty, g0: number, g1: number, top: number, wins: Array<[number, number]> = []): void {
  const L = f.L, g = (l: number) => g0 + ((g1 - g0) * l) / L, low = Math.min(g0, g1), dig = 0.35;
  f.set(sty);
  const deep = (a: number, b: number, t: number) => {
    if (b - a < 1e-3) return;
    f.strip(a, b, Math.min(t - 0.01, g(a) - dig), Math.min(t - 0.01, g(b) - dig), t, t, 0, 0.5, top - low > 0.5 ? 0.85 : 0.7);
  };
  let l = 0;
  for (const [a, b] of wins.sort((p, q) => p[0] - q[0])) {
    const y1 = top - 0.12, y0 = Math.max(g(a), g(b)) + 0.1;
    if (y1 - y0 < 0.25 || a < l + 0.1 || b > L - 0.1) continue;
    deep(l, a, top); deep(a, b, y0);
    f.set(sty).rect(a, b, y1, top, 0, 0.8);
    opening(k, f, sty, { t: "win", l0: a, l1: b, y0, y1, sash: SASH.slider, recess: 0.1, room: 3 });
    f.set(sty);
    l = b;
  }
  deep(l, L, top);
}

/* ---------- cornices ---------- */

export type Cornice = "bracket" | "simple" | "brick" | "stone" | "none";
/** crowns a wall between l0 and l1 whose top is at y; returns how far below y the wall is covered */
export function cornice(k: Kit, f: Face, kind: Cornice, l0: number, l1: number, y: number, o: { caps?: string; h?: number; out?: number; rgb?: RGB; sty?: Sty } = {}): void {
  const caps = o.caps ?? "lr", c = o.rgb ?? k.look.cornice;
  if (kind === "none") return;
  if (kind === "bracket") {
    const H = o.h ?? 0.85, D = o.out ?? 0.42;
    f.m.style(MAT.woodPaint, c, { rand: f.rand });
    // architrave, frieze, soffit, crown moulding
    f.extrude(l0, l1, [[0, y - H], [0.09, y - H], [0.11, y - H + 0.07], [0.05, y - H + 0.1], [0.05, y - 0.27], [D - 0.08, y - 0.25], [D - 0.08, y - 0.17], [D - 0.03, y - 0.13], [D, y - 0.03], [D, y], [0, y]], caps);
    if (k.detail < 2) return;
    f = f.fine;
    const n = Math.max(2, Math.round((l1 - l0) / 0.72)), p = (l1 - l0 - 0.3) / n;
    f.m.style(MAT.woodPaint, c, { rand: f.rand });
    for (let i = 0; i <= n; i++) {
      const l = l0 + 0.15 + p * i;
      f.extrude(l - 0.055, l + 0.055, [[0.05, y - H + 0.1], [0.15, y - Math.max(0.42, H * 0.55)], [D - 0.12, y - 0.25]], "lr", 0.9);
    }
    // sunk panels between the brackets, a shade darker
    f.m.style(MAT.woodPaint, [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8], { rand: f.rand });
    for (let i = 0; i < n; i++) f.rect(l0 + 0.15 + p * i + 0.12, l0 + 0.15 + p * (i + 1) - 0.12, y - H + 0.2, y - 0.36, 0.055, 0.8, 0.55);
  } else if (kind === "simple") {
    const H = o.h ?? 0.4, D = o.out ?? 0.24;
    f.m.style(MAT.metalPaint, c, { rand: f.rand });
    f.extrude(l0, l1, [[0, y - H], [0.06, y - H], [0.06, y - H * 0.55], [D - 0.04, y - H * 0.45], [D, y - H * 0.2], [D, y], [0, y]], caps);
  } else if (kind === "stone") {
    const H = o.h ?? 0.9, D = o.out ?? 0.55;
    f.set(o.sty ?? k.look.stone);
    f.extrude(l0, l1, [[0, y - H], [0.08, y - H], [0.08, y - H + 0.14], [0.04, y - H + 0.16], [0.04, y - H * 0.55], [0.14, y - H * 0.5], [0.16, y - H * 0.36], [D - 0.06, y - H * 0.3], [D, y - H * 0.08], [D, y], [0, y]], caps);
    if (k.detail < 2) return;
    f = f.fine.set(o.sty ?? k.look.stone);
    const n = Math.round((l1 - l0) / 0.34);
    if (n < 260) for (let i = 0; i < n; i++) { const l = l0 + ((i + 0.5) * (l1 - l0)) / n; f.box(l - 0.085, l + 0.085, y - H * 0.5, y - H * 0.33, 0.1, 0.3, "flr", 0.75); }
  } else {
    // brick: corbelled courses and a stone coping
    f.set(o.sty ?? k.look.front);
    f.extrude(l0, l1, [[0, y - 0.62], [0.05, y - 0.6], [0.05, y - 0.5], [0.1, y - 0.48], [0.1, y - 0.36], [0, y - 0.34]], caps);
    if (k.detail === 2) { f = f.fine.set(o.sty ?? k.look.front); const n = Math.min(60, Math.round((l1 - l0) / 0.3)); for (let i = 0; i < n; i++) { const l = l0 + ((i + 0.5) * (l1 - l0)) / n; f.box(l - 0.06, l + 0.06, y - 0.76, y - 0.6, 0, 0.05, "flrb"); } }
  }
}
