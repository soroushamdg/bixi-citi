/**
 * What is painted on the vehicles: glass, seams, handles, lamps, grilles. One layer of a texture array per kind (two
 * where left and right differ), drawn from the same numbers as the shape, so everything lands where the metal is.
 *
 * A layer, 1024 × 512: the side view on top (nose at the left), then half of the front, half of the back (middle of the
 * car at the left edge) and half of the roof seen from above. Colour in rgb; alpha says what it is:
 * 1 takes the instance's paint, 0.5 is glass, 0 keeps its own colour.
 */
import * as THREE from "three";
import { plan, roofAt, SPECS, soft, TOP_R, BELT_R, wheelsOf, type Spec } from "./spec";

export const SKIN_W = 1024, SKIN_H = 512, SIDE_H = 288, HALF = 224;
/** lowest height in the side, front and back views */
export const FLOOR = 0.15;
/** first layer of each kind, and the layer of its left side */
export const LAYERS: Array<[right: number, left: number]> = [];
{ let n = 0; for (const p of SPECS) { LAYERS.push([n, p.two ? n + 1 : n]); n += p.two ? 2 : 1; } }
export const LAYER_COUNT = LAYERS[LAYERS.length - 1][1] + 1;
const topOf = (p: Spec) => Math.max(p.H, ...p.blocks.filter((b) => b.code === 0).map((b) => b.at[1] + b.half[1])) + 0.03;
/** per kind for the shader: length, half width, height drawn, – */
export const FRAME = SPECS.map((p) => [p.L, p.W / 2 + 0.02, topOf(p) - FLOOR, topOf(p)] as const);

type G = CanvasRenderingContext2D;
type Pt = readonly [number, number];
type Mat = "paint" | "glass" | "solid";
const MASK: Record<Mat, string> = { paint: "#fff", glass: "#808080", solid: "#000" };

class Pen {
  /** maps metres to pixels in the current view */
  private m = [1, 0, 0, 1, 0, 0]; private box = [0, 0, 1, 1];
  constructor(readonly c: G, readonly a: G) {}
  view(sx: number, sy: number, ox: number, oy: number, x: number, y: number, w: number, h: number) {
    this.end();
    for (const g of [this.c, this.a]) { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); }
    this.m = [sx, 0, 0, sy, ox, oy]; this.box = [x, y, w, h]; this.open = true;
  }
  private open = false;
  end() { if (this.open) { this.c.restore(); this.a.restore(); this.open = false; } }
  px(p: Pt): Pt { return [this.m[0] * p[0] + this.m[4], this.m[3] * p[1] + this.m[5]]; }
  get k() { return Math.abs(this.m[0]); }
  fill(style: string | CanvasGradient, mat: Mat, pts?: readonly Pt[]) {
    for (const g of [this.c, this.a]) {
      g.fillStyle = g === this.a ? MASK[mat] : style;
      if (!pts) { g.fillRect(...(this.box as [number, number, number, number])); continue; }
      g.beginPath(); pts.forEach((p, i) => { const q = this.px(p); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.closePath(); g.fill();
    }
  }
  rect(x0: number, y0: number, x1: number, y1: number, r: number, style: string | CanvasGradient, mat: Mat) {
    const a = this.px([Math.min(x0, x1), Math.max(y0, y1)]), b = this.px([Math.max(x0, x1), Math.min(y0, y1)]), x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]), w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]);
    for (const g of [this.c, this.a]) { g.fillStyle = g === this.a ? MASK[mat] : style; g.beginPath(); g.roundRect(x, y, w, h, Math.min(r * this.k, w / 2, h / 2)); g.fill(); }
  }
  /** a seam or trim, width in metres */
  line(pts: readonly Pt[], w: number, style: string, mat: Mat | null = "solid", alpha = 1) {
    for (const g of [this.c, this.a]) {
      if (g === this.a && !mat) continue;
      g.strokeStyle = g === this.a ? MASK[mat!] : style; g.lineWidth = Math.max(1, w * this.k); g.lineJoin = "round"; g.lineCap = "round"; g.globalAlpha = alpha;
      g.beginPath(); pts.forEach((p, i) => { const q = this.px(p); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.stroke(); g.globalAlpha = 1;
    }
  }
  /** darken the paint without leaving it: seams, shadows under edges */
  seam(pts: readonly Pt[], w = 0.009, alpha = 0.8) { this.line(pts, w, "#15161a", null, alpha); this.line(pts.map(([x, y]) => [x + w * 0.9, y - w * 0.5] as const), w * 0.6, "#ffffff", null, 0.35); }
  disc(p: Pt, r: number, style: string, mat: Mat) { const q = this.px(p); for (const g of [this.c, this.a]) { g.fillStyle = g === this.a ? MASK[mat] : style; g.beginPath(); g.ellipse(q[0], q[1], r * Math.abs(this.m[0]), r * Math.abs(this.m[3]), 0, 0, 7); g.fill(); } }
  grad(y0: number, y1: number, a: string, b: string) { const g = this.c.createLinearGradient(0, this.px([0, y0])[1], 0, this.px([0, y1])[1]); g.addColorStop(0, a); g.addColorStop(1, b); return g; }
  text(t: string, at: Pt, size: number, color: string, mirror = false, mat: Mat = "solid") {
    const q = this.px(at);
    for (const g of [this.c, this.a]) { g.save(); g.translate(q[0], q[1]); g.scale(mirror ? -Math.abs(this.m[0]) / Math.abs(this.m[3]) : Math.abs(this.m[0]) / Math.abs(this.m[3]), 1); g.fillStyle = g === this.a ? MASK[mat] : color; g.font = `700 ${size * Math.abs(this.m[3])}px "Helvetica Neue", Arial, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(t, 0, 0); g.restore(); }
  }
}

const GLASS_T = "#2a3135", GLASS_B = "#101416", TRIM = "#131416", LENS_H = "#e9eef1", LENS_R = "#a00c12", AMBER = "#e8780c", CHROME = "#9a9da0";
const steps = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

/** what shows through: dark seats against the far window */
function cabin(p: Pen, s0: number, s1: number, y0: number, y1: number) {
  p.fill("#39434a", "glass", [[s0 + 0.06, y0 + (y1 - y0) * 0.42], [s1 - 0.05, y0 + (y1 - y0) * 0.42], [s1 - 0.09, y1 - 0.03], [s0 + 0.12, y1 - 0.03]]);
  const s = s0 + (s1 - s0) * 0.62;
  p.rect(s - 0.075, y0 + 0.01, s + 0.12, y0 + (y1 - y0) * 0.45, 0.05, "#0b0d0e", "glass");
  p.rect(s - 0.02, y0 + (y1 - y0) * 0.42, s + 0.09, y0 + (y1 - y0) * 0.78, 0.035, "#0b0d0e", "glass");
}

function car(p: Pen, q: Spec) {
  const H = FRAME[SPECS.indexOf(q)][3], L = q.L, W = q.W / 2, kx = SKIN_W / L, ky = SIDE_H / (H - FLOOR);
  const T = (s: number) => soft(q.top, s, TOP_R), B = (s: number) => soft(q.belt, s, BELT_R), half = (s: number) => plan(q, s) * roofAt(q, T(s) - B(s));
  const truck = !!q.end, dark = q.grille === "truck" && !truck ? 0.02 : 0;
  /* ---- side ---- */
  p.view(kx, -ky, 0, ky * H, 0, 0, SKIN_W, SIDE_H);
  p.fill("#ffffff", "paint");
  p.fill(p.grad(0.62, FLOOR, "#ffffff", "#c9c9c9"), "paint", [[0, 0.62], [L, 0.62], [L, 0], [0, 0]]);
  if (truck) cargo(p, q, H);
  const sill = q.clear + 0.055 + q.clad * 1.6;
  if (q.clad) for (const a of wheelsOf(q)) { p.disc([a, q.R], q.R + 0.07 + q.clad * 1.3, TRIM, "solid"); }
  p.fill(q.clad ? TRIM : "#5b5d60", q.clad ? "solid" : "paint", [[0.35, sill], [(q.end ?? L) - 0.3, sill], [(q.end ?? L) - 0.3, 0], [0.35, 0]]);
  if (q.clad && !truck) { p.fill(TRIM, "solid", [[0, sill + 0.12], [0.5, sill + 0.02], [0.5, 0], [0, 0]]); p.fill(TRIM, "solid", [[L, sill + 0.12], [L - 0.5, sill + 0.02], [L - 0.5, 0], [L, 0]]); }
  // arch lips
  for (const a of wheelsOf(q)) { const r = q.R + 0.085; p.line(steps(-0.2, Math.PI + 0.2, 24).map((t) => [a + Math.cos(t) * r, q.R + Math.sin(t) * r] as const), 0.012, "#000", null, 0.35); }
  // glass: from the belt to under the roof's edge
  const g0 = q.win[0][0], g1 = q.win[q.win.length - 1][1], up = (s: number) => T(s) - (truck ? 0.2 : 0.085) - dark, dn = (s: number) => B(s) + 0.022;
  const area = (s0: number, s1: number, grow: number): Pt[] => {
    const xs = steps(s0 - grow, s1 + grow, 26).filter((s) => up(s) + grow > dn(s) - grow + 0.005);
    return [...xs.map((s) => [s, up(s) + grow] as const), ...xs.slice().reverse().map((s) => [s, dn(s) - grow] as const)];
  };
  p.fill("#0c0d0e", "solid", area(g0, g1, 0.028));
  p.line(steps(g0 - 0.02, g1 + 0.02, 20).map((s) => [s, dn(s) - 0.022] as const), 0.014, q.clad || q.name === "ev" ? "#1a1b1c" : CHROME);
  for (const [a, b] of q.win) {
    const poly = area(a, b, 0);
    if (poly.length < 3) continue;
    const m = (a + b) / 2;
    p.fill(p.grad(up(m), dn(m), GLASS_T, GLASS_B), "glass", poly);
    if (b - a > 0.45) cabin(p, a, b, dn(m), up(m));
    p.line([...poly, poly[0]], 0.012, "#070808", "solid");
  }
  if (q.name === "van") { p.seam([[2.24, 0.42], [2.24, 2.36]]); p.seam([[3.5, 0.42], [3.5, 2.36]]); p.seam([[2.3, 2.3], [5.7, 2.3]], 0.012, 0.35); p.rect(2.62, 1.36, 3.36, 1.98, 0.06, "#ffffff", "paint"); p.line([[2.62, 1.36], [3.36, 1.36], [3.36, 1.98], [2.62, 1.98], [2.62, 1.36]], 0.01, "#000", null, 0.25); p.line([[3.72, 1.36], [5.6, 1.36], [5.6, 1.98], [3.72, 1.98], [3.72, 1.36]], 0.01, "#000", null, 0.25); }
  // doors
  for (const [i, d] of q.doors.entries()) {
    const hw = wheelsOf(q).find((a) => Math.abs(a - d) < q.R + 0.12), bot = sill + 0.03;
    const line: Pt[] = hw && i === q.doors.length - 1 ? [[d + 0.03, B(d)], [d, B(d) - 0.12], [hw - q.R - 0.1, q.R + 0.2], [hw - q.R - 0.16, bot]] : [[d + (i ? 0 : 0.02), B(d) + (i ? 0.02 : 0)], [d - 0.01, (B(d) + bot) / 2], [d + 0.01, bot + 0.02]];
    if (q.name !== "van" || i === 0) p.seam(line);
  }
  if (q.doors.length > 1) p.seam([[q.doors[0], sill + 0.03], [q.doors[q.doors.length - 1] - 0.24, sill + 0.03]], 0.008, 0.6);
  for (const h of q.handles) { const y = B(h) - 0.12; p.rect(h - 0.105, y - 0.022, h + 0.095, y + 0.03, 0.02, "#8a8a8a", "paint"); p.rect(h - 0.095, y + 0.002, h + 0.09, y + 0.024, 0.012, "#ffffff", "paint"); }
  if (!q.handles.length) for (const h of [2.3, 3.28]) p.rect(h - 0.1, B(h) - 0.115, h + 0.09, B(h) - 0.09, 0.012, "#a8a8a8", "paint");
  // crease and rubbing strip
  if (!truck) { p.line(steps(0.75, L - 0.45, 20).map((s) => [s, B(s) - 0.17 - 0.02 * Math.sin(s)] as const), 0.02, "#000", null, 0.13); p.line(steps(0.75, L - 0.45, 20).map((s) => [s, B(s) - 0.152 - 0.02 * Math.sin(s)] as const), 0.014, "#fff", null, 0.5); }
  if (!truck) p.rect(L - 1.02, B(L - 0.9) - 0.27, L - 0.86, B(L - 0.9) - 0.12, 0.03, "#dcdcdc", "paint");
  if (q.name === "pickup") { p.seam([[3.72, 0.5], [3.72, 1.4]], 0.02, 0.9); p.fill("#1a1b1c", "solid", [[3.86, 1.36], [5.8, 1.35], [5.8, 1.42], [3.86, 1.42]]); }
  // bonnet shut line, bumper seams
  p.seam(steps(0.22, q.screen[0], 10).map((s) => [s, B(s) + 0.012] as const), 0.008, 0.55);
  p.seam([[0.0, q.head[0] - 0.015], [q.head[3] + 0.08, q.head[0] - 0.03], [Math.max(q.head[3] + 0.1, q.fo - q.R - 0.09), q.R + 0.12]], 0.007, 0.5);
  if (!truck) p.seam([[L, q.rear[0] - 0.04], [L - q.rear[3] - 0.04, q.rear[0] - 0.05], [q.fo + q.wb + q.R + 0.09, q.R + 0.14]], 0.007, 0.5);
  // lamps round the corner
  const [h0, h1, , hs] = q.head, [r0, r1, , rs] = q.rear;
  p.fill("#1b1e20", "solid", [[0, h0 - 0.012], [hs * 0.72, h0 + 0.02], [hs + 0.03, h1 + 0.03], [0, h1 + 0.015]]);
  p.fill(LENS_H, "solid", [[0, h0], [hs * 0.7, h0 + 0.035], [hs, h1 + 0.015], [0, h1]]);
  p.fill(AMBER, "solid", [[hs * 0.62, h0 + 0.045], [hs * 0.76, h0 + 0.05], [hs * 0.93, h1], [hs * 0.8, h1]]);
  if (!truck) {
    p.fill("#20080a", "solid", [[L, r0 - 0.012], [L - rs * 0.8, r0], [L - rs - 0.02, r1 + 0.012], [L, r1 + 0.012]]);
    p.fill(LENS_R, "solid", [[L, r0], [L - rs * 0.78, r0 + 0.012], [L - rs, r1], [L, r1]]);
    p.fill("#c81a20", "solid", [[L, (r0 + r1) / 2 + 0.01], [L - rs * 0.85, (r0 + r1) / 2 + 0.015], [L - rs * 0.93, r1 - 0.02], [L, r1 - 0.02]]);
  }
  for (const [s, c] of [[0.42, AMBER], [L - 0.36, LENS_R]] as const) if (!truck) p.rect(s - 0.05, 0.5, s + 0.05, 0.525, 0.01, c, "solid");
  if (q.name === "taxi") { p.rect(1.7, 0.55, 3.3, 0.66, 0.02, "#1c1d1f", "solid"); }
  if (q.name === "police") { p.fill("#1d3f86", "solid", [[0.95, 0.72], [4.1, 0.8], [4.1, 0.68], [0.95, 0.6]]); p.fill("#c9a227", "solid", [[0.95, 0.59], [4.1, 0.67], [4.1, 0.64], [0.95, 0.56]]); }

  /* ---- front ---- */
  const fx = HALF / (W + 0.02), fy = HALF / (H - FLOOR), low = q.clear + 0.02, belt0 = q.top[0][1];
  p.view(fx, -fy, 0, SIDE_H + fy * H, 0, SIDE_H, HALF, HALF);
  p.fill("#ffffff", "paint");
  const cowl = T(q.screen[0]), roofY = T(q.screen[1]), wr = half(q.screen[1]), wc = W * 0.86;
  p.fill("#0c0d0e", "solid", [[0, cowl - 0.03], [wc, cowl - 0.03], [wr - 0.0, roofY - 0.02], [0, roofY - 0.02]]);
  p.fill(p.grad(roofY, cowl, GLASS_T, GLASS_B), "glass", [[0, cowl + 0.01], [wc - 0.05, cowl + 0.01], [wr - 0.05, roofY - 0.06], [0, roofY - 0.045]]);
  if (q.grille === "wide") {
    const a = Math.min(q.head[0], belt0 - 0.2);
    p.rect(-0.5, a - 0.02, W - q.head[2] + 0.02, q.head[1] - 0.02, 0.03, "#0b0c0d", "solid");
    for (let i = 1; i < 5; i++) p.line([[0, a - 0.02 + (i * (q.head[1] - a)) / 5], [W - q.head[2], a - 0.02 + (i * (q.head[1] - a)) / 5]], 0.009, i === 4 ? CHROME : "#44474a");
    p.disc([0, (a + q.head[1]) / 2 - 0.02], 0.055, "#7e8285", "solid");
    p.fill("#0b0c0d", "solid", [[-0.5, 0.3 + low * 0.3], [0.52, 0.3 + low * 0.3], [0.62, 0.5 + low * 0.35], [-0.5, 0.5 + low * 0.35]]);
    for (let i = 1; i < 4; i++) p.line([[0, 0.3 + low * 0.3 + i * 0.05], [0.56, 0.3 + low * 0.3 + i * 0.05]], 0.007, "#2c2f31");
    p.fill("#121314", "solid", [[0.66, 0.36 + low * 0.3], [0.8, 0.38 + low * 0.3], [0.78, 0.5 + low * 0.3], [0.68, 0.48 + low * 0.3]]); p.disc([0.73, 0.43 + low * 0.3], 0.035, "#8f979b", "solid");
  } else if (q.grille === "truck") {
    p.rect(-0.5, q.head[0] - 0.02, W - q.head[2] - 0.02, q.head[1] + 0.06, 0.03, "#101112", "solid");
    for (let i = 1; i < 7; i++) p.line([[0, q.head[0] - 0.02 + i * 0.045], [W - q.head[2] - 0.05, q.head[0] - 0.02 + i * 0.045]], 0.012, "#54585b");
    p.fill("#1a1b1c", "solid", [[-0.5, 0], [W + 0.1, 0], [W + 0.1, q.head[0] - 0.12], [-0.5, q.head[0] - 0.12]]);
    if (truck) p.fill("#cfd2d4", "paint", [[-0.5, q.head[0] - 0.12], [W + 0.1, q.head[0] - 0.12], [W + 0.1, q.head[0] - 0.09], [-0.5, q.head[0] - 0.09]]);
  } else { p.seam([[0, 0.6], [0.55, 0.6], [0.66, 0.56]], 0.01, 0.5); p.fill("#0b0c0d", "solid", [[-0.5, 0.27], [0.6, 0.27], [0.68, 0.37], [-0.5, 0.37]]); }
  p.seam([[0, belt0 - 0.03], [W - q.head[2] * 0.4, belt0 - 0.02], [W, belt0 - 0.03]], 0.009, 0.7);
  // headlamps: a dark housing, a clear bar, two round optics
  const hx = W - q.head[2];
  p.fill("#1b1e20", "solid", [[hx - 0.015, h0 - 0.02], [W + 0.05, h0 - 0.012], [W + 0.05, h1 + 0.03], [hx - 0.01, h1 + 0.012]]);
  p.fill("#aab2b7", "solid", [[hx, h0 - 0.005], [W + 0.05, h0 + 0.002], [W + 0.05, h1 + 0.015], [hx, h1]]);
  for (const k of [0.3, 0.68]) { const c: Pt = [hx + (q.head[2]) * k, (h0 + h1) / 2 + 0.003], r = Math.min(0.062, (h1 - h0) * 0.43); p.disc(c, r + 0.012, "#3b4246", "solid"); p.disc(c, r, LENS_H, "solid"); }
  p.line([[hx + 0.01, h1 - 0.012], [W, h1 - 0.002]], 0.016, LENS_H);
  p.fill(AMBER, "solid", [[W - 0.05, h0 + 0.02], [W + 0.03, h0 + 0.02], [W + 0.03, h1 - 0.03], [W - 0.05, h1 - 0.03]]);
  if (!q.clad) p.fill("#2a2c2e", "solid", [[-0.5, 0], [W, 0], [W, low + 0.02], [-0.5, low + 0.02]]); else p.fill(TRIM, "solid", [[-0.5, 0], [W + 0.1, 0], [W + 0.1, low + 0.12], [0.6, low + 0.05], [-0.5, low + 0.05]]);

  /* ---- back ---- */
  p.view(fx, -fy, HALF, SIDE_H + fy * H, HALF, SIDE_H, HALF, HALF);
  p.fill("#ffffff", "paint");
  if (truck) cargoBack(p, q, H);
  else {
    if (q.back) {
      const y0 = T(q.back[1]), y1 = T(q.back[0]), w1 = half(q.back[0]), w0 = half(q.back[1]);
      p.fill("#0c0d0e", "solid", [[0, y0 - 0.005], [w0 - 0.02, y0 - 0.005], [w1 - 0.02, y1], [0, y1]]);
      p.fill(p.grad(y1, y0, GLASS_T, GLASS_B), "glass", [[0, y0 + 0.03], [w0 - 0.09, y0 + 0.03], [w1 - 0.08, y1 - 0.045], [0, y1 - 0.045]]);
      p.rect(0.02, y0 + 0.02, 0.46, y0 + 0.036, 0.005, "#050505", "solid");
    }
    if (q.name === "van") { p.seam([[0.004, 0.55], [0.004, 2.42]], 0.016, 0.9); p.rect(0.14, 1.5, W - 0.2, 2.16, 0.05, "#0c0d0e", "solid"); p.rect(0.17, 1.53, W - 0.23, 2.13, 0.04, p.grad(2.13, 1.53, GLASS_T, GLASS_B), "glass"); p.rect(0.05, 1.2, 0.09, 1.38, 0.01, "#1a1b1c", "solid"); p.seam([[W - 0.06, 0.55], [W - 0.06, 2.4]], 0.01, 0.6); }
    const rx = W - q.rear[2], ym = q.plate;
    p.rect(-0.3, ym - 0.115, 0.27, ym + 0.105, 0.02, "#bfbfbf", "paint"); p.rect(-0.3, ym + 0.09, 0.3, ym + 0.125, 0.01, "#1a1b1c", "solid");
    if (q.name !== "van") p.seam([[0, q.rear[0] - 0.14 > q.clear + 0.3 ? q.rear[0] - 0.2 : q.rear[0] - 0.1], [W - 0.3, q.rear[0] - 0.17], [W - 0.18, q.rear[0]]], 0.011, 0.85);
    if (q.name === "pickup") p.seam([[W - 0.16, 0.74], [W - 0.16, 1.36]], 0.014, 0.9);
    p.fill("#20080a", "solid", [[rx - 0.015, r0 - 0.012], [W + 0.05, r0 - 0.012], [W + 0.05, r1 + 0.015], [rx - 0.01, r1 + 0.01]]);
    p.fill(LENS_R, "solid", [[rx, r0], [W + 0.05, r0], [W + 0.05, r1], [rx, r1]]);
    p.fill("#c81a20", "solid", [[rx + 0.02, (r0 + r1) / 2 + 0.01], [W + 0.05, (r0 + r1) / 2 + 0.01], [W + 0.05, r1 - 0.02], [rx + 0.02, r1 - 0.02]]);
    p.fill("#d9dde0", "solid", [[rx + 0.03, r0 + 0.018], [rx + q.rear[2] * 0.42, r0 + 0.018], [rx + q.rear[2] * 0.42, (r0 + r1) / 2 - 0.012], [rx + 0.03, (r0 + r1) / 2 - 0.012]]);
    p.fill(AMBER, "solid", [[rx + q.rear[2] * 0.5, r0 + 0.018], [rx + q.rear[2] * 0.82, r0 + 0.018], [rx + q.rear[2] * 0.82, (r0 + r1) / 2 - 0.012], [rx + q.rear[2] * 0.5, (r0 + r1) / 2 - 0.012]]);
    if (q.name === "ev") p.fill("#c81a20", "solid", [[-0.3, r1 - 0.03], [rx, r1 - 0.03], [rx, r1 - 0.008], [-0.3, r1 - 0.008]]);
    p.fill(TRIM, "solid", [[-0.5, 0], [W + 0.1, 0], [W + 0.1, q.clear + 0.1 + q.clad * 2.4], [-0.5, q.clear + 0.13 + q.clad * 2.4]]);
    if (!q.clad) p.rect(W - 0.32, 0.42, W - 0.1, 0.455, 0.01, LENS_R, "solid");
  }

  /* ---- from above ---- */
  const tx = (SKIN_W - HALF * 2) / L, ty = HALF / (W + 0.02), O = HALF * 2;
  p.view(tx, ty, O, SIDE_H, O, SIDE_H, SKIN_W - O, HALF);
  p.fill("#ffffff", "paint");
  const [c0, c1] = q.screen, pane = (a: number, b: number, inset: number) => { const xs = steps(a, b, 10); return [[a, 0] as const, ...xs.map((s) => [s, half(s) - inset] as const), [b, 0] as const]; };
  p.fill("#0c0d0e", "solid", pane(c0 - 0.06, c1 + 0.02, 0.0));
  const gr = p.c.createLinearGradient(p.px([c0, 0])[0], 0, p.px([c1, 0])[0], 0); gr.addColorStop(0, GLASS_B); gr.addColorStop(1, GLASS_T);
  p.fill(gr, "glass", pane(c0 + 0.03, c1 - 0.03, 0.055));
  if (q.back) { p.fill("#0c0d0e", "solid", pane(q.back[0] - 0.03, q.back[1] + 0.01, 0.01)); p.fill(gr, "glass", pane(q.back[0] + 0.02, q.back[1] - 0.04, 0.07)); }
  p.seam([[c0 - 0.07, 0], [c0 - 0.09, W * 0.55], [c0 - 0.14, W * 0.83], [0.3, W * 0.8], [0.16, W * 0.5], [0.13, 0]], 0.009, 0.6);
  p.line([[c0 - 0.2, W * 0.42], [0.35, W * 0.36]], 0.03, "#000", null, 0.1);
  if (q.name === "ev") p.rect(c1 + 0.12, 0, q.back![0] - 0.12, half(2.7) - 0.09, 0.05, "#14181a", "glass");
  if ((q.name === "suv" || q.name === "sedan")) p.rect(c1 + 0.16, -0.2, c1 + 0.62, half(2.4) - 0.2, 0.05, "#14181a", "glass");
  if (q.name === "sedan" || q.name === "taxi") p.seam([[q.back![1] + 0.03, 0], [q.back![1] + 0.03, W * 0.72], [L - 0.05, W * 0.74]], 0.009, 0.6);
  if (q.name === "pickup") { p.rect(3.92, -0.2, 5.72, W - 0.13, 0.03, "#17181a", "solid"); for (const s of [4.5, 5.1]) p.line([[s, 0], [s, W - 0.15]], 0.014, "#2b2d30"); }
  if (q.name === "van") for (const s of steps(2.7, 5.5, 5)) p.line([[s, 0], [s, W * 0.7]], 0.03, "#000", null, 0.12);
  p.end();
}

/** the box behind the cab */
function cargo(p: Pen, q: Spec, H: number) {
  const s0 = 2.2, L = q.L;
  if (q.name === "boxTruck") {
    p.fill("#f1f1ee", "solid", [[s0, 0.9], [L, 0.9], [L, H], [s0, H]]);
    p.fill("#d8d9d6", "solid", [[s0, 0.9], [L, 0.9], [L, 1.02], [s0, 1.02]]); p.fill("#c9cbca", "solid", [[s0, H - 0.1], [L, H - 0.1], [L, H], [s0, H]]);
    for (const s of steps(s0 + 0.1, L - 0.05, 9)) p.line([[s, 1.02], [s, H - 0.1]], 0.008, "#000", null, 0.12);
    p.fill("#c4472c", "solid", [[2.7, 1.55], [6.9, 1.55], [6.75, 1.82], [2.85, 1.82]]); p.fill("#23415f", "solid", [[2.95, 1.9], [6.6, 1.9], [6.5, 2.0], [3.05, 2.0]]);
    for (const s of steps(s0 + 0.2, L - 0.2, 6)) p.rect(s - 0.05, 0.94, s + 0.05, 0.975, 0.01, s > L - 0.5 ? LENS_R : "#b4570b", "solid");
  } else if (q.name === "garbage") {
    p.fill("#ffffff", "paint", [[s0, 0.9], [L, 0.9], [L, H], [s0, H]]);
    for (const s of steps(s0 + 0.35, 7.1, 6)) { p.rect(s - 0.05, 1.05, s + 0.05, H - 0.15, 0.01, "#dedede", "paint"); p.line([[s + 0.055, 1.05], [s + 0.055, H - 0.15]], 0.016, "#000", null, 0.35); }
    p.fill("#2f6b45", "solid", [[s0, 1.95], [7.2, 1.95], [7.2, 2.35], [s0, 2.35]]);
    p.seam([[7.25, 0.95], [7.25, 3.3]], 0.03, 0.9);
    for (let i = 0; i < 7; i++) p.fill(i % 2 ? "#e8e4d8" : "#c5281c", "solid", [[7.4 + i * 0.22, 0.95], [7.62 + i * 0.22, 0.95], [7.62 + i * 0.22, 1.08], [7.4 + i * 0.22, 1.08]]);
  } else {
    p.fill("#e06a12", "solid", [[s0, 1.2], [L, 1.2], [L, H], [s0, H]]);
    for (const s of steps(s0 + 0.5, L - 0.4, 6)) { p.rect(s - 0.05, 1.3, s + 0.05, 2.6, 0.01, "#c85c0c", "solid"); p.line([[s + 0.06, 1.3], [s + 0.06, 2.6]], 0.02, "#000", null, 0.4); }
    p.fill("#1a1b1c", "solid", [[s0, 0.9], [L, 0.9], [L, 1.24], [s0, 1.24]]);
  }
}
function cargoBack(p: Pen, q: Spec, H: number) {
  const W = q.W / 2;
  if (q.name === "boxTruck") {
    p.fill("#eceded", "solid"); p.fill("#b9bcbd", "solid", [[W - 0.09, 0.8], [W + 0.1, 0.8], [W + 0.1, H], [W - 0.09, H]]); p.fill("#b9bcbd", "solid", [[0, H - 0.16], [W, H - 0.16], [W, H], [0, H]]);
    for (const y of steps(1.05, H - 0.2, 6)) p.line([[0, y], [W - 0.1, y]], 0.014, "#000", null, 0.25);
    p.rect(-0.1, 1.06, 0.12, 1.12, 0.01, "#4a4d50", "solid");
  } else if (q.name === "garbage") { p.fill("#ffffff", "paint"); p.fill("#101112", "solid", [[0, 1.0], [W * 0.82, 1.0], [W * 0.78, 1.7], [0, 1.7]]); for (let i = 0; i < 6; i++) p.fill(i % 2 ? "#e8e4d8" : "#c5281c", "solid", [[i * 0.21, 1.78], [i * 0.21 + 0.21, 1.78], [i * 0.21 + 0.21, 1.9], [i * 0.21, 1.9]]); p.rect(W - 0.3, H - 0.4, W - 0.08, H - 0.28, 0.02, AMBER, "solid"); }
  else { p.fill("#d8640f", "solid"); p.rect(-0.2, 1.3, W - 0.15, 2.5, 0.02, "#c45a0c", "solid"); }
  p.fill("#1a1b1c", "solid", [[0, 0], [W + 0.1, 0], [W + 0.1, 0.92], [0, 0.92]]);
  p.rect(W - 0.34, q.rear[0], W - 0.06, q.rear[1], 0.015, LENS_R, "solid"); p.rect(W - 0.5, q.rear[0], W - 0.38, q.rear[1], 0.015, "#d9dde0", "solid"); p.rect(W - 0.34, q.rear[0] + 0.015, W - 0.24, q.rear[1] - 0.015, 0.01, AMBER, "solid");
}

function scooter(p: Pen, q: Spec) {
  const H = FRAME[SPECS.indexOf(q)][3], W = q.W / 2, ky = SIDE_H / (H - FLOOR), fx = HALF / (W + 0.02), fy = HALF / (H - FLOOR);
  p.view(SKIN_W / q.L, -ky, 0, ky * H, 0, 0, SKIN_W, SIDE_H); p.fill("#ffffff", "paint"); p.fill("#1a1b1c", "solid", [[0.4, 0.38], [1.9, 0.38], [1.9, 0], [0.4, 0]]); p.seam([[0.95, 0.4], [1.05, 0.7], [1.8, 0.72]], 0.008, 0.7);
  p.view(fx, -fy, 0, SIDE_H + fy * H, 0, SIDE_H, HALF, HALF); p.fill("#ffffff", "paint"); p.disc([0, 0.68], 0.075, "#2b3033", "solid"); p.disc([0, 0.68], 0.06, LENS_H, "solid");
  p.view(fx, -fy, HALF, SIDE_H + fy * H, HALF, SIDE_H, HALF, HALF); p.fill("#ffffff", "paint"); p.rect(-0.1, 0.58, 0.08, 0.68, 0.02, LENS_R, "solid");
  p.view((SKIN_W - HALF * 2) / q.L, HALF / (W + 0.02), HALF * 2, SIDE_H, HALF * 2, SIDE_H, SKIN_W - HALF * 2, HALF); p.fill("#ffffff", "paint"); p.fill("#1a1b1c", "solid", [[0.5, 0], [0.9, 0], [0.9, 1], [0.5, 1]]);
  p.end();
}

/** city bus and school bus, one side at a time */
function bus(p: Pen, q: Spec, left: boolean) {
  const H = FRAME[SPECS.indexOf(q)][3], L = q.L, W = q.W / 2, kx = SKIN_W / L, ky = SIDE_H / (H - FLOOR), city = q.name === "bus";
  const BLUE = "#0f5ea8", y0 = city ? 1.2 : 1.72, y1 = city ? 2.52 : 2.42;
  p.view(kx, -ky, 0, ky * H, 0, 0, SKIN_W, SIDE_H);
  p.fill("#ffffff", "paint");
  const pane = (a: number, b: number, lo = y0, hi = y1) => { p.rect(a, lo, b, hi, 0.05, "#0b0c0d", "solid"); p.rect(a + 0.03, lo + 0.035, b - 0.03, hi - 0.035, 0.035, p.grad(hi, lo, "#39434a", "#151a1d"), "glass"); };
  const door = (a: number, b: number) => { p.rect(a, 0.36, b, 2.6, 0.03, "#0d0e0f", "solid"); const m = (a + b) / 2; for (const [u, v] of [[a, m], [m, b]]) p.rect(u + 0.045, 0.5, v - 0.03, 2.5, 0.03, p.grad(2.5, 0.5, "#39434a", "#14181b"), "glass"); };
  if (city) {
    // blue below in a rising sweep, white above, a dark band of glass
    p.fill(BLUE, "solid", [[0, 0], [L, 0], [L, 1.12], [8.6, 1.12], [6.4, 0.74], [0, 0.74]]);
    p.fill("#0b4a86", "solid", [[0, 0], [L, 0], [L, 0.42], [0, 0.42]]);
    p.rect(0.12, y0 - 0.05, L - 0.9, y1 + 0.05, 0.06, "#101213", "solid");
    pane(0.2, 0.95, 1.05, y1);
    const w = left ? steps(1.05, L - 1.05, 7) : steps(2.35, 5.9, 3);
    for (let i = 0; i + 1 < w.length; i++) pane(w[i], w[i + 1] - 0.02);
    if (!left) { const v = steps(7.4, L - 1.05, 3); for (let i = 0; i + 1 < v.length; i++) pane(v[i], v[i + 1] - 0.02); door(1.02, 2.28); door(5.95, 7.3); }
    p.rect(L - 0.85, 1.3, L - 0.2, 2.4, 0.03, "#d5d8da", "solid"); for (const y of steps(1.4, 2.3, 9)) p.line([[L - 0.8, y], [L - 0.25, y]], 0.03, "#5b6064");
    p.rect(left ? 0.3 : 2.4, y1 - 0.2, left ? 0.9 : 3.5, y1 - 0.05, 0.02, "#120c04", "solid"); p.text("51 ÉDOUARD-M", [left ? 0.6 : 2.95, y1 - 0.125], left ? 0.05 : 0.1, "#e07a10", !left);
    for (const s of [3.9, 9.9]) p.seam([[s, 0.45], [s, 1.1]], 0.012, 0.5);
    p.seam([[0, 2.72], [L, 2.72]], 0.012, 0.3);
  } else {
    const w = steps(1.95, L - 0.35, 11);
    p.rect(1.86, y0 - 0.05, L - 0.25, y1 + 0.06, 0.04, "#111213", "solid");
    for (let i = left ? 0 : 1; i + 1 < w.length; i++) { pane(w[i], w[i + 1] - 0.02); p.line([[w[i] + 0.05, (y0 + y1) / 2], [w[i + 1] - 0.07, (y0 + y1) / 2]], 0.025, "#0b0c0d"); }
    if (!left) door(1.92, 2.74);
    p.text("ÉCOLIERS", [5.6, 2.63], 0.2, "#111", !left);
    p.seam([[1.42, 0.7], [1.42, 1.55]], 0.012, 0.7); p.seam([[0.25, 1.38], [1.42, 1.5]], 0.012, 0.6);
    p.rect(0.5, 0.95, 1.0, 1.2, 0.02, "#1a1b1c", "solid");
  }
  for (const a of wheelsOf(q)) { const r = q.R + 0.1; p.line(steps(0, Math.PI, 20).map((t) => [a + Math.cos(t) * r, q.R + Math.sin(t) * r] as const), 0.03, "#0b0c0d", "solid"); }
  for (const s of steps(0.7, L - 0.5, 4)) p.rect(s - 0.05, 0.66, s + 0.05, 0.7, 0.01, s > L - 1 ? LENS_R : "#b4570b", "solid");

  const fx = HALF / (W + 0.02), fy = HALF / (H - FLOOR);
  p.view(fx, -fy, 0, SIDE_H + fy * H, 0, SIDE_H, HALF, HALF);
  p.fill("#ffffff", "paint");
  if (city) {
    p.fill(BLUE, "solid", [[0, 0], [W + 0.1, 0], [W + 0.1, 0.74], [0, 0.74]]); p.rect(-0.2, 0.36, 0.9, 0.52, 0.02, "#0a0b0c", "solid");
    p.rect(-0.2, 1.08, W + 0.05, 2.95, 0.08, "#0b0c0d", "solid"); p.rect(-0.2, 1.14, W - 0.09, 2.5, 0.07, p.grad(2.5, 1.14, "#3a454c", "#12171a"), "glass"); p.line([[0.0, 1.14], [0.0, 2.5]], 0.03, "#0b0c0d");
    p.rect(-0.2, 2.58, W - 0.22, 2.86, 0.02, "#120c04", "solid");
    // the board is mirrored like everything in this half: dots, not letters
    for (let x = 0.05; x < 0.95; x += 0.05) for (let y = 2.63; y < 2.84; y += 0.05) if (Math.sin(x * 91 + y * 47) > 0.0) p.rect(x - 0.016, y - 0.016, x + 0.016, y + 0.016, 0.01, "#e8780c", "solid");
  } else {
    p.fill("#0b0c0d", "solid", [[0, 1.66], [W - 0.1, 1.66], [W - 0.18, 2.52], [0, 2.52]]); p.fill(p.grad(2.5, 1.7, GLASS_T, GLASS_B), "glass", [[0.02, 1.7], [W - 0.14, 1.7], [W - 0.22, 2.48], [0.02, 2.48]]);
    p.rect(-0.2, 0.86, 0.62, 1.38, 0.05, "#111213", "solid"); for (const y of steps(0.92, 1.32, 5)) p.line([[0, y], [0.58, y]], 0.03, "#5e6265");
    p.rect(W - 0.42, 2.66, W - 0.1, 2.92, 0.03, "#111213", "solid"); p.disc([W - 0.34, 2.79], 0.075, LENS_R, "solid"); p.disc([W - 0.17, 2.79], 0.075, "#c46a10", "solid");
  }
  const lamp = (hx: number, y: number, r: number) => { p.disc([hx, y], r + 0.02, "#2b3033", "solid"); p.disc([hx, y], r, LENS_H, "solid"); };
  lamp(W - 0.2, (q.head[0] + q.head[1]) / 2, 0.085); if (city) lamp(W - 0.42, (q.head[0] + q.head[1]) / 2, 0.075);
  p.rect(W - 0.09, q.head[0], W + 0.05, q.head[1], 0.02, AMBER, "solid");

  p.view(fx, -fy, HALF, SIDE_H + fy * H, HALF, SIDE_H, HALF, HALF);
  p.fill("#ffffff", "paint");
  if (city) { p.fill(BLUE, "solid", [[0, 0], [W + 0.1, 0], [W + 0.1, 1.12], [0, 1.12]]); p.rect(-0.2, 0.5, 0.75, 1.5, 0.03, "#0c5596", "solid"); for (const y of steps(0.95, 1.45, 8)) p.line([[0, y], [0.7, y]], 0.025, "#0a3f70"); p.rect(-0.2, 1.75, W - 0.25, 2.5, 0.05, "#0b0c0d", "solid"); p.rect(-0.2, 1.79, W - 0.29, 2.46, 0.04, p.grad(2.46, 1.79, GLASS_T, GLASS_B), "glass"); p.rect(-0.2, 2.62, 0.4, 2.8, 0.01, "#120c04", "solid"); }
  else { p.rect(-0.2, 0.9, 0.42, 2.5, 0.03, "#0b0c0d", "solid"); p.rect(-0.2, 0.93, 0.39, 2.47, 0.03, "#ffffff", "paint"); for (const [a, b] of [[1.72, 2.4], [1.0, 1.5]]) p.rect(-0.2, a, 0.34, b, 0.04, p.grad(b, a, GLASS_T, GLASS_B), "glass"); p.rect(0.55, 1.75, W - 0.16, 2.35, 0.04, GLASS_B, "glass"); p.disc([W - 0.17, 2.8], 0.08, LENS_R, "solid"); p.disc([W - 0.38, 2.8], 0.08, "#c46a10", "solid"); }
  p.disc([W - 0.14, q.rear[1] - 0.08], 0.085, LENS_R, "solid"); p.disc([W - 0.14, q.rear[1] - 0.28], 0.075, AMBER, "solid"); p.disc([W - 0.14, q.rear[1] + 0.12], 0.06, "#d9dde0", "solid");
  p.rect(W - 0.2, 2.86, W - 0.06, 2.9, 0.01, LENS_R, "solid");

  const tx = (SKIN_W - HALF * 2) / L, ty = HALF / (W + 0.02), O = HALF * 2;
  p.view(tx, ty, O, SIDE_H, O, SIDE_H, SKIN_W - O, HALF);
  p.fill("#ffffff", "paint");
  if (!city) { p.fill("#f4f4f0", "solid", [[2.2, 0], [L, 0], [L, W * 0.8], [2.2, W * 0.8]]); p.fill("#0b0c0d", "solid", [[1.44, 0], [1.8, 0], [1.8, W * 0.86], [1.44, W * 0.86]]); p.fill(GLASS_B, "glass", [[1.47, 0.02], [1.76, 0.02], [1.76, W * 0.8], [1.47, W * 0.8]]); }
  for (const s of steps(city ? 1 : 2.6, L - 0.6, 8)) p.line([[s, 0], [s, W * 0.85]], 0.03, "#000", null, 0.12);
  p.end();
}

/** draw every layer; `size` 1 or ½ */
export function skins(size = 1): THREE.DataArrayTexture {
  const w = SKIN_W * size, h = SKIN_H * size, data = new Uint8Array(w * h * 4 * LAYER_COUNT);
  const canvas = () => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c.getContext("2d", { willReadFrequently: true, alpha: false })!; };
  const c = canvas(), a = canvas();
  c.scale(size, size); a.scale(size, size);
  const put = (layer: number, draw: (p: Pen) => void) => {
    const p = new Pen(c, a);
    draw(p); p.end();
    const rgb = c.getImageData(0, 0, w, h).data, m = a.getImageData(0, 0, w, h).data, o = layer * w * h * 4;
    for (let i = 0; i < rgb.length; i += 4) { data[o + i] = rgb[i]; data[o + i + 1] = rgb[i + 1]; data[o + i + 2] = rgb[i + 2]; data[o + i + 3] = m[i]; }
  };
  SPECS.forEach((q, k) => { const [r, l] = LAYERS[k]; if (q.two) { put(r, (p) => bus(p, q, false)); put(l, (p) => bus(p, q, true)); } else put(r, (p) => (q.single ? scooter : car)(p, q)); });
  const t = new THREE.DataArrayTexture(data, w, h, LAYER_COUNT);
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/** sixteen white plates with blue letters and numbers */
export function plates(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 512; c.height = 256;
  const g = c.getContext("2d")!, L = "ABCEFGHJKLMNPRSTVWXYZ";
  let s = 91; const r = (n: number) => { s = (s * 16807) % 2147483647; return s % n; };
  for (let i = 0; i < 16; i++) {
    const x = (i % 4) * 128, y = Math.floor(i / 4) * 64;
    g.fillStyle = "#e9ebe8"; g.fillRect(x, y, 128, 64);
    g.strokeStyle = "#9aa2ad"; g.lineWidth = 2; g.strokeRect(x + 2, y + 2, 124, 60);
    g.fillStyle = "#1d3b86"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "700 34px Arial, sans-serif";
    g.fillText(`${L[r(21)]}${r(10)}${r(10)} ${L[r(21)]}${L[r(21)]}${L[r(21)]}`, x + 64, y + 35, 112);
    g.fillRect(x + 38, y + 9, 52, 3); g.fillRect(x + 44, y + 55, 40, 2);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
