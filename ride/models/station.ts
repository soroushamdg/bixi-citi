/**
 * A BIXI station, built in code: steel base plates that bolt together, one dock per place with its status light, and a
 * solar pay kiosk beside a two-sided map panel. No brand mark: names are plain lettering.
 *
 * Space: metres, ground at y 0, forward −z like the bikes. A dock's origin is its post: the bike comes from +z and
 * its middle ends up REACH behind (ride/bixi/place.ts). A kiosk is read from −z (and its map from both sides).
 *
 *   dockGeometry(0 | 1), kioskGeometry(0 | 1)   near and far
 *   stationMaterial(light)                      one material for all; instances may carry `aLight` (see LAMP)
 *   PanelAtlas                                  the printed maps: station name, code, streets around, "vous êtes ici"
 */
import * as THREE from "three";
import type { Lighting } from "../core/types";
import { Solid, type Paint } from "../player/kit";
import { bikeMaterial } from "../player/paint";
import { KIOSK, PITCH } from "../bixi/place";

/** a dock's light: dark while empty, green on a bike you can take, red when out of order or busy locking */
export const LAMP = { off: 0, green: 1, red: 2 } as const;
/** vertex flags beside the bike's own: a dock's light, a lit screen */
const F_LIGHT = 5, F_SCREEN = 6;

const STEEL: Paint = { color: "#7d8184", rough: 0.5, metal: 0.65, wear: 1 };
const EDGE: Paint = { color: "#5b5f62", rough: 0.55, metal: 0.55, wear: 1 };
const RUBBER: Paint = { color: "#242527", rough: 0.85, metal: 0, wear: 0.8 };
const BOLT: Paint = { color: "#a9adb0", rough: 0.3, metal: 0.9 };
const ALU: Paint = { color: "#b6b9bc", rough: 0.38, metal: 0.6, wear: 0.7 };
const DARK: Paint = { color: "#2b2e32", rough: 0.42, metal: 0.15, wear: 0.6 };
const GLOSS: Paint = { color: "#0d0f12", rough: 0.12, metal: 0 };
const RED: Paint = { color: "#c8102e", rough: 0.4, metal: 0, wear: 0.4 };
const LIGHT: Paint = { color: "#3a3d3f", rough: 0.2, metal: 0, flag: F_LIGHT };
const SCREEN: Paint = { color: "#0c1013", rough: 0.1, metal: 0, flag: F_SCREEN };
const PV: Paint = { color: "#101a33", rough: 0.16, metal: 0.35 };
const PV_LINE: Paint = { color: "#8f98a6", rough: 0.3, metal: 0.7 };

const box = (s: Solid, x: number, y: number, z: number, w: number, h: number, d: number, rx = 0) => s.add(new THREE.BoxGeometry(w, h, d), new THREE.Matrix4().makeRotationX(rx).setPosition(x, y, z));
/** a tread plate with sloped edges, so a wheel climbs it */
function plate(s: Solid, w: number, z0: number, z1: number) {
  const h = 0.028, b = 0.03, x = w / 2 - 0.004, v = (px: number, y: number, z: number) => new THREE.Vector3(px, y, z);
  const base = [v(-x, 0, z1), v(x, 0, z1), v(x, 0, z0), v(-x, 0, z0)], top = [v(-x, h, z1 - b), v(x, h, z1 - b), v(x, h, z0 + b), v(-x, h, z0 + b)];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, g = new THREE.BufferGeometry().setFromPoints([base[i], base[j], top[j], base[i], top[j], top[i]]);
    g.computeVertexNormals();
    s.paint(EDGE).add(g);
  }
  s.paint(STEEL).add(new THREE.PlaneGeometry(2 * x, z1 - z0 - 2 * b), new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, h, (z0 + z1) / 2));
}

/** the pod: a rounded wedge that leans to the rider, wider at the shoulder */
function pod(s: Solid, m: number, levels: ReadonlyArray<readonly [y: number, z: number, hw: number, hd: number]>, x = 0) {
  s.loft(levels.map(([y, z, hw, hd]) => Array.from({ length: m }, (_, i) => {
    const a = -((i + 0.5) / m) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), p = 0.55;
    return new THREE.Vector3(x + Math.sign(c) * Math.abs(c) ** p * hw, y, z + Math.sign(q) * Math.abs(q) ** p * hd);
  })), { caps: true });
}

export function dockGeometry(lod: 0 | 1): THREE.BufferGeometry {
  const s = new Solid(0.6);
  if (lod) {
    s.paint(STEEL); box(s, 0, 0.014, 0.2, PITCH, 0.028, 0.95);
    s.paint(ALU); box(s, 0, 0.36, -0.03, 0.17, 0.68, 0.17, 0.1);
    s.paint(DARK); box(s, 0, 0.71, 0.0, 0.15, 0.05, 0.15, 0.35);
    s.paint(LIGHT); box(s, 0, 0.745, 0.02, 0.07, 0.02, 0.05, 0.35);
    return s.finish("dock-far");
  }
  plate(s, PITCH, -0.27, 0.7);
  // anti-slip bars and the bolts that join plate to plate
  s.paint(EDGE);
  for (const x of [-0.27, -0.18, 0.18, 0.27]) box(s, x, 0.03, 0.26, 0.02, 0.006, 0.62);
  s.paint(BOLT);
  for (const x of [-0.31, 0.31]) for (const z of [-0.18, 0.61]) s.add(new THREE.CylinderGeometry(0.014, 0.017, 0.012, 6), [x, 0.034, z]);
  // the channel the front wheel rolls into
  s.paint(RUBBER);
  for (const x of [-0.052, 0.052]) box(s, x, 0.052, 0.34, 0.022, 0.05, 0.5);
  s.paint(EDGE); box(s, 0, 0.042, -0.02, 0.27, 0.03, 0.26);
  // post and shoulders
  s.paint(ALU);
  pod(s, 12, [[0.05, -0.045, 0.088, 0.072], [0.2, -0.045, 0.08, 0.066], [0.42, -0.038, 0.082, 0.07], [0.56, -0.026, 0.096, 0.086], [0.66, -0.012, 0.102, 0.097], [0.705, -0.005, 0.096, 0.092]]);
  // cheeks: they take the triangle on the bike's fork
  for (const x of [-1, 1]) {
    const f = new THREE.Shape(); f.moveTo(0, 0.4); f.lineTo(0.13, 0.46); f.lineTo(0.15, 0.55); f.lineTo(0.1, 0.62); f.lineTo(0, 0.64); f.closePath();
    s.paint(DARK).add(new THREE.ExtrudeGeometry(f, { depth: 0.02, bevelEnabled: false }), new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(x * 0.058 + 0.01, 0, 0.05));
  }
  // lid: black face towards the rider, light, card slot
  s.paint(DARK); box(s, 0, 0.722, -0.002, 0.172, 0.036, 0.168, 0.24);
  s.paint(GLOSS); box(s, 0, 0.742, 0.002, 0.15, 0.008, 0.142, 0.24);
  s.paint(LIGHT); box(s, 0, 0.752, -0.03, 0.094, 0.012, 0.03, 0.24); box(s, 0, 0.668, -0.111, 0.06, 0.016, 0.012);
  s.paint(BOLT); box(s, 0, 0.738, 0.045, 0.05, 0.006, 0.012, 0.24);
  s.paint(RED); box(s, 0, 0.3, -0.112, 0.1, 0.17, 0.004);
  return s.finish("dock-near");
}

/** the map: half width, bottom, top, distance of its glass from the middle plane, sideways place */
export const PANEL = { hw: 0.37, y0: 0.52, y1: 1.98, z: 0.0465, x: 0.3 } as const;

export function kioskGeometry(lod: 0 | 1): THREE.BufferGeometry {
  const s = new Solid(0.6), { hw, y0, y1, x: px } = PANEL, kx = -0.42, H = y1 - y0, mid = (y0 + y1) / 2;
  if (lod) {
    s.paint(STEEL); box(s, 0, 0.014, 0, KIOSK, 0.028, 0.84);
    s.paint(ALU); box(s, kx, 0.74, 0, 0.33, 1.44, 0.21); box(s, kx, 2.05, 0.03, 0.05, 1.2, 0.05);
    s.paint(DARK); box(s, px, mid, 0, hw * 2 + 0.09, H + 0.09, 0.086); box(s, px, 0.25, 0, 0.5, 0.5, 0.05);
    s.paint(RED); box(s, px, y1 + 0.075, 0, 2 * hw + 0.09, 0.06, 0.1); box(s, kx, 0.55, -0.108, 0.2, 0.5, 0.006);
    s.paint(SCREEN); box(s, kx, 1.27, -0.108, 0.23, 0.155, 0.006);
    s.paint(PV); box(s, kx, 2.72, 0.02, 0.7, 0.03, 0.5, 0.62);
    return s.finish("kiosk-far");
  }
  plate(s, KIOSK, -0.42, 0.42);
  s.paint(BOLT);
  for (const x of [-0.68, 0.68]) for (const z of [-0.34, 0.34]) s.add(new THREE.CylinderGeometry(0.014, 0.017, 0.012, 6), [x, 0.034, z]);

  /* map panel: two feet, a frame, a red hood */
  s.paint(ALU);
  const f = 0.045;
  for (const x of [px - 0.27, px + 0.27]) s.block([x, 0.25, 0], [0.07, 0.5, 0.05], 0.01);
  for (const x of [px - hw - f / 2, px + hw + f / 2]) s.block([x, mid, 0], [f, H + 2 * f, 0.1], 0.014);
  for (const y of [y0 - f / 2, y1 + f / 2]) s.block([px, y, 0], [2 * hw + 0.02, f, 0.1], 0.014);
  s.paint(DARK); box(s, px, mid, 0, 2 * hw, H, 0.086);
  s.paint(RED); s.block([px, y1 + f + 0.03, 0], [2 * hw + 2 * f, 0.06, 0.105], 0.012);

  /* terminal: column and head, screen, reader, keypad */
  s.paint(ALU); pod(s, 16, [[0.03, 0, 0.17, 0.11], [0.9, 0, 0.165, 0.105], [1.02, -0.005, 0.18, 0.125], [1.42, 0.02, 0.18, 0.112], [1.47, 0.03, 0.165, 0.09]], kx);
  const face = (y: number, x: number, w: number, h: number, p: Paint, out = 0) => { s.paint(p); box(s, kx + x, y, -0.129 - out + (y - 1.02) * 0.095, w, h, 0.012, -0.09); };
  face(1.22, 0, 0.31, 0.4, DARK); face(1.3, 0, 0.23, 0.155, SCREEN, 0.005); face(1.12, 0.06, 0.1, 0.09, GLOSS, 0.005); face(1.11, -0.08, 0.075, 0.08, BOLT, 0.005); face(1.17, -0.08, 0.06, 0.012, LIGHT, 0.006);
  s.paint(RED); box(s, kx, 0.55, -0.111, 0.2, 0.5, 0.006);
  /* mast and solar panel */
  s.paint(ALU).rod([kx, 1.45, 0.03], [kx, 2.7, 0.03], 0.026, 0.024, 12);
  const tilt = new THREE.Matrix4().makeRotationX(0.62).setPosition(kx, 2.72, 0.02), at = (x: number, y: number, z: number, w: number, h: number, d: number) => s.add(new THREE.BoxGeometry(w, h, d), new THREE.Matrix4().makeTranslation(x, y, z).premultiply(tilt));
  at(0, 0, 0, 0.7, 0.03, 0.5); s.paint(PV); at(0, 0.017, 0, 0.66, 0.006, 0.46);
  s.paint(PV_LINE); for (const x of [-0.22, 0, 0.22]) at(x, 0.021, 0, 0.004, 0.002, 0.46); for (const z of [-0.077, 0.077]) at(0, 0.021, z, 0.66, 0.002, 0.004);
  return s.finish("kiosk-near");
}

export interface StationUniforms { /** strength of dock lights and screens */ uDock: { value: number } }
export function stationMaterial(light?: Lighting): { material: THREE.Material; uniforms: StationUniforms } {
  const m = bikeMaterial() as THREE.MeshStandardMaterial, bike = m.onBeforeCompile.bind(m), uniforms: StationUniforms = { uDock: { value: 1 } };
  m.name = "station";
  m.onBeforeCompile = (s, r) => {
    bike(s, r);
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aLight; varying float vLight;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvLight = aLight;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uDock; varying float vLight;")
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
if (abs(vPbr.z - ${F_LIGHT}.0) < 0.5) { vec3 lamp = vLight > 1.5 ? vec3(1.0, 0.03, 0.02) : vec3(0.04, 1.0, 0.16); totalEmissiveRadiance += lamp * uDock * step(0.5, vLight); }
else if (abs(vPbr.z - ${F_SCREEN}.0) < 0.5) totalEmissiveRadiance += vec3(0.16, 0.36, 0.5) * uDock * 0.35;`);
  };
  m.customProgramCacheKey = () => "station";
  light?.setup(m);
  return { material: m, uniforms };
}

/* ---------- the printed panels ---------- */

/** front and back glass; each instance picks its picture with aRect */
export function panelGeometry(): THREE.BufferGeometry {
  const { hw, y0, y1, z, x } = PANEL, a = new THREE.PlaneGeometry(2 * hw, y1 - y0).rotateY(Math.PI).translate(x, (y0 + y1) / 2, -z), b = new THREE.PlaneGeometry(2 * hw, y1 - y0).translate(x, (y0 + y1) / 2, z);
  const g = new THREE.BufferGeometry();
  for (const k of ["position", "normal", "uv"]) g.setAttribute(k, new THREE.Float32BufferAttribute([...a.attributes[k].array, ...b.attributes[k].array], a.attributes[k].itemSize));
  g.setIndex([...a.index!.array, ...[...b.index!.array].map((i) => i + 4)]);
  a.dispose(); b.dispose();
  return g;
}

const SW = 512, SH = 1024;
type G2 = CanvasRenderingContext2D;
export class PanelAtlas {
  readonly texture: THREE.DataTexture; readonly material: THREE.MeshStandardMaterial; readonly glow = { value: 0 };
  readonly slots: number;
  private readonly cv: HTMLCanvasElement; private readonly g: G2; private readonly cols: number;
  constructor(private readonly renderer: THREE.WebGLRenderer, light: Lighting | undefined, small: boolean) {
    this.cols = small ? 2 : 4; this.slots = this.cols * 2;
    const W = SW * this.cols, H = SH * 2;
    const t = (this.texture = new THREE.DataTexture(null, W, H, THREE.RGBAFormat));
    t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8;
    t.source.dataReady = false; t.needsUpdate = true;
    this.cv = document.createElement("canvas"); this.cv.width = SW; this.cv.height = SH;
    this.g = this.cv.getContext("2d", { willReadFrequently: true })!;
    const m = (this.material = new THREE.MeshStandardMaterial({ name: "station-map", map: t, roughness: 0.32 }));
    m.onBeforeCompile = (s) => {
      s.uniforms.uGlow = this.glow;
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 aRect;").replace("#include <uv_vertex>", "#include <uv_vertex>\nvMapUv = aRect.xy + vec2(uv.x, 1.0 - uv.y) * aRect.zw;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uGlow;").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uGlow;");
    };
    m.customProgramCacheKey = () => "station-map";
    light?.setup(m, { snow: false });
  }
  rect(slot: number): [number, number, number, number] { const e = 1 / 1024; return [(slot % this.cols) / this.cols + e, Math.floor(slot / this.cols) / 2 + e, 1 / this.cols - 2 * e, 0.5 - 2 * e]; }
  private job: { slot: number; steps: Generator<void>; done?: () => void } | null = null;
  get busy() { return !!this.job; }
  /** paint one panel, then put it on the graphics card; work() does it bit by bit */
  paint(slot: number, draw: (g: G2, w: number, h: number) => Generator<void>, done?: () => void) {
    this.g.reset();
    this.job = { slot, steps: draw(this.g, SW, SH), done };
  }
  /** go on for about `ms`; the upload gets a turn of its own */
  work(ms: number) {
    const j = this.job, t0 = performance.now();
    if (!j) return;
    do {
      if (j.steps.next().done) { this.job = null; this.send(j.slot); j.done?.(); return; }
      this.g.getImageData(0, 0, 1, 1); // a canvas puts its drawing off until somebody looks: look now, so that the clock sees it
    } while (performance.now() - t0 < ms);
  }
  private send(slot: number) {
    const t = new THREE.CanvasTexture(this.cv);
    t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.generateMipmaps = false;
    this.renderer.copyTextureToTexture(t, this.texture, null, new THREE.Vector2((slot % this.cols) * SW, Math.floor(slot / this.cols) * SH));
    t.dispose();
  }
  dispose() { this.texture.dispose(); this.material.dispose(); }
}
