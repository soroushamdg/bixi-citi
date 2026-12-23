/**
 * Street furniture, modelled in code. Metres, foot at the origin, y up,
 * front towards −z (north at heading 0), so an instance only needs a heading.
 * Pure: the props module draws them instanced, the props builder stamps the
 * rare ones straight into the tile.
 */
import { KIND, MAT, MeshWriter, type MeshData, type RGB } from "../../core/mesh";
import { block, bush, hoop, lathe, sheet, tube, type V } from "./shapes";

const STEEL: RGB = [168, 172, 174], GALV: RGB = [188, 192, 194], BLACK: RGB = [34, 35, 37], DARK: RGB = [58, 60, 62], CONC: RGB = [226, 222, 214];
const WARM: RGB = [255, 206, 142];
type Make = (w: MeshWriter) => void;
/** where lights sit in the lamp models: forward (−z) and height */
export const HEAD = { cobra: { out: 2.35, up: 8.62 }, globe: { out: 0, up: 3.72 } } as const;
/** centres of the lenses in the signal model: x, y, z and radius; see lens() */
export const LENS = {
  /** pole head: red, yellow, green, arrow */
  pole: [[0, 3.72, -0.42], [0, 3.42, -0.42], [0, 3.12, -0.42], [0, 2.82, -0.42]],
  /** the wide head on the arm: red both ends, yellow, green (Québec order) */
  arm: [[4.62, 5.42, -0.3], [3.42, 5.42, -0.3], [4.22, 5.42, -0.3], [3.82, 5.42, -0.3]],
  /** walking man / hand, for people crossing on either side: facing left and right of the driver */
  ped: [[-0.36, 2.42, 0.02], [0.36, 2.42, 0.02]],
} as const;

/** printed faces, drawn by the props module from its atlas */
export const PLATE = { stop: 0, back: 1, noParking: 2, bus: 3, street: 4, station: 5 } as const;

const lampCobra: Make = (w) => {
  w.style(MAT.concrete, CONC); lathe(w, 0, 0, 0, [0.24, -0.1, 0.24, 0.1, 0.2, 0.13, 0, 0.13], 10, true);
  w.style(MAT.metalPaint, STEEL);
  lathe(w, 0, 0.13, 0, [0.15, 0, 0.15, 0.05, 0.105, 0.09, 0.1, 0.9, 0.06, 7.7], 10);
  block(w, 0, 0.55, -0.1, 0.1, 0.24, 0.02);
  for (const [x, z] of [[0.11, 0.11], [-0.11, 0.11], [0.11, -0.11], [-0.11, -0.11]]) lathe(w, x, 0.13, z, [0.018, 0, 0.018, 0.08, 0, 0.09], 5, true);
  tube(w, [[0, 7.55, 0], [0, 8.1, -0.18], [0, 8.42, -0.62], [0, 8.58, -1.2], [0, 8.64, -1.75]], 0.036, 7);
  tube(w, [[0, 7.2, 0], [0, 7.8, -0.32], [0, 8.4, -0.75]], 0.018, 5);
  // the cobra's head, now an LED slab in the old shape
  const top: number[] = [], s = [[0.05, -1.7, 0.05], [0.12, -1.85, 0.075], [0.17, -2.1, 0.085], [0.165, -2.5, 0.07], [0.1, -2.72, 0.045]];
  w.style(MAT.metalPaint, [150, 154, 156]);
  for (const [hw, z, h] of s) {
    top.push(w.n);
    for (const [x, y, nx, ny] of [[-1, 0, -0.9, -0.4], [-0.8, 0.75, -0.6, 0.8], [0, 1, 0, 1], [0.8, 0.75, 0.6, 0.8], [1, 0, 0.9, -0.4]]) w.vert(x * hw, 8.6 + y * h, z, nx, ny, 0, x, z);
  }
  for (let i = 0; i + 1 < top.length; i++) for (let k = 0; k < 4; k++) w.tri(top[i] + k, top[i] + k + 1, top[i + 1] + k + 1).tri(top[i] + k, top[i + 1] + k + 1, top[i + 1] + k);
  w.quad([-0.1, 8.6, -2.72], [-0.165, 8.6, -2.5], [0.165, 8.6, -2.5], [0.1, 8.6, -2.72]);
  w.quad([-0.17, 8.599, -2.1], [-0.05, 8.599, -1.7], [0.05, 8.599, -1.7], [0.17, 8.599, -2.1]);
  w.style(MAT.plain, WARM, { kind: KIND.glow, extra: 110 });
  w.quad([-0.165, 8.595, -2.5], [-0.17, 8.595, -2.1], [0.17, 8.595, -2.1], [0.165, 8.595, -2.5]);
};
const lampCobraFar: Make = (w) => {
  w.style(MAT.metalPaint, STEEL); w.bar([0, 0, 0], [0, 7.7, 0], 0.085, 4); w.bar([0, 7.7, 0], [0, 8.6, -1.7], 0.04, 3); block(w, 0, 8.6, -2.2, 0.32, 0.08, 1);
  w.style(MAT.plain, WARM, { kind: KIND.glow, extra: 160 }); block(w, 0, 8.5, -2.3, 0.34, 0.09, 0.5, 0, "t");
};
const lampGlobe: Make = (w) => {
  w.style(MAT.metalPaint, [40, 46, 44]);
  lathe(w, 0, 0, 0, [0.2, -0.05, 0.2, 0.1, 0.17, 0.14, 0.15, 0.42, 0.1, 0.5, 0.115, 0.56, 0.075, 0.62, 0.062, 0.9, 0.055, 2.9, 0.085, 2.95, 0.05, 3.0, 0.05, 3.2, 0.13, 3.34, 0.15, 3.42], 12);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283, c = Math.cos(a), s = Math.sin(a); w.bar([c * 0.062, 0.65, s * 0.062], [c * 0.057, 2.88, s * 0.057], 0.009, 3); }
  lathe(w, 0, 0, 0, [0.1, 3.98, 0.12, 4.0, 0.06, 4.06, 0.022, 4.1, 0.03, 4.15, 0, 4.2], 8);
  w.style(MAT.plain, [255, 222, 176], { kind: KIND.glow, extra: 70 });
  const p: number[] = []; for (let i = 0; i <= 8; i++) { const a = 0.35 + (i / 8) * 2.5; p.push(Math.sin(a) * 0.23, 3.72 - Math.cos(a) * 0.29); } lathe(w, 0, 0, 0, p, 14);
};
const lampGlobeFar: Make = (w) => {
  w.style(MAT.metalPaint, [40, 46, 44]); lathe(w, 0, 0, 0, [0.17, 0, 0.15, 0.45, 0.06, 0.6, 0.055, 3.4], 5);
  w.style(MAT.plain, [255, 222, 176], { kind: KIND.glow, extra: 90 }); lathe(w, 0, 0, 0, [0.08, 3.43, 0.23, 3.72, 0.08, 4.0, 0, 4.05], 6);
};

const HOUSING: RGB = [30, 31, 33];
/** hooded lens socket facing −z */
function socket(w: MeshWriter, x: number, y: number, z: number, r: number, shape: "o" | "s" | "d" = "o") {
  w.style(MAT.metalPaint, [22, 23, 24]);
  const n = 10, b = w.n;
  // visor: a half tunnel, open below
  for (let k = 0; k <= n; k++) { const a = Math.PI * (-0.12 + (1.24 * k) / n), c = Math.cos(a), s = Math.sin(a); w.vert(x + c * r * 1.08, y + s * r * 1.08, z, c, s, 0, k, 0); w.vert(x + c * r * 1.08, y + s * r * 1.08, z - r * 1.35 * (0.55 + 0.45 * Math.max(0, s)), c, s, 0, k, 1); }
  for (let k = 0; k < n; k++) { const i = b + k * 2; w.tri(i, i + 2, i + 3).tri(i, i + 3, i + 1).tri(i, i + 3, i + 2).tri(i, i + 1, i + 3); }
  w.style(MAT.plain, [44, 44, 46]);
  disc(w, x, y, z - 0.004, r, shape);
}
/** a lens facing −z: round, square (red) or diamond (yellow), as on Québec's wide heads */
export function disc(w: MeshWriter, x: number, y: number, z: number, r: number, shape: "o" | "s" | "d" = "o") {
  const n = shape === "o" ? 16 : 4, off = shape === "s" ? Math.PI / 4 : 0, R = shape === "s" ? r * 1.2 : r, b = w.vert(x, y, z, 0, 0, -1, 0.5, 0.5);
  for (let k = 0; k < n; k++) { const a = off - (k / n) * 6.2832; w.vert(x + Math.cos(a) * R, y + Math.sin(a) * R, z, 0, 0, -1, 0.5, 0.5); }
  for (let k = 0; k < n; k++) w.tri(b, b + 1 + k, b + 1 + ((k + 1) % n));
}
const signal: Make = (w) => {
  w.style(MAT.concrete, CONC); lathe(w, 0, 0, 0, [0.3, -0.1, 0.3, 0.06, 0.27, 0.09, 0, 0.09], 10, true);
  w.style(MAT.metalPaint, STEEL); lathe(w, 0, 0.09, 0, [0.17, 0, 0.17, 0.05, 0.11, 0.1, 0.1, 1, 0.082, 5.7, 0.05, 5.78, 0, 5.8], 10);
  // pole head
  w.style(MAT.metalPaint, HOUSING);
  block(w, 0, 2.96, -0.29, 0.34, 0.94, 0.2);
  block(w, 0, 3.05, -0.12, 0.05, 0.05, 0.2); block(w, 0, 3.75, -0.12, 0.05, 0.05, 0.2);
  for (let k = 0; k < 3; k++) socket(w, 0, LENS.pole[k][1], -0.395, 0.115);
  // pedestrian heads, back to back along the kerb
  for (const s of [-1, 1]) {
    w.style(MAT.metalPaint, HOUSING); block(w, s * 0.24, 2.2, 0.02, 0.2, 0.42, 0.4); block(w, s * 0.12, 2.38, 0, 0.12, 0.04, 0.04);
    w.style(MAT.plain, [26, 27, 28]);
    const x = s * 0.342; if (s > 0) w.quad([x, 2.24, 0.18], [x, 2.24, -0.14], [x, 2.58, -0.14], [x, 2.58, 0.18]); else w.quad([x, 2.24, -0.14], [x, 2.24, 0.18], [x, 2.58, 0.18], [x, 2.58, -0.14]);
    w.style(MAT.metalPaint, HOUSING); block(w, s * 0.29, 2.6, 0.02, 0.24, 0.02, 0.42);
  }
  // push button and control box
  w.style(MAT.metalPaint, [226, 178, 32]); block(w, 0, 1.0, -0.12, 0.1, 0.2, 0.07);
  w.style(MAT.metalPaint, DARK); lathe(w, 0, 1.08, -0.165, [0.02, 0, 0.02, 0.03, 0, 0.03], 6, true);
};
/** the arm over the lanes, to the driver's left: the post stands at the right kerb */
const signalArm: Make = (w) => {
  w.style(MAT.metalPaint, STEEL); tube(w, [[0, 5.2, 0], [1.2, 5.42, 0], [3, 5.5, 0], [4.95, 5.52, 0]], 0.05, 7);
  w.style(MAT.metalPaint, HOUSING); block(w, 4.02, 5.2, -0.17, 1.62, 0.44, 0.2);
  block(w, 3.6, 5.45, -0.05, 0.05, 0.1, 0.12); block(w, 4.5, 5.45, -0.05, 0.05, 0.1, 0.12);
  w.style(MAT.metalPaint, [214, 168, 40]); for (const y of [5.66, 5.145]) block(w, 4.02, y, -0.1, 1.7, 0.035, 0.02);
  LENS.arm.forEach(([x, y], k) => socket(w, x, y, -0.275, 0.125, k < 2 ? "s" : k === 2 ? "d" : "o"));
};
const signalFar: Make = (w) => {
  w.style(MAT.metalPaint, STEEL); w.bar([0, 0, 0], [0, 5.7, 0], 0.09, 4);
  w.style(MAT.metalPaint, HOUSING); block(w, 0, 2.96, -0.29, 0.36, 0.94, 0.2); block(w, 0, 2.2, 0.02, 0.7, 0.42, 0.36);
};

/** galvanised sign post, 3 m; instances sink it to the height they need */
const post: Make = (w) => {
  w.style(MAT.metalPaint, GALV);
  // perforated U channel
  w.box([0, -1, 0], 1, 0, -0.03, 0.03, 0, 4, 0.0, 0.008, ""); w.box([0, -1, 0], 1, 0, -0.034, -0.026, 0, 4, 0, 0.03, ""); w.box([0, -1, 0], 1, 0, 0.026, 0.034, 0, 4, 0, 0.03, "");
};
const hydrant: Make = (w) => {
  // body is magenta-free: Montréal paints them red, with a yellow or reflective bonnet
  w.style(MAT.metalPaint, [196, 40, 30]);
  lathe(w, 0, 0, 0, [0.17, -0.03, 0.17, 0.035, 0.115, 0.05, 0.105, 0.09, 0.1, 0.42, 0.13, 0.44, 0.13, 0.48, 0.105, 0.5, 0.1, 0.62], 12);
  w.style(MAT.metalPaint, [232, 176, 30]);
  lathe(w, 0, 0.62, 0, [0.125, 0, 0.125, 0.03, 0.105, 0.09, 0.06, 0.14, 0.028, 0.15, 0.028, 0.2, 0, 0.2], 12);
  const nozzle = (x: number, z: number, r: number, l: number) => {
    w.style(MAT.metalPaint, [196, 40, 30]); w.bar([x * 0.06, 0.46, z * 0.06], [x * (0.1 + l), 0.46, z * (0.1 + l)], r, 8);
    w.style(MAT.metalPaint, [210, 158, 28]); w.bar([x * (0.1 + l), 0.46, z * (0.1 + l)], [x * (0.135 + l), 0.46, z * (0.135 + l)], r * 1.18, 6);
    const e = 0.135 + l; w.bar([x * e, 0.46, z * e], [x * (e + 0.03), 0.46, z * (e + 0.03)], r * 0.35, 4); cap(w, [x * e, 0.46, z * e], x, z, r * 1.18, 6);
  };
  nozzle(1, 0, 0.042, 0.05); nozzle(-1, 0, 0.042, 0.05); nozzle(0, -1, 0.062, 0.06);
  for (let k = 0; k < 6; k++) { const a = (k / 6) * 6.283; w.style(MAT.metalPaint, DARK); lathe(w, Math.cos(a) * 0.145, 0.035, Math.sin(a) * 0.145, [0.012, 0, 0.012, 0.02, 0, 0.022], 5, true); }
  // the marker that finds it under a metre of snow
  w.style(MAT.metalPaint, [206, 44, 32]); w.bar([0.1, 0.4, 0.08], [0.12, 1.75, 0.09], 0.009, 5);
  w.style(MAT.plain, [240, 240, 236]); w.bar([0.1185, 1.6, 0.0895], [0.12, 1.7, 0.09], 0.0105, 5);
};
function cap(w: MeshWriter, c: V, ax: number, az: number, r: number, n: number) {
  const b = w.vert(c[0], c[1], c[2], ax, 0, az, 0, 0);
  for (let k = 0; k < n; k++) { const a = (k / n) * 6.2832, h = Math.cos(a) * r; w.vert(c[0] - az * h, c[1] + Math.sin(a) * r, c[2] + ax * h, ax, 0, az, 0, 0); }
  for (let k = 0; k < n; k++) w.tri(b, b + 1 + ((k + 1) % n), b + 1 + k);
}
const bench: Make = (w) => {
  const slat: RGB = [176, 120, 76];
  w.style(MAT.wood, slat);
  for (let k = 0; k < 5; k++) block(w, 0, 0.42 + k * 0.004, -0.2 + k * 0.095, 1.8, 0.035, 0.075);
  for (let k = 0; k < 3; k++) { const y = 0.53 + k * 0.115, z = 0.245 + k * 0.03; w.box([0, y, z], 1, 0, -0.9, 0.9, 0, 0.09, -0.017, 0.017, ""); }
  w.style(MAT.metalPaint, BLACK);
  for (const x of [-0.72, 0, 0.72]) {
    tube(w, [[x, 0, -0.24], [x, 0.4, -0.2], [x, 0.41, 0.2], [x, 0.86, 0.33]], 0.018, 5); tube(w, [[x, 0.41, 0.1], [x, 0.2, 0.2], [x, 0, 0.3]], 0.018, 5);
    if (x) tube(w, [[x, 0.4, -0.2], [x, 0.63, -0.22], [x, 0.66, -0.1], [x, 0.64, 0.24]], 0.016, 5);
  }
};
const bin: Make = (w) => {
  // twin street bin: rubbish left, recycling (green) right
  for (const [x, c] of [[-0.29, [52, 56, 58]], [0.29, [44, 110, 72]]] as Array<[number, RGB]>) {
    w.style(MAT.metalPaint, [48, 52, 54]); lathe(w, x, 0, 0, [0.24, 0, 0.25, 0.02, 0.25, 0.78, 0.262, 0.8, 0.262, 0.84], 14);
    w.style(MAT.metalPaint, c); lathe(w, x, 0.84, 0, [0.262, 0, 0.255, 0.06, 0.2, 0.13, 0.1, 0.16, 0, 0.165], 14);
    w.style(MAT.plain, [12, 12, 13]); w.quad([x + 0.12, 0.875, -0.268], [x - 0.12, 0.875, -0.268], [x - 0.1, 0.94, -0.236], [x + 0.1, 0.94, -0.236]);
    w.style(MAT.metalPaint, [70, 75, 78]); for (let k = 0; k < 14; k++) { const a = (k / 14) * 6.283; w.bar([x + Math.cos(a) * 0.254, 0.05, Math.sin(a) * 0.254], [x + Math.cos(a) * 0.254, 0.76, Math.sin(a) * 0.254], 0.009, 3); }
    w.style(MAT.plain, c); w.quad([x + 0.1, 0.5, -0.27], [x - 0.1, 0.5, -0.27], [x - 0.1, 0.66, -0.27], [x + 0.1, 0.66, -0.27]);
  }
};
const bikeRack: Make = (w) => {
  // city hoop: an inverted U with a cross bar, square to the kerb
  w.style(MAT.metalPaint, STEEL);
  const p: V[] = [[0, 0, -0.4], [0, 0.62, -0.4]]; for (let k = 1; k < 7; k++) { const a = (k / 7) * Math.PI; p.push([0, 0.62 + Math.sin(a) * 0.2, -0.4 * Math.cos(a)]); } p.push([0, 0.62, 0.4], [0, 0, 0.4]);
  tube(w, p, 0.024, 7); w.bar([0, 0.36, -0.4], [0, 0.36, 0.4], 0.014, 5);
  for (const z of [-0.4, 0.4]) lathe(w, 0, 0, z, [0.06, 0, 0.06, 0.01, 0.024, 0.012], 8, true);
};
/** somebody's bike, locked for the day; frame white so instances can tint it */
const bike: Make = (w) => {
  const wheel = (z: number) => {
    w.style(MAT.rubber, [120, 120, 122]); hoop(w, 0, 0.34, z, 0.325, 0.019, 1, 0, 20, 4);
    w.style(MAT.metalPaint, [150, 152, 154]); hoop(w, 0, 0.34, z, 0.298, 0.009, 1, 0, 16, 3);
    for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI; w.bar([0.012, 0.34 - Math.sin(a) * 0.29, z - Math.cos(a) * 0.29], [-0.012, 0.34 + Math.sin(a) * 0.29, z + Math.cos(a) * 0.29], 0.0022, 3); }
    w.bar([-0.05, 0.34, z], [0.05, 0.34, z], 0.018, 5);
  };
  wheel(-0.51); wheel(0.51);
  w.style(MAT.metalPaint, [255, 255, 255]);
  const bb: V = [0, 0.29, 0.07], seat: V = [0, 0.8, 0.24], head: V = [0, 0.83, -0.33], low: V = [0, 0.7, -0.37];
  w.bar(bb, seat, 0.016, 6); w.bar(seat, head, 0.016, 6); w.bar(bb, low, 0.019, 6); w.bar(low, [0, 0.88, -0.315], 0.02, 6);
  for (const x of [-0.045, 0.045]) { w.bar([x * 0.5, 0.29, 0.09], [x, 0.34, 0.51], 0.009, 4); w.bar([x * 0.4, 0.76, 0.235], [x, 0.34, 0.51], 0.008, 4); w.bar([x * 0.8, 0.66, -0.385], [x, 0.34, -0.51], 0.011, 4); }
  w.style(MAT.metalPaint, DARK);
  w.bar(seat, [0, 0.93, 0.285], 0.013, 5); tube(w, [[0, 0.88, -0.315], [0, 0.98, -0.3], [0, 1.0, -0.37]], 0.012, 5); tube(w, [[-0.29, 1.02, -0.3], [-0.16, 1.02, -0.37], [0.16, 1.02, -0.37], [0.29, 1.02, -0.3]], 0.011, 5);
  w.bar([-0.02, 0.29, 0.07], [0.055, 0.29, 0.07], 0.02, 5); hoop(w, 0.045, 0.29, 0.07, 0.085, 0.006, 1, 0, 12, 3); w.bar([0.06, 0.29, 0.07], [0.065, 0.2, -0.07], 0.009, 4); w.bar([-0.05, 0.29, 0.07], [-0.055, 0.38, 0.21], 0.009, 4);
  block(w, 0.1, 0.19, -0.075, 0.08, 0.018, 0.06); block(w, -0.1, 0.375, 0.215, 0.08, 0.018, 0.06); w.bar([0.045, 0.375, 0.07], [0.045, 0.375, 0.51], 0.004, 3); w.bar([0.045, 0.205, 0.07], [0.045, 0.3, 0.51], 0.004, 3);
  w.style(MAT.rubber, [80, 80, 82]);
  const b = w.n; for (const [x, z, y] of [[0, 0.17, 0.945], [0.03, 0.25, 0.95], [0.075, 0.4, 0.955], [-0.075, 0.4, 0.955], [-0.03, 0.25, 0.95]]) w.vert(x, y, z, 0, 1, 0, x, z); w.tri(b, b + 4, b + 1).tri(b + 1, b + 4, b + 3).tri(b + 1, b + 3, b + 2);
  for (const x of [-0.25, 0.25]) w.bar([x * 0.84, 1.02, -0.33], [x * 1.16, 1.02, -0.3], 0.017, 5);
  // the lock everybody carries
  w.style(MAT.metalPaint, [30, 30, 32]); tube(w, [[0, 0.5, 0.17], [0.09, 0.56, 0.13], [0.1, 0.5, 0.02], [0, 0.42, 0.02]], 0.011, 4);
};
const planter: Make = (w) => {
  w.style(MAT.wood, [150, 116, 84]);
  for (let k = 0; k < 4; k++) { const y = 0.03 + k * 0.125; w.box([0, y, 0], 1, 0, -0.6, 0.6, 0, 0.118, -0.3, 0.3, k === 3 ? "b" : "bt"); }
  w.style(MAT.soil, [200, 180, 160]); block(w, 0, 0.5, 0, 1.1, 0.035, 0.5);
  w.style(MAT.metalPaint, DARK); for (const [x, z] of [[-0.58, -0.28], [0.58, -0.28], [-0.58, 0.28], [0.58, 0.28]]) block(w, x, 0, z, 0.06, 0.55, 0.06);
  // asters, grasses and a cabbage or two: what survives October
  const g: Array<[number, number, number, number, RGB]> = [[-0.4, 0.05, 0.19, 0.38, [112, 134, 66]], [-0.05, -0.08, 0.22, 0.3, [150, 120, 60]], [0.32, 0.06, 0.21, 0.42, [96, 122, 62]], [0.05, 0.14, 0.17, 0.34, [128, 74, 96]], [-0.25, -0.14, 0.13, 0.2, [186, 96, 60]], [0.48, -0.12, 0.12, 0.2, [176, 130, 160]]];
  g.forEach(([x, z, r, h, c], i) => { w.style(MAT.leaves, [Math.min(255, c[0] * 1.3), Math.min(255, c[1] * 1.3), Math.min(255, c[2] * 1.3)]); bush(w, x, 0.5, z, r, h, r, i + 1, 7); });
  w.style(MAT.plain, [170, 152, 96]);
  for (let k = 0; k < 16; k++) { const a = k * 2.4, r = 0.03 + (k % 4) * 0.02, x = 0.32 + Math.cos(a) * r, z = 0.04 + Math.sin(a) * r; const t: V = [x + Math.cos(a) * 0.2, 1.05 + (k % 3) * 0.1, z + Math.sin(a) * 0.12]; w.bar([x, 0.55, z], t, 0.0035, 3); }
};
const utilityPole: Make = (w) => {
  w.style(MAT.wood, [150, 134, 118]); lathe(w, 0, 0, 0, [0.16, -0.2, 0.15, 0.6, 0.105, 9.2, 0, 9.24], 10);
  w.box([0, 8.45, 0], 1, 0, -1.1, 1.1, 0, 0.11, -0.15, -0.06, ""); w.bar([-0.55, 8.45, -0.1], [0, 7.95, -0.1], 0.018, 4); w.bar([0.55, 8.45, -0.1], [0, 7.95, -0.1], 0.018, 4);
  w.style(MAT.metalPaint, [120, 78, 56]);
  for (const x of WIRE_X) lathe(w, x, 8.56, -0.105, [0.03, 0, 0.045, 0.03, 0.03, 0.06, 0.045, 0.09, 0.02, 0.14, 0, 0.14], 7);
  // transformer can, on every pole here; Hydro grey
  w.style(MAT.metalPaint, [156, 160, 160]); lathe(w, 0.02, 6.7, 0.36, [0, 0, 0.21, 0.02, 0.22, 0.05, 0.22, 0.8, 0.2, 0.86, 0, 0.88], 12); block(w, 0, 7, 0.15, 0.12, 0.3, 0.14);
  lathe(w, -0.08, 7.56, 0.36, [0.03, 0, 0.045, 0.05, 0.03, 0.1, 0.045, 0.15, 0.015, 0.22, 0, 0.22], 6); lathe(w, 0.12, 7.56, 0.36, [0.03, 0, 0.045, 0.05, 0.03, 0.1, 0.045, 0.15, 0.015, 0.22, 0, 0.22], 6);
  w.style(MAT.rubber, [90, 90, 92]); tube(w, [[-0.08, 7.78, 0.36], [-0.3, 8.2, 0.2], [-0.4, 8.6, -0.1]], 0.008, 3); w.bar([0.14, 0, 0.05], [0.115, 6.6, 0.05], 0.014, 4);
  w.style(MAT.metalPaint, [180, 184, 184]); block(w, 0, 1.6, -0.15, 0.1, 0.14, 0.01);
};
const utilityPoleFar: Make = (w) => {
  w.style(MAT.wood, [150, 134, 118]); lathe(w, 0, 0, 0, [0.16, -0.2, 0.15, 0.6, 0.105, 9.2], 5);
  w.box([0, 8.45, 0], 1, 0, -1.1, 1.1, 0, 0.11, -0.15, -0.06, "");
  w.style(MAT.metalPaint, [156, 160, 160]); lathe(w, 0.02, 6.7, 0.36, [0, 0, 0.21, 0.02, 0.22, 0.8, 0, 0.88], 6);
};
/** wire positions across the pole's cross-arm */
export const WIRE_X = [-0.95, -0.4, 0.4, 0.95] as const, WIRE_Y = 8.7;
const mailbox: Make = (w) => {
  w.style(MAT.metalPaint, [186, 34, 40]);
  for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) block(w, x, 0, z, 0.05, 0.2, 0.05);
  block(w, 0, 0.18, 0, 0.52, 0.86, 0.52, 0, "t");
  const p: V[] = []; for (let k = 0; k <= 6; k++) { const a = (k / 6) * Math.PI; p.push([0, 1.04 + Math.sin(a) * 0.2, -Math.cos(a) * 0.26]); }
  for (let k = 0; k < 6; k++) { w.quad([-0.26, p[k][1], p[k][2]], [-0.26, p[k + 1][1], p[k + 1][2]], [0.26, p[k + 1][1], p[k + 1][2]], [0.26, p[k][1], p[k][2]]); for (const s of [-1, 1]) { const b = w.vert(s * 0.26, 1.04, 0, s, 0, 0, 0, 0); w.vert(s * 0.26, p[k][1], p[k][2], s, 0, 0, 0, 0); w.vert(s * 0.26, p[k + 1][1], p[k + 1][2], s, 0, 0, 0, 0); if (s > 0) w.tri(b, b + 1, b + 2); else w.tri(b, b + 2, b + 1); } }
  w.style(MAT.plain, [20, 20, 22]); w.quad([0.2, 1.02, -0.263], [-0.2, 1.02, -0.263], [-0.2, 1.08, -0.263], [0.2, 1.08, -0.263]);
  w.style(MAT.plain, [236, 236, 232]); w.quad([0.16, 0.62, -0.262], [-0.16, 0.62, -0.262], [-0.16, 0.78, -0.262], [0.16, 0.78, -0.262]);
};
const bollard: Make = (w) => {
  w.style(MAT.metalPaint, [42, 45, 47]); lathe(w, 0, 0, 0, [0.09, 0, 0.09, 0.05, 0.06, 0.08, 0.057, 0.8, 0.072, 0.82, 0.072, 0.86, 0.05, 0.91, 0, 0.93], 12);
  w.style(MAT.plain, [236, 236, 230]); lathe(w, 0, 0, 0, [0.0595, 0.66, 0.0595, 0.73], 12, true);
};
/** terrace table with two bistro chairs, a coffee left on it */
const table: Make = (w) => {
  w.style(MAT.metalPaint, BLACK); lathe(w, 0, 0, 0, [0.22, 0, 0.22, 0.015, 0.03, 0.04, 0.025, 0.7, 0.05, 0.72], 10);
  w.style(MAT.woodPaint, [206, 196, 180]); lathe(w, 0, 0.72, 0, [0, 0, 0.34, 0, 0.35, 0.012, 0.34, 0.025, 0, 0.025], 16);
  w.style(MAT.plain, [244, 242, 236]); lathe(w, 0.1, 0.746, 0.05, [0.03, 0, 0.04, 0.06, 0.035, 0.06, 0.03, 0.045, 0, 0.045], 8); lathe(w, 0.1, 0.746, 0.05, [0, 0.004, 0.065, 0.008], 10);
  for (const [s, yaw] of [[1, 0.2], [-1, -0.15]]) {
    const z = s * 0.62, c = Math.cos(yaw), n = Math.sin(yaw), P = (x: number, y: number, d: number): V => [x * c - d * n, y, z + x * n + d * c];
    w.style(MAT.metalPaint, [178, 42, 36]);
    for (const [x, d] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) w.bar(P(x * 1.1, 0, d * 1.1), P(x, 0.45, d), 0.011, 4);
    w.box([...P(0, 0.45, 0)] as unknown as V, c, n, -0.2, 0.2, 0, 0.02, -0.2, 0.2, "");
    for (const x of [-0.18, 0.18]) w.bar(P(x, 0.46, s * 0.19), P(x * 0.95, 0.88, s * 0.25), 0.011, 4);
    for (const y of [0.64, 0.76, 0.86]) w.bar(P(-0.175, y, s * 0.235), P(0.175, y, s * 0.235), 0.012, 4);
  }
};
const cone: Make = (w) => {
  w.style(MAT.rubber, [90, 88, 86]); block(w, 0, 0, 0, 0.36, 0.035, 0.36);
  const band = (a: number, b: number, c: RGB) => { const r = (y: number) => 0.135 - y * 0.155; w.style(MAT.plain, c); lathe(w, 0, 0.035, 0, [r(a), a, r(b), b], 14); };
  const O: RGB = [246, 98, 24], W: RGB = [236, 236, 232];
  band(0, 0.3, O); band(0.3, 0.4, W); band(0.4, 0.48, O); band(0.48, 0.56, W); band(0.56, 0.7, O); w.style(MAT.plain, O); lathe(w, 0, 0.735, 0, [0.0265, 0, 0.02, 0.012, 0, 0.012], 10);
};
/** chantier barrier: orange and white boards on steel feet, a lamp on top */
const barrier: Make = (w) => {
  w.style(MAT.metalPaint, STEEL);
  for (const x of [-0.95, 0.95]) { w.bar([x, 0.02, -0.32], [x, 0.02, 0.32], 0.022, 5); w.bar([x, 0, 0], [x, 1.12, 0], 0.022, 5); }
  for (const y of [0.42, 0.82]) for (let k = 0; k < 8; k++) {
    w.style(MAT.plain, k % 2 ? [238, 238, 234] : [244, 100, 26]);
    const x0 = -1.2 + k * 0.3, x1 = x0 + 0.3, s = 0.12, cl = (v: number) => Math.max(-1.2, Math.min(1.2, v));
    sheet(w, [cl(x1), y, -0.03], [cl(x0), y, -0.03], [cl(x0 + s), y + 0.24, -0.03], [cl(x1 + s), y + 0.24, -0.03]);
  }
  w.style(MAT.metalPaint, DARK); block(w, 0.95, 1.12, 0, 0.12, 0.1, 0.08);
  w.style(MAT.plain, [255, 150, 30], { kind: KIND.glow, extra: 215 }); w.bar([0.95, 1.31, -0.045], [0.95, 1.31, 0.045], 0.085, 10); cap(w, [0.95, 1.31, -0.045], 0, -1, 0.085, 10); cap(w, [0.95, 1.31, 0.045], 0, 1, 0.085, 10);
};
const parkingMeter: Make = (w) => {
  // pay post for a row of numbered spaces
  w.style(MAT.metalPaint, [70, 76, 80]); block(w, 0, 0, 0, 0.3, 0.06, 0.26); block(w, 0, 0.06, 0, 0.24, 1.26, 0.2);
  w.style(MAT.metalPaint, [42, 116, 176]); block(w, 0, 1.32, 0, 0.3, 0.36, 0.24); lathe(w, 0, 1.68, 0, [0.15, 0, 0.11, 0.05, 0, 0.06], 8);
  w.style(MAT.plain, [24, 30, 32]); w.quad([0.09, 1.44, 0.122], [0.09, 1.6, 0.122], [-0.09, 1.6, 0.122], [-0.09, 1.44, 0.122]);
  w.style(MAT.plain, [240, 240, 238]); w.quad([0.08, 1.42, -0.122], [-0.08, 1.42, -0.122], [-0.08, 1.6, -0.122], [0.08, 1.6, -0.122]);
};

/* ---- rare things: baked into the tile ---- */
const STM: RGB = [0, 138, 206];
const busShelter: Make = (w) => {
  // front open towards the road
  w.style(MAT.metalPaint, [70, 74, 78]);
  for (const x of [-1.9, -0.63, 0.63, 1.9]) { w.bar([x, 0, 0.62], [x, 2.35, 0.62], 0.032, 6); } for (const x of [-1.9, 1.9]) w.bar([x, 0, -0.62], [x, 2.35, -0.62], 0.032, 6);
  w.style(MAT.metalPaint, STM); block(w, 0, 2.35, 0, 4.1, 0.16, 1.5);
  w.style(MAT.plain, [250, 250, 246], { kind: KIND.glow, extra: 30 }); w.quad([-1.6, 2.345, -0.1], [1.6, 2.345, -0.1], [1.6, 2.345, 0.1], [-1.6, 2.345, 0.1]);
  // panes are thin rails and a frosted band: real glass would need a second pass
  w.style(MAT.metalPaint, [70, 74, 78]);
  for (const y of [0.25, 2.2]) { w.bar([-1.9, y, 0.62], [1.9, y, 0.62], 0.018, 4); for (const x of [-1.9, 1.9]) w.bar([x, y, -0.62], [x, y, 0.62], 0.018, 4); }
  w.style(MAT.plain, [214, 226, 230]); sheet(w, [-1.88, 1.05, 0.62], [1.88, 1.05, 0.62], [1.88, 1.13, 0.62], [-1.88, 1.13, 0.62]); sheet(w, [-1.9, 1.05, 0.6], [-1.9, 1.05, -0.6], [-1.9, 1.13, -0.6], [-1.9, 1.13, 0.6]);
  // lit poster case at one end
  w.style(MAT.metalPaint, [60, 64, 68]); block(w, 1.9, 0.3, 0, 0.14, 1.85, 1.2);
  for (const s of [-1, 1]) {
    const x = 1.9 + s * 0.073, q = (z0: number, z1: number, y0: number, y1: number, c: RGB, e: number) => { w.style(MAT.plain, c, { kind: KIND.glow, extra: 201 + e }); const a: V = [x + s * 0.002 * (e % 3), y0, z0], b: V = [x + s * 0.002 * (e % 3), y0, z1], d: V = [a[0], y1, z1], f: V = [a[0], y1, z0]; if (s > 0) w.quad(b, a, f, d); else w.quad(a, b, d, f); };
    q(-0.52, 0.52, 0.42, 2.05, [228, 120, 70], 3); q(-0.4, 0.2, 0.6, 1.3, [246, 226, 190], 4); q(-0.1, 0.45, 1.1, 1.85, [60, 110, 130], 5);
  }
  w.style(MAT.wood, [180, 130, 88]); block(w, -0.5, 0.45, 0.42, 2.2, 0.05, 0.34); w.style(MAT.metalPaint, DARK); for (const x of [-1.4, 0.4]) block(w, x, 0, 0.42, 0.05, 0.45, 0.28);
};
/** blue totem with the arrow-in-circle idea reduced to a plain white arrow: no logo */
const metro: Make = (w) => {
  w.style(MAT.metalPaint, DARK); w.bar([0, 0, 0], [0, 3.3, 0], 0.06, 8);
  w.style(MAT.metalPaint, STM); block(w, 0, 3.0, 0, 0.95, 0.95, 0.14);
  for (const s of [-1, 1]) {
    w.style(MAT.plain, [250, 250, 250], { kind: KIND.glow, extra: 210 });
    const z = s * 0.073, P = (x: number, y: number): V => [x * -s, 3.0 + y, z];
    w.quad(P(-0.07, 0.42), P(0.07, 0.42), P(0.07, 0.82), P(-0.07, 0.82)); const b = w.vert(...P(-0.24, 0.44), 0, 0, s, 0, 0); w.vert(...P(0, 0.14), 0, 0, s, 0, 0); w.vert(...P(0.24, 0.44), 0, 0, s, 0, 0); w.tri(b, b + 1, b + 2);
  }
  // stair mouth with a low granite wall and rail, going down away from the front
  w.style(MAT.granite, [226, 224, 218]); block(w, 1.4, 0, 0.2, 0.25, 0.9, 4.2); block(w, 4.2, 0, 0.2, 0.25, 0.9, 4.2); block(w, 2.8, 0, 2.2, 2.6, 0.9, 0.25);
  w.style(MAT.metalPaint, STEEL); for (const x of [1.4, 4.2]) w.bar([x, 1.02, -1.9], [x, 1.02, 2.3], 0.024, 6);
  w.style(MAT.plain, [16, 17, 19]); w.quad([1.53, 0.02, 2.05], [4.07, 0.02, 2.05], [4.07, 0.02, -1.3], [1.53, 0.02, -1.3]);
  for (let k = 0; k < 5; k++) { w.style(MAT.granite, [200 - k * 34, 198 - k * 34, 194 - k * 34]); w.quad([1.53, 0.03, -1.5 + k * 0.32], [4.07, 0.03, -1.5 + k * 0.32], [4.07, 0.03, -1.78 + k * 0.32], [1.53, 0.03, -1.78 + k * 0.32]); }
};
/** Square-Victoria: the cast-iron entrance Paris gave, two plant stems holding amber lamps */
const metroNouveau: Make = (w) => {
  const G: RGB = [58, 104, 78];
  w.style(MAT.granite, [226, 224, 218]); for (const x of [-1.7, 1.7]) block(w, x, 0, 1.3, 0.3, 0.35, 5); block(w, 0, 0, 3.8, 3.7, 0.35, 0.3);
  w.style(MAT.metalPaint, G);
  const rail = (x0: number, z0: number, x1: number, z1: number) => {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 0.9);
    for (let k = 0; k < n; k++) {
      const p = (t: number): [number, number] => [x0 + ((x1 - x0) * (k + t)) / n, z0 + ((z1 - z0) * (k + t)) / n], [a, b] = p(0), [c, d] = p(0.5), [e, f] = p(1);
      w.bar([a, 0.35, b], [a, 1.25, b], 0.024, 5); tube(w, [[a, 0.45, b], [c, 0.62, d], [e, 0.45, f]], 0.016, 4); tube(w, [[a, 1.1, b], [p(0.25)[0], 0.8, p(0.25)[1]], [c, 1.02, d], [p(0.75)[0], 0.8, p(0.75)[1]], [e, 1.1, f]], 0.016, 4);
      w.bar([c, 0.62, d], [c, 1.02, d], 0.012, 4); w.bar([a, 1.25, b], [e, 1.25, f], 0.028, 5);
    }
  };
  rail(-1.7, -1.1, -1.7, 3.8); rail(1.7, -1.1, 1.7, 3.8); rail(-1.7, 3.8, 1.7, 3.8);
  for (const s of [-1, 1]) {
    lathe(w, s * 1.7, 0, -1.2, [0.2, 0, 0.18, 0.4, 0.09, 0.7, 0.07, 1.4, 0.06, 2.6], 10);
    tube(w, [[s * 1.7, 2.5, -1.2], [s * 1.74, 3.2, -1.2], [s * 1.6, 3.8, -1.25], [s * 1.2, 4.15, -1.35], [s * 0.85, 4.05, -1.5]], 0.05, 7); tube(w, [[s * 1.7, 2.7, -1.2], [s * 1.95, 3.2, -1.2], [s * 1.85, 3.6, -1.2]], 0.03, 5);
    w.style(MAT.plain, [255, 150, 60], { kind: KIND.glow, extra: 80 }); lathe(w, s * 0.85, 3.62, -1.52, [0, 0, 0.09, 0.05, 0.13, 0.2, 0.09, 0.36, 0.04, 0.44], 9);
    w.style(MAT.metalPaint, G);
  }
  tube(w, [[-1.7, 2.75, -1.2], [-0.8, 3.02, -1.2], [0, 2.95, -1.2], [0.8, 3.02, -1.2], [1.7, 2.75, -1.2]], 0.03, 5);
  w.style(MAT.woodPaint, [232, 214, 150]); block(w, 0, 2.35, -1.2, 2.3, 0.55, 0.05);
  w.style(MAT.plain, [16, 17, 19]); w.quad([-1.55, 0.02, 3.65], [1.55, 0.02, 3.65], [1.55, 0.02, -0.4], [-1.55, 0.02, -0.4]);
};
const fountain: Make = (w) => {
  w.style(MAT.limestone, [236, 232, 222]); lathe(w, 0, 0, 0, [2.6, -0.1, 2.6, 0.12, 2.35, 0.14, 2.3, 0.5, 2.42, 0.55, 2.42, 0.62, 2.12, 0.62, 2.08, 0.3], 28);
  lathe(w, 0, 0.2, 0, [0.5, 0, 0.42, 0.4, 0.22, 0.7, 0.2, 1.1, 0.95, 1.35, 1.05, 1.45, 0.98, 1.45, 0.2, 1.35, 0.13, 1.6, 0.12, 2.0, 0.45, 2.15, 0.5, 2.22, 0.1, 2.2, 0.07, 2.4, 0.1, 2.5, 0, 2.6], 18);
  w.style(MAT.metalPaint, [96, 124, 132]); lathe(w, 0, 0.5, 0, [2.1, 0, 0, 0.005], 28); lathe(w, 0, 1.6, 0, [0.98, 0, 0, 0.004], 18);
  w.style(MAT.plain, [226, 236, 240]);
  for (let k = 0; k < 12; k++) { const a = (k / 12) * 6.283, c = Math.cos(a), s = Math.sin(a); tube(w, [[c * 1.03, 1.62, s * 1.03], [c * 1.2, 1.45, s * 1.2], [c * 1.33, 1.05, s * 1.33], [c * 1.4, 0.5, s * 1.4]], 0.012, 3); }
};
const statue: Make = (w) => {
  w.style(MAT.granite, [222, 218, 210]); block(w, 0, 0, 0, 2.2, 0.25, 2.2); block(w, 0, 0.25, 0, 1.8, 0.25, 1.8); block(w, 0, 0.5, 0, 1.1, 1.9, 1.1); block(w, 0, 2.4, 0, 1.35, 0.18, 1.35);
  w.style(MAT.metalPaint, [150, 120, 70]); w.quad([0.35, 1.2, -0.555], [-0.35, 1.2, -0.555], [-0.35, 1.7, -0.555], [0.35, 1.7, -0.555]);
  // a standing figure in a long coat, one arm out: bronze gone green
  w.style(MAT.copper, [170, 196, 178]); lathe(w, 0, 2.58, 0, [0.3, 0, 0.27, 0.25, 0.23, 0.7, 0.2, 1.0, 0.25, 1.25, 0.27, 1.48, 0.12, 1.6, 0.075, 1.66], 12); lathe(w, 0, 4.22, 0, [0.07, 0, 0.12, 0.07, 0.125, 0.17, 0.08, 0.27, 0, 0.3], 10);
  tube(w, [[0.24, 4.02, 0], [0.38, 3.72, -0.06], [0.3, 3.5, -0.26]], 0.062, 6); tube(w, [[-0.24, 4.02, 0], [-0.5, 3.9, -0.16], [-0.72, 4.05, -0.34]], 0.06, 6); w.bar([-0.72, 4.05, -0.34], [-0.86, 4.12, -0.42], 0.035, 5);
  block(w, 0, 4.42, 0, 0.36, 0.03, 0.36); lathe(w, 0, 4.44, 0, [0.12, 0, 0.11, 0.14, 0, 0.16], 9);
};
const playground: Make = (w) => {
  const R: RGB = [206, 58, 44], B: RGB = [36, 104, 168], Y: RGB = [236, 178, 40], G: RGB = [84, 150, 74];
  // tower with a roof, slide, climbing net, bridge
  for (const [x, z] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) { w.style(MAT.metalPaint, B); w.bar([x, 0, z], [x, 2.9, z], 0.05, 7); }
  w.style(MAT.metalPaint, DARK); block(w, 0, 1.3, 0, 1.5, 0.06, 1.5);
  w.style(MAT.metalPaint, R); const top: V = [0, 3.7, 0], c: V[] = [[-0.95, 2.85, -0.95], [0.95, 2.85, -0.95], [0.95, 2.85, 0.95], [-0.95, 2.85, 0.95]];
  for (let k = 0; k < 4; k++) { const a = c[(k + 1) % 4], b = c[k], i = w.n, nx = (a[0] + b[0]) / 2, nz = (a[2] + b[2]) / 2; w.vert(...a, nx * 0.6, 0.7, nz * 0.6, 0, 0); w.vert(...b, nx * 0.6, 0.7, nz * 0.6, 1, 0); w.vert(...top, nx * 0.6, 0.7, nz * 0.6, 0.5, 1); w.tri(i, i + 1, i + 2).tri(i, i + 2, i + 1); }
  w.style(MAT.metalPaint, Y); let p: V = [0.72, 1.34, 0]; for (let k = 1; k <= 8; k++) { const t = k / 8, q: V = [0.72 + t * 2.7, 1.34 - (t * t * (3 - 2 * t)) * 1.12, 0]; sheet(w, [p[0], p[1], 0.26], [q[0], q[1], 0.26], [q[0], q[1], -0.26], [p[0], p[1], -0.26]); for (const z of [-0.26, 0.26]) sheet(w, [p[0], p[1], z], [q[0], q[1], z], [q[0], q[1] + 0.17, z], [p[0], p[1] + 0.17, z]); p = q; }
  w.style(MAT.metalPaint, G); sheet(w, [-0.7, 1.36, 0.7], [0.7, 1.36, 0.7], [0.7, 2.05, 0.7], [-0.7, 2.05, 0.7]);
  w.style(MAT.plain, [214, 196, 160]); for (let k = 0; k <= 6; k++) { w.bar([-0.72, 1.3, -0.6 + k * 0.2], [-1.9, 0, -0.6 + k * 0.2], 0.012, 4); w.bar([-0.72 - k * 0.19, 1.3 - k * 0.21, -0.6], [-0.72 - k * 0.19, 1.3 - k * 0.21, 0.6], 0.012, 4); }
  // swings
  w.style(MAT.metalPaint, B); for (const x of [-2, 2]) { w.bar([x, 0, 3.6], [x, 2.4, 4.4], 0.045, 6); w.bar([x, 0, 5.2], [x, 2.4, 4.4], 0.045, 6); } w.bar([-2.1, 2.4, 4.4], [2.1, 2.4, 4.4], 0.05, 7);
  for (const x of [-1, 1]) { w.style(MAT.metalPaint, GALV); w.bar([x - 0.22, 2.36, 4.4], [x - 0.22, 0.52, 4.4], 0.008, 3); w.bar([x + 0.22, 2.36, 4.4], [x + 0.22, 0.52, 4.4], 0.008, 3); w.style(MAT.rubber, [90, 90, 92]); block(w, x, 0.5, 4.4, 0.5, 0.03, 0.18); }
};
const picnic: Make = (w) => {
  w.style(MAT.wood, [170, 128, 88]); for (let k = 0; k < 5; k++) block(w, 0, 0.73, -0.3 + k * 0.15, 1.8, 0.04, 0.135); for (const z of [-0.72, -0.57, 0.57, 0.72]) block(w, 0, 0.43, z, 1.8, 0.04, 0.135);
  for (const x of [-0.65, 0.65]) { block(w, x, 0.39, 0, 0.045, 0.09, 1.6); block(w, x, 0.68, 0, 0.045, 0.06, 0.74); for (const s of [-1, 1]) w.bar([x, 0, s * 0.62], [x, 0.7, s * 0.2], 0.036, 4); }
};
const flag: Make = (w) => {
  w.style(MAT.metalPaint, [214, 216, 218]); lathe(w, 0, 0, 0, [0.12, 0, 0.1, 0.1, 0.055, 0.14, 0.035, 9, 0.07, 9.05, 0, 9.16], 10);
  // Québec's blue field and white cross, caught mid-ripple
  const at = (u: number, v: number, o: number): V => { const a = Math.sin(u * 5 + v) * 0.16 * u, n = [0, 1] as const; return [0.05 + u * 2.4, 7.3 + v * 1.6 - u * 0.12, a + n[1] * o]; };
  const cell = (u0: number, v0: number, u1: number, v1: number, c: RGB) => { w.style(MAT.plain, c); const n = Math.max(1, Math.round((u1 - u0) * 12)); for (let k = 0; k < n; k++) { const a = u0 + ((u1 - u0) * k) / n, b = u0 + ((u1 - u0) * (k + 1)) / n; sheet(w, at(a, v0, 0), at(b, v0, 0), at(b, v1, 0), at(a, v1, 0)); } };
  const B: RGB = [20, 70, 150], W: RGB = [244, 244, 242];
  cell(0, 0, 0.42, 0.4, B); cell(0.58, 0, 1, 0.4, B); cell(0, 0.6, 0.42, 1, B); cell(0.58, 0.6, 1, 1, B); cell(0, 0.4, 1, 0.6, W); cell(0.42, 0, 0.58, 0.4, W); cell(0.42, 0.6, 0.58, 1, W);
};

const MAKE = {
  lampCobra, lampCobraFar, lampGlobe, lampGlobeFar, signal, signalArm, signalFar, post, hydrant, bench, bin, bikeRack, bike, planter, utilityPole, utilityPoleFar, mailbox, bollard, table, cone, barrier, parkingMeter,
  busShelter, metro, metroNouveau, fountain, statue, playground, picnic, flag,
};
export type ModelName = keyof typeof MAKE;
const made = new Map<string, MeshData>();
export function model(name: ModelName): MeshData {
  let d = made.get(name);
  if (!d) { const w = new MeshWriter(); MAKE[name](w); made.set(name, (d = w.finish())); }
  return d;
}
export const MODELS = Object.keys(MAKE) as ModelName[];
