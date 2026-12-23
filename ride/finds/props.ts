/**
 * The things left lying around near the finds, all modelled here: a cat on a bakery sill, a piano on the
 * sidewalk, hockey in an alley. They mark nothing on the map; they are only there. Metres, foot at the
 * origin, front towards −z, like the street furniture.
 */
import { KIND, MAT, MeshWriter, type Mat, type MeshData, type RGB } from "../core/mesh";
import { block, hoop, lathe, sheet, stamp, tube, type V } from "../build/street/shapes";
import type { Season } from "@/lib/ride/store";
import type { LatLon } from "./list";

type W = MeshWriter;
export interface PropTime { season: Season; minute: number; sunday: boolean }
export interface FindProp {
  key: string;
  at: LatLon;
  /** degrees clockwise from north, the way its front looks */
  heading: number;
  /** metres above the ground, for sills and roofs */
  up?: number;
  /** seen from this far (m) whatever the picture quality: for the few big ones */
  far?: number;
  /** how a loose thing moves; without it the prop is baked with its neighbours */
  move?: "bob" | "swing" | "swim";
  /** missing = always there */
  when?: (t: PropTime) => boolean;
  make: (w: W) => void;
}

/* ---------- shapes ---------- */
const INK: RGB = [30, 30, 32], WOOD: RGB = [158, 112, 72], DARKWOOD: RGB = [92, 60, 40], PINE: RGB = [214, 178, 128], IRON: RGB = [52, 54, 58], STEEL: RGB = [184, 188, 192], BRONZE: RGB = [84, 70, 54];
const CREAM: RGB = [240, 230, 208], RED: RGB = [186, 44, 40], BLUE: RGB = [44, 92, 160], GREEN: RGB = [60, 112, 72], YELLOW: RGB = [232, 184, 60], ORANGE: RGB = [222, 112, 34], WHITE: RGB = [244, 243, 238], SKIN: RGB = [214, 168, 138], PEWTER: RGB = [96, 102, 104];
const T = Math.PI * 2;
const paint = (w: W, c: RGB, layer: Mat = MAT.metalPaint) => w.style(layer, c);
const wood = (w: W, c: RGB = PINE) => w.style(MAT.woodPaint, c);
/** light that only comes on at night; k is its strength */
const glow = (w: W, c: RGB, k = 3) => w.style(MAT.plain, c, { kind: KIND.glow, extra: Math.min(200, Math.round(k * 20)) });
/** an egg: centre, radius, half height, stretched along z by `long` through several rings */
function egg(w: W, x: number, y: number, z: number, rx: number, ry: number, rz = rx, seg = 10, rows = 6) {
  const b = w.n;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) {
    const t = (j / rows) * Math.PI, a = (i / seg) * T, s = Math.sin(t), nx = (Math.cos(a) * s) / rx, ny = -Math.cos(t) / ry, nz = (Math.sin(a) * s) / rz, l = Math.hypot(nx, ny, nz) || 1;
    w.vert(x + Math.cos(a) * s * rx, y - Math.cos(t) * ry, z + Math.sin(a) * s * rz, nx / l, ny / l, nz / l, a * rx, t * ry);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const p = b + j * (seg + 1) + i, q = p + seg + 1; w.tri(p, q, q + 1).tri(p, q + 1, p + 1); }
}
/** a coil lying flat */
const ring = (w: W, x: number, y: number, z: number, R: number, r: number, seg = 14, t = 6) => { const p: V[] = []; for (let k = 0; k <= seg; k++) p.push([x + Math.cos((k / seg) * T) * R, y, z + Math.sin((k / seg) * T) * R]); tube(w, p, r, t); };
const legs = (w: W, x: number, z: number, h: number, r = 0.018, cx = 0, cz = 0) => { for (const a of [-1, 1]) for (const b of [-1, 1]) w.bar([cx + a * x, 0, cz + b * z], [cx + a * x * 0.92, h, cz + b * z * 0.92], r, 5); };
/** a plain wooden chair at (x, z), its back towards +z turned by yaw */
function chair(w: W, x: number, z: number, yaw = 0, c: RGB = WOOD) {
  const k = Math.cos(yaw), s = Math.sin(yaw), p = (a: number, y: number, b: number): V => [x + a * k - b * s, y, z + a * s + b * k];
  wood(w, c); block(w, x, 0.43, z, 0.42, 0.035, 0.42, yaw);
  for (const a of [-0.18, 0.18]) { w.bar(p(a, 0, -0.18), p(a, 0.43, -0.18), 0.018, 5); w.bar(p(a, 0, 0.19), p(a, 0.92, 0.24), 0.019, 5); w.bar(p(a, 0.18, -0.18), p(a, 0.18, 0.19), 0.011, 4); }
  for (const y of [0.62, 0.74, 0.87]) w.bar(p(-0.18, y, 0.215), p(0.18, y, 0.225), 0.02, 5);
}
function stool(w: W, x: number, z: number, h = 0.62, c: RGB = WOOD) { wood(w, c); lathe(w, x, h - 0.04, z, [0, 0, 0.17, 0, 0.17, 0.04, 0, 0.045], 12, true); legs(w, 0.13, 0.13, h - 0.03, 0.015, x, z); ring(w, x, h * 0.35, z, 0.17, 0.009, 10, 4); }
/** an open slatted crate; returns the height of its floor */
function crate(w: W, x: number, z: number, sx = 0.6, sy = 0.32, sz = 0.42, yaw = 0, y = 0, c: RGB = PINE) {
  wood(w, c); block(w, x, y, z, sx, 0.03, sz, yaw);
  const k = Math.cos(yaw), s = Math.sin(yaw), at = (a: number, b: number): [number, number] => [x + a * k - b * s, z + a * s + b * k];
  for (let i = 0; i < 3; i++) { const yy = y + 0.03 + (i * (sy - 0.03)) / 3, h = (sy - 0.03) / 3 - 0.02; for (const e of [-1, 1]) { const [ax, az] = at(0, (e * sz) / 2), [bx, bz] = at((e * sx) / 2, 0); block(w, ax, yy, az, sx, h, 0.016, yaw, ""); block(w, bx, yy, bz, 0.016, h, sz, yaw, ""); } }
  for (const a of [-1, 1]) for (const b of [-1, 1]) { const [px, pz] = at(a * (sx / 2 - 0.02), b * (sz / 2 - 0.02)); block(w, px, y, pz, 0.03, sy, 0.03, yaw); }
}
/** letters would be a brand: a blank painted board is enough */
const board = (w: W, x: number, y: number, z: number, sx: number, sy: number, c: RGB) => { wood(w, c); block(w, x, y, z, sx, sy, 0.03); };
/** hangs or leans: a bar with a flat blade, for hockey sticks */
function stick(w: W, x: number, z: number, yaw: number, y = 0.02, c: RGB = PINE) {
  const s = Math.sin(yaw), k = Math.cos(yaw), e: V = [x + s * 1.35, y, z - k * 1.35]; wood(w, c); w.bar([x, y + 0.01, z], e, 0.014, 4);
  paint(w, INK, MAT.rubber); block(w, e[0] + k * 0.14, y - 0.005, e[2] + s * 0.14, 0.3, 0.05, 0.02, yaw);
}
interface Dress { coat: RGB; legs: RGB; skin?: RGB; hat?: RGB | null; hair?: RGB; mat?: Mat }
/** a person in few triangles: `sit` is the height of the seat (0 = standing); hands go where told, relative to the feet */
function figure(w: W, d: Dress, hands: [V, V], sit = 0, k = 1, x = 0, z = 0) {
  const m = d.mat ?? MAT.plain, hip = sit ? sit + 0.1 : 0.86 * k, o = (a: number, y: number, b: number): V => [x + a, y, z + b], skin = d.skin ?? SKIN, shoulder = hip + 0.5 * k;
  w.style(m, d.legs);
  for (const s of [-1, 1]) {
    const knee = sit ? o(s * 0.13, sit + 0.1, -0.42 * k) : o(s * 0.1 * k, 0.46 * k, -0.03);
    w.bar(o(s * 0.09 * k, hip, 0), knee, 0.075 * k, 7); w.bar(knee, sit ? o(s * 0.14, 0.05, -0.4 * k) : o(s * 0.11 * k, 0.05, 0.02), 0.058 * k, 7);
    egg(w, knee[0], knee[1], knee[2], 0.067 * k, 0.067 * k, 0.067 * k, 7, 4);
    egg(w, x + s * 0.12 * k, 0.05, z + (sit ? -0.46 * k : -0.05), 0.05 * k, 0.05 * k, 0.12 * k, 7, 4);
  }
  w.style(m, d.coat); lathe(w, x, hip - 0.14 * k, z, [0, 0, 0.17 * k, 0.02, 0.175 * k, 0.16 * k, 0.155 * k, 0.34 * k, 0.185 * k, 0.54 * k, 0.15 * k, 0.65 * k, 0.05 * k, 0.7 * k, 0, 0.71 * k], 10);
  hands.forEach((h, i) => {
    const s = i ? 1 : -1, a = o(s * 0.19 * k, shoulder, 0), e = o((s * 0.25 * k + h[0]) / 2 + s * 0.08 * k, (shoulder + h[1]) / 2 - 0.09 * k, h[2] / 2 + 0.05);
    w.style(m, d.coat); egg(w, a[0] - s * 0.03 * k, a[1] + 0.01 * k, a[2], 0.085 * k, 0.06 * k, 0.075 * k, 8, 5); w.bar(a, e, 0.05 * k, 6); w.bar(e, o(...h), 0.042 * k, 6); egg(w, e[0], e[1], e[2], 0.05 * k, 0.05 * k, 0.05 * k, 6, 4);
    w.style(m, skin); egg(w, x + h[0], h[1], z + h[2], 0.045 * k, 0.055 * k, 0.045 * k, 6, 4);
  });
  const top = hip + 0.76 * k; w.style(m, skin); w.bar(o(0, hip + 0.5 * k, 0), o(0, top, -0.01), 0.05 * k, 7); egg(w, x, top, z - 0.015, 0.088 * k, 0.118 * k, 0.102 * k, 10, 7); egg(w, x, top - 0.015 * k, z - 0.12 * k, 0.014 * k, 0.022 * k, 0.018 * k, 5, 3);
  if (d.hair) { w.style(m, d.hair); egg(w, x, top + 0.03 * k, z + 0.02 * k, 0.096 * k, 0.105 * k, 0.1 * k, 9, 6); }
  if (d.hat) { w.style(m, d.hat); lathe(w, x, top + 0.035 * k, z, [0.1 * k, 0, 0.108 * k, 0.03, 0.09 * k, 0.09 * k, 0.03 * k, 0.125 * k, 0, 0.13 * k], 9); egg(w, x, top + 0.18 * k, z, 0.03 * k, 0.03 * k, 0.03 * k, 6, 4); }
}
/** sitting dog or cat: muzzle length tells which */
function pet(w: W, c: RGB, x: number, y: number, z: number, k: number, dog: boolean, chest: RGB = c, layer: Mat = MAT.plain) {
  w.style(layer, c); egg(w, x, y + 0.14 * k, z + 0.07 * k, 0.105 * k, 0.14 * k, 0.14 * k); egg(w, x, y + 0.24 * k, z - 0.01 * k, 0.085 * k, 0.17 * k, 0.09 * k);
  const hy = y + (dog ? 0.45 : 0.41) * k, hz = z - 0.06 * k; egg(w, x, hy, hz, 0.08 * k, 0.075 * k, 0.085 * k, 10, 6);
  for (const s of [-1, 1]) {
    w.bar([x + s * 0.05 * k, y + 0.22 * k, z - 0.07 * k], [x + s * 0.05 * k, y + 0.02 * k, z - 0.1 * k], 0.026 * k, 6); egg(w, x + s * 0.05 * k, y + 0.02 * k, z - 0.12 * k, 0.028 * k, 0.02 * k, 0.045 * k, 6, 4); egg(w, x + s * 0.095 * k, y + 0.07 * k, z + 0.04 * k, 0.05 * k, 0.07 * k, 0.1 * k, 7, 4);
    if (dog) egg(w, x + s * 0.085 * k, hy - 0.005 * k, hz + 0.015 * k, 0.018 * k, 0.065 * k, 0.04 * k, 6, 4);
    else lathe(w, x + s * 0.045 * k, hy + 0.045 * k, hz + 0.005 * k, [0.034 * k, 0, 0, 0.075 * k], 4);
  }
  const m = dog ? 0.075 : 0.035; egg(w, x, hy - 0.02 * k, hz - (0.05 + m / 2) * k, 0.036 * k, 0.03 * k, (0.03 + m) * k, 8, 5);
  tube(w, dog ? [[x, y + 0.07 * k, z + 0.19 * k], [x + 0.08 * k, y + 0.1 * k, z + 0.27 * k], [x + 0.12 * k, y + 0.2 * k, z + 0.28 * k]] : [[x, y + 0.03 * k, z + 0.19 * k], [x + 0.13 * k, y + 0.03 * k, z + 0.17 * k], [x + 0.18 * k, y + 0.03 * k, z + 0.04 * k], [x + 0.13 * k, y + 0.035 * k, z - 0.08 * k]], 0.022 * k, 6);
  if (layer !== MAT.plain) return;
  w.style(layer, chest); egg(w, x, y + 0.27 * k, z - 0.065 * k, 0.05 * k, 0.1 * k, 0.045 * k, 7, 5);
  w.style(layer, INK); egg(w, x, hy - 0.008 * k, hz - (0.085 + m) * k + (dog ? -0.002 : 0.012) * k, 0.013 * k, 0.01 * k, 0.012 * k, 6, 4); for (const s of [-1, 1]) egg(w, x + s * 0.032 * k, hy + 0.022 * k, hz - 0.074 * k, 0.012 * k, 0.013 * k, 0.01 * k, 6, 4);
}
function pumpkin(w: W, x: number, z: number, r: number, face = false, y = 0) {
  paint(w, ORANGE, MAT.plain); for (let k = 0; k < 7; k++) { const a = (k / 7) * T; egg(w, x + Math.cos(a) * r * 0.42, y + r * 0.78, z + Math.sin(a) * r * 0.42, r * 0.58, r * 0.78, r * 0.58, 7, 6); }
  paint(w, [96, 116, 60], MAT.plain); w.bar([x, y + r * 1.4, z], [x + r * 0.18, y + r * 1.85, z - r * 0.1], r * 0.1, 5);
  if (!face) return;
  glow(w, [255, 176, 70], 4); const f = z - r * 1.03, e = (cx: number, cy: number, s: number) => { w.quad([cx + s, y + cy - s, f], [cx - s, y + cy - s, f], [cx, y + cy + s, f + 0.01], [cx, y + cy + s, f + 0.01]); };
  e(x - r * 0.36, r * 1.02, r * 0.19); e(x + r * 0.36, r * 1.02, r * 0.19);
  for (let k = -2; k <= 2; k++) e(x + k * r * 0.21, r * (0.52 + Math.abs(k) * 0.07), r * 0.12);
}
const bagel = (w: W, x: number, y: number, z: number) => { w.style(MAT.plain, [206, 146, 78]); ring(w, x, y, z, 0.042, 0.021, 9, 6); };
function books(w: W, x: number, y: number, z: number, n: number) { const C: RGB[] = [RED, BLUE, CREAM, GREEN, YELLOW, INK]; for (let i = 0; i < n; i++) { const h = 0.03 + ((i * 7) % 3) * 0.012, yaw = ((i * 37) % 11) * 0.06 - 0.3; wood(w, C[i % 6]); block(w, x, y, z, 0.24, h, 0.17, yaw, ""); w.style(MAT.plain, CREAM); block(w, x, y + 0.005, z, 0.243, h - 0.01, 0.16, yaw, "tb"); y += h; } }
function guitar(w: W, x: number, y: number, z: number, lean: number) {
  const at = (h: number, d = 0): V => [x, y + h, z + h * lean + d];
  w.style(MAT.woodPaint, [204, 142, 72]); egg(w, x, y + 0.2, z + 0.2 * lean, 0.19, 0.2, 0.05, 14, 8); egg(w, x, y + 0.42, z + 0.42 * lean, 0.14, 0.16, 0.048, 14, 8);
  w.style(MAT.plain, INK); egg(w, x, y + 0.34, z + 0.34 * lean - 0.043, 0.045, 0.045, 0.008, 12, 4); wood(w, DARKWOOD); w.bar(at(0.42, -0.045), at(0.98, -0.02), 0.024, 5); w.bar(at(0.98, -0.02), at(1.12, -0.01), 0.034, 5); block(w, x, y + 0.13, z + 0.13 * lean - 0.055, 0.12, 0.018, 0.02);
}
/** the Montréal alley net: pipe frame and mesh, mouth towards −z */
function net(w: W, x: number, z: number, yaw: number) {
  const k = Math.cos(yaw), s = Math.sin(yaw), p = (a: number, y: number, b: number): V => [x + a * k - b * s, y, z + a * s + b * k];
  paint(w, RED); tube(w, [p(-0.8, 0, 0), p(-0.8, 1.05, 0), p(0.8, 1.05, 0), p(0.8, 0, 0)], 0.028, 6); tube(w, [p(-0.8, 0.03, 0), p(-0.7, 0.03, 0.6), p(0.7, 0.03, 0.6), p(0.8, 0.03, 0)], 0.02, 5); for (const a of [-1, 1]) w.bar(p(a * 0.8, 1.05, 0), p(a * 0.7, 0.03, 0.6), 0.016, 5);
  w.style(MAT.plain, WHITE); for (let i = 1; i < 11; i++) { const a = -0.8 + i * 0.16; w.bar(p(a, 1.05, 0), p(a * 0.88, 0.03, 0.6), 0.004, 3); } for (let i = 1; i < 7; i++) { const t = i / 7; w.bar(p(-0.8 + t * 0.1, 1.05 - t * 1.02, t * 0.6), p(0.8 - t * 0.1, 1.05 - t * 1.02, t * 0.6), 0.004, 3); }
}
function drum(w: W, x: number, z: number, k = 1, c: RGB = WOOD) { w.style(MAT.woodPaint, c); lathe(w, x, 0, z, [0.13 * k, 0, 0.09 * k, 0.2 * k, 0.085 * k, 0.26 * k, 0.16 * k, 0.42 * k, 0.18 * k, 0.56 * k, 0.175 * k, 0.6 * k], 14); w.style(MAT.plain, CREAM); lathe(w, x, 0.6 * k, z, [0.175 * k, 0, 0, 0.004], 14); w.style(MAT.plain, RED); ring(w, x, 0.5 * k, z, 0.172 * k, 0.009, 14, 4); }
const skate = (w: W, x: number, z: number, yaw: number) => { const s = Math.sin(yaw), c = Math.cos(yaw); w.style(MAT.plain, INK); egg(w, x + s * 0.05, 0.1, z - c * 0.05, 0.045, 0.045, 0.045, 7, 5); lathe(w, x - s * 0.07, 0.07, z + c * 0.07, [0.045, 0, 0.05, 0.05, 0.052, 0.2, 0.045, 0.2], 8); block(w, x, 0.065, z, 0.08, 0.06, 0.26, yaw); w.style(MAT.metalPaint, STEEL); block(w, x, 0, z, 0.006, 0.065, 0.29, yaw); };
const flower = (w: W, x: number, y: number, z: number, c: RGB, h = 0.35) => { w.style(MAT.plain, [70, 120, 60]); w.bar([x * 0.3, y, z * 0.3], [x, y + h, z], 0.005, 3); w.style(MAT.plain, c); egg(w, x, y + h, z, 0.036, 0.024, 0.036, 6, 4); };
function duck(w: W, x: number, z: number, k: number, body: RGB, head: RGB) {
  w.style(MAT.plain, body); egg(w, x, 0.05 * k, z, 0.1 * k, 0.085 * k, 0.19 * k, 9, 6); egg(w, x, 0.12 * k, z + 0.17 * k, 0.04 * k, 0.03 * k, 0.07 * k, 6, 4); w.bar([x, 0.09 * k, z - 0.12 * k], [x, 0.23 * k, z - 0.16 * k], 0.034 * k, 6);
  w.style(MAT.plain, head); egg(w, x, 0.25 * k, z - 0.17 * k, 0.046 * k, 0.05 * k, 0.06 * k, 8, 5); w.style(MAT.plain, YELLOW); egg(w, x, 0.24 * k, z - 0.25 * k, 0.022 * k, 0.011 * k, 0.04 * k, 6, 4);
}
const HOT: RGB = [255, 150, 60];
const winter = (t: PropTime) => t.season === "winter", autumn = (t: PropTime) => t.season === "autumn", summer = (t: PropTime) => t.season === "summer", mild = (t: PropTime) => t.season !== "winter";
const dark = (t: PropTime) => t.minute > 1050 || t.minute < 390;
/** warm Sundays, from half past ten until dusk */
const drumming = (t: PropTime) => t.sunday && mild(t) && t.minute >= 630 && t.minute < 1140;

/* ---------- where they are ---------- */
export const PROPS: FindProp[] = [
  { key: "pickles", at: [45.516109, -73.57772], heading: 31, make: (w) => {
    for (const [x, z] of [[-0.35, 0], [0.4, 0.05]]) { w.style(MAT.wood, [190, 150, 110]); lathe(w, x, 0, z, [0.24, 0, 0.29, 0.22, 0.31, 0.4, 0.29, 0.58, 0.24, 0.8, 0.21, 0.8, 0.21, 0.7], 14); paint(w, IRON); for (const [y, r] of [[0.1, 0.268], [0.28, 0.302], [0.52, 0.302], [0.7, 0.268]]) ring(w, x, y, z, r, 0.012, 14, 4); paint(w, [84, 104, 62]); lathe(w, x, 0.71, z, [0.21, 0, 0, 0.004], 14); w.style(MAT.plain, [106, 134, 58]); for (let k = 0; k < 6; k++) egg(w, x + Math.cos(k * 1.9) * 0.1, 0.715, z + Math.sin(k * 1.9) * 0.1, 0.028, 0.026, 0.07, 6, 4); }
  } },
  { key: "hat", at: [45.516936, -73.57755], heading: 130, make: (w) => {
    chair(w, 0, 0, 0, DARKWOOD); w.style(MAT.plain, [58, 56, 60]); lathe(w, 0, 0.47, -0.02, [0.19, 0.012, 0.185, 0, 0.1, 0.004, 0.102, 0.075, 0.09, 0.125, 0.05, 0.115, 0, 0.1], 16); w.style(MAT.plain, INK); lathe(w, 0, 0.476, -0.02, [0.106, 0, 0.106, 0.034], 16); books(w, 0.5, 0, 0.05, 3);
  } },
  { key: "chess", at: [45.516367, -73.57063], heading: 212, when: mild, make: (w) => {
    w.style(MAT.concrete, [225, 222, 214]); lathe(w, 0, 0, 0, [0.28, 0, 0.28, 0.05, 0.09, 0.08, 0.09, 0.68, 0.3, 0.72], 12, true); block(w, 0, 0.72, 0, 0.8, 0.06, 0.8, 0, "");
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { w.style(MAT.plain, (i + j) % 2 ? [70, 58, 50] : CREAM); const x = -0.24 + i * 0.06, z = -0.24 + j * 0.06; w.quad([x, 0.783, z + 0.06], [x + 0.06, 0.783, z + 0.06], [x + 0.06, 0.783, z], [x, 0.783, z]); }
    // a game somebody walked away from
    const men: Array<[number, number, number, 0 | 1]> = [[4, 7, 0.1, 0], [3, 5, 0.085, 0], [0, 6, 0.05, 0], [1, 6, 0.05, 0], [5, 6, 0.05, 0], [6, 6, 0.05, 0], [4, 4, 0.05, 0], [0, 7, 0.065, 0], [6, 0, 0.1, 1], [5, 3, 0.075, 1], [5, 1, 0.05, 1], [6, 1, 0.05, 1], [7, 2, 0.05, 1], [2, 3, 0.05, 1], [3, 0, 0.065, 1]];
    for (const [i, j, h, b] of men) { w.style(MAT.woodPaint, b ? [56, 40, 32] : [230, 206, 160]); lathe(w, -0.21 + i * 0.06, 0.784, -0.21 + j * 0.06, [0.019, 0, 0.019, 0.008, 0.009, 0.018, 0.008, h * 0.7, 0.014, h * 0.8, 0.012, h, 0, h + 0.006], 7); }
    for (const z of [-0.72, 0.72]) { w.style(MAT.concrete, [225, 222, 214]); lathe(w, 0, 0, z, [0.16, 0, 0.14, 0.38, 0.19, 0.4, 0.19, 0.46, 0, 0.46], 12, true); }
  } },
  { key: "piano", at: [45.52473, -73.582108], heading: 302, when: mild, make: (w) => {
    const c: RGB = [52, 128, 140]; wood(w, c); block(w, 0, 0, 0.12, 1.5, 1.22, 0.36); block(w, 0, 1.22, 0.1, 1.56, 0.035, 0.42, 0, ""); block(w, 0, 0.6, -0.17, 1.5, 0.12, 0.28, 0, ""); for (const x of [-0.72, 0.72]) { block(w, x, 0, -0.27, 0.07, 0.62, 0.07); block(w, x, 0.72, -0.16, 0.06, 0.08, 0.26); }
    w.style(MAT.plain, WHITE); block(w, 0, 0.72, -0.2, 1.3, 0.022, 0.16); w.style(MAT.plain, INK); for (let k = 0; k < 36; k++) if (![2, 6].includes(k % 7)) block(w, -0.615 + k * 0.0355, 0.742, -0.165, 0.016, 0.014, 0.09); for (let k = 1; k < 37; k++) block(w, -0.65 + k * 0.0355, 0.7425, -0.2, 0.003, 0.001, 0.16);
    // painted by whoever lives nearby
    for (const [x, y, r, q] of [[-0.45, 1.0, 0.13, YELLOW], [0.1, 1.04, 0.1, RED], [0.5, 0.93, 0.15, CREAM], [-0.3, 0.32, 0.16, ORANGE], [0.35, 0.3, 0.14, YELLOW]] as Array<[number, number, number, RGB]>) for (let k = 0; k < 6; k++) { w.style(MAT.plain, q); egg(w, x + Math.cos(k * 1.047) * r * 0.55, y + Math.sin(k * 1.047) * r * 0.55, -0.062, r * 0.3, r * 0.3, 0.004, 7, 4); if (!k) { w.style(MAT.plain, DARKWOOD); egg(w, x, y, -0.064, r * 0.28, r * 0.28, 0.005, 7, 4); } }
    paint(w, [198, 160, 80]); for (const x of [-0.1, 0, 0.1]) block(w, x, 0.06, -0.1, 0.05, 0.015, 0.1); wood(w, DARKWOOD); block(w, 0, 0.46, -0.72, 0.75, 0.05, 0.32, 0, ""); legs(w, 0.32, 0.12, 0.46, 0.02, 0, -0.72);
  } },
  { key: "eight-chairs", at: [45.521591, -73.570193], heading: 6, make: (w) => {
    const seat: Array<(x: number, z: number) => void> = [
      (x, z) => hoop(w, x, 0.68, z, 0.2, 0.014, 0, 1, 18, 5), (x, z) => lathe(w, x, 0.46, z, [0.03, 0, 0.03, 0.1, 0.14, 0.26, 0.13, 0.26, 0, 0.08], 12), (x, z) => { for (let k = 0; k < 4; k++) block(w, x + (k % 2 ? 0.075 : -0.075), 0.47, z + (k > 1 ? 0.075 : -0.075), 0.14, 0.025, 0.14, k === 2 ? 0.25 : 0); },
      (x, z) => { const p: V[] = []; for (let k = 0; k <= 26; k++) p.push([x + Math.cos(k * 0.5) * 0.012 * (k + 2) * 0.55, 0.475, z + Math.sin(k * 0.5) * 0.012 * (k + 2) * 0.55]); tube(w, p, 0.012, 5); },
    ];
    for (let k = 0; k < 8; k++) { const a = (k / 8) * T + 0.2, R = k % 2 ? 1.75 : 1.45, x = Math.cos(a) * R, z = Math.sin(a) * R; chair(w, x, z, a - Math.PI / 2, [104, 98, 88]); paint(w, [150, 138, 112]); seat[k % 4](x, z); }
  } },
  { key: "whale", at: [45.52524, -73.56988], heading: 230, far: 190, make: (w) => {
    const c: RGB = [74, 132, 178]; w.style(MAT.plain, c); const p: Array<[number, number, number]> = [[-2.1, 0.62, 0.35], [-1.9, 0.78, 0.7], [-1.2, 0.95, 1.02], [-0.2, 0.98, 1.08], [0.8, 0.85, 0.86], [1.7, 0.7, 0.5], [2.4, 0.85, 0.24], [2.8, 1.15, 0.12]]; const b = w.n, S = 16;
    p.forEach(([z, y, r], i) => { const q = p[Math.max(0, i - 1)], n = p[Math.min(p.length - 1, i + 1)], sl = -(n[2] - q[2]) / (n[0] - q[0] || 1); for (let k = 0; k <= S; k++) { const a = (k / S) * T, cs = Math.cos(a), sn = Math.sin(a), l = Math.hypot(1, sl); w.style(MAT.plain, sn < -0.45 ? [214, 226, 232] : c); w.vert(cs * r, Math.max(0.02, y + sn * r * 0.92), z, cs / l, sn / l, sl / l, a, z); } });
    for (let i = 0; i + 1 < p.length; i++) for (let k = 0; k < S; k++) { const j = b + i * (S + 1) + k; w.tri(j, j + 1, j + S + 2).tri(j, j + S + 2, j + S + 1); }
    w.style(MAT.plain, c); egg(w, 0, 0.62, -2.08, 0.36, 0.32, 0.12); for (const s of [-1, 1]) { egg(w, s * 0.42, 1.22, 3.0, 0.46, 0.055, 0.22); egg(w, s * 1.18, 0.35, -0.5, 0.42, 0.06, 0.2); } w.style(MAT.plain, INK); for (const s of [-1, 1]) egg(w, s * 0.83, 0.85, -1.62, 0.05, 0.05, 0.05, 8, 5);
    w.style(MAT.plain, [232, 242, 246]); for (let k = 0; k < 6; k++) { const a = (k / 6) * T, x = Math.cos(a), z = Math.sin(a); tube(w, [[0, 1.98, -0.7], [x * 0.1, 2.5, -0.7 + z * 0.1], [x * 0.3, 2.62, -0.7 + z * 0.3], [x * 0.42, 2.38, -0.7 + z * 0.42]], 0.022, 5); }
  } },
  { key: "sailboat", at: [45.523889, -73.569698], heading: 60, move: "bob", when: mild, make: (w) => {
    w.style(MAT.woodPaint, RED); egg(w, 0, 0.04, 0, 0.13, 0.1, 0.42, 12, 7); wood(w, PINE); egg(w, 0, 0.1, 0, 0.115, 0.045, 0.38, 12, 5); w.bar([0, 0.1, -0.05], [0, 1.02, -0.05], 0.011, 5); w.bar([0, 0.2, -0.05], [0, 0.2, 0.42], 0.009, 5);
    w.style(MAT.plain, WHITE); for (const s of [1, -1]) { const q = w.n; w.vert(0.002 * s, 0.22, -0.03, s, 0, 0, 0, 0); w.vert(0.05 + 0.002 * s, 0.22, 0.4, s, 0, 0, 1, 0); w.vert(0.002 * s, 0.98, -0.03, s, 0, 0, 0, 1); w.vert(0.002 * s, 0.2, -0.4, s, 0, 0, 0, 0); w.vert(0.03 + 0.002 * s, 0.2, -0.08, s, 0, 0, 1, 0); w.vert(0.002 * s, 0.86, -0.07, s, 0, 0, 1, 1); for (const o of [0, 3]) if (s > 0) w.tri(q + o, q + o + 2, q + o + 1); else w.tri(q + o, q + o + 1, q + o + 2); }
  } },
  { key: "jack-o-lanterns", at: [45.520092, -73.576398], heading: 303, when: autumn, make: (w) => { pumpkin(w, -0.32, 0, 0.17, true); pumpkin(w, 0.1, 0.08, 0.23, true); pumpkin(w, 0.52, -0.06, 0.13); } },
  { key: "parking-chair", at: [45.520092, -73.576398], heading: 303, when: winter, make: (w) => { chair(w, -0.2, 0, 0.3, [176, 70, 60]); wood(w, PINE); w.bar([0.42, 0.25, 0], [0.5, 1.28, 0.12], 0.016, 6); paint(w, BLUE); block(w, 0.4, 0.0, -0.03, 0.42, 0.36, 0.03); block(w, 0.4, 0, -0.08, 0.42, 0.02, 0.12); } },
  { key: "geraniums", at: [45.520092, -73.576398], heading: 303, when: summer, make: (w) => { for (const [x, k] of [[-0.35, 1], [0, 0.8], [0.4, 1.15]]) { w.style(MAT.plain, [184, 98, 66]); lathe(w, x, 0, 0, [0.09 * k, 0, 0.13 * k, 0.2 * k, 0.15 * k, 0.2 * k, 0.15 * k, 0.24 * k, 0.12 * k, 0.24 * k, 0, 0.21 * k], 12); w.style(MAT.plain, [64, 116, 56]); egg(w, x, 0.32 * k, 0, 0.16 * k, 0.12 * k, 0.15 * k, 8, 5); w.style(MAT.plain, [208, 52, 48]); for (let i = 0; i < 7; i++) egg(w, x + Math.cos(i * 2.4) * 0.11 * k, (0.4 + 0.03 * (i % 3)) * k, Math.sin(i * 2.4) * 0.1 * k, 0.034, 0.028, 0.034, 6, 4); } } },
  { key: "drummers", at: [45.514448, -73.584218], heading: 33, when: drumming, make: (w) => {
    const who: Dress[] = [{ coat: [176, 74, 52], legs: [66, 74, 96], hair: [40, 32, 28] }, { coat: [66, 110, 96], legs: [120, 108, 88], skin: [120, 82, 60], hat: [220, 180, 70] }, { coat: [226, 214, 190], legs: [70, 66, 62], hair: [120, 84, 50] }, { coat: [90, 78, 130], legs: [48, 52, 60], skin: [168, 118, 88], hair: [24, 22, 22] }, { coat: [216, 168, 62], legs: [88, 60, 50], hair: [200, 196, 190] }];
    who.forEach((d, i) => { const q = new MeshWriter(), h = 0.62 + (i % 2) * 0.12; stool(q, 0, 0, 0.45); figure(q, d, [[-0.09, h + 0.03, -0.45], [0.1, h + (i % 3) * 0.12, -0.42]], 0.45); drum(q, 0, -0.5, h / 0.6, [WOOD, DARKWOOD, [150, 84, 48]][i % 3] as RGB); const a = (i - 2) * 0.62; stamp(w, q.finish(), Math.sin(a) * 2.3, 0, 2.3 - Math.cos(a) * 2.3 + 0.2, a + Math.PI * 0); });
  } },
  { key: "drums", at: [45.514448, -73.584218], heading: 33, when: (t) => mild(t) && !drumming(t), make: (w) => { drum(w, -0.3, 0); drum(w, 0.2, 0.15, 0.8, DARKWOOD); w.style(MAT.plain, [70, 110, 128]); ring(w, 0.65, 0.05, -0.1, 0.2, 0.05, 14, 6); } },
  { key: "hitching-post", at: [45.52008, -73.586508], heading: 122, make: (w) => {
    paint(w, [34, 46, 42]); lathe(w, 0, 0, 0, [0.13, 0, 0.13, 0.05, 0.07, 0.1, 0.05, 0.16, 0.045, 0.9, 0.07, 0.94, 0.05, 0.98], 10); egg(w, 0, 1.12, -0.03, 0.06, 0.13, 0.08, 9, 6); egg(w, 0, 1.08, -0.15, 0.045, 0.055, 0.11, 8, 5); for (const s of [-1, 1]) lathe(w, s * 0.035, 1.22, 0, [0.02, 0, 0, 0.07], 5);
    hoop(w, 0, 0.98, -0.23, 0.05, 0.008, 0, 1, 12, 5); wood(w, DARKWOOD); lathe(w, 0.55, 0, 0.05, [0.16, 0, 0.19, 0.3, 0.17, 0.3, 0.15, 0.06, 0, 0.06], 12); w.style(MAT.plain, [96, 132, 150]); lathe(w, 0.55, 0.22, 0.05, [0.165, 0, 0, 0.003], 12);
  } },
  { key: "fire-dog", at: [45.522906, -73.59272], heading: 32, make: (w) => {
    pet(w, WHITE, -0.35, 0, 0, 1.25, true); w.style(MAT.plain, INK); for (const [x, y, z] of [[0.115, 0.2, 0.08], [-0.12, 0.14, 0.05], [0.07, 0.36, -0.06], [-0.085, 0.33, 0], [0.085, 0.6, -0.08], [-0.05, 0.62, -0.1], [0.12, 0.1, 0.16]]) egg(w, -0.35 + x, y, z, 0.026, 0.026, 0.026, 6, 4);
    paint(w, [196, 154, 66]); lathe(w, 0.35, 0.72, 0, [0.2, 0, 0.19, 0.03, 0.12, 0.12, 0.1, 0.22, 0.05, 0.27, 0, 0.28], 14); egg(w, 0.35, 0.72, 0, 0.04, 0.05, 0.04, 7, 5); paint(w, RED); for (const s of [-1, 1]) w.bar([0.35 + s * 0.24, 0, 0], [0.35 + s * 0.24, 1.08, 0], 0.025, 6); w.bar([0.09, 1.06, 0], [0.61, 1.06, 0], 0.028, 6); block(w, 0.35, 0, 0, 0.7, 0.05, 0.3);
    w.style(MAT.plain, [206, 190, 150]); for (let k = 0; k < 3; k++) ring(w, 0.95, 0.04 + k * 0.07, 0, 0.2, 0.036, 14, 6);
  } },
  { key: "special", at: [45.523428, -73.594765], heading: 304, make: (w) => {
    paint(w, STEEL); lathe(w, 0, 0, 0, [0.2, 0, 0.19, 0.03, 0.035, 0.06, 0.035, 0.7], 12); w.style(MAT.plain, RED); lathe(w, 0, 0.7, 0, [0.16, 0, 0.18, 0.03, 0.18, 0.07, 0.13, 0.1, 0, 0.1], 14); w.style(MAT.plain, WHITE); lathe(w, 0.01, 0.8, -0.02, [0.03, 0, 0.11, 0.012, 0.11, 0.016, 0, 0.008], 14);
    w.style(MAT.plain, [198, 138, 74]); lathe(w, 0.03, 0.81, -0.02, [0.06, 0, 0.066, 0.014, 0.06, 0.02], 12); lathe(w, 0.03, 0.838, -0.02, [0.064, 0, 0.062, 0.016, 0.03, 0.024, 0, 0.025], 12); w.style(MAT.plain, [168, 74, 62]); lathe(w, 0.03, 0.828, -0.02, [0.07, 0, 0.07, 0.01], 12); w.style(MAT.plain, YELLOW); lathe(w, -0.1, 0.8, 0.04, [0.028, 0, 0.03, 0.09, 0.012, 0.11, 0.005, 0.15, 0, 0.15], 9);
  } },
  { key: "bakery-cat", at: [45.523025, -73.595143], heading: 302, make: (w) => {
    crate(w, -0.05, 0.1, 0.75, 0.46, 0.4, 0, 0); wood(w, PINE); block(w, -0.05, 0.46, 0.1, 0.8, 0.025, 0.44, 0, ""); pet(w, [204, 128, 62], 0.12, 0.485, 0.1, 0.82, false, CREAM); crate(w, -0.72, 0.1, 0.5, 0.2, 0.36, 0.1); for (let k = 0; k < 24; k++) bagel(w, -0.88 + (k % 4) * 0.105, 0.07 + Math.floor(k / 12) * 0.045 + (k % 3) * 0.006, -0.02 + (Math.floor(k / 4) % 3) * 0.11);
  } },
  { key: "oven", at: [45.522791, -73.601806], heading: 122, make: (w) => {
    // a brick oven mouth against the bakery wall, with its wood
    w.style(MAT.brickRed); block(w, 0, 0, 0.3, 1.5, 1.72, 0.5); block(w, 0, 1.72, 0.32, 0.7, 0.5, 0.36); w.style(MAT.plain, [26, 20, 18]); const f = 0.045, arc: V[] = [[-0.4, 0.8, f], [-0.4, 1.08, f], [-0.3, 1.26, f], [-0.12, 1.36, f], [0.12, 1.36, f], [0.3, 1.26, f], [0.4, 1.08, f], [0.4, 0.8, f]];
    const c = w.vert(0, 1.0, f, 0, 0, -1, 0, 0); arc.forEach((p) => w.vert(p[0], p[1], p[2], 0, 0, -1, p[0], p[1])); for (let k = 0; k < 8; k++) w.tri(c, c + 1 + k, c + 1 + ((k + 1) % 8));
    w.style(MAT.granite); tube(w, arc, 0.05, 5); block(w, 0, 0.74, -0.04, 1.1, 0.06, 0.24, 0, ""); w.style(MAT.plain, HOT, { kind: KIND.glow, extra: 212 }); for (let k = 0; k < 7; k++) { const x = -0.26 + k * 0.085, h = 0.12 + ((k * 5) % 4) * 0.05; egg(w, x, 0.84 + h * 0.6, f - 0.012, 0.04, h * 0.7, 0.012, 7, 5); }
    for (let k = 0; k < 9; k++) bagel(w, -0.28 + (k % 5) * 0.14, 0.822, -0.1 + Math.floor(k / 5) * 0.08);
    for (let r = 0; r < 4; r++) for (let k = 0; k < 5 - r; k++) { w.style(MAT.wood, [176, 140, 106]); const x = 0.98 + (k + r * 0.5) * 0.16, y = 0.08 + r * 0.14; w.bar([x, y, 0.1], [x, y, 0.5], 0.078, 7); wood(w, PINE); egg(w, x, y, 0.1, 0.07, 0.07, 0.006, 8, 4); }
    wood(w, PINE); w.bar([-0.95, 0.02, -0.02], [-0.98, 1.9, 0.44], 0.016, 5); block(w, -0.98, 1.72, 0.42, 0.13, 0.5, 0.012, 0, "");
  } },
  { key: "snail", at: [45.52858, -73.597179], heading: 34, make: (w) => {
    w.style(MAT.rock, [226, 222, 214]); egg(w, 0, 0.42, 0, 0.72, 0.52, 0.6, 13, 8);
    const p: V[] = [], q: V[] = []; for (let k = 0; k <= 34; k++) { const a = k * 0.42, r = 0.035 + k * 0.0092, x = 0.06 + Math.cos(a) * r, y = 0.5 + Math.sin(a) * r; p.push([x, y, -0.6 * Math.sqrt(Math.max(0.05, 1 - (x / 0.72) ** 2 - ((y - 0.42) / 0.52) ** 2)) - 0.005]); }
    for (let k = 0; k <= 8; k++) { const x = -0.6 + k * 0.145, y = 0.16 + (k < 2 ? 0.1 - k * 0.05 : 0); q.push([x, y, -0.6 * Math.sqrt(Math.max(0.04, 1 - (x / 0.72) ** 2 - ((y - 0.42) / 0.52) ** 2)) - 0.005]); }
    w.style(MAT.plain, [226, 92, 70]); tube(w, p, 0.03, 6); w.style(MAT.plain, YELLOW); tube(w, q, 0.036, 6); for (const d of [-0.07, 0.05]) { w.bar(q[0], [q[0][0] + d, 0.45, q[0][2] - 0.04], 0.012, 5); egg(w, q[0][0] + d, 0.46, q[0][2] - 0.04, 0.024, 0.024, 0.024, 6, 4); }
    w.style(MAT.rock, [200, 196, 188]); egg(w, 0.95, 0.12, 0.2, 0.26, 0.2, 0.22, 9, 6); egg(w, -0.9, 0.08, 0.1, 0.2, 0.14, 0.17, 9, 6);
  } },
  { key: "hives", at: [45.528606, -73.597264], heading: 120, make: (w) => { for (const [x, c, n] of [[-0.45, [232, 206, 120], 2], [0.3, [150, 190, 200], 3]] as Array<[number, RGB, number]>) { w.style(MAT.concrete); for (const s of [-1, 1]) block(w, x + s * 0.17, 0, 0, 0.1, 0.18, 0.45); for (let k = 0; k < n; k++) { wood(w, k % 2 ? CREAM : c); block(w, x, 0.18 + k * 0.25, 0, 0.42, 0.24, 0.5); } paint(w, STEEL); block(w, x, 0.18 + n * 0.25, 0, 0.47, 0.06, 0.55, 0, ""); w.style(MAT.plain, INK); block(w, x, 0.2, -0.251, 0.24, 0.02, 0.004); } } },
  { key: "bocce", at: [45.534902, -73.611781], heading: 303, when: mild, make: (w) => { const B: Array<[number, number, RGB]> = [[-0.5, 0.1, RED], [0.15, -0.35, RED], [0.65, 0.3, GREEN], [-0.12, 0.42, GREEN], [0.9, -0.5, [200, 170, 90]], [-0.95, -0.4, [200, 170, 90]]]; for (const [x, z, c] of B) { w.style(MAT.metalPaint, c); egg(w, x, 0.056, z, 0.056, 0.056, 0.056, 12, 8); } w.style(MAT.metalPaint, WHITE); egg(w, 0.05, 0.026, 0.02, 0.026, 0.026, 0.026, 9, 6); } },
  { key: "produce", at: [45.535253, -73.614751], heading: 303, make: (w) => {
    wood(w, [96, 128, 92]); block(w, 0, 0, 0.35, 2.3, 0.55, 0.5); block(w, 0, 0, -0.15, 2.3, 0.28, 0.5);
    const heap = (x: number, y: number, z: number, c: RGB, r: number, n: number, long = 1) => { crate(w, x, z, 0.68, 0.2, 0.44, 0, y); for (let i = 0; i < n; i++) { w.style(MAT.plain, [c[0] - (i % 3) * 9, c[1] - (i % 4) * 6, c[2]]); egg(w, x - 0.25 + ((i * 0.618) % 1) * 0.5, y + 0.12 + (i % 3) * r * 0.55, z - 0.14 + ((i * 0.381) % 1) * 0.28, r, r, r * long, 7, 5); } };
    heap(-0.76, 0.55, 0.35, [206, 58, 44], 0.05, 20); heap(0, 0.55, 0.35, [226, 178, 60], 0.034, 18, 2.6); heap(0.76, 0.55, 0.35, [88, 132, 62], 0.075, 11); heap(-0.76, 0.28, -0.15, [212, 116, 44], 0.036, 18, 3); heap(0, 0.28, -0.15, [122, 48, 92], 0.05, 12, 1.8); heap(0.76, 0.28, -0.15, [150, 40, 44], 0.046, 20);
    for (const [x, z, r] of [[-1.5, 0, 0.24], [-1.55, 0.5, 0.18], [1.5, 0.1, 0.27], [1.6, 0.62, 0.16]]) pumpkin(w, x, z, r);
  } },
  { key: "baseball", at: [45.534384, -73.626822], heading: 113, make: (w) => { w.style(MAT.woodPaint, [214, 166, 104]); w.bar([-0.42, 0.035, 0], [0.05, 0.035, 0.1], 0.016, 7); w.bar([0.05, 0.035, 0.1], [0.42, 0.035, 0.18], 0.031, 8); w.style(MAT.plain, WHITE); egg(w, 0.1, 0.037, -0.25, 0.037, 0.037, 0.037, 10, 7); w.style(MAT.plain, RED); hoop(w, 0.1, 0.037, -0.25, 0.0365, 0.002, 0.5, 0.86, 12, 3); w.style(MAT.plain, [128, 74, 42]); egg(w, -0.2, 0.05, -0.35, 0.13, 0.05, 0.11, 9, 5); for (let k = 0; k < 4; k++) egg(w, -0.31 + k * 0.065, 0.05, -0.5 + Math.abs(k - 1.5) * 0.02, 0.03, 0.035, 0.085, 6, 4); } },
  { key: "cinema-seats", at: [45.548125, -73.592437], heading: 122, make: (w) => { for (let k = 0; k < 3; k++) { const x = -0.58 + k * 0.58; w.style(MAT.plain, [150, 34, 42]); block(w, x, 0.4, 0, 0.48, 0.1, 0.44, 0, ""); egg(w, x, 0.76, 0.24, 0.24, 0.34, 0.06, 12, 7); } for (let k = 0; k < 4; k++) { const x = -0.87 + k * 0.58; paint(w, INK); block(w, x, 0, 0.05, 0.05, 0.6, 0.38); wood(w, DARKWOOD); block(w, x, 0.6, 0.0, 0.07, 0.035, 0.42, 0, ""); } w.style(MAT.plain, WHITE); lathe(w, 0, 0.5, -0.02, [0.06, 0, 0.09, 0.19], 10); w.style(MAT.plain, RED); for (const y of [0.55, 0.62]) lathe(w, 0, y, -0.02, [0.078, 0, 0.088, 0.03], 10); w.style(MAT.plain, [246, 226, 160]); for (let k = 0; k < 14; k++) egg(w, Math.cos(k * 2.4) * 0.05, 0.69 + (k % 3) * 0.018, -0.02 + Math.sin(k * 2.4) * 0.05, 0.024, 0.02, 0.024, 5, 4); } },
  { key: "sol-books", at: [45.531615, -73.597188], heading: 46, make: (w) => { stool(w, 0, 0, 0.46, [186, 74, 58]); books(w, 0, 0.465, 0, 6); books(w, 0.42, 0, 0.1, 8); books(w, -0.4, 0, 0.05, 4); w.style(MAT.plain, [92, 84, 74]); lathe(w, 0.02, 0.71, 0, [0.16, 0.01, 0.155, 0, 0.09, 0.006, 0.095, 0.09, 0.05, 0.12, 0, 0.11], 11); } },
  { key: "wheelset", at: [45.544511, -73.562194], heading: 113, make: (w) => { for (let k = 0; k < 6; k++) { w.style(MAT.wood, [120, 104, 88]); block(w, 0, 0, -1.25 + k * 0.5, 2.3, 0.12, 0.2); } w.style(MAT.metalPaint, [122, 82, 58]); for (const s of [-1, 1]) { block(w, s * 0.72, 0.12, 0, 0.12, 0.02, 3); block(w, s * 0.72, 0.14, 0, 0.025, 0.1, 3); block(w, s * 0.72, 0.24, 0, 0.065, 0.035, 3); } paint(w, [86, 74, 66]); w.bar([-0.95, 0.72, 0], [0.95, 0.72, 0], 0.07, 10); for (const s of [-1, 1]) { hoop(w, s * 0.72, 0.72, 0, 0.39, 0.055, 1, 0, 22, 6); for (let k = 0; k < 7; k++) { const a = (k / 7) * T; w.bar([s * 0.72, 0.72, 0], [s * 0.72, 0.72 + Math.sin(a) * 0.38, Math.cos(a) * 0.38], 0.028, 5); } } } },
  { key: "penguins", at: [45.55889, -73.549475], heading: 14, make: (w) => { for (const [x, z, k] of [[-0.32, 0, 1], [0.12, 0.12, 1.15], [0.45, -0.12, 0.62]]) { w.style(MAT.plain, [38, 42, 50]); egg(w, x, 0.3 * k, z, 0.135 * k, 0.3 * k, 0.13 * k, 11, 8); egg(w, x, 0.63 * k, z - 0.01, 0.082 * k, 0.085 * k, 0.09 * k, 9, 6); for (const s of [-1, 1]) egg(w, x + s * 0.145 * k, 0.34 * k, z, 0.02 * k, 0.17 * k, 0.05 * k, 6, 5); w.style(MAT.plain, WHITE); egg(w, x, 0.29 * k, z - 0.035 * k, 0.108 * k, 0.24 * k, 0.108 * k, 10, 7); w.style(MAT.plain, YELLOW); egg(w, x, 0.52 * k, z - 0.075 * k, 0.05 * k, 0.03 * k, 0.03 * k, 7, 4); for (const s of [-1, 1]) egg(w, x + s * 0.055 * k, 0.018 * k, z - 0.08 * k, 0.045 * k, 0.018 * k, 0.07 * k, 6, 4); w.style(MAT.plain, [214, 108, 60]); egg(w, x, 0.625 * k, z - 0.12 * k, 0.018 * k, 0.014 * k, 0.05 * k, 6, 4); w.style(MAT.plain, WHITE); for (const s of [-1, 1]) egg(w, x + s * 0.05 * k, 0.655 * k, z - 0.068 * k, 0.012 * k, 0.012 * k, 0.012 * k, 5, 4); } } },
  { key: "soap", at: [45.524665, -73.550347], heading: 303, make: (w) => { crate(w, 0, 0, 0.7, 0.34, 0.46); for (let k = 0; k < 12; k++) { w.style(MAT.plain, k % 3 ? [226, 214, 158] : [190, 206, 176]); block(w, -0.23 + (k % 4) * 0.15, 0.03 + Math.floor(k / 8) * 0.1 + 0.13, -0.1 + (Math.floor(k / 4) % 2) * 0.2, 0.12, 0.09, 0.16, (k % 3) * 0.08, ""); } crate(w, 0.75, 0.1, 0.6, 0.3, 0.42, 0.25); w.style(MAT.plain, [240, 246, 250]); for (let k = 0; k < 9; k++) egg(w, -0.55 + Math.cos(k * 2.4) * 0.14, 0.03 + (k % 4) * 0.02, Math.sin(k * 2.4) * 0.12, 0.05, 0.045, 0.05, 7, 5); } },
  { key: "bathtub", at: [45.520329, -73.563499], heading: 34, make: (w) => {
    w.style(MAT.metalPaint, WHITE); const S = 20, P: Array<[number, number]> = [[0.5, 0.14], [0.74, 0.22], [0.84, 0.42], [0.88, 0.62], [0.93, 0.64], [0.88, 0.655], [0.8, 0.6], [0.78, 0.5]], b = w.n; P.forEach(([r, y], i) => { for (let k = 0; k <= S; k++) { const a = (k / S) * T, c = Math.cos(a), s = Math.sin(a), out = i < 5 ? 1 : -1; w.vert(c * r, y + (y > 0.55 ? Math.max(0, c) * 0.1 : 0), s * r * 0.44, c * 0.9 * out, i === 0 ? -0.6 : i === 4 || i === 5 ? 0.8 : 0.1, s * 0.9 * out, a, y); } });
    for (let i = 0; i + 1 < P.length; i++) for (let k = 0; k < S; k++) { const p = b + i * (S + 1) + k, q = p + S + 1; w.tri(p, q, q + 1).tri(p, q + 1, p + 1); } w.style(MAT.plain, [168, 208, 220]); const c = w.vert(0, 0.52, 0, 0, 1, 0, 0, 0); for (let k = 0; k <= S; k++) { const a = (k / S) * T; w.vert(Math.cos(a) * 0.785, 0.52, Math.sin(a) * 0.35, 0, 1, 0, Math.cos(a), Math.sin(a)); } for (let k = 0; k < S; k++) w.tri(c, c + k + 2, c + k + 1);
    paint(w, [190, 156, 84]); for (const s of [-1, 1]) for (const z of [-0.18, 0.18]) w.bar([s * 0.5, 0.2, z], [s * 0.6, 0, z * 1.3], 0.03, 6); tube(w, [[-0.98, 0, 0], [-0.98, 0.85, 0], [-0.9, 0.93, 0], [-0.74, 0.9, 0], [-0.72, 0.8, 0]], 0.02, 6);
    w.style(MAT.plain, YELLOW); egg(w, 0.2, 0.55, -0.06, 0.05, 0.045, 0.07, 9, 6); egg(w, 0.2, 0.62, -0.1, 0.034, 0.034, 0.034, 8, 6); w.style(MAT.plain, ORANGE); egg(w, 0.2, 0.615, -0.142, 0.014, 0.007, 0.018, 6, 4); w.style(MAT.plain, WHITE); for (let k = 0; k < 9; k++) egg(w, -0.35 + (k % 5) * 0.09, 0.53, 0.12 - (k % 3) * 0.09, 0.055, 0.04, 0.05, 7, 4);
  } },
  { key: "projector", at: [45.518394, -73.5561], heading: 302, make: (w) => {
    wood(w, DARKWOOD); for (const [x, z] of [[-0.3, -0.25], [0.3, -0.25], [0, 0.32]]) w.bar([x, 0, z], [x * 0.2, 0.98, z * 0.2], 0.022, 6); block(w, 0, 0.98, 0, 0.32, 0.03, 0.42, 0, ""); w.style(MAT.metalPaint, [58, 62, 66]); block(w, 0, 1.01, 0.03, 0.2, 0.3, 0.34, 0, ""); lathe(w, 0, 1.31, 0.1, [0.055, 0, 0.05, 0.12, 0.07, 0.13, 0.02, 0.17, 0, 0.17], 10); paint(w, [196, 158, 78]); w.bar([0, 1.17, -0.14], [0, 1.17, -0.3], 0.045, 10); glow(w, [255, 238, 200], 6); egg(w, 0, 1.17, -0.3, 0.04, 0.04, 0.01, 10, 4);
    for (const [y, z] of [[1.6, -0.12], [0.86, 0.3]]) { paint(w, [150, 152, 154]); for (const s of [-0.018, 0.018]) { hoop(w, 0.15 + s, y, z, 0.19, 0.008, 1, 0, 18, 4); for (let k = 0; k < 5; k++) { const a = (k / 5) * T; w.bar([0.15 + s, y, z], [0.15 + s, y + Math.sin(a) * 0.19, z + Math.cos(a) * 0.19], 0.008, 4); } } w.style(MAT.plain, [44, 34, 32]); hoop(w, 0.15, y, z, 0.12, 0.024, 1, 0, 16, 5); w.bar([0.1, y, z], [0.1, 1.2, 0.02], 0.014, 5); }
  } },
  { key: "candles", at: [45.518373, -73.552889], heading: 124, make: (w) => { wood(w, DARKWOOD); for (let r = 0; r < 3; r++) block(w, 0, r * 0.17, r * 0.2, 0.95, 0.17, 0.2); for (let k = 0; k < 15; k++) { const r = Math.floor(k / 5), x = -0.36 + (k % 5) * 0.18, y = 0.17 + r * 0.17; w.style(MAT.plain, ([RED, [70, 90, 160], CREAM, [170, 60, 120], [220, 160, 60]] as RGB[])[(k * 3 + r) % 5]); lathe(w, x, y, r * 0.2, [0.03, 0, 0.036, 0.07, 0.03, 0.07, 0, 0.04], 9); if (k % 4 !== 3) { w.style(MAT.plain, [255, 200, 110], { kind: KIND.glow, extra: 208 }); egg(w, x, y + 0.078, r * 0.2, 0.009, 0.022, 0.009, 6, 5); } } } },
  { key: "noodles", at: [45.506278, -73.56128], heading: 212, make: (w) => { crate(w, -0.3, 0, 0.6, 0.26, 0.42); crate(w, -0.26, 0.02, 0.56, 0.24, 0.4, 0.12, 0.27); for (let k = 0; k < 7; k++) { w.style(MAT.plain, [234, 208, 142]); const x = -0.46 + (k % 4) * 0.13, z = -0.07 + Math.floor(k / 4) * 0.16; for (let j = 0; j < 4; j++) ring(w, x, 0.44 + j * 0.018, z, 0.055 - j * 0.007, 0.012, 9, 4); } w.style(MAT.plain, [214, 168, 96]); for (let k = 0; k < 5; k++) egg(w, 0.3 + (k % 3) * 0.1, 0.025, -0.1 + k * 0.05, 0.045, 0.025, 0.03, 7, 4); wood(w, DARKWOOD); w.bar([0.4, 0, 0.3], [0.4, 1.75, 0.3], 0.025, 6); w.bar([0.4, 1.7, 0.3], [0.4, 1.7, -0.12], 0.02, 5); w.style(MAT.plain, [206, 44, 38]); egg(w, 0.4, 1.4, -0.1, 0.17, 0.15, 0.17, 14, 8); glow(w, [255, 96, 60], 2.5); egg(w, 0.4, 1.4, -0.1, 0.173, 0.152, 0.173, 14, 8); paint(w, [206, 164, 70]); for (const y of [1.25, 1.52]) lathe(w, 0.4, y, -0.1, [0.075, 0, 0.075, 0.03, 0, 0.03], 10); w.bar([0.4, 1.25, -0.1], [0.4, 1.04, -0.1], 0.014, 5); } },
  { key: "first-game", at: [45.497498, -73.571719], heading: 216, make: (w) => { stick(w, -0.6, 0.55, 0.35); stick(w, 0.55, 0.6, -0.5); skate(w, -0.35, -0.1, 0.4); skate(w, -0.12, 0.05, 0.15); w.style(MAT.rubber, INK); lathe(w, 0.25, 0, -0.35, [0.038, 0, 0.038, 0.025, 0, 0.025], 14, true); } },
  { key: "alley-hockey", at: [45.523505, -73.579496], heading: 123, make: (w) => {
    net(w, 0, 6.2, 0); net(w, 0, -6.2, Math.PI); w.style(MAT.plain, ORANGE); egg(w, 0.35, 0.034, -1.35, 0.034, 0.034, 0.034, 10, 7);
    const kid = (d: Dress, x: number, z: number, h: number, k: number) => { const q = new MeshWriter(); figure(q, d, [[-0.12, 0.72 * k, -0.26], [0.16, 0.98 * k, -0.2]], 0, k); wood(q, PINE); q.bar([0.2, 1.14 * k, -0.17], [-0.34, 0.03, -0.62], 0.014, 5); q.style(MAT.rubber, INK); block(q, -0.24, 0, -0.68, 0.28, 0.06, 0.02, 0.35); stamp(w, q.finish(), x, 0, z, h); };
    kid({ coat: [190, 48, 44], legs: [40, 50, 80], hat: [36, 60, 120] }, 0.7, -0.4, -0.3, 0.8); kid({ coat: [52, 92, 150], legs: [70, 66, 62], skin: [138, 94, 70], hat: [220, 180, 60] }, -0.6, -2.1, 2.6, 0.74); kid({ coat: [80, 130, 84], legs: [46, 46, 54], hair: [96, 60, 36] }, 0.1, 5.2, 0, 0.86);
  } },
  { key: "ski-protest", at: [45.503468, -73.572324], heading: 125, make: (w) => { wood(w, PINE); block(w, 0, 0, 0.2, 0.09, 1.25, 0.09); block(w, 0, 1.1, 0.13, 1.3, 0.08, 0.05, 0, ""); for (const [x, c] of [[-0.46, RED], [-0.34, RED], [0.36, BLUE], [0.48, BLUE]] as Array<[number, RGB]>) { wood(w, c); tube(w, [[x, 0.02, -0.18], [x, 1.7, 0.09], [x, 1.86, 0.08], [x, 1.94, 0.01]], 0.03, 4); } paint(w, STEEL); for (const x of [-0.24, 0.26]) { w.bar([x, 0, -0.14], [x + 0.04, 1.25, 0.09], 0.009, 5); ring(w, x, 0.1, -0.13, 0.05, 0.006, 9, 4); } wood(w, [196, 140, 84]); for (let k = -2; k <= 2; k++) tube(w, [[k * 0.07 + 0.95, 0.02, -0.22], [k * 0.07 + 0.95, 1.25, 0.1], [k * 0.07 + 0.95, 1.42, 0.07], [k * 0.07 + 0.95, 1.47, -0.06]], 0.032, 4); for (const y of [0.3, 0.75, 1.15]) block(w, 0.95, y, -0.15 + y * 0.26 - 0.035, 0.38, 0.04, 0.025); wood(w, PINE); w.bar([0.95, 0, 0.35], [0.95, 1.1, 0.1], 0.02, 5); } },
  { key: "bass", at: [45.495225, -73.569104], heading: 130, make: (w) => {
    w.style(MAT.woodPaint, [146, 74, 34]); const z = 0.12; egg(w, 0, 0.42, z, 0.33, 0.33, 0.1, 16, 8); egg(w, 0, 0.72, z, 0.2, 0.26, 0.095, 14, 8); egg(w, 0, 0.98, z, 0.25, 0.24, 0.092, 14, 8); paint(w, STEEL); w.bar([0, 0, z], [0, 0.12, z], 0.01, 5); wood(w, INK); w.bar([0, 0.82, z - 0.11], [0, 1.78, z - 0.05], 0.026, 6); w.bar([0, 1.78, z - 0.05], [0, 1.92, z - 0.02], 0.03, 6); egg(w, 0, 1.94, z - 0.04, 0.035, 0.04, 0.05, 7, 5); wood(w, PINE); block(w, 0, 0.58, z - 0.17, 0.16, 0.11, 0.012, 0, ""); w.style(MAT.plain, [220, 216, 206]); for (const x of [-0.015, -0.005, 0.005, 0.015]) { w.bar([x * 1.6, 0.36, z - 0.115], [x * 2, 0.69, z - 0.175], 0.0025, 3); w.bar([x * 2, 0.69, z - 0.175], [x, 1.8, z - 0.078], 0.0025, 3); }
    w.style(MAT.plain, INK); for (const s of [-1, 1]) tube(w, [[s * 0.11, 0.5, z - 0.093], [s * 0.13, 0.6, z - 0.092], [s * 0.1, 0.7, z - 0.092]], 0.007, 4); stool(w, 0.6, 0, 0.68, DARKWOOD); w.style(MAT.plain, INK); lathe(w, 0.6, 0.69, 0, [0.15, 0.01, 0.145, 0, 0.09, 0.004, 0.09, 0.09, 0, 0.1], 12);
  } },
  { key: "white-flowers", at: [45.500634, -73.56833], heading: 303, make: (w) => { guitar(w, 0, 0.02, 0, 0.18); wood(w, DARKWOOD); w.bar([-0.12, 0, 0.32], [0, 0.8, 0.13], 0.014, 5); w.bar([0.12, 0, 0.32], [0, 0.8, 0.13], 0.014, 5); for (const x of [0.4, -0.42]) { const q = new MeshWriter(); q.style(MAT.plain, [120, 168, 176]); lathe(q, 0, 0, 0, [0.06, 0, 0.09, 0.12, 0.05, 0.24, 0.065, 0.28], 12); for (let k = 0; k < 9; k++) flower(q, Math.cos(k * 2.4) * 0.1, 0.26, Math.sin(k * 2.4) * 0.1, WHITE, 0.16 + (k % 3) * 0.06); stamp(w, q.finish(), x, 0, 0, 0); } } },
  { key: "pug", at: [45.504418, -73.557195], heading: 60, make: (w) => { w.style(MAT.metalPaint, BRONZE); lathe(w, 0, 0.42, 0, [0.27, 0, 0.255, 0.2, 0.2, 0.55, 0.225, 0.95, 0.19, 1.08, 0.08, 1.16], 14); for (const q of [-0.05, 0.05]) w.bar([q, 1.48, -0.19], [q * 1.9, 0.5, -0.26], 0.012, 5); figure(w, { coat: BRONZE, legs: BRONZE, skin: BRONZE, hat: BRONZE, mat: MAT.metalPaint }, [[-0.2, 1.05, -0.24], [0.14, 1.08, -0.27]], 0, 1.12); pet(w, BRONZE, -0.02, 1.06, -0.24, 0.55, true, BRONZE, MAT.metalPaint); w.style(MAT.granite); block(w, 0, -0.12, 0, 0.9, 0.13, 0.9); } },
  { key: "poodle", at: [45.504636, -73.557745], heading: 300, make: (w) => { w.style(MAT.metalPaint, PEWTER); lathe(w, 0, 0.36, 0, [0.31, 0, 0.27, 0.2, 0.165, 0.68, 0.2, 0.95, 0.17, 1.12, 0.07, 1.18], 14); egg(w, 0, 1.86, 0.07, 0.09, 0.075, 0.09, 8, 5); figure(w, { coat: PEWTER, legs: PEWTER, skin: PEWTER, hair: PEWTER, mat: MAT.metalPaint }, [[-0.16, 1.05, -0.25], [0.18, 1.06, -0.25]], 0, 1.1); pet(w, PEWTER, 0.02, 1.06, -0.24, 0.5, true, PEWTER, MAT.metalPaint); egg(w, 0.02, 1.34, -0.25, 0.055, 0.05, 0.05, 8, 6); w.style(MAT.granite); block(w, 0, -0.12, 0, 0.9, 0.13, 0.9); } },
  { key: "whisperers", at: [45.50517, -73.554141], heading: 42, make: (w) => { w.style(MAT.granite); block(w, 0, 0, 0.12, 1.7, 0.42, 0.5); const B: Dress = { coat: BRONZE, legs: BRONZE, skin: BRONZE, hair: BRONZE, mat: MAT.metalPaint }; for (const [x, h] of [[-0.48, 0.45], [0, 0], [0.48, -0.45]]) { const q = new MeshWriter(); figure(q, B, h > 0 ? [[-0.1, 0.62, -0.3], [0.16, 1.16, -0.18]] : h < 0 ? [[-0.16, 1.16, -0.18], [0.1, 0.62, -0.3]] : [[-0.1, 0.62, -0.32], [0.1, 0.62, -0.32]], 0.42); q.style(MAT.metalPaint, BRONZE); egg(q, 0, 0.72, 0, 0.27, 0.27, 0.22, 11, 7); egg(q, 0, 0.98, 0.01, 0.235, 0.12, 0.13, 10, 6); egg(q, 0, 1.33, 0.12, 0.062, 0.058, 0.055, 8, 5); lathe(q, 0, 0.12, -0.2, [0.29, 0, 0.27, 0.25, 0.2, 0.42], 11); stamp(w, q.finish(), x, 0, 0.1, h); } } },
  { key: "votive-ship", at: [45.509767, -73.551324], heading: 197, make: (w) => {
    paint(w, IRON); w.bar([0, 0, 0.1], [0, 1.15, 0.1], 0.03, 7); lathe(w, 0, 0, 0.1, [0.17, 0, 0.16, 0.03, 0.03, 0.05], 12); w.style(MAT.woodPaint, [124, 74, 44]); egg(w, 0, 1.24, 0.1, 0.4, 0.1, 0.1, 14, 7); block(w, 0, 1.27, 0.1, 0.72, 0.03, 0.15, 0, ""); wood(w, DARKWOOD); w.bar([-0.36, 1.28, 0.1], [-0.6, 1.4, 0.1], 0.01, 5);
    for (const x of [-0.24, 0, 0.23]) { wood(w, DARKWOOD); w.bar([x, 1.28, 0.1], [x, 1.98, 0.1], 0.01, 5); w.style(MAT.plain, CREAM); for (const [y, s] of [[1.36, 0.17], [1.6, 0.13], [1.8, 0.09]]) sheet(w, [x - 0.03, y, 0.1 - s], [x - 0.03, y, 0.1 + s], [x - 0.01, y + 0.18, 0.1 + s * 0.8], [x - 0.01, y + 0.18, 0.1 - s * 0.8]); } glow(w, [255, 200, 120], 3); egg(w, 0.4, 1.38, 0.1, 0.03, 0.04, 0.03, 7, 5);
  } },
  { key: "lantern", at: [45.493726, -73.562153], heading: 116, up: 2.05, move: "swing", make: (w) => { paint(w, IRON); hoop(w, 0, -0.06, 0, 0.06, 0.006, 0, 1, 12, 4); lathe(w, 0, -0.26, 0, [0.09, 0, 0.05, 0.08, 0.02, 0.13, 0, 0.14], 8); lathe(w, 0, -0.56, 0, [0, 0, 0.1, 0, 0.1, 0.03, 0.07, 0.05], 8); for (let k = 0; k < 4; k++) { const a = (k / 4) * T + 0.78; w.bar([Math.cos(a) * 0.08, -0.53, Math.sin(a) * 0.08], [Math.cos(a) * 0.08, -0.25, Math.sin(a) * 0.08], 0.007, 4); } w.style(MAT.plain, [255, 186, 92], { kind: KIND.glow, extra: 214 }); egg(w, 0, -0.42, 0, 0.045, 0.085, 0.045, 9, 6); } },
  { key: "lantern-post", at: [45.493726, -73.562153], heading: 116, make: (w) => { wood(w, [84, 70, 58]); block(w, 0, 0, 0.42, 0.12, 2.35, 0.12, 0, ""); w.bar([0, 2.1, 0.42], [0, 2.1, -0.06], 0.03, 6); w.bar([0, 1.75, 0.38], [0, 2.08, 0.08], 0.022, 5); } },
  { key: "hay", at: [45.492692, -73.560513], heading: 119, make: (w) => { for (const [x, y, z, a] of [[-0.45, 0, 0.1, 0.05], [0.5, 0, 0.12, -0.08], [0, 0.42, 0.1, 0.15]]) { w.style(MAT.sand, [250, 220, 140]); block(w, x, y, z, 0.88, 0.42, 0.45, a); w.style(MAT.plain, [150, 104, 60]); for (const s of [-0.22, 0.22]) { const c = Math.cos(a), n = Math.sin(a); block(w, x + s * c, y, z + s * n, 0.016, 0.425, 0.46, a); } } paint(w, [120, 116, 112]); const p: V[] = []; for (let k = 0; k <= 12; k++) { const a = -0.9 + (k / 12) * 5; p.push([0.02 + Math.cos(a) * 0.085, 0.66 + Math.sin(a) * 0.1, -0.15]); } tube(w, p, 0.014, 5); w.style(MAT.metalSheet); lathe(w, 1.2, 0, 0, [0.13, 0, 0.17, 0.3, 0.16, 0.3, 0.12, 0.03, 0, 0.03], 12); } },
  { key: "ducks", at: [45.489864, -73.558546], heading: 234, move: "swim", when: mild, make: (w) => { duck(w, 0, -0.5, 1.25, [150, 118, 84], [134, 104, 74]); for (const [x, z] of [[0.05, 0.15], [-0.08, 0.5], [0.06, 0.82], [-0.02, 1.16], [0.1, 1.5]]) duck(w, x, z, 0.55, [226, 196, 96], [214, 180, 84]); } },
  { key: "black-rock", at: [45.486845, -73.5463], heading: 341, make: (w) => { w.style(MAT.granite); block(w, 0, 0, 0, 2.5, 0.35, 2.2); block(w, 0, 0.35, 0, 2.0, 0.75, 1.7); const b = w.n; w.style(MAT.rock, [186, 182, 182]); for (let j = 0; j <= 9; j++) for (let i = 0; i <= 13; i++) { const t = (j / 9) * Math.PI, a = (i / 13) * T, s = Math.sin(t), k = 1 + 0.09 * Math.sin((i % 13) * 2.1 + j * 1.7) + 0.05 * Math.sin((i % 13) * 4.4 - j); w.vert(Math.cos(a) * s * 1.05 * k, 2.35 - Math.cos(t) * 1.4 * k, Math.sin(a) * s * 0.85 * k, Math.cos(a) * s, -Math.cos(t), Math.sin(a) * s, a, t); } for (let j = 0; j < 9; j++) for (let i = 0; i < 13; i++) { const p = b + j * 14 + i; w.tri(p, p + 14, p + 15).tri(p, p + 15, p + 1); } } },
  { key: "snowman", at: [45.499949, -73.59964], heading: 308, when: winter, make: (w) => { w.style(MAT.plain, WHITE); egg(w, 0, 0.36, 0, 0.42, 0.4, 0.42, 14, 9); egg(w, 0, 0.93, 0, 0.3, 0.29, 0.3, 13, 9); egg(w, 0, 1.38, 0, 0.21, 0.21, 0.21, 12, 8); w.style(MAT.plain, INK); for (const s of [-1, 1]) egg(w, s * 0.07, 1.43, -0.19, 0.02, 0.022, 0.015, 6, 4); for (let k = 0; k < 3; k++) egg(w, 0, 0.84 + k * 0.11, -0.297 + Math.abs(k - 1) * 0.02, 0.02, 0.02, 0.015, 6, 4); w.style(MAT.plain, ORANGE); w.bar([0, 1.38, -0.2], [0.01, 1.36, -0.42], 0.022, 6); w.style(MAT.wood, [110, 84, 62]); for (const s of [-1, 1]) { w.bar([s * 0.26, 1.0, 0], [s * 0.72, 1.3, -0.1], 0.014, 5); w.bar([s * 0.6, 1.22, -0.07], [s * 0.66, 1.38, -0.04], 0.008, 4); } w.style(MAT.plain, [56, 92, 150]); lathe(w, 0, 1.5, 0, [0.2, 0, 0.21, 0.05, 0.17, 0.15, 0.06, 0.21, 0, 0.22], 12); egg(w, 0, 1.74, 0, 0.05, 0.05, 0.05, 7, 5); w.style(MAT.plain, RED); ring(w, 0, 1.18, 0, 0.19, 0.045, 14, 6); block(w, 0.12, 0.84, -0.29, 0.09, 0.34, 0.03, 0.2, ""); wood(w, [196, 140, 84]); for (let k = -2; k <= 2; k++) tube(w, [[0.95 + k * 0.08, 0.03, 1.55], [0.95 + k * 0.08, 0.03, 0.28], [0.95 + k * 0.08, 0.12, 0.12], [0.95 + k * 0.08, 0.27, 0.16]], 0.035, 4); skate(w, -0.75, -0.15, 0.3); skate(w, -0.95, 0.02, 0.7); } },
  { key: "toy-bricks", at: [45.499268, -73.543397], heading: 274, make: (w) => { wood(w, PINE); block(w, 0, 0.56, 0, 1.0, 0.04, 0.6, 0, ""); legs(w, 0.44, 0.24, 0.56, 0.022); const C: RGB[] = [CREAM, [222, 214, 196], [232, 226, 212]]; let n = 0; for (const [x, y, z] of [[-0.32, 0, 0.1], [-0.12, 0, 0.12], [0.1, 0, 0.08], [0.32, 0, 0.1], [-0.2, 0, -0.1], [0.2, 0, -0.1], [-0.24, 1, 0.12], [0, 1, 0.1], [0.24, 1, 0.08], [-0.05, 1, -0.06], [-0.12, 2, 0.1], [0.14, 2, 0.1], [0.02, 3, 0.1]]) { w.style(MAT.plain, C[n++ % 3]); const yy = 0.6 + y * 0.075, a = n % 2 ? 0 : Math.PI / 2; block(w, x, yy, z, 0.17, 0.072, 0.085, a, ""); for (const s of [-0.055, 0, 0.055]) for (const q of [-0.02, 0.02]) lathe(w, x + s * Math.cos(a) - q * Math.sin(a), yy + 0.072, z + s * Math.sin(a) + q * Math.cos(a), [0.013, 0, 0.013, 0.01, 0, 0.01], 6, true); w.style(MAT.plain, [70, 88, 100]); block(w, x, yy + 0.02, z, 0.06, 0.034, 0.0862, a, ""); } } },
  { key: "flour", at: [45.502151, -73.553656], heading: 87, make: (w) => { for (const [x, z, h] of [[-0.28, 0, 0.62], [0.24, 0.1, 0.56]]) { w.style(MAT.plain, [226, 214, 188]); egg(w, x, h * 0.48, z, 0.24, h * 0.52, 0.17, 12, 8); lathe(w, x, h * 0.92, z, [0.05, 0, 0.1, 0.08, 0.08, 0.09], 9); w.style(MAT.plain, RED); lathe(w, x, h * 0.93, z, [0.055, 0, 0.055, 0.02], 9); for (let k = 0; k < 5; k++) { const a = (k / 5) * T; egg(w, x + Math.cos(a) * 0.05, h * 0.52 + Math.sin(a) * 0.05, z - 0.17, 0.026, 0.026, 0.006, 7, 4); } } } },
  { key: "binoculars", at: [45.504281, -73.58717], heading: 58, make: (w) => { paint(w, [58, 92, 96]); lathe(w, 0, 0, 0, [0.2, 0, 0.19, 0.04, 0.07, 0.08, 0.055, 0.95, 0.09, 1.0, 0.09, 1.06], 12); egg(w, 0, 1.25, 0, 0.2, 0.21, 0.17, 13, 8); paint(w, STEEL); for (const s of [-1, 1]) { w.bar([s * 0.085, 1.28, -0.1], [s * 0.085, 1.28, -0.27], 0.055, 10); w.bar([s * 0.05, 1.28, 0.1], [s * 0.05, 1.28, 0.23], 0.032, 8); w.style(MAT.plain, [40, 60, 72]); egg(w, s * 0.085, 1.28, -0.27, 0.05, 0.05, 0.01, 10, 4); paint(w, STEEL); } block(w, 0, 0.62, -0.075, 0.09, 0.14, 0.04, 0, ""); } },
  { key: "basket", at: [45.553499, -73.539062], heading: 289, make: (w) => { w.style(MAT.wood, [206, 164, 110]); lathe(w, 0, 0, 0, [0.2, 0, 0.27, 0.24, 0.25, 0.24, 0.18, 0.06], 14); wood(w, [178, 130, 80]); for (const y of [0.06, 0.12, 0.18, 0.24]) ring(w, 0, y, 0, 0.2 + y * 0.29, 0.012, 16, 4); hoop(w, 0, 0.24, 0, 0.25, 0.014, 0, 1, 18, 5); for (let k = 0; k < 9; k++) { w.style(MAT.plain, k % 3 ? [196, 60, 46] : [112, 146, 70]); egg(w, Math.cos(k * 2.4) * 0.14, 0.24 + (k % 2) * 0.03, Math.sin(k * 2.4) * 0.14, 0.055, 0.052, 0.055, 8, 6); } w.style(MAT.plain, [110, 128, 62]); for (let k = 0; k < 5; k++) { w.bar([0.05, 0.24, 0.05], [0.08 + Math.cos(k) * 0.14, 0.56, 0.1 + Math.sin(k) * 0.12], 0.01, 4); } } },
  { key: "milk-bottle", at: [45.495787, -73.57378], heading: 90, up: 9.2, far: 320, make: (w) => {
    paint(w, IRON); for (let k = 0; k < 8; k++) { const a = (k / 8) * T, x = Math.cos(a) * 1.7, z = Math.sin(a) * 1.7; w.bar([x, 0, z], [x, 2.2, z], 0.09, 5); const b = ((k + 1) / 8) * T; w.bar([x, 0.1, z], [Math.cos(b) * 1.7, 2.1, Math.sin(b) * 1.7], 0.04, 4); } lathe(w, 0, 2.1, 0, [0, 0, 1.95, 0, 1.95, 0.18, 0, 0.18], 20, true);
    w.style(MAT.metalPaint, [238, 238, 232]); lathe(w, 0, 2.28, 0, [1.7, 0, 1.78, 0.2, 1.78, 5.0, 1.7, 5.6, 1.4, 6.5, 1.0, 7.4, 0.82, 8.2, 0.8, 9.2, 0.92, 9.3, 0.92, 9.6, 0.8, 9.65], 24); w.style(MAT.metalPaint, [196, 200, 202]); for (const y of [1.2, 2.5, 3.8, 5.0]) ring(w, 0, 2.28 + y, 0, 1.785, 0.022, 24, 4); w.style(MAT.metalPaint, [186, 44, 40]); lathe(w, 0, 2.28, 0, [1.795, 2.7, 1.795, 3.6], 24); w.style(MAT.metalPaint, [214, 210, 196]); lathe(w, 0, 11.9, 0, [0.95, 0, 0.95, 0.12, 0, 0.2], 18);
  } },
];

const built = new Map<string, MeshData>();
/** the finished model of a prop; made once */
export function propModel(p: FindProp): MeshData {
  let d = built.get(p.key);
  if (!d) { const w = new MeshWriter(); p.make(w); built.set(p.key, (d = w.finish())); }
  return d;
}
