/**
 * The BIXI, built in code: grey one-piece aluminium step-through, red accents (classic) or blue (e-BIXI), front rack
 * with bungee, closed chain guard, wide fenders with skirts, drum brakes, twist grips.
 *
 * Space: metres, forward −z, right +x, up +y; the origin is on the ground halfway between the wheels.
 * Turn it by `rotation.y = −heading`.
 *
 *   createBixi({ ebike, detail, light })   the rider's own bike: a Group with moving nodes (steer, front, rear, crank…).
 *                                          About 14 draw calls. `detail` 1 for first person, 0.5 for a bike seen from metres away.
 *   bixiInstanced(light)                   for stations, ghost riders and racks: { near, far, material }, two geometries
 *                                          (≤ 1500 and ≤ 300 triangles) and one material for THREE.InstancedMesh. Colour each
 *                                          instance with setColorAt(i, BIXI_RED or BIXI_BLUE): only the accents take it.
 *                                          material.userData.uniforms.uLamp.value.set(front, rear) lights the lamps (0…3).
 *                                          Riders on such bikes: riderInstanced() in ./rider.
 */
import * as THREE from "three";
import type { Lighting } from "../core/types";
import { FLAG, Solid, type P3, type Paint } from "../player/kit";
import { BLUE, bikeMaterial, lampsOf, RED } from "../player/paint";
import { createDisplay, type Display } from "../player/display";

export const BIXI_RED = RED, BIXI_BLUE = BLUE;

/** the measures the rider and the physics need */
export const GEO = {
  wheel: 0.33, front: -0.56, rear: 0.56,
  bb: [0, 0.29, 0.1] as P3, crank: 0.17, pedalX: 0.135,
  saddle: [0, 0.955, 0.335] as P3,
  /** steering axis: a ground point and the unit direction up the head tube */
  axis0: [0, 0, -0.622] as P3, axis: [0, 0.9338, 0.3577] as P3,
  /** right grip, inner and outer end; the left one mirrors it */
  grip: [[0.21, 1.078, -0.168], [0.322, 1.068, -0.085]] as [P3, P3],
  gripR: 0.0165,
} as const;
const W = GEO.wheel;
const onAxis = (h: number): P3 => [0, GEO.axis0[1] + GEO.axis[1] * h, GEO.axis0[2] + GEO.axis[2] * h];

/* paints: measured-looking PBR values, colours in sRGB */
const ALU: Paint = { color: "#b4b7ba", rough: 0.36, metal: 0.72, wear: 0.7 };
const ALU_DARK: Paint = { color: "#74787c", rough: 0.42, metal: 0.6, wear: 0.6 };
const STEEL: Paint = { color: "#c9cbcd", rough: 0.24, metal: 1, wear: 0.3 };
const BOLT: Paint = { color: "#8f9396", rough: 0.32, metal: 1 };
const BLACK: Paint = { color: "#1b1c1e", rough: 0.58, metal: 0, wear: 0.55 };
const GREY_PLASTIC: Paint = { color: "#3a3d40", rough: 0.55, metal: 0, wear: 0.6 };
const RUBBER: Paint = { color: "#161617", rough: 0.86, metal: 0, wear: 0.35 };
const TYRE: Paint = { color: "#1d1d1e", rough: 0.92, metal: 0, wear: 0.5 };
const ACCENT: Paint = { color: "#ffffff", rough: 0.34, metal: 0.1, flag: FLAG.accent, wear: 0.4 };
const LENS_F: Paint = { color: "#e8edf0", rough: 0.12, metal: 0, flag: FLAG.front };
const LENS_R: Paint = { color: "#a30d14", rough: 0.16, metal: 0, flag: FLAG.rear };
const REFLECT_W: Paint = { color: "#dfe4e6", rough: 0.2, metal: 0.1 };
const REFLECT_O: Paint = { color: "#e8760c", rough: 0.22, metal: 0 };
const REFLECT_R: Paint = { color: "#b01218", rough: 0.2, metal: 0 };
const BRASS: Paint = { color: "#b98a3c", rough: 0.24, metal: 1, wear: 0.6 };

/** a wide arched blade over a wheel, from angle a0 to a1 (0 = forward, 90° = up), centred on the axle */
function fender(s: Solid, axle: P3, R: number, half: number, a0: number, a1: number, n: number, drop = 0.03) {
  const rings: THREE.Vector3[][] = [], N = s.segs(n, 5), k = s.detail < 0.4 ? 4 : 10, th = 0.0025;
  for (let j = 0; j <= N; j++) {
    const a = a0 + ((a1 - a0) * j) / N, end = Math.min(1, Math.min(j, N - j) / (N * 0.06) + 0.55), ring: THREE.Vector3[] = [];
    const at = (u: number, out: number) => {
      // u −1…1 across: flat crown, sides rolled down
      const x = Math.sin(u * 1.35) / Math.sin(1.35) * half * end, y = R - drop * Math.abs(u) ** 2.6 + out;
      return new THREE.Vector3(axle[0] + x, axle[1] + Math.sin(a) * y, axle[2] - Math.cos(a) * y);
    };
    for (let i = 0; i <= k; i++) ring.push(at((i / k) * 2 - 1, th));
    for (let i = k; i >= 0; i--) ring.push(at((i / k) * 2 - 1, -th));
    rings.push(ring);
  }
  const o = rings[0], out = new THREE.Vector3().subVectors(o[1], o[0]).cross(new THREE.Vector3().subVectors(rings[1][0], o[0]));
  if (out.dot(new THREE.Vector3(0, Math.sin(a0), -Math.cos(a0))) < 0) rings.forEach((r) => r.reverse());
  s.loft(rings, { caps: true });
}

function wheel(s: Solid, hub: number, spokes: number) {
  const R = W, O: P3 = [0, 0, 0], X: P3 = [1, 0, 0];
  s.paint(TYRE);
  // tread section: rounder than a torus, with a shallow centre rib
  s.lathe(O, X, [[R - 0.043, -0.0165], [R - 0.03, -0.0235], [R - 0.014, -0.0225], [R - 0.004, -0.014], [R - 0.001, -0.0045], [R, 0], [R - 0.001, 0.0045], [R - 0.004, 0.014], [R - 0.014, 0.0225], [R - 0.03, 0.0235], [R - 0.043, 0.0165]], 72);
  if (s.detail > 0.4) {
    s.paint({ color: "#d9dcdc", rough: 0.4, metal: 0.1 });
    for (const sx of [-1, 1]) s.ring([sx * 0.0235, 0, 0], X, R - 0.027, 0.0016, 64, 4);
  }
  s.paint({ ...ALU_DARK, color: "#8b8f92" });
  s.lathe(O, X, [[R - 0.057, -0.012], [R - 0.043, -0.0155], [R - 0.040, -0.0155], [R - 0.044, 0], [R - 0.040, 0.0155], [R - 0.043, 0.0155], [R - 0.057, 0.012], [R - 0.060, 0], [R - 0.057, -0.012]], 64);
  // drum: the brake lives inside
  s.paint(ALU_DARK).lathe(O, X, [[0, -0.036], [hub * 0.75, -0.036], [hub, -0.030], [hub, 0.022], [hub * 0.8, 0.030], [0.02, 0.034], [0, 0.034]], 32);
  s.paint(BOLT).rod([-0.062, 0, 0], [0.062, 0, 0], 0.0055, 0.0055, 8);
  if (!spokes) return;
  s.paint(STEEL);
  for (let i = 0; i < spokes; i++) {
    const side = i % 2 ? 1 : -1, a = (i / spokes) * Math.PI * 2, b = a + ((i >> 1) % 2 ? 1 : -1) * 0.42;
    s.tube([[side * 0.024, Math.sin(b) * hub * 0.96, Math.cos(b) * hub * 0.96], [side * 0.002, Math.sin(a) * (R - 0.058), Math.cos(a) * (R - 0.058)]], { r: 0.0011, n: 1 / s.detail, m: 4, straight: true, caps: false });
  }
  if (s.detail > 0.4) {
    s.paint(REFLECT_O);
    for (const a of [0.6, 0.6 + Math.PI]) s.block([0, Math.sin(a) * 0.19, Math.cos(a) * 0.19], [0.016, 0.03, 0.075], 0.004, [-a + Math.PI / 2, 0, 0]);
  }
}

function frame(s: Solid, ebike: boolean) {
  const bb = GEO.bb, sad = GEO.saddle, d = s.detail;
  // head tube
  s.paint(ALU).tube([onAxis(0.665), onAxis(0.80), onAxis(0.905)], { r: (t) => 0.033 - 0.003 * Math.sin(t * Math.PI), n: 6, m: 20, up: [0, 0, 1] });
  s.paint(BLACK).rod(onAxis(0.66), onAxis(0.672), 0.036, 0.036, 20).rod(onAxis(0.898), onAxis(0.912), 0.034, 0.032, 20);
  // the one-piece swoop: head → low step-through → bottom bracket → up to the saddle clamp
  const fat = ebike ? 1.16 : 1;
  s.paint(ALU).tube(
    [[0, 0.765, -0.325], [0, 0.70, -0.292], [0, 0.565, -0.225], [0, 0.42, -0.125], [0, 0.325, -0.01], [0, 0.30, 0.09], [0, 0.365, 0.168], [0, 0.50, 0.212], [0, 0.63, 0.246], [0, 0.735, 0.272]],
    {
      n: 54, m: 22, up: [0, 1, 0.001], power: 2.5,
      r: (t) => {
        const low = Math.max(0, 1 - Math.abs(t - 0.36) / 0.36), seat = THREE.MathUtils.smoothstep(t, 0.6, 0.8);
        return [(0.030 + 0.007 * low) * (1 - seat * 0.22) * (t < 0.62 ? fat : 1), (0.046 + 0.006 * low) * (1 - seat * 0.44) * (t < 0.55 ? fat : 1)];
      },
    });
  s.lathe([-0.044, bb[1], bb[2]], [1, 0, 0], [[0, 0], [0.030, 0], [0.034, 0.004], [0.034, 0.084], [0.030, 0.088], [0, 0.088]], 24);
  // accent bands on the down-tube, both flanks
  s.paint(ACCENT);
  for (const x of [-1, 1]) s.tube([[x * 0.0335 * fat, 0.615, -0.253], [x * 0.0365 * fat, 0.50, -0.183], [x * 0.0385 * fat, 0.405, -0.108]], { r: (t) => [0.0011, 0.0085 * Math.sin(Math.PI * (0.12 + 0.76 * t))], n: 12, m: 6, up: [0, 0.55, 0.8] });
  // rear triangle: twin stays each side
  s.paint(ALU);
  for (const x of [-1, 1]) {
    s.tube([[x * 0.028, 0.29, 0.13], [x * 0.056, 0.293, 0.22], [x * 0.064, 0.31, 0.38], [x * 0.062, W, GEO.rear]], { r: (t) => [0.0085, 0.015 - 0.004 * t], n: 16, m: 10, power: 2.4 });
    s.tube([[x * 0.018, 0.60, 0.238], [x * 0.05, 0.575, 0.30], [x * 0.064, 0.47, 0.42], [x * 0.062, W, GEO.rear]], { r: () => [0.0075, 0.0115], n: 18, m: 10 });
    s.block([x * 0.063, W, GEO.rear], [0.01, 0.052, 0.046], 0.008);
  }
  s.paint(BOLT);
  for (const x of [-1, 1]) s.lathe([x * 0.068, W, GEO.rear], [x, 0, 0], [[0, 0.012], [0.007, 0.012], [0.0105, 0.009], [0.0105, 0]], 6);
  // saddle clamp with its quick lever
  s.paint(ALU_DARK).tube([[0, 0.715, 0.267], [0, 0.752, 0.277]], { r: 0.0245, n: 1 / d, m: 20, up: [0, 0, 1], straight: true });
  s.block([0, 0.735, 0.30], [0.028, 0.026, 0.018], 0.004, [-0.25, 0, 0]);
  s.paint(BLACK).tube([[0.012, 0.735, 0.31], [0.034, 0.732, 0.314], [0.05, 0.725, 0.300], [0.056, 0.716, 0.272]], { r: (t) => [0.0045, 0.008 - 0.002 * t], n: 8, m: 8 });

  // rear fender and skirts
  const RF = W + 0.034;
  s.paint(ALU);
  fender(s, [0, W, GEO.rear], RF, 0.041, 0.42, Math.PI + 0.30, 44);
  for (const x of [-1, 1]) {
    // skirt: a sector plate each side, keeps coats out of the spokes
    const sh = new THREE.Shape(), a0 = 0.78, a1 = Math.PI - 0.12, r0 = 0.148, r1 = RF - 0.012;
    sh.moveTo(Math.cos(a0) * r1, Math.sin(a0) * r1);
    sh.absarc(0, 0, r1, a0, a1, false);
    sh.quadraticCurveTo(-0.27, 0.13, -0.15, 0.115);
    sh.quadraticCurveTo(-0.06, 0.10, Math.cos(1.25) * r0, Math.sin(1.25) * r0);
    sh.quadraticCurveTo(0.13, 0.15, Math.cos(a0) * r1, Math.sin(a0) * r1);
    // shape x → forward (−z)
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0)).setPosition(x * 0.0425, W, GEO.rear);
    s.paint(GREY_PLASTIC).plate(sh, 0.004, m, 0.0012, 26);
    // accent sweep along the lower edge
    s.paint(ACCENT).tube([[x * 0.0452, W + 0.232, GEO.rear - 0.186], [x * 0.0452, W + 0.152, GEO.rear - 0.07], [x * 0.0452, W + 0.128, GEO.rear + 0.06], [x * 0.0452, W + 0.142, GEO.rear + 0.2]], { r: (t) => [0.0012, 0.011 * Math.sin(Math.PI * (0.06 + 0.9 * t)) + 0.001], n: 18, m: 6 });
    s.paint(BOLT).rod([x * 0.045, W + 0.02, GEO.rear], [x * 0.043, W + 0.30, GEO.rear + 0.19], 0.0028, 0.0028, 6);
  }
  // lamps flush in the tail, and a reflector under them
  s.paint(BLACK).block([0, W + 0.222, GEO.rear + 0.293], [0.062, 0.1, 0.022], 0.010, [-0.645, 0, 0]);
  s.paint(LENS_R).block([0, W + 0.242, GEO.rear + 0.293], [0.049, 0.05, 0.014], 0.007, [-0.66, 0, 0]);
  s.paint(REFLECT_R).block([0, W + 0.201, GEO.rear + 0.323], [0.046, 0.024, 0.01], 0.003, [-0.63, 0, 0]);

  // closed chain guard on the right: a hull round chainring and hub
  const cg = new THREE.Shape(), dz = GEO.rear - bb[2], dy = W - bb[1], L = Math.hypot(dz, dy), tilt = Math.atan2(dy, dz), rA = 0.098, rB = 0.056, k = Math.asin((rA - rB) / L);
  cg.absarc(0, 0, rA, Math.PI / 2 - k, Math.PI * 1.5 + k, false);
  cg.absarc(L, 0, rB, -Math.PI / 2 + k, Math.PI / 2 - k, false);
  cg.closePath();
  const cm = new THREE.Matrix4().makeRotationY(-Math.PI / 2).premultiply(new THREE.Matrix4().makeRotationX(-tilt)).setPosition(0.074, bb[1], bb[2]);
  s.paint(BLACK).plate(cg, 0.03, cm, 0.009, 18);
  s.paint(ACCENT).lathe([0.0885, bb[1], bb[2]], [1, 0, 0], [[0.078, 0.0016], [0.084, 0.0022], [0.09, 0.0016]], 40);
  if (ebike) {
    // battery and motor cover inside the swoop
    s.paint(GREY_PLASTIC).tube([[0, 0.60, -0.185], [0, 0.49, -0.12], [0, 0.40, -0.03], [0, 0.385, 0.06]], { r: (t) => [0.033, 0.030 + 0.012 * Math.sin(t * Math.PI)], n: 18, m: 16, power: 3.4 });
    s.lathe([-0.055, bb[1], bb[2]], [1, 0, 0], [[0, 0], [0.066, 0], [0.074, 0.008], [0.074, 0.1], [0, 0.108]], 30);
  }
  // brake cable runs along the swoop into the rear drum
  s.paint(RUBBER).tube([[-0.02, 0.80, -0.35], [-0.041 * fat, 0.66, -0.262], [-0.046 * fat, 0.45, -0.13], [-0.05, 0.30, 0.02], [-0.07, 0.275, 0.2], [-0.075, 0.30, 0.42], [-0.058, W - 0.03, GEO.rear - 0.045]], { r: 0.0028, n: 30, m: 5, caps: false });
  s.paint(ALU_DARK).block([-0.056, W - 0.052, GEO.rear - 0.06], [0.006, 0.016, 0.10], 0.003, [0.35, 0, 0]);
  // kickstand hinge
  s.paint(BLACK).block([-0.035, 0.262, 0.185], [0.05, 0.03, 0.045], 0.006);
}

function saddlePost(s: Solid) {
  const [, y, z] = GEO.saddle;
  // numbered post, slides in the clamp
  s.paint(STEEL).rod([0, 0.70, 0.262], [0, y - 0.068, 0.262 + (y - 0.768) * 0.27], 0.0165, 0.0165, 20);
  if (s.detail > 0.4) { s.paint(BLACK); for (let i = 0; i < 4; i++) { const h = 0.775 + i * 0.024; s.ring([0, h, 0.262 + (h - 0.70) * 0.27], [0, 1, 0.27], 0.0165, 0.0006, 20, 3); } }
  s.paint(BLACK).block([0, y - 0.066, z - 0.012], [0.04, 0.03, 0.07], 0.008);
  s.paint(BOLT); for (const x of [-1, 1]) s.tube([[x * 0.022, y - 0.045, z - 0.13], [x * 0.024, y - 0.062, z - 0.06], [x * 0.026, y - 0.062, z + 0.04], [x * 0.05, y - 0.04, z + 0.09]], { r: 0.0035, n: 10, m: 6 });
  // shell: sections from nose to tail [z, half width, top, side drop]
  const sec: Array<[number, number, number, number]> = [
    [-0.152, 0.010, -0.022, 0.014], [-0.145, 0.020, -0.012, 0.024], [-0.12, 0.027, -0.005, 0.034], [-0.07, 0.033, -0.002, 0.042], [-0.02, 0.046, 0.000, 0.048],
    [0.02, 0.067, 0.003, 0.05], [0.055, 0.086, 0.008, 0.05], [0.085, 0.096, 0.014, 0.048], [0.108, 0.094, 0.017, 0.044], [0.122, 0.078, 0.014, 0.036], [0.128, 0.05, 0.004, 0.022],
  ];
  const m = s.segs(26, 8);
  const rings = sec.map(([dz, w, top, drop]) => Array.from({ length: m }, (_, i) => {
    const a = (i / m) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a), x = Math.sign(c) * Math.abs(c) ** 0.75 * w;
    // a shallow channel along the middle, soft shoulders, hollow below
    const yy = sn > 0 ? top - drop * 0.55 * Math.abs(x / w) ** 3 - 0.004 * Math.exp(-((x / 0.014) ** 2)) * (dz > -0.06 ? 1 : 0) : top - drop * (0.55 + 0.45 * Math.abs(sn) ** 0.5);
    return new THREE.Vector3(x, y + yy, z + dz);
  }));
  s.paint({ ...RUBBER, rough: 0.66, wear: 0.8 }).loft(rings.map((r) => r.slice().reverse()), { caps: true });
}

/** everything that turns with the handlebar; drawn in bike space, shifted later */
function steering(s: Solid, d: number) {
  const top = onAxis(1.125);
  // fork: crown and two swept blades
  s.paint(ALU).tube([[-0.05, 0.655, -0.374], [0, 0.668, -0.367], [0.05, 0.655, -0.374]], { r: () => [0.021, 0.02], n: 10, m: 14, up: [0, 0, 1] });
  for (const x of [-1, 1]) {
    s.tube([[x * 0.048, 0.66, -0.374], [x * 0.057, 0.56, -0.418], [x * 0.059, 0.44, -0.468], [x * 0.058, W, GEO.front]], { r: (t) => [0.0095 - 0.002 * t, 0.018 - 0.007 * t], n: 18, m: 12, up: [0, 0, 1] });
    s.block([x * 0.058, W, GEO.front], [0.009, 0.036, 0.032], 0.007);
    s.paint(BOLT).lathe([x * 0.063, W, GEO.front], [x, 0, 0], [[0, 0.01], [0.007, 0.01], [0.0105, 0.007], [0.0105, 0]], 6);
    s.paint(ALU);
  }
  // fender with the accent at its tip and a stay
  fender(s, [0, W, GEO.front], W + 0.034, 0.041, 0.30, Math.PI + 0.52, 42);
  s.paint(BOLT);
  for (const x of [-1, 1]) s.tube([[x * 0.06, W + 0.015, GEO.front], [x * 0.042, W - 0.10, GEO.front + 0.31]], { r: 0.0026, n: 1 / d, m: 6, straight: true });
  s.paint(BLACK); // mudflap
  s.block([0, W - 0.19, GEO.front + 0.316], [0.07, 0.075, 0.003], 0.0014, [-0.42, 0, 0]);

  // rack: a triangular tray over the wheel, a back frame up to the bar, bungee across
  const y0 = 0.755, zB = -0.40, zF = -0.735, hw = 0.155;
  s.paint(ALU_DARK);
  s.tube([[-hw, y0, zB], [-hw * 0.98, y0, zB - 0.03], [-0.055, y0 - 0.006, zF + 0.02], [0, y0 - 0.008, zF], [0.055, y0 - 0.006, zF + 0.02], [hw * 0.98, y0, zB - 0.03], [hw, y0, zB]], { r: 0.0085, n: 40, m: 10 });
  s.tube([[-hw, y0, zB], [-hw * 1.04, y0 + 0.07, zB + 0.004], [-hw * 0.98, y0 + 0.165, zB + 0.03], [-0.09, y0 + 0.19, zB + 0.045], [0.09, y0 + 0.19, zB + 0.045], [hw * 0.98, y0 + 0.165, zB + 0.03], [hw * 1.04, y0 + 0.07, zB + 0.004], [hw, y0, zB]], { r: 0.0085, n: 52, m: 10 });
  s.tube([[-hw, y0, zB], [0, y0, zB + 0.004], [hw, y0, zB]], { r: 0.0075, n: 8, m: 8 });
  // moulded tray and backrest
  const tray = new THREE.Shape();
  tray.moveTo(-hw + 0.004, 0); tray.lineTo(hw - 0.004, 0); tray.lineTo(hw - 0.012, 0.035); tray.quadraticCurveTo(0.075, 0.30, 0.03, 0.322); tray.lineTo(-0.03, 0.322); tray.quadraticCurveTo(-0.075, 0.30, -hw + 0.012, 0.035); tray.closePath();
  if (d > 0.4) for (const x of [-0.085, -0.045, 0, 0.045, 0.085]) {
    const h = new THREE.Path(), l = 0.27 - Math.abs(x) * 1.6;
    h.moveTo(x - 0.012, 0.03); h.lineTo(x + 0.012, 0.03); h.lineTo(x + 0.012 * (1 - Math.abs(x) * 4), l); h.lineTo(x - 0.012 * (1 - Math.abs(x) * 4), l); h.closePath(); tray.holes.push(h);
  }
  s.paint(GREY_PLASTIC).plate(tray, 0.007, new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.02, -1).normalize(), new THREE.Vector3(0, 1, -0.02).normalize()).setPosition(0, y0 + 0.004, zB), 0.002, 8);
  const back = new THREE.Shape();
  back.moveTo(-hw + 0.004, 0); back.lineTo(hw - 0.004, 0); back.quadraticCurveTo(hw + 0.002, 0.09, hw - 0.01, 0.155); back.quadraticCurveTo(0.12, 0.178, 0.09, 0.182); back.lineTo(-0.09, 0.182); back.quadraticCurveTo(-0.12, 0.178, -hw + 0.01, 0.155); back.quadraticCurveTo(-hw - 0.002, 0.09, -hw + 0.004, 0);
  s.plate(back, 0.006, new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.972, 0.235), new THREE.Vector3(0, -0.235, 0.972)).setPosition(0, y0 + 0.004, zB - 0.004), 0.002, 8);
  s.paint(ACCENT).block([0, y0 + 0.176, zB + 0.044], [0.17, 0.012, 0.0085], 0.002, [0.237, 0, 0]);
  // struts down to the fork and up to the stem
  s.paint(ALU_DARK);
  for (const x of [-1, 1]) s.tube([[x * 0.10, y0 - 0.004, zB - 0.11], [x * 0.075, 0.60, -0.47], [x * 0.062, W + 0.03, GEO.front + 0.01]], { r: () => [0.005, 0.0085], n: 10, m: 8 });
  s.tube([onAxis(0.90), [0, 0.90, -0.33], [0, 0.915, zB + 0.03]], { r: () => [0.020, 0.013], n: 6, m: 12 });
  // bungee: from the nose, crossing up to the back frame, with hooks
  s.paint({ color: "#141414", rough: 0.8, metal: 0 });
  for (const x of [-1, 1]) s.tube([[x * 0.02, y0 + 0.004, zF + 0.008], [-x * 0.03, y0 + 0.045, zF + 0.11], [-x * 0.075, y0 + 0.105, zF + 0.22], [-x * 0.112, y0 + 0.184, zB + 0.038]], { r: 0.0042, n: 20, m: 7 });
  s.paint(ACCENT); for (const x of [-1, 1]) s.rod([x * 0.112, y0 + 0.173, zB + 0.022], [x * 0.112, y0 + 0.197, zB + 0.05], 0.0072, 0.0072, 10);
  // front lamp under the nose, white reflector below it
  s.paint(BLACK).tube([[0, y0 - 0.035, zF + 0.09], [0, y0 - 0.037, zF + 0.03], [0, y0 - 0.039, zF - 0.014]], { r: (t) => [0.028 + 0.009 * t, 0.018 + 0.005 * t], n: 6, m: 20, power: 3 });
  s.paint(LENS_F).tube([[0, y0 - 0.039, zF - 0.013], [0, y0 - 0.039, zF - 0.0175], [0, y0 - 0.039, zF - 0.020]], { r: (t) => [0.0325 - 0.006 * t * t, 0.0195 - 0.005 * t * t], n: 3, m: 20, power: 3 });
  s.paint(REFLECT_W).block([0, y0 - 0.069, zF + 0.02], [0.058, 0.022, 0.008], 0.003);

  // stem and console: a soft shell the bar passes through
  s.paint(ALU).tube([onAxis(0.905), onAxis(0.99), onAxis(1.08)], { r: (t) => [0.027 - 0.003 * t, 0.027 - 0.003 * t], n: 6, m: 24, up: [0, 0, 1] });
  s.paint(BLACK).tube([onAxis(1.02), onAxis(1.055), onAxis(1.085), onAxis(1.118)], { r: (t) => { const k = Math.sin(Math.min(1, t * 1.25) * Math.PI / 2); return [0.028 + 0.013 * k, 0.028 + 0.006 * k]; }, n: 12, m: 28, up: [0, 0, 1], power: 2.6 });
  // console head: face tilted to the rider
  const face = new THREE.Matrix4().makeRotationX(-0.98).setPosition(0, 1.052, top[2] - 0.006);
  const sq = new THREE.Shape(), a = 0.057, b = 0.044, r = 0.014;
  sq.moveTo(-a + r, -b); sq.lineTo(a - r, -b); sq.quadraticCurveTo(a, -b, a, -b + r); sq.lineTo(a, b - r); sq.quadraticCurveTo(a, b, a - r, b); sq.lineTo(-a + r, b); sq.quadraticCurveTo(-a, b, -a, b - r); sq.lineTo(-a, -b + r); sq.quadraticCurveTo(-a, -b, -a + r, -b);
  s.plate(sq, 0.034, face, 0.007, 6);
  s.paint(BOLT); for (const x of [-1, 1]) for (const v of [-1, 1]) { const p = new THREE.Vector3(x * 0.0475, v * 0.0345, 0.0165).applyMatrix4(face), n = new THREE.Vector3(0, 0, 1).transformDirection(face); s.lathe([p.x, p.y, p.z], [n.x, n.y, n.z], [[0.0009, 0.0006], [0.0026, 0.0014], [0.0036, 0.0002]], 12); }

  // the bar: one bent tube, covered by the grips
  const [gi, go] = GEO.grip, bar = (x: number): P3[] => [[0, 1.045, top[2] - 0.012], [x * 0.055, 1.047, top[2] - 0.014], [x * 0.105, 1.057, top[2] - 0.014], [x * 0.15, 1.074, top[2] - 0.004], [x * 0.185, 1.079, top[2] + 0.022], [x * gi[0], gi[1], gi[2]], [x * go[0], go[1], go[2]]];
  for (const x of [-1, 1]) {
    s.paint(ALU).tube(bar(x), { r: 0.0111, n: 46, m: 18, caps: false });
    // shell arms of the console over the first part of the bar
    s.paint(BLACK).tube([[x * 0.02, 1.045, top[2] - 0.011], [x * 0.055, 1.047, top[2] - 0.014], [x * 0.092, 1.054, top[2] - 0.0145]], { r: (t) => [0.021 - 0.006 * t, 0.021 - 0.006 * t], n: 10, m: 20 });
    s.lathe([x * 0.0925, 1.0541, top[2] - 0.0145], [x, 0.2, 0], [[0.0112, 0.002], [0.0145, 0.002], [0.0158, 0]], 20);
    const A = V3(gi, x), B = V3(go, x), dir = B.clone().sub(A).normalize(), at = (t: number): P3 => { const p = A.clone().addScaledVector(dir, t); return [p.x, p.y, p.z]; }, D: P3 = [dir.x, dir.y, dir.z];
    // grip: ribbed rubber with flanges
    const prof: Array<[number, number]> = [[0.0112, 0.0], [0.0195, 0.0], [0.0205, 0.003], [0.0175, 0.006]], ribs = d > 0.8 ? 15 : 0;
    for (let i = 0; i < ribs; i++) { const y = 0.010 + i * 0.0074; prof.push([0.0158, y], [0.0168, y + 0.0014], [0.0168, y + 0.0042], [0.0158, y + 0.0056]); }
    prof.push([0.0168, 0.124], [0.0205, 0.129], [0.0205, 0.1335], [0.016, 0.138], [0.0, 0.1395]);
    s.paint(RUBBER).lathe(at(0), D, prof, 24);
    // twist ring (gears on the right) and the brake lever's clamp
    if (x > 0) {
      s.paint(GREY_PLASTIC).lathe(at(-0.034), D, [[0.0112, 0], [0.0185, 0.001], [0.0205, 0.006], [0.0205, 0.026], [0.0185, 0.031], [0.0112, 0.032]], 28);
      s.paint(ACCENT).lathe(at(-0.0225), D, [[0.0207, 0], [0.0211, 0.001], [0.0211, 0.0035], [0.0207, 0.0045]], 28);
      if (d > 0.8) { s.paint(GREY_PLASTIC); for (let i = 0; i < 14; i++) { const q = (i / 14) * Math.PI * 2, e1 = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize(), e2 = new THREE.Vector3().crossVectors(e1, dir); const o = A.clone().addScaledVector(e1, Math.cos(q) * 0.0205).addScaledVector(e2, Math.sin(q) * 0.0205); s.rod([o.x - dir.x * 0.014, o.y - dir.y * 0.014, o.z - dir.z * 0.014], [o.x - dir.x * 0.004, o.y - dir.y * 0.004, o.z - dir.z * 0.004], 0.0014, 0.0014, 5); } }
    }
    s.paint(BLACK).lathe(at(x > 0 ? -0.058 : -0.034), D, [[0.0112, 0], [0.0165, 0.001], [0.0172, 0.004], [0.0172, 0.016], [0.0165, 0.019], [0.0112, 0.02]], 24);
    const cl = V3(at(x > 0 ? -0.048 : -0.024) as P3, 1), fwd = leverFwd(dir);
    s.tube([[cl.x, cl.y, cl.z], [cl.x + fwd.x * 0.016, cl.y + fwd.y * 0.016, cl.z + fwd.z * 0.016], [cl.x + fwd.x * 0.03, cl.y + fwd.y * 0.03, cl.z + fwd.z * 0.03]], { r: (t) => [0.0095 - 0.002 * t, 0.0085], n: 5, m: 12, power: 3 });
    s.paint(BOLT).rod([cl.x + fwd.x * 0.027, cl.y + fwd.y * 0.027 + 0.0105, cl.z + fwd.z * 0.027], [cl.x + fwd.x * 0.027, cl.y + fwd.y * 0.027 - 0.0105, cl.z + fwd.z * 0.027], 0.0036, 0.0036, 8);
    // cables: out of the lever, round in front of the head tube
    s.paint(RUBBER).tube([[cl.x + fwd.x * 0.02 - x * 0.008, cl.y + fwd.y * 0.02, cl.z + fwd.z * 0.02], [cl.x - x * 0.045, cl.y + 0.004, cl.z - 0.05], [x * 0.095, 1.018, top[2] - 0.088], [x * 0.045, 0.945, top[2] - 0.092], [x * 0.03, 0.87, -0.335], [x * 0.034, 0.79, -0.352]], { r: 0.0027, n: 34, m: 7 });
    if (x > 0) s.tube([[0.176, 1.071, top[2] + 0.016], [0.14, 1.058, top[2] - 0.036], [0.085, 1.02, top[2] - 0.07], [0.036, 0.95, top[2] - 0.078], [0.02, 0.87, -0.33]], { r: 0.0023, n: 30, m: 7 });
  }
  // bell base, left of the console
  s.paint(BLACK).lathe([-0.125, 1.064, top[2] - 0.012], [-0.9, 0.35, 0], [[0.0112, -0.008], [0.0155, -0.007], [0.0155, 0.007], [0.0112, 0.008]], 20);
  s.rod([-0.125, 1.072, top[2] - 0.014], [-0.126, 1.084, top[2] - 0.018], 0.0065, 0.005, 10);
}
const V3 = (p: P3, x: number) => new THREE.Vector3(p[0] * x, p[1], p[2]);
/** which way a brake lever reaches from its bar: ahead and a little down */
const leverFwd = (dir: THREE.Vector3) => new THREE.Vector3(0, -0.5, -1).addScaledVector(dir, -new THREE.Vector3(0, -0.5, -1).dot(dir)).normalize();

export interface BixiNodes {
  /** turns about the head tube: rotate with setSteer() */
  steer: THREE.Group;
  front: THREE.Mesh; rear: THREE.Mesh;
  crank: THREE.Mesh; pedalL: THREE.Mesh; pedalR: THREE.Mesh;
  saddle: THREE.Mesh; stand: THREE.Mesh; bell: THREE.Group; leverL: THREE.Mesh; leverR: THREE.Mesh;
  screen: THREE.Mesh; frame: THREE.Mesh; bars: THREE.Mesh;
}
export interface Bixi {
  root: THREE.Group; nodes: BixiNodes; display: Display;
  setSteer(a: number): void;
  setCrank(a: number): void;
  /** 0 up … 1 down */
  setStand(k: number): void;
  /** 0…1 brake squeeze */
  setLevers(front: number, rear: number): void;
  /** t seconds since the last ring */
  setBell(t: number): void;
  setLamps(front: number, rear: number): void;
  dress(o: { ebike: boolean; number?: number }): void;
  readonly ebike: boolean;
  dispose(): void;
}

/** the word on the skirts and the bike's number: plain lettering, one small texture */
function decals(light?: Lighting) {
  const c = document.createElement("canvas"); c.width = 512; c.height = 256;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.45, metalness: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  light?.setup(m, { snow: false });
  const draw = (n: number) => {
    const g = c.getContext("2d")!;
    g.clearRect(0, 0, 512, 256);
    g.fillStyle = "#f1f2f2"; g.textAlign = "center"; g.textBaseline = "middle";
    g.font = "800 150px Arial, Helvetica, sans-serif"; g.fillText("BIXI", 256, 84, 470);
    g.fillStyle = "#17181a"; g.font = "700 64px Arial, Helvetica, sans-serif"; g.fillText(String(n).padStart(5, "0"), 256, 212);
    t.needsUpdate = true;
  };
  const quad = (at: THREE.Matrix4, w: number, h: number, v0: number, v1: number) => {
    const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
    for (let i = 0; i < 4; i++) uv.setY(i, uv.getY(i) ? v1 : v0);
    return g.applyMatrix4(at);
  };
  return { m, t, draw, quad };
}

function mergeQuads(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), idx: number[] = [];
  for (const k of ["position", "normal", "uv"]) g.setAttribute(k, new THREE.Float32BufferAttribute(gs.flatMap((x) => Array.from(x.attributes[k].array)), k === "uv" ? 2 : 3));
  gs.forEach((x, i) => idx.push(...Array.from(x.index!.array, (v) => v + i * 4)));
  g.setIndex(idx); gs.forEach((x) => x.dispose());
  return g;
}

export function createBixi(o: { ebike?: boolean; detail?: number; number?: number; light?: Lighting } = {}): Bixi {
  const d = o.detail ?? 1, mat = bikeMaterial(), lamps = lampsOf(mat);
  o.light?.setup(mat, { snow: false });
  const mesh = (g: THREE.BufferGeometry, name: string, parent: THREE.Object3D, at?: P3) => {
    const m = new THREE.Mesh(g, mat); m.name = name; m.castShadow = m.receiveShadow = true;
    if (at) { g.translate(-at[0], -at[1], -at[2]); m.position.set(...at); }
    parent.add(m); return m;
  };
  const make = (f: (s: Solid) => void) => { const s = new Solid(d); f(s); return s.finish(); };
  const root = new THREE.Group(); root.name = "bixi";
  const frames = [make((s) => frame(s, false)), null as THREE.BufferGeometry | null];
  const fr = mesh(frames[0]!, "frame", root);
  const saddle = mesh(make(saddlePost), "saddle", root);
  const rear = mesh(make((s) => wheel(s, 0.056, d > 0.8 ? 36 : 18)), "rear", root); rear.position.set(0, W, GEO.rear);

  // steering turns about the head tube, so its parts hang from a point on that axis
  const steer = new THREE.Group(); steer.name = "steer"; steer.position.set(...GEO.axis0); root.add(steer);
  const local = (g: THREE.BufferGeometry) => g.translate(-GEO.axis0[0], -GEO.axis0[1], -GEO.axis0[2]);
  const bars = mesh(local(make((s) => steering(s, d))), "bars", steer);
  const front = mesh(make((s) => wheel(s, 0.052, d > 0.8 ? 36 : 18)), "front", steer);
  front.position.set(0, W, GEO.front - GEO.axis0[2]);

  const top = onAxis(1.125);
  // levers: long two-finger blades that hinge at the clamp
  const levers = [-1, 1].map((x) => {
    const A = V3(GEO.grip[0], x), dir = V3(GEO.grip[1], x).sub(A).normalize(), fwd = leverFwd(dir), at0 = x > 0 ? -0.048 : -0.024;
    const p = (t: number, f: number): P3 => { const q = A.clone().addScaledVector(dir, at0 + t).addScaledVector(fwd, f); return [q.x, q.y, q.z]; };
    const m = mesh(make((s) => s.paint({ ...ALU, color: "#a9acae", rough: 0.3 }).tube([p(-0.006, 0.026), p(0.012, 0.033), p(0.045, 0.043), p(0.085, 0.05), p(0.122, 0.049), p(0.134, 0.053)], { r: (t) => [0.0036 + 0.0008 * Math.sin(t * Math.PI), 0.0072 - 0.0012 * t + (t > 0.93 ? 0.0012 : 0)], n: 22, m: 12, power: 2.6 })), x < 0 ? "leverL" : "leverR", steer);
    const piv = p(0, 0.027), g = m.geometry; g.translate(-piv[0], -piv[1], -piv[2]);
    m.position.set(piv[0] - GEO.axis0[0], piv[1] - GEO.axis0[1], piv[2] - GEO.axis0[2]);
    m.userData.axis = new THREE.Vector3().crossVectors(fwd, dir).normalize();
    return m;
  });
  // bell: dome and thumb hammer
  const bell = new THREE.Group(); bell.name = "bell"; bell.position.set(-0.127 - GEO.axis0[0], 1.083, top[2] - 0.018 - GEO.axis0[2]); bell.rotation.set(-0.42, 0, 0.12); steer.add(bell);
  const dome = mesh(make((s) => {
    s.paint(BRASS).lathe([0, 0, 0], [0, 1, 0], [[0, 0.0165], [0.0045, 0.0163], [0.012, 0.0138], [0.0175, 0.0085], [0.0198, 0.002], [0.0202, 0], [0.0190, 0.0006]], 36);
    s.paint(BOLT).lathe([0, 0.0162, 0], [0, 1, 0], [[0, 0.0026], [0.002, 0.0024], [0.0034, 0.001], [0.0034, 0]], 12);
  }), "dome", bell);
  const hammer = mesh(make((s) => s.paint(STEEL).tube([[0, 0.001, 0.004], [0.004, 0.003, 0.016], [0.006, 0.006, 0.027]], { r: 0.0013, n: 6, m: 6 }).paint(BLACK).block([0.0065, 0.007, 0.030], [0.011, 0.005, 0.011], 0.002)), "hammer", bell);

  // display glass on the console face
  const display = createDisplay();
  const glass = new THREE.MeshStandardMaterial({ color: "#050607", roughness: 0.14, metalness: 0, emissive: "#ffffff", emissiveMap: display.texture, emissiveIntensity: 0.9 });
  o.light?.setup(glass, { snow: false });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.082, 0.056), glass); screen.name = "screen"; screen.receiveShadow = true;
  screen.applyMatrix4(new THREE.Matrix4().makeRotationX(-0.98).setPosition(0, 1.052, top[2] - 0.006)); screen.translateZ(0.0175); screen.position.sub(new THREE.Vector3(...GEO.axis0)); steer.add(screen);

  // cranks: both arms and the ring cap; pedals keep level
  const bb = GEO.bb, L = GEO.crank;
  const crank = mesh(make((s) => {
    for (const x of [-1, 1]) {
      const e: P3 = [x * 0.112, -L * x, 0];
      s.paint(ALU_DARK).tube([[x * 0.100, 0, 0], [x * 0.105, -L * 0.5 * x, 0], e], { r: (t) => [0.0125 - 0.003 * t, 0.0068], n: 6, m: 12, up: [1, 0, 0], power: 3 });
      s.lathe([x * 0.092, 0, 0], [x, 0, 0], [[0, 0.018], [0.012, 0.018], [0.0185, 0.014], [0.0185, 0]], 20);
      s.lathe([x * 0.104, -L * x, 0], [x, 0, 0], [[0, 0.016], [0.010, 0.016], [0.0125, 0.013], [0.0125, 0]], 14);
      s.paint(BOLT).lathe([x * 0.110, 0, 0], [x, 0, 0], [[0, 0.002], [0.006, 0.002], [0.007, 0]], 10);
    }
    s.paint(BOLT).rod([-0.1, 0, 0], [0.1, 0, 0], 0.0095, 0.0095, 12);
  }), "crank", root); crank.position.set(...bb);
  const pedal = (x: number) => mesh(make((s) => {
    s.paint(BLACK);
    for (const z of [-1, 1]) s.block([x * 0.012, 0, z * 0.034], [0.094, 0.021, 0.013], 0.004);
    for (const u of [-0.036, 0.014, 0.056]) s.block([x * u, 0, 0], [0.012, 0.019, 0.068], 0.003);
    s.paint({ ...RUBBER, color: "#2a2b2c" }); for (const z of [-0.02, 0.02]) s.block([x * 0.012, 0, z], [0.078, 0.023, 0.011], 0.002);
    s.paint(REFLECT_O); for (const z of [-1, 1]) s.block([x * 0.012, 0, z * 0.0405], [0.052, 0.013, 0.003], 0.001);
    s.paint(BOLT).rod([-x * 0.055, 0, 0], [x * 0.05, 0, 0], 0.0062, 0.005, 8);
  }), x < 0 ? "pedalL" : "pedalR", crank);
  const pedalR = pedal(1), pedalL = pedal(-1);
  pedalR.position.set(0.165, -L, 0); pedalL.position.set(-0.165, L, 0);

  const stand = mesh(make((s) => { s.paint(ALU).tube([[-0.05, 0.262, 0.185], [-0.075, 0.18, 0.205], [-0.125, 0.02, 0.215]], { r: (t) => [0.0085, 0.0085 - 0.002 * t], n: 8, m: 10 }); s.paint(RUBBER).block([-0.128, 0.0095, 0.217], [0.038, 0.017, 0.03], 0.005, [0, 0, 0.1]); }), "stand", root, [-0.045, 0.262, 0.185]);

  const dc = decals(o.light), side = (x: number) => new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -x), new THREE.Vector3(0, 1, 0), new THREE.Vector3(x, 0, 0));
  const word = new THREE.Mesh(mergeQuads([
    ...[1, -1].map((x) => dc.quad(side(x).setPosition(x * 0.0455, W + 0.205, GEO.rear + 0.035), 0.165, 0.0545, 0.34, 1)),
    ...[1, -1].map((x) => dc.quad(side(x).setPosition(x * 0.0293, 0.595, 0.238), 0.046, 0.0125, 0.02, 0.33)),
  ]), dc.m); word.name = "word"; word.receiveShadow = true; root.add(word);

  const qa = new THREE.Vector3(...GEO.axis), tmp = new THREE.Quaternion();
  let ebike = false;
  const api: Bixi = {
    root, display,
    nodes: { steer, front, rear, crank, pedalL, pedalR, saddle, stand, bell, leverL: levers[0], leverR: levers[1], screen, frame: fr, bars },
    // positive steer = right: clockwise seen from above
    setSteer(a) { steer.quaternion.setFromAxisAngle(qa, -a); },
    setCrank(a) { crank.rotation.x = -a; pedalL.rotation.x = pedalR.rotation.x = a; },
    setStand(k) { stand.rotation.x = (k - 1) * 1.42; stand.rotation.z = (1 - k) * -0.16; },
    setLevers(f, r) { [f, r].forEach((k, i) => levers[i].quaternion.copy(tmp.setFromAxisAngle(levers[i].userData.axis as THREE.Vector3, k * 0.2 * (i ? 1 : -1)))); },
    setBell(t) {
      const on = t < 1.2, k = Math.exp(-t * 5);
      dome.rotation.set(on ? Math.sin(t * 95) * 0.05 * k : 0, 0, on ? Math.cos(t * 80) * 0.05 * k : 0);
      hammer.rotation.y = t < 0.22 ? -Math.sin((t / 0.22) * Math.PI) * 0.75 : 0;
    },
    setLamps(f, r) { lamps.uLamp.value.set(f, r); },
    dress(v) {
      ebike = v.ebike;
      if (ebike) frames[1] ??= make((s) => frame(s, true));
      fr.geometry = frames[ebike ? 1 : 0]!;
      lamps.uAccent.value.copy(ebike ? BLUE : RED);
      display.set({ ebike });
      dc.draw(v.number ?? 12874);
    },
    get ebike() { return ebike; },
    dispose() { root.traverse((x) => { if (x instanceof THREE.Mesh) x.geometry.dispose(); }); frames.forEach((g) => g?.dispose()); mat.dispose(); glass.dispose(); dc.m.dispose(); dc.t.dispose(); display.dispose(); },
  };
  api.dress({ ebike: o.ebike ?? false, number: o.number });
  api.setStand(0);
  return api;
}

/* ---------- light-weight bikes for crowds ---------- */
export function bixiInstanced(light?: Lighting): { near: THREE.BufferGeometry; far: THREE.BufferGeometry; material: THREE.Material } {
  const near = lod(1), far = lod(0), material = bikeMaterial({ instanced: true });
  light?.setup(material);
  return { near, far, material };
}
function lod(k: 0 | 1): THREE.BufferGeometry {
  const s = new Solid(1), n = (a: number, b: number) => (k ? a : b), bb = GEO.bb;
  const line = (p: P3[], rx: number, ry: number, seg: number, m: number) => s.tube(p, { r: () => [rx, ry], n: seg, m, caps: false });
  for (const z of [GEO.front, GEO.rear]) {
    s.paint(TYRE).ring([0, W, z], [1, 0, 0], W - 0.022, 0.022, n(20, 8), 3);
    if (k) s.paint(ALU_DARK).ring([0, W, z], [1, 0, 0], W - 0.05, 0.008, 12, 3);
    if (k) s.paint(ALU_DARK).tube([[-0.035, W, z], [0.035, W, z]], { r: 0.054, n: 1, m: 8, straight: true });
    // spokes: a few crossing blades read as a wheel
    if (k) { s.paint(STEEL); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI; s.tube([[0, W + Math.sin(a) * 0.28, z + Math.cos(a) * 0.28], [0, W - Math.sin(a) * 0.28, z - Math.cos(a) * 0.28]], { r: 0.0022, n: 1, m: 3, straight: true, caps: false }); } }
    const R = W + 0.032, a0 = z < 0 ? 0.3 : 0.42, a1 = Math.PI + (z < 0 ? 0.5 : 0.3), N = n(9, 3), rings: THREE.Vector3[][] = [];
    for (let j = 0; j <= N; j++) { const a = a0 + ((a1 - a0) * j) / N; rings.push([[-0.041, -0.03], [0, 0], [0.041, -0.03]].map(([x, d]) => new THREE.Vector3(x, W + Math.sin(a) * (R + d), z - Math.cos(a) * (R + d)))); }
    s.paint(ALU).loft(rings.map((r) => r.reverse()), { wrap: false });
    if (k) s.loft(rings.map((r) => r.slice().reverse()), { wrap: false });
  }
  // far away a box is two back-to-back sheets
  const slab = (w: number, h: number, l: number) => {
    if (k) return new THREE.BoxGeometry(w, h, l);
    const g = new THREE.PlaneGeometry(Math.max(w, l), h), b = g.clone().rotateY(Math.PI), m = mergeQuads([g, b]);
    return l > w ? m.rotateY(Math.PI / 2) : m;
  };
  const swoop: P3[] = [[0, 0.79, -0.33], [0, 0.565, -0.225], [0, 0.36, -0.06], [0, 0.30, 0.09], [0, 0.48, 0.206], [0, 0.735, 0.272]];
  s.paint(ALU); line(swoop, 0.034, 0.046, n(11, 5), n(6, 3));
  s.paint(ALU_DARK); line([onAxis(0.66), onAxis(1.05)], 0.03, 0.03, 1, n(6, 3));
  s.paint(ACCENT); for (const x of [-1, 1]) s.tube([[x * 0.036, 0.60, -0.245], [x * 0.038, 0.42, -0.12]], { r: () => [0.002, 0.012], n: 1, m: n(4, 3), straight: true, caps: false });
  // skirts: accent-edged sector plates
  for (const x of [-1, 1]) {
    const sh = new THREE.Shape(), r1 = W + 0.02; sh.moveTo(Math.cos(0.8) * r1, Math.sin(0.8) * r1); sh.absarc(0, 0, r1, 0.8, 3, false); sh.lineTo(-0.1, 0.11); sh.lineTo(0.08, 0.13); sh.closePath();
    const g = new THREE.ShapeGeometry(sh, n(7, 3)); g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -x), new THREE.Vector3(0, 1, 0), new THREE.Vector3(x, 0, 0)).setPosition(x * 0.043, W, GEO.rear));
    if (x < 0) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, 2 * GEO.rear - p.getZ(i)); const ix = g.index!; for (let i = 0; i < ix.count; i += 3) { const t = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, t); } }
    s.paint(GREY_PLASTIC).add(g);
    if (k) s.paint(ACCENT).tube([[x * 0.046, W + 0.22, GEO.rear - 0.17], [x * 0.046, W + 0.14, GEO.rear], [x * 0.046, W + 0.14, GEO.rear + 0.19]], { r: () => [0.002, 0.012], n: 4, m: 4, caps: false });
    s.paint(ALU); line([[x * 0.058, 0.68, -0.37], [x * 0.058, W, GEO.front]], 0.008, 0.015, 1, n(5, 3));
    if (k) line([[x * 0.03, 0.29, 0.12], [x * 0.062, W, GEO.rear]], 0.008, 0.013, 1, 4);
    s.paint(ALU); line(k ? [[0, 1.045, -0.235], [x * 0.15, 1.074, -0.225], [x * 0.21, 1.078, -0.168]] : [[0, 1.045, -0.23], [x * 0.32, 1.07, -0.09]], 0.0125, 0.0125, n(4, 1), n(5, 3));
    s.paint(RUBBER); if (k) line([V3(GEO.grip[0], x).toArray() as unknown as P3, V3(GEO.grip[1], x).toArray() as unknown as P3], 0.018, 0.018, 1, n(6, 3));
    // cranks and pedals
    s.paint({ ...BLACK, flag: FLAG.crank });
    if (k) { line([[x * 0.1, bb[1], bb[2]], [x * 0.11, bb[1] - GEO.crank * x, bb[2]]], 0.011, 0.008, 1, 4); s.add(new THREE.BoxGeometry(0.095, 0.022, 0.08), [x * 0.165, bb[1] - GEO.crank * x, bb[2]]); }
  }
  s.paint(BLACK);
  s.add(slab(0.03, 0.15, 0.5), new THREE.Matrix4().makeRotationX(-0.085).setPosition(0.074, 0.31, 0.32));
  // saddle and post
  s.add(new THREE.ConeGeometry(0.1, 0.27, n(8, 4), 1), new THREE.Matrix4().makeRotationX(-Math.PI / 2).scale(new THREE.Vector3(1, 1, 0.42)).setPosition(0, 0.94, 0.32));
  s.paint(STEEL); line([[0, 0.7, 0.262], [0, 0.93, 0.32]], 0.0165, 0.0165, 1, n(6, 3));
  if (k) s.paint(BLACK).add(new THREE.BoxGeometry(0.11, 0.05, 0.07), new THREE.Matrix4().makeRotationX(0.55).setPosition(0, 1.05, -0.25));
  // rack
  s.paint(GREY_PLASTIC).add(k ? new THREE.BoxGeometry(0.31, 0.18, 0.012) : slab(0.31, 0.18, 0), new THREE.Matrix4().makeRotationX(0.23).setPosition(0, 0.845, -0.385));
  const tray = new THREE.Shape(); tray.moveTo(-0.155, 0); tray.lineTo(0.155, 0); tray.lineTo(0.04, 0.33); tray.lineTo(-0.04, 0.33); tray.closePath();
  for (const flip of [1, -1]) { const g = new THREE.ShapeGeometry(tray); g.rotateX(-Math.PI / 2 * flip); g.translate(0, 0.757, 0); const p = g.attributes.position; if (flip < 0) { for (let i = 0; i < p.count; i++) { p.setZ(i, -p.getZ(i)); p.setX(i, -p.getX(i)); } } g.translate(0, 0, -0.4); s.add(g); }
  const lamp = (w: number, h: number, dd: number) => (k ? new THREE.BoxGeometry(w, h, dd) : new THREE.PlaneGeometry(w, h));
  s.paint(LENS_F).add(k ? lamp(0.064, 0.038, 0.05) : lamp(0.064, 0.038, 0).rotateY(Math.PI), [0, 0.717, -0.725]);
  s.paint(LENS_R).add(lamp(0.05, 0.06, 0.03), new THREE.Matrix4().makeRotationX(-0.63).setPosition(0, W + 0.24, GEO.rear + 0.315));
  return s.finish(k ? "bixi-near" : "bixi-far");
}
