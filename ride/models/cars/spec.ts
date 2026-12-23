/**
 * The vehicles on the street, as numbers: silhouettes, windows, doors, lamps. Typical proportions of their class,
 * nobody's brand. Lengths in metres; `s` runs from the front bumper back, `y` up from the road, `x` to the right.
 */
export const KIND = { hatch: 0, sedan: 1, suv: 2, minivan: 3, pickup: 4, ev: 5, taxi: 6, police: 7, van: 8, boxTruck: 9, bus: 10, school: 11, garbage: 12, plow: 13, scooter: 14 } as const;
export type Kind = (typeof KIND)[keyof typeof KIND];
export const KINDS = 15;
/** a curve through points, straight between them, rounded when read (see soft) */
export type Line = Array<readonly [number, number]>;

/** what a vertex is: how the shader treats it */
export const CODE = { skin: 0, plain: 1, paint: 2, tyre: 3, rim: 4, under: 5, sign: 6, plate: 7, beacon: 8, glass: 9 } as const;
export interface Block { at: [x: number, y: number, s: number]; half: [number, number, number]; bevel?: number; /** turned about x, radians */ tilt?: number; code?: number; color?: number; rough?: number; metal?: number; /** a second one on the other side */ pair?: boolean; /** also on the far model */ far?: boolean }

export interface Spec {
  name: string; L: number; W: number; H: number; wb: number; fo: number; R: number;
  /** extra rear axle this far behind the first */
  tandem?: number;
  /** half width of a tyre, and of a pair at the back */
  tyre: number; dual?: boolean;
  clear: number;
  /** where the lofted body ends when a box stands behind the cab */
  end?: number;
  top: Line; belt: Line;
  /** half width of the roof against the body; how upright the corners are in plan (front, back) */
  roof: number; cf: number; cr: number; nf: number; nr: number;
  /** how far the front and back lean in with height: y → metres */
  nose: Line; tail: Line;
  /** half-width factor by height, 0 sill … 1 belt */
  side: Line;
  flare: number;
  blocks: Block[];
  /** side windows from, to; pillars between them; door seams */
  win: Array<[number, number]>; doors: number[]; handles: number[];
  /** the windscreen's and rear window's run along `top` */
  screen: [number, number]; back?: [number, number];
  /** lamps: y0, y1, how far in from the edge they reach (front, x), how far round the corner (side, s) */
  head: [number, number, number, number]; rear: [number, number, number, number];
  grille: "wide" | "bar" | "none" | "truck";
  /** black plastic round the arches and along the sill */
  clad: number;
  plate: number;
  /** left and right sides differ: own drawing each */
  two?: boolean;
  /** which noise it makes: ride/audio/mix.ts */
  sound: "car" | "ev" | "bus" | "truck" | "moto";
  /** two wheels in line: half the distance between the halves of a tyre */
  single?: number;
}

const BLACK = 0x101112;
const mirror = (y: number, s: number, x: number, k = 1): Block[] => [{ at: [x + 0.085 * k, y, s], half: [0.095 * k, 0.062 * k, 0.05 * k], bevel: 0.032 * k, code: CODE.paint, pair: true, far: true }, { at: [x - 0.03, y - 0.055 * k, s - 0.01], half: [0.05 * k, 0.018 * k, 0.025 * k], bevel: 0.01, code: CODE.plain, color: BLACK, rough: 0.6, pair: true }];
const wipers = (y: number, s: number): Block[] => [{ at: [-0.18, y, s], half: [0.3, 0.006, 0.011], bevel: 0.004, color: BLACK, rough: 0.7 }, { at: [0.38, y, s], half: [0.24, 0.006, 0.011], bevel: 0.004, color: BLACK, rough: 0.7 }];
const plate = (y: number, s: number): Block => ({ at: [0, y, s], half: [0.152, 0.076, 0.006], bevel: 0.002, code: CODE.plate });
const SIDE: Line = [[0, 0.945], [0.18, 0.975], [0.45, 1], [0.72, 0.995], [1, 0.965]];
const NOSE: Line = [[0.15, 0.05], [0.3, 0], [0.5, 0], [0.62, 0.035], [0.8, 0.11], [1.1, 0.2]], TAIL: Line = [[0.15, 0.07], [0.32, 0.01], [0.55, 0], [0.7, 0.035], [0.95, 0.07], [1.3, 0.1]];

const sedan: Spec = {
  name: "sedan", L: 4.66, W: 1.81, H: 1.44, wb: 2.7, fo: 0.92, R: 0.325, tyre: 0.107, clear: 0.2,
  top: [[0, 0.76], [0.25, 0.83], [0.7, 0.91], [1.3, 0.985], [2.05, 1.385], [2.35, 1.435], [2.85, 1.44], [3.25, 1.41], [4.05, 1.08], [4.45, 1.055], [4.66, 1.01]],
  belt: [[0, 0.7], [0.6, 0.79], [1.3, 0.875], [2.6, 0.915], [3.9, 0.955], [4.66, 0.93]],
  roof: 0.7, cf: 0.62, cr: 0.5, nf: 2.7, nr: 3.1, nose: NOSE, tail: TAIL, side: SIDE, flare: 0.012, clad: 0,
  blocks: [...mirror(0.99, 1.5, 0.89), ...wipers(1.0, 1.36), plate(0.86, 4.6), { at: [0, 1.46, 3.42], half: [0.018, 0.026, 0.07], bevel: 0.012, code: CODE.paint, tilt: 0.3 }, { at: [0.55, 0.27, 4.52], half: [0.06, 0.028, 0.06], bevel: 0.02, color: 0x8c8f92, rough: 0.3, metal: 1 }],
  win: [[1.5, 2.44], [2.5, 3.32], [3.38, 3.7]], doors: [1.42, 2.47, 3.42], handles: [2.28, 3.24], screen: [1.3, 2.08], back: [3.27, 4.03],
  head: [0.62, 0.755, 0.42, 0.5], rear: [0.74, 0.9, 0.4, 0.36], grille: "wide", plate: 0.86, sound: "car",
};
const suv: Spec = {
  name: "suv", L: 4.6, W: 1.87, H: 1.68, wb: 2.68, fo: 0.92, R: 0.36, tyre: 0.117, clear: 0.27,
  top: [[0, 0.93], [0.18, 1.0], [0.6, 1.07], [1.18, 1.14], [1.82, 1.58], [2.15, 1.665], [2.9, 1.68], [3.8, 1.63], [4.1, 1.58], [4.42, 1.16], [4.6, 1.08]],
  belt: [[0, 0.86], [0.6, 0.96], [1.2, 1.03], [2.6, 1.06], [4.0, 1.12], [4.6, 1.05]],
  roof: 0.76, cf: 0.55, cr: 0.42, nf: 3, nr: 3.4, nose: [[0.2, 0.08], [0.38, 0], [0.6, 0], [0.8, 0.03], [1.0, 0.09], [1.3, 0.16]], tail: [[0.2, 0.09], [0.4, 0.01], [0.6, 0], [0.8, 0.03], [1.1, 0.05], [1.6, 0.05]], side: [[0, 0.94], [0.2, 0.975], [0.48, 1], [0.75, 0.995], [1, 0.965]], flare: 0.022, clad: 0.05,
  blocks: [...mirror(1.13, 1.42, 0.92, 1.12), ...wipers(1.155, 1.24), plate(0.88, 4.59), { at: [0.64, 1.7, 2.95], half: [0.018, 0.018, 0.85], bevel: 0.012, color: 0x7e8286, rough: 0.35, metal: 1, pair: true }, { at: [0, 1.635, 4.14], half: [0.56, 0.02, 0.1], bevel: 0.015, code: CODE.paint, tilt: 0.12, far: true }],
  win: [[1.42, 2.36], [2.43, 3.24], [3.33, 3.98]], doors: [1.34, 2.4, 3.36], handles: [2.2, 3.12], screen: [1.18, 1.86], back: [4.08, 4.46],
  head: [0.76, 0.9, 0.46, 0.5], rear: [0.88, 1.08, 0.36, 0.38], grille: "wide", plate: 0.88, sound: "car",
};
const TAXI: Block = { at: [0, 1.5, 2.55], half: [0.24, 0.06, 0.09], bevel: 0.03, code: CODE.sign, far: true };

/** cab of the trucks: short, upright */
const cab = (h: number): Pick<Spec, "top" | "belt" | "roof" | "cf" | "cr" | "nf" | "nr" | "nose" | "tail" | "side" | "win" | "doors" | "handles" | "screen"> => ({
  top: [[0, 1.42], [0.12, 1.5], [0.62, h - 0.12], [0.85, h], [2.05, h], [2.15, h - 0.03]], belt: [[0, 1.3], [0.4, 1.36], [2.15, 1.38]],
  roof: 0.86, cf: 0.36, cr: 0.12, nf: 3.4, nr: 6, nose: [[0.3, 0.02], [0.5, 0], [0.9, 0], [1.3, 0.04], [h, 0.1]], tail: [[0, 0], [h, 0]], side: [[0, 0.95], [0.2, 0.985], [0.6, 1], [1, 0.985]], win: [[0.5, 1.5]], doors: [0.42, 1.62], handles: [1.46], screen: [0.1, 0.64],
});

export const SPECS: Spec[] = [
  { ...sedan, name: "hatch", L: 4.1, W: 1.77, H: 1.48, wb: 2.58, fo: 0.84, R: 0.315,
    top: [[0, 0.8], [0.2, 0.87], [0.6, 0.94], [1.08, 1.0], [1.78, 1.41], [2.1, 1.475], [2.7, 1.48], [3.45, 1.41], [3.62, 1.375], [3.98, 1.0], [4.1, 0.95]], belt: [[0, 0.73], [0.6, 0.83], [1.1, 0.9], [2.4, 0.94], [3.6, 0.995], [4.1, 0.93]],
    roof: 0.72, cf: 0.56, cr: 0.44, nr: 3.2, blocks: [...mirror(1.0, 1.3, 0.87), ...wipers(1.01, 1.14), plate(0.77, 4.085), { at: [0, 1.4, 3.62], half: [0.5, 0.016, 0.08], bevel: 0.012, code: CODE.paint, tilt: 0.12, far: true }, { at: [0.5, 0.25, 3.98], half: [0.05, 0.026, 0.05], bevel: 0.02, color: 0x8c8f92, rough: 0.3, metal: 1 }],
    win: [[1.28, 2.2], [2.27, 3.02], [3.1, 3.46]], doors: [1.2, 2.24, 3.12], handles: [2.05, 2.9], screen: [1.08, 1.8], back: [3.6, 3.99], head: [0.64, 0.79, 0.44, 0.52], rear: [0.8, 0.98, 0.34, 0.34], plate: 0.77 },
  sedan,
  suv,
  { ...suv, name: "minivan", L: 5.12, W: 1.99, H: 1.76, wb: 3.05, fo: 0.98, R: 0.345, clear: 0.2,
    top: [[0, 0.82], [0.2, 0.9], [0.6, 0.98], [1.05, 1.06], [1.95, 1.62], [2.3, 1.735], [3.2, 1.76], [4.5, 1.71], [4.72, 1.66], [4.98, 1.14], [5.12, 1.04]], belt: [[0, 0.75], [0.6, 0.87], [1.2, 0.96], [2.6, 1.0], [4.6, 1.05], [5.12, 1.0]],
    roof: 0.78, cf: 0.66, nf: 2.7, nose: NOSE, clad: 0, flare: 0.01,
    blocks: [...mirror(1.07, 1.5, 0.97, 1.15), ...wipers(1.075, 1.12), plate(0.9, 5.105), { at: [0.7, 1.775, 3.4], half: [0.016, 0.016, 1.0], bevel: 0.01, color: 0x6e7276, rough: 0.35, metal: 1, pair: true }, { at: [0.985, 0.985, 3.75], half: [0.006, 0.012, 0.75], bevel: 0.004, color: 0x1a1b1c, rough: 0.6, pair: true }],
    win: [[1.55, 2.5], [2.58, 3.6], [3.68, 4.6]], doors: [1.36, 2.54, 3.66], handles: [2.34, 2.76], screen: [1.05, 2.0], back: [4.7, 5.0], head: [0.64, 0.8, 0.42, 0.62], rear: [0.92, 1.12, 0.3, 0.3], plate: 0.9 },
  { ...suv, name: "pickup", L: 5.8, W: 2.03, H: 1.93, wb: 3.68, fo: 0.95, R: 0.405, tyre: 0.13, clear: 0.33,
    top: [[0, 1.12], [0.12, 1.2], [0.6, 1.25], [1.45, 1.28], [2.05, 1.84], [2.35, 1.92], [3.2, 1.93], [3.62, 1.87], [3.78, 1.42], [3.9, 1.38], [5.7, 1.38], [5.8, 1.36]], belt: [[0, 1.05], [0.6, 1.13], [1.4, 1.17], [3.6, 1.2], [3.85, 1.33], [5.8, 1.34]],
    roof: 0.76, cf: 0.42, cr: 0.16, nf: 3.6, nr: 5, nose: [[0.3, 0.05], [0.5, 0], [0.75, 0.02], [0.85, 0.05], [1.2, 0.09], [1.6, 0.1]], tail: [[0.3, 0], [0.72, 0], [0.8, 0.06], [1.4, 0.07]], flare: 0.03, clad: 0.03,
    blocks: [...mirror(1.3, 1.72, 1.0, 1.35), ...wipers(1.29, 1.5), plate(0.66, 5.795), { at: [0, 0.64, 5.78], half: [0.93, 0.09, 0.07], bevel: 0.03, color: 0xa9adb0, rough: 0.25, metal: 1, far: true }, { at: [1.0, 0.42, 2.7], half: [0.05, 0.025, 0.85], bevel: 0.02, color: BLACK, rough: 0.6, pair: true }],
    win: [[1.72, 2.62], [2.7, 3.5]], doors: [1.6, 2.66, 3.58], handles: [2.46, 3.4], screen: [1.45, 2.1], back: [3.62, 3.79], head: [0.9, 1.08, 0.5, 0.32], rear: [0.92, 1.3, 0.16, 0.14], plate: 0.66 },
  { ...sedan, name: "ev", L: 4.71, W: 1.86, H: 1.45, wb: 2.88, fo: 0.84, R: 0.34,
    top: [[0, 0.68], [0.25, 0.77], [0.65, 0.88], [1.05, 0.97], [1.95, 1.37], [2.35, 1.445], [2.75, 1.45], [3.2, 1.41], [4.2, 1.12], [4.55, 1.085], [4.71, 1.03]], belt: [[0, 0.63], [0.6, 0.77], [1.2, 0.87], [2.6, 0.91], [4.0, 0.97], [4.71, 0.94]],
    roof: 0.69, cf: 0.78, cr: 0.6, nf: 2.5, nr: 2.8, nose: [[0.15, 0.07], [0.28, 0], [0.45, 0.01], [0.6, 0.07], [0.8, 0.16], [1.1, 0.25]],
    blocks: [...mirror(0.99, 1.42, 0.9), ...wipers(0.985, 1.1), plate(0.82, 4.665), { at: [0, 1.085, 4.6], half: [0.62, 0.012, 0.05], bevel: 0.01, color: 0x141516, rough: 0.35, tilt: 0.05, far: true }],
    win: [[1.38, 2.5], [2.56, 3.42], [3.46, 3.78]], doors: [1.36, 2.53, 3.5], handles: [], screen: [1.05, 2.0], back: [3.25, 4.2], head: [0.63, 0.73, 0.4, 0.6], rear: [0.82, 0.92, 0.42, 0.5], grille: "none", plate: 0.82, sound: "ev" },
  { ...sedan, name: "taxi", blocks: [...sedan.blocks, TAXI] },
  { ...suv, name: "police", blocks: [...suv.blocks.filter((b) => b.at[1] < 1.69 || b.pair !== true), { at: [0, 1.72, 2.4], half: [0.56, 0.035, 0.13], bevel: 0.02, code: CODE.beacon, far: true }, { at: [0, 0.62, -0.03], half: [0.42, 0.16, 0.035], bevel: 0.02, color: BLACK, rough: 0.5 }] },
  { ...suv, name: "van", L: 5.94, W: 2.06, H: 2.56, wb: 3.66, fo: 1.0, R: 0.35, tyre: 0.115, clear: 0.24,
    top: [[0, 1.02], [0.15, 1.12], [0.55, 1.22], [0.92, 1.36], [1.55, 2.1], [1.95, 2.46], [2.4, 2.56], [5.6, 2.56], [5.85, 2.53], [5.94, 2.48]], belt: [[0, 0.95], [0.5, 1.1], [1.2, 1.2], [2.2, 1.24], [5.94, 1.24]],
    roof: 0.83, cf: 0.52, cr: 0.16, nf: 3, nr: 5, nose: [[0.2, 0.05], [0.4, 0], [0.65, 0.01], [0.9, 0.05], [1.3, 0.12]], tail: [[0, 0.02], [0.5, 0], [2.6, 0.03]], side: [[0, 0.955], [0.2, 0.985], [0.5, 1], [1, 0.985]], flare: 0.008, clad: 0.06,
    blocks: [...mirror(1.38, 1.32, 1.02, 1.6), ...wipers(1.36, 0.98), plate(1.02, 5.95), { at: [0, 0.46, 5.95], half: [0.86, 0.06, 0.07], bevel: 0.02, color: 0x232527, rough: 0.7, far: true }, { at: [1.03, 1.3, 4.0], half: [0.008, 0.018, 1.2], bevel: 0.005, color: 0x232527, rough: 0.6, pair: true }],
    win: [[1.2, 2.12]], doors: [1.12, 2.24, 3.55], handles: [2.06, 2.42], screen: [0.92, 1.72], back: undefined, head: [0.84, 1.08, 0.36, 0.5], rear: [0.75, 1.3, 0.09, 0.09], grille: "truck", plate: 1.02, sound: "truck" },
  { ...suv, ...cab(2.42), name: "boxTruck", L: 7.3, W: 2.36, H: 3.4, wb: 4.2, fo: 1.05, R: 0.4, tyre: 0.13, dual: true, clear: 0.42, end: 2.15, flare: 0, clad: 0.08,
    blocks: [{ at: [0, 2.16, 4.78], half: [1.18, 1.24, 2.5], bevel: 0.03, code: CODE.skin, far: true }, { at: [0, 0.72, 4.6], half: [0.42, 0.12, 2.5], bevel: 0.02, color: BLACK, rough: 0.8, far: true }, { at: [1.02, 0.56, 3.7], half: [0.05, 0.2, 0.75], bevel: 0.03, color: 0x3a3d40, rough: 0.7, pair: true }, ...mirror(1.78, 0.52, 1.2, 1.9), ...wipers(1.52, 0.14), plate(0.74, 7.28), { at: [0, 0.6, 7.24], half: [1.1, 0.07, 0.06], bevel: 0.02, color: 0x2a2c2e, rough: 0.7 }],
    back: undefined, head: [0.82, 1.02, 0.3, 0.22], rear: [0.76, 0.88, 0.2, 0.06], grille: "truck", plate: 0.74, sound: "truck" },
  { ...suv, name: "bus", L: 12.2, W: 2.55, H: 3.12, wb: 6.1, fo: 2.75, R: 0.48, tyre: 0.14, dual: true, clear: 0.33,
    top: [[0, 2.98], [0.16, 3.08], [0.5, 3.12], [11.8, 3.12], [12.05, 3.08], [12.2, 2.98]], belt: [[0, 1.12], [12.2, 1.12]],
    roof: 0.955, cf: 0.3, cr: 0.2, nf: 4, nr: 5, nose: [[0.3, 0.03], [0.5, 0], [1.1, 0.01], [2.4, 0.09], [3.12, 0.14]], tail: [[0.3, 0.02], [0.5, 0], [3.1, 0.05]], side: [[0, 0.985], [0.3, 1], [1, 1]], flare: 0, clad: 0,
    blocks: [{ at: [0, 3.24, 9.6], half: [0.95, 0.13, 1.5], bevel: 0.06, color: 0xd8dadb, rough: 0.5, far: true }, { at: [0, 3.2, 4.2], half: [0.8, 0.09, 1.0], bevel: 0.05, color: 0xd8dadb, rough: 0.5 }, { at: [1.36, 2.3, 0.02], half: [0.09, 0.2, 0.07], bevel: 0.04, color: BLACK, rough: 0.5, pair: true, far: true }, { at: [1.24, 2.62, 0.02], half: [0.12, 0.02, 0.02], bevel: 0.01, color: BLACK, rough: 0.5, pair: true }, { at: [0, 1.3, 0.0], half: [0.5, 0.006, 0.012], bevel: 0.004, color: BLACK }, { at: [0, 0.72, -0.05], half: [0.75, 0.02, 0.05], bevel: 0.01, color: 0x2a2c2e, rough: 0.6 }, plate(0.72, 12.21)],
    win: [], doors: [], handles: [], screen: [0, 0], back: undefined, head: [0.72, 0.92, 0.3, 0.1], rear: [0.9, 1.25, 0.14, 0.05], grille: "none", plate: 0.72, two: true, sound: "bus" },
  { ...suv, name: "school", L: 10.6, W: 2.42, H: 3.08, wb: 6.3, fo: 1.1, R: 0.48, tyre: 0.13, dual: true, clear: 0.5,
    top: [[0, 1.42], [0.12, 1.52], [0.8, 1.6], [1.42, 1.66], [1.62, 2.55], [1.8, 2.96], [2.2, 3.08], [10.2, 3.08], [10.5, 3.0], [10.6, 2.86]], belt: [[0, 1.32], [1.4, 1.5], [1.7, 1.62], [10.6, 1.62]],
    roof: 0.86, cf: 0.34, cr: 0.2, nf: 3.2, nr: 4.5, nose: [[0.4, 0.0], [0.7, 0], [0.75, 0.08], [1.5, 0.12]], tail: [[0.3, 0], [3.1, 0.06]], side: [[0, 0.99], [0.3, 1], [1, 1]], flare: 0, clad: 0,
    blocks: [{ at: [0, 0.62, 0.0], half: [1.16, 0.14, 0.06], bevel: 0.03, color: BLACK, rough: 0.5, far: true }, { at: [0, 0.66, 10.6], half: [1.18, 0.14, 0.05], bevel: 0.03, color: BLACK, rough: 0.5, far: true }, { at: [1.28, 2.1, 1.3], half: [0.09, 0.18, 0.05], bevel: 0.03, color: BLACK, rough: 0.5, pair: true, far: true }, { at: [1.2, 1.2, 6.2], half: [0.012, 0.022, 4.2], bevel: 0.004, color: BLACK, rough: 0.5, pair: true }, { at: [1.2, 0.95, 6.2], half: [0.012, 0.022, 4.2], bevel: 0.004, color: BLACK, rough: 0.5, pair: true }, plate(1.0, 10.62), { at: [-1.27, 1.42, 3.0], half: [0.02, 0.22, 0.22], bevel: 0.01, color: 0xb01218, rough: 0.4 }],
    win: [], doors: [], handles: [], screen: [1.44, 1.78], back: undefined, head: [0.92, 1.14, 0.3, 0.12], rear: [1.05, 1.3, 0.16, 0.05], grille: "truck", plate: 1.0, two: true, sound: "bus" },
  { ...suv, ...cab(2.75), name: "garbage", L: 9.1, W: 2.5, H: 3.5, wb: 4.6, fo: 1.35, R: 0.5, tandem: 1.3, tyre: 0.15, dual: true, clear: 0.55, end: 2.15, flare: 0, clad: 0.08,
    blocks: [{ at: [0, 2.2, 4.85], half: [1.22, 1.16, 2.5], bevel: 0.16, code: CODE.skin, far: true }, { at: [0, 1.78, 8.1], half: [1.18, 1.0, 0.85], bevel: 0.3, code: CODE.skin, tilt: -0.12, far: true }, { at: [0, 0.86, 5.2], half: [0.45, 0.14, 3.2], bevel: 0.02, color: BLACK, rough: 0.8, far: true }, { at: [0, 1.2, 8.98], half: [0.95, 0.36, 0.08], bevel: 0.03, color: 0x1a1b1c, rough: 0.9 }, { at: [1.0, 0.8, 3.0], half: [0.14, 0.2, 0.4], bevel: 0.05, color: 0x8e9295, rough: 0.35, metal: 1, pair: true }, ...mirror(2.0, 0.5, 1.26, 2), ...wipers(1.52, 0.14), plate(0.98, 8.95), { at: [0, 2.82, 0.95], half: [0.4, 0.05, 0.08], bevel: 0.03, code: CODE.beacon }],
    back: undefined, head: [0.82, 1.02, 0.3, 0.22], rear: [0.9, 1.12, 0.2, 0.06], grille: "truck", plate: 0.98, sound: "truck" },
  { ...suv, ...cab(2.75), name: "plow", L: 8.4, W: 2.5, H: 3.1, wb: 4.4, fo: 1.7, R: 0.5, tandem: 1.3, tyre: 0.15, dual: true, clear: 0.55, end: 2.15, flare: 0, clad: 0.08,
    blocks: [{ at: [0, 1.95, 5.4], half: [1.2, 0.72, 2.8], bevel: 0.05, code: CODE.skin, far: true }, { at: [0, 0.98, 5.2], half: [0.45, 0.2, 3.0], bevel: 0.02, color: BLACK, rough: 0.8, far: true }, { at: [0, 0.62, -0.72], half: [1.62, 0.5, 0.05], bevel: 0.03, color: 0xe06a12, rough: 0.55, tilt: -0.3, far: true }, { at: [0, 0.6, -0.3], half: [0.3, 0.1, 0.4], bevel: 0.03, color: 0x1a1b1c, rough: 0.7 }, { at: [0, 2.72, 5.4], half: [1.0, 0.08, 2.6], bevel: 0.05, color: 0x9a9da0, rough: 0.9 }, ...mirror(2.0, 0.5, 1.26, 2), ...wipers(1.52, 0.14), plate(1.0, 8.22), { at: [0, 2.82, 0.95], half: [0.4, 0.05, 0.08], bevel: 0.03, code: CODE.beacon }],
    back: undefined, head: [0.82, 1.02, 0.3, 0.22], rear: [0.9, 1.12, 0.2, 0.06], grille: "truck", plate: 1.0, sound: "truck" },
  { ...suv, name: "scooter", L: 1.86, W: 0.44, H: 1.06, wb: 1.32, fo: 0.27, R: 0.235, tyre: 0.05, single: 0.05, clear: 0.2,
    top: [[0, 0.62], [0.2, 0.74], [0.36, 1.0], [0.44, 1.04], [0.52, 0.42], [0.86, 0.34], [0.95, 0.74], [1.4, 0.8], [1.75, 0.76], [1.86, 0.62]], belt: [[0, 0.52], [0.35, 0.72], [0.5, 0.36], [0.88, 0.3], [1.0, 0.6], [1.86, 0.56]],
    roof: 0.62, cf: 0.3, cr: 0.35, nf: 2, nr: 2, nose: [[0, 0], [2, 0]], tail: [[0, 0], [2, 0]], side: [[0, 0.7], [0.5, 1], [1, 0.96]], flare: 0, clad: 0,
    blocks: [{ at: [0, 1.05, 0.44], half: [0.33, 0.016, 0.018], bevel: 0.012, color: BLACK, rough: 0.6 }, { at: [0, 1.1, 0.4], half: [0.07, 0.07, 0.07], bevel: 0.04, code: CODE.paint }, { at: [0.3, 1.2, 0.4], half: [0.055, 0.035, 0.01], bevel: 0.01, color: BLACK, pair: true }, { at: [0, 0.83, 1.35], half: [0.13, 0.035, 0.32], bevel: 0.03, color: 0x1a1512, rough: 0.8 },
      // somebody sits on it: trousers, shoes, jacket, arms, helmet
      { at: [0.13, 0.86, 1.0], half: [0.085, 0.085, 0.24], bevel: 0.07, color: 0x232c3c, rough: 0.95, pair: true }, { at: [0.13, 0.62, 0.74], half: [0.065, 0.25, 0.07], bevel: 0.055, tilt: -0.1, color: 0x232c3c, rough: 0.95, pair: true }, { at: [0.13, 0.385, 0.66], half: [0.05, 0.045, 0.13], bevel: 0.035, color: 0xb9b6ae, rough: 0.8, pair: true }, { at: [0, 1.15, 1.2], half: [0.205, 0.29, 0.13], bevel: 0.11, tilt: -0.12, color: 0x3c4a3a, rough: 0.95, far: true }, { at: [0.235, 1.21, 0.83], half: [0.05, 0.055, 0.37], bevel: 0.045, tilt: -0.38, color: 0x3c4a3a, rough: 0.95, pair: true }, { at: [0, 1.59, 1.14], half: [0.115, 0.13, 0.145], bevel: 0.1, color: 0xd8d9d6, rough: 0.25, far: true }, { at: [0, 1.57, 1.02], half: [0.09, 0.05, 0.05], bevel: 0.035, code: CODE.glass, color: 0 }],
    win: [], doors: [], handles: [], screen: [0, 0], back: undefined, head: [0.62, 0.74, 0.2, 0.05], rear: [0.6, 0.68, 0.2, 0.05], grille: "none", plate: 0.5, sound: "moto" },
];

/** read a line at s, its corners rounded over ± r */
export function soft(l: Line, s: number, r = 0): number {
  if (r <= 0) {
    if (s <= l[0][0]) return l[0][1];
    for (let i = 1; i < l.length; i++) if (s <= l[i][0]) { const [a, b] = l[i - 1], [c, d] = l[i]; return b + ((d - b) * (s - a)) / (c - a || 1); }
    return l[l.length - 1][1];
  }
  let t = 0;
  for (let i = -3; i <= 3; i++) t += soft(l, s + (r * i) / 3);
  return t / 7;
}
/** half width in plan at s: straight sides, rounded corners */
export function plan(p: Spec, s: number): number {
  const L = p.end ?? p.L, W = p.W / 2;
  if (s < p.cf) return W * (1 - ((p.cf - s) / p.cf) ** p.nf) ** (1 / p.nf);
  if (s > L - p.cr) return W * Math.max(0, 1 - ((s - L + p.cr) / p.cr) ** p.nr) ** (1 / p.nr);
  return W;
}
/** half width of the roof, or of the bonnet's top, at s */
export const roofAt = (p: Spec, g: number) => { const t = Math.max(0, Math.min(1, g / 0.42)); return 0.9 + (p.roof - 0.9) * (t * t * (3 - 2 * t)); };
export const TOP_R = 0.09, BELT_R = 0.12;
export const wheelsOf = (p: Spec): number[] => (p.tandem ? [p.fo, p.fo + p.wb, p.fo + p.wb + p.tandem] : [p.fo, p.fo + p.wb]);
