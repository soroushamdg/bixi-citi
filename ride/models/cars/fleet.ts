/**
 * Draws every vehicle in a handful of calls: one instanced mesh for near ones, one for far ones (which also casts
 * everybody's shadow), one each for lamp glow and for pools of light on the road.
 *
 *   const f = createFleet(light, { half });  scene.add(f.group)
 *   each frame: f.begin(…), f.add(…) per vehicle, f.end()
 */
import * as THREE from "three";
import type { Lighting } from "../../core/types";
import { shape, type ShapeMesh } from "./body";
import { FRAME, LAYERS, plates, SIDE_H, SKIN_H, SKIN_W, HALF, skins } from "./skin";
import { KIND, KINDS, SPECS } from "./spec";

export { KIND, KINDS, SPECS, type Kind } from "./spec";

const TEX = 2048, glf = (n: number) => (Number.isInteger(n) ? `${n}.0` : String(n));

function shapeTexture(all: ShapeMesh[]) {
  const V = all[0].verts, rows = Math.ceil((V * 2 * all.length) / TEX), d = new Float32Array(TEX * rows * 4);
  all.forEach((m, k) => d.set(m.data, k * V * 8));
  const t = new THREE.DataTexture(d, TEX, rows, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return { t, V };
}

const VERT = /* glsl */ `
uniform highp sampler2D uShape; uniform int uVerts;
attribute float vid; attribute vec4 iCar; attribute vec4 iLit; attribute vec4 iPaint;
varying vec3 vObj; varying vec3 vObjN; flat varying vec4 vPart; flat varying vec4 vCar; flat varying vec4 vLit; varying vec3 vPaint;
vec3 carN; vec3 carP; vec4 carB;
void carFetch() {
  int i = (int(iCar.x + 0.5) * uVerts + int(vid + 0.5)) * 2;
  vec4 A = texelFetch(uShape, ivec2(i % ${TEX}, i / ${TEX}), 0);
  carB = texelFetch(uShape, ivec2((i + 1) % ${TEX}, (i + 1) / ${TEX}), 0);
  carP = A.xyz;
  vec2 e = vec2(floor(A.w / 1024.0), mod(A.w, 1024.0)) / 1023.0 * 2.0 - 1.0;
  carN = vec3(e.x, 1.0 - abs(e.x) - abs(e.y), e.y);
  if (carN.y < 0.0) carN.xz = (1.0 - abs(carN.zx)) * vec2(carN.x < 0.0 ? -1.0 : 1.0, carN.z < 0.0 ? -1.0 : 1.0);
  carN = normalize(carN);
}
/** wheels roll about their axle; the front pair turns with the steering */
void carWheel(float R) {
  if (carB.x < 2.5 || carB.x > 4.5) return;
  vec3 c = vec3(carP.x > 0.0 ? 1.0 : -1.0, R, carB.w), p = carP - vec3(0.0, c.y, c.z);
  float a = iCar.y / max(R, 0.1), ca = cos(a), sa = sin(a);
  p.yz = vec2(p.y * ca + p.z * sa, p.z * ca - p.y * sa); carN.yz = vec2(carN.y * ca + carN.z * sa, carN.z * ca - carN.y * sa);
  if (carB.w < 0.0) {
    float t = iCar.z, ct = cos(t), st = sin(t), px = abs(carP.x) < 0.2 ? 0.0 : carP.x > 0.0 ? 0.8 : -0.8;
    p.x -= px; p.xz = vec2(p.x * ct - p.z * st, p.z * ct + p.x * st); p.x += px; carN.xz = vec2(carN.x * ct - carN.z * st, carN.z * ct + carN.x * st);
  }
  carP = p + vec3(0.0, c.y, c.z);
}`;

const FRAG_PARS = /* glsl */ `
uniform mediump sampler2DArray uSkin; uniform sampler2D uPlates; uniform vec4 uFrame[${KINDS}]; uniform vec4 uKind[${KINDS}]; uniform vec4 uMood; // night, blink clock, season (1 leaves, 2 snow), dirt
varying vec3 vObj; varying vec3 vObjN; flat varying vec4 vPart; flat varying vec4 vCar; flat varying vec4 vLit; varying vec3 vPaint;
float carRough; float carMetal; float carGlass; vec3 carGlow; float carCover;
float cH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float cN2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(cH(i), cH(i + vec2(1, 0)), f.x), mix(cH(i + vec2(0, 1)), cH(i + vec2(1, 1)), f.x), f.y); }
vec3 cHex(float c) { return pow(vec3(floor(c / 65536.0), floor(mod(c, 65536.0) / 256.0), mod(c, 256.0)) / 255.0, vec3(2.2)); }
vec3 carColor() {
  int k = int(vCar.x + 0.5); float code = vPart.x; vec3 p = vObj, n = normalize(vObjN), col;
  vec4 F = uFrame[k], K = uKind[k]; // F: length, half width, height drawn, top; K: right layer, left layer, wheel radius, plate height
  float night = uMood.x, on = vLit.x, brake = vLit.y, side = vObj.x > 0.0 ? 1.0 : -1.0;
  float flash = step(0.5, fract(uMood.y * 1.45 + vCar.w * 7.0)) * step(0.5, abs(vLit.z)) * (abs(vLit.z) > 1.5 || vLit.z * side > 0.0 ? 1.0 : 0.0);
  carGlow = vec3(0.0); carGlass = 0.0; carMetal = floor(vPart.z) * 0.1; carRough = fract(vPart.z);
  if (code < 0.5) {
    vec3 a = abs(n);
    float s = p.z / F.x + 0.5, h = (F.w - p.y) / F.z, w = clamp(abs(p.x) / F.y, 0.0, 1.0);
    vec2 uvS = vec2(s, h * ${glf(SIDE_H / SKIN_H)}), uvF = vec2(w * ${glf(HALF / SKIN_W)}, ${glf(SIDE_H / SKIN_H)} + h * ${glf(HALF / SKIN_H)}), uvT = vec2(${glf((HALF * 2) / SKIN_W)} + s * ${glf(1 - (HALF * 2) / SKIN_W)}, ${glf(SIDE_H / SKIN_H)} + w * ${glf(HALF / SKIN_H)});
    uvF.x += p.z > 0.0 ? ${glf(HALF / SKIN_W)} : 0.0;
    vec2 uv; vec4 lim; float layer = K.x;
    if (n.y > 0.5 && a.x < 0.8) { uv = uvT; lim = vec4(${glf((HALF * 2) / SKIN_W)}, ${glf(SIDE_H / SKIN_H)}, 1.0, 1.0); }
    else if (a.x > a.z) { uv = uvS; lim = vec4(0.0, 0.0, 1.0, ${glf(SIDE_H / SKIN_H)}); layer = p.x > 0.0 ? K.x : K.y; }
    else { uv = uvF; float b = p.z > 0.0 ? ${glf(HALF / SKIN_W)} : 0.0; lim = vec4(b, ${glf(SIDE_H / SKIN_H)}, b + ${glf(HALF / SKIN_W)}, 1.0); }
    // smooth derivatives across the joins, no bleeding over them
    vec2 dx = a.x > a.z ? dFdx(uvS) : dFdx(uvF), dy = a.x > a.z ? dFdy(uvS) : dFdy(uvF);
    if (n.y > 0.5 && a.x < 0.8) { dx = dFdx(uvT); dy = dFdy(uvT); }
    vec2 px = vec2(${glf(1.5 / SKIN_W)}, ${glf(1.5 / SKIN_H)});
    vec4 t = textureGrad(uSkin, vec3(clamp(uv, lim.xy + px, lim.zw - px), layer), dx, dy);
    float paint = t.a;
    // halfway between paint and plastic is not glass: that is dark
    carGlass = (1.0 - smoothstep(0.12, 0.2, abs(t.a - 0.5))) * (1.0 - smoothstep(0.13, 0.2, max(t.r, max(t.g, t.b))));
    // the paint multiplies white; where it meets lamp or plastic the drawing blends the two, so take the white out again
    vec3 edge = max(t.rgb - t.a, 0.0) + vPaint * paint;
    col = mix(mix(edge, t.rgb * vPaint, smoothstep(0.94, 0.995, t.a)), t.rgb, max(carGlass, 1.0 - smoothstep(0.0, 0.03, t.a)));
    carRough = mix(0.72, 0.24, paint); carMetal = 0.0;
    float top = max(t.r, max(t.g, t.b)), low = min(t.r, min(t.g, t.b)), fix = 1.0 - smoothstep(0.05, 0.2, t.a);
    if (fix > 0.0) {
      float red = fix * smoothstep(0.12, 0.3, t.r) * (1.0 - smoothstep(0.02, 0.09, t.g)), amber = fix * smoothstep(0.45, 0.75, t.r) * smoothstep(0.1, 0.18, t.g) * (1.0 - smoothstep(0.3, 0.45, t.g)) * (1.0 - smoothstep(0.04, 0.1, t.b)), white = fix * smoothstep(0.6, 0.75, low);
      carRough = mix(carRough, 0.12, max(red, max(amber, white)));
      if (p.z > 0.0) carGlow += t.rgb * red * (0.55 * on + 3.6 * brake) * vec3(1.6, 0.5, 0.5);
      else carGlow += vec3(1.0, 0.95, 0.86) * white * on * 5.5;
      carGlow += vec3(1.0, 0.36, 0.03) * amber * (flash * 3.4 + 0.1 * on);
      float chrome = fix * smoothstep(0.2, 0.3, low) * (1.0 - smoothstep(0.42, 0.5, top)) * (1.0 - smoothstep(0.03, 0.06, top - low));
      carMetal = chrome * 0.9; carRough = mix(carRough, 0.28, chrome);
    }
    // the posts between the windows are lacquered, not rubber: they read as one dark band with the glass
    float post = fix * (1.0 - smoothstep(0.012, 0.03, top)) * smoothstep(0.98, 1.08, p.y) * step(n.y, 0.5);
    col *= 1.0 - 0.6 * post; carRough = mix(carRough, 0.09, post); carGlass = max(carGlass, 0.6 * post);
    if (carGlass > 0.0) { carRough = mix(carRough, 0.055, carGlass); }
    // dirt thrown up from the road
    float mud = (1.0 - smoothstep(0.25, 0.85, p.y + 0.2 * cN2(p.zy * 6.0))) * uMood.w * (0.5 + 0.5 * cN2(p.zx * 3.0 + vCar.w * 40.0));
    col = mix(col, vec3(0.19, 0.18, 0.165), mud * 0.7); carRough = mix(carRough, 0.85, mud); carGlow *= 1.0 - 0.5 * mud;
    // shade where the body turns under
    rideAO = mix(0.45, 1.0, smoothstep(0.2, 0.75, p.y));
  } else if (code < 1.5) col = cHex(vPart.y);
  else if (code < 2.5) { col = vPaint; carRough = 0.24; }
  else if (code < 4.5) {
    vec2 q = vec2(p.y - K.z, p.z - vPart.w) / K.z; float r = length(q), a = atan(q.y, q.x) + vCar.y / K.z;
    if (code < 3.5) { col = vec3(0.022) * (0.8 + 0.4 * cH(floor(vec2(a * 30.0, r * 12.0)))); carRough = 0.88; carMetal = 0.0; if (r > 0.72 && r < 0.735) col *= 1.7; if (abs(n.x) < 0.5) col *= 0.75 + 0.5 * step(0.5, fract(a * 11.0 + abs(p.x) * 9.0)); col = mix(col, vec3(0.16, 0.155, 0.145), uMood.w * 0.45); }
    else {
      bool heavy = K.z > 0.37 && k != ${KIND.pickup};
      float style = floor(vCar.w * 3.99), sp = style < 1.0 ? 5.0 : style < 2.0 ? 7.0 : style < 3.0 ? 10.0 : 5.0, w = abs(fract(a * sp / 6.28318 + (style > 2.5 ? 0.12 * sin(r * 9.0) : 0.0)) - 0.5) * 2.0;
      float spoke = smoothstep(0.0, 0.08, w - mix(0.45, 0.66, r / 0.66)), rim = smoothstep(0.55, 0.575, r), hub = 1.0 - smoothstep(0.15, 0.17, r);
      float metal = heavy ? 1.0 - 0.75 * (1.0 - smoothstep(0.035, 0.05, abs(length(vec2(r - 0.42, (fract(a * 8.0 / 6.28318) - 0.5) * 0.3)))))  : max(max(spoke, rim), hub);
      if (vCar.w < 0.1 && !heavy) metal = 0.75 + 0.25 * smoothstep(0.1, 0.4, w); // plain hub caps
      float black = step(0.78, fract(vCar.w * 13.7));
      col = mix(vec3(0.012), heavy ? vec3(0.5) : mix(vec3(0.52, 0.53, 0.55), vec3(0.018), black), metal); carMetal = metal * 0.55 * (1.0 - black); carRough = mix(0.8, mix(0.34, 0.55, black), metal);
      col = mix(col, vec3(0.16, 0.15, 0.14), uMood.w * 0.4);
      if (r < 0.06) col = vec3(0.06);
    }
    rideAO = 0.65;
  } else if (code < 5.5) { col = vec3(0.006); carRough = 1.0; carMetal = 0.0; rideAO = 0.12; }
  else if (code < 6.5) { col = vec3(0.85, 0.83, 0.75); float band = step(abs(p.y - 1.5), 0.035) * step(abs(p.x), 0.19); col = mix(col, vec3(0.05), band * step(0.5, fract(p.x * 13.0)) * step(abs(n.x), 0.5)); carRough = 0.4; carGlow = col * vec3(1.0, 0.85, 0.5) * 1.3 * night; }
  else if (code < 7.5) { vec2 q = vec2(p.x / 0.304 + 0.5, 0.5 - (p.y - K.w) / 0.152); float i = floor(vCar.w * 255.0); i = mod(i, 16.0); col = texture2D(uPlates, vec2((mod(i, 4.0) + clamp(q.x, 0.02, 0.98)) / 4.0, 1.0 - (floor(i / 4.0) + clamp(q.y, 0.02, 0.98)) / 4.0)).rgb; carRough = 0.45; carGlow = col * 0.35 * on; }
  else if (code < 8.5) { float amberB = k == ${KIND.police} ? 0.0 : 1.0; vec3 c = amberB > 0.5 ? vec3(1.0, 0.4, 0.02) : p.x > 0.0 ? vec3(0.02, 0.09, 0.9) : vec3(0.85, 0.02, 0.02); col = c * 0.35 + 0.02; carRough = 0.15; carGlow = c * amberB * 4.0 * step(0.62, fract(uMood.y * 1.1 + p.x * 0.6 + vCar.w)); }
  else { col = vec3(0.012); carRough = 0.05; carGlass = 1.0; }
  /* what fell from above */
  carCover = 0.0;
  if (vLit.w > 0.0 && n.y > 0.55 && code < 5.5) {
    if (uMood.z > 1.5) carCover = vLit.w;
    else if (uMood.z > 0.5) {
      for (int L = 0; L < 2; L++) {
        vec2 g = p.xz * (L == 0 ? 17.0 : 12.0) + vCar.w * 57.0 + float(L) * 3.7, id = floor(g); float h = cH(id);
        // leaves gather on the screen's foot and thin out over the roof
        if (h > vLit.w * 0.6 * cN2(id * 0.21) * cN2(id * 0.21 + 5.0)) continue;
        vec2 o = fract(g) - 0.5 - (vec2(cH(id + 3.1), cH(id + 7.7)) - 0.5) * 0.4; float t = cH(id + 1.3) * 6.28; o = vec2(o.x * cos(t) - o.y * sin(t), o.x * sin(t) + o.y * cos(t));
        float leaf = length(o * vec2(1.0, 1.35)) + 0.06 * cos(atan(o.y, o.x) * 5.0);
        if (leaf < 0.3) { col = mix(vec3(0.62, 0.22, 0.03), vec3(0.72, 0.45, 0.04), cH(id + 9.0)) * (0.3 + 0.5 * cH(id + 5.0)); carRough = 0.8; carMetal = 0.0; carGlass = 0.0; }
      }
    }
  }
  return col;
}`;

export interface Fleet {
  group: THREE.Group;
  /** clock, 0…1 dark, 0 none 1 leaves 2 snow, 0…1 dirt */
  begin(camera: THREE.Camera, t: number, night: number, cover: 0 | 1 | 2, dirt: number): void;
  /**
   * Middle of the vehicle on the road at x, y, z; `hx, hz` its forward direction; `pitch` nose up; `near` picks the detailed model.
   * `spin` metres rolled, `steer` radians right, `lights` 0/1, `blink` −1, 1 or 2 for both, `cover` how much lies on the roof.
   */
  add(kind: number, x: number, y: number, z: number, hx: number, hz: number, pitch: number, near: boolean, paint: THREE.Color, seed: number, spin: number, steer: number, lights: number, brake: number, blink: number, cover: number): void;
  /** what was added so far throws a shadow, what follows does not: add the near ones first */
  cast(): void;
  end(): void;
  readonly drawn: { near: number; far: number };
  dispose(): void;
}

export function createFleet(light: Pick<Lighting, "setup">, o: { half?: boolean; near?: number; far?: number } = {}): Fleet {
  const group = new THREE.Group(); group.name = "fleet"; group.matrixAutoUpdate = false;
  const skin = skins(o.half ? 0.5 : 1), plate = plates();
  const uFrame = FRAME.map((f) => new THREE.Vector4(...f)), uKind = SPECS.map((p, k) => new THREE.Vector4(LAYERS[k][0], LAYERS[k][1], p.R, p.plate)), uMood = { value: new THREE.Vector4() };
  const batch = (near: boolean, max: number) => {
    const all = SPECS.map((p) => shape(p, near)), { t, V } = shapeTexture(all), radii = SPECS.map((p) => p.R);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(V * 3), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(V * 3), 3));
    g.setAttribute("vid", new THREE.BufferAttribute(Float32Array.from({ length: V }, (_, i) => i), 1));
    g.setIndex(new THREE.BufferAttribute(all[0].index, 1));
    const attr = (n: string) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    const car = attr("iCar"), lit = attr("iLit"), paint = attr("iPaint");
    const uni = { uShape: { value: t }, uVerts: { value: V } };
    const wheelR = `float carRad[${KINDS}] = float[${KINDS}](${radii.map((r) => glf(r)).join(", ")});`;
    const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    m.name = near ? "cars" : "cars far";
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uni, { uSkin: { value: skin }, uPlates: { value: plate }, uFrame: { value: uFrame }, uKind: { value: uKind }, uMood });
      s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${VERT}`)
        // far copies of near cars exist for their shadow only
        .replace("#include <beginnormal_vertex>", `carFetch(); vObj = carP; vObjN = carN; ${wheelR} carWheel(carRad[int(iCar.x + 0.5)]); vPart = carB; vCar = iCar; vLit = iLit; vPaint = iPaint.rgb; if (iPaint.w < 0.5) carP = vec3(0.0, -50.0, 0.0);\nif (carB.x > 2.5 && carB.x < 4.5) vObjN = carN;\nvec3 objectNormal = carN;`)
        .replace("#include <begin_vertex>", "vec3 transformed = carP; if (carB.x > 2.5 && carB.x < 4.5) vObj = carP;");
      s.fragmentShader = s.fragmentShader.replace("#include <shadowmap_pars_fragment>", `#include <shadowmap_pars_fragment>\n${FRAG_PARS}`)
        .replace("#include <color_fragment>", "diffuseColor.rgb = carColor(); rideSnowK = carCover;")
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor = carRough;").replace("#include <metalnessmap_fragment>", "float metalnessFactor = carMetal;")
        .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += carGlow;")
        .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.specularColor = mix(material.specularColor, vec3(0.085), carGlass);\n#ifdef USE_ENVMAP\nmaterial.specularColorBlended = mix(material.specularColor, diffuseColor.rgb, metalnessFactor);\n#endif")
        // houses stand on both sides of the street: they, not the open sky, are what the doors reflect
        .replace("#include <lights_fragment_maps>", /* glsl */ `#include <lights_fragment_maps>
#if defined(RE_IndirectSpecular)
{
  vec3 rr = normalize(transformNormalByInverseViewMatrix(reflect(-geometryViewDir, geometryNormal), viewMatrix));
  float az = atan(rr.x, rr.z) * 5.0 + vRideW.x * 0.03 + vRideW.z * 0.04, id = floor(az), roof = 0.3 + 0.22 * cH(vec2(id, 3.0));
  float sky = smoothstep(roof - 0.03 - material.roughness * 0.4, roof + 0.03 + material.roughness * 0.4, rr.y);
  vec3 amb = rideAmbient(normalize(vec3(rr.x, 0.25, rr.z))) * RECIPROCAL_PI;
  vec3 wall = amb * mix(vec3(0.34, 0.2, 0.15), vec3(0.36, 0.33, 0.29), cH(vec2(id, 9.0)));
  wall *= 0.75 + 0.5 * step(0.55, fract(az * 3.0)) * step(0.4, fract(rr.y * 9.0));
  vec3 road = amb * 0.13;
  radiance = mix(mix(road, wall, smoothstep(-0.06, 0.02, rr.y)), radiance, sky);
}
#endif`);
    };
    m.customProgramCacheKey = () => `cars`;
    light.setup(m);
    const mesh = new THREE.InstancedMesh(g, m, max);
    mesh.name = m.name; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = !near; mesh.matrixAutoUpdate = false; mesh.count = 0;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (!near) {
      const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      d.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, uni);
        s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${VERT}`).replace("#include <begin_vertex>", `carFetch(); vObj = carP; vObjN = carN; vPart = carB; vCar = iCar; vLit = iLit; vPaint = iPaint.rgb;\n// a little inside the detailed body, which it shades\nvec3 transformed = carP * vec3(0.97, 1.0, 0.99) - vec3(0.0, 0.03, 0.0);`);
      };
      d.customProgramCacheKey = () => "cars-depth";
      mesh.customDepthMaterial = d;
    }
    group.add(mesh);
    return { mesh, car, lit, paint, max, n: 0, dispose: () => { t.dispose(); g.dispose(); m.dispose(); mesh.dispose(); } };
  };
  const near = batch(true, o.near ?? 48), far = batch(false, o.far ?? 420);

  /* ---------- glow and pools ---------- */
  const quad = (max: number, vert: string, frag: string, dark = false) => {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage), b = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("a", a); g.setAttribute("b", b);
    const m = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, transparent: true, blending: dark ? THREE.NormalBlending : THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = dark ? 4 : 5; mesh.visible = false; mesh.matrixAutoUpdate = false; group.add(mesh);
    return { g, a, b, m, mesh, max, n: 0 };
  };
  const glow = quad(520, /* glsl */ `attribute vec4 a, b; varying vec2 q; varying vec3 c;
void main() { q = position.xy; c = b.rgb; vec4 v = viewMatrix * vec4(a.xyz, 1.0); float d = -v.z; v.xyz *= 1.0 - min(0.4, 0.35 / d); v.xy += position.xy * (a.w + d * 0.0045 * b.a); gl_Position = projectionMatrix * v; }`,
  "varying vec2 q; varying vec3 c; void main() { float r = length(q); float k = max(0.0, 1.0 - r); gl_FragColor = vec4(c * (k * k * k * 0.6 + smoothstep(0.22, 0.0, r) * 1.6), 1.0); }");
  const pool = quad(200, /* glsl */ `attribute vec4 a, b; varying vec2 q; varying vec3 c;
void main() { q = position.xy; c = b.rgb; vec2 f = vec2(sin(a.w), -cos(a.w)), r = vec2(-f.y, f.x); vec2 p = a.xz + f * (position.y + 1.0) * 6.5 + r * position.x * 3.4; vec4 v = viewMatrix * vec4(p.x, a.y + b.a * (position.y + 1.0) * 6.5 + 0.05, p.y, 1.0); v.xyz *= 0.999; gl_Position = projectionMatrix * v; }`,
  "varying vec2 q; varying vec3 c; void main() { float y = q.y * 0.5 + 0.5; float w = 0.25 + 0.75 * y; float k = smoothstep(1.0, 0.0, abs(q.x) / w) * smoothstep(0.0, 0.16, y) * pow(1.0 - y, 1.5); gl_FragColor = vec4(c * k, 1.0); }");

  // sky light does not get under a car
  const under = quad(160, /* glsl */ `attribute vec4 a, b; varying vec2 q; varying vec2 h;
void main() { h = b.xy + 0.45; q = position.xy * h; vec2 f = vec2(sin(a.w), -cos(a.w)), r = vec2(-f.y, f.x); vec2 p = a.xz + f * q.y + r * q.x; vec4 v = viewMatrix * vec4(p.x, a.y + b.z * q.y + 0.02, p.y, 1.0); v.xyz *= 0.9985; gl_Position = projectionMatrix * v; }`,
  "varying vec2 q; varying vec2 h; void main() { vec2 d = abs(q) - (h - 0.75); float o = length(max(d, 0.0)); gl_FragColor = vec4(0.0, 0.0, 0.0, 0.72 * smoothstep(0.75, 0.0, o)); }", true);

  const E = new Float32Array(16), cam = new THREE.Vector3(), drawn = { near: 0, far: 0 };
  let night = 0, shade = 0;
  far.mesh.onBeforeShadow = () => { far.mesh.count = shade; };
  far.mesh.onAfterShadow = () => { far.mesh.count = far.n; };
  const put = (b: ReturnType<typeof batch>, kind: number, paint: THREE.Color, seed: number, spin: number, steer: number, lights: number, brake: number, blink: number, cover: number, show: number) => {
    if (b.n >= b.max) return;
    const i = b.n++, q = i * 4;
    (b.mesh.instanceMatrix.array as Float32Array).set(E, i * 16);
    const c = b.car.array, l = b.lit.array, p = b.paint.array;
    c[q] = kind; c[q + 1] = spin % 1000; c[q + 2] = steer; c[q + 3] = seed; l[q] = lights; l[q + 1] = brake; l[q + 2] = blink; l[q + 3] = cover; p[q] = paint.r; p[q + 1] = paint.g; p[q + 2] = paint.b; p[q + 3] = show;
  };
  const spot = (x: number, y: number, z: number, size: number, r: number, g: number, b: number, grow: number) => {
    if (glow.n >= glow.max) return;
    const q = glow.n++ * 4, a = glow.a.array, c = glow.b.array;
    a[q] = x; a[q + 1] = y; a[q + 2] = z; a[q + 3] = size; c[q] = r; c[q + 1] = g; c[q + 2] = b; c[q + 3] = grow;
  };
  const flush = (a: THREE.InstancedBufferAttribute, n: number) => { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = n > 0; };

  return {
    group, drawn,
    begin(camera, t, nt, cover, dirt) { near.n = far.n = glow.n = pool.n = under.n = 0; shade = far.max; night = nt; uMood.value.set(nt, t % 1000, cover, dirt); cam.setFromMatrixPosition(camera.matrixWorld); },
    add(kind, x, y, z, hx, hz, pitch, isNear, paint, seed, spin, steer, lights, brake, blink, cover) {
      // columns: right, up, back
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      E[0] = -hz; E[1] = 0; E[2] = hx; E[3] = 0;
      E[4] = -hx * sp; E[5] = cp; E[6] = -hz * sp; E[7] = 0;
      E[8] = -hx * cp; E[9] = -sp; E[10] = -hz * cp; E[11] = 0;
      E[12] = x; E[13] = y; E[14] = z; E[15] = 1;
      if (isNear && near.n < near.max) { put(near, kind, paint, seed, spin, steer, lights, brake, blink, cover, 1); put(far, kind, paint, seed, spin, steer, lights, brake, blink, cover, 0); }
      else put(far, kind, paint, seed, spin, steer, lights, brake, blink, cover, 1);
      const dx = cam.x - x, dz = cam.z - z, d = Math.hypot(dx, dz) || 1;
      if (d < 75 && under.n < under.max) { const q = under.n++ * 4, a = under.a.array, b = under.b.array; a[q] = x; a[q + 1] = y; a[q + 2] = z; a[q + 3] = Math.atan2(hx, -hz); b[q] = SPECS[kind].W / 2; b[q + 1] = SPECS[kind].L / 2; b[q + 2] = Math.tan(pitch); }
      if (lights <= 0 && brake <= 0) return;
      const face = (dx * hx + dz * hz) / d, p = SPECS[kind], w = p.W / 2, dark = 0.12 + 0.88 * night;
      const front = p.L / 2, hy = (p.head[0] + p.head[1]) / 2, hw = w - p.head[2] * 0.45, ry = (p.rear[0] + p.rear[1]) / 2, rw = w - p.rear[2] * 0.5;
      for (let s = -1; s <= 1; s += 2) {
        if (face > 0.05 && lights > 0) { const k = (0.2 + 1.3 * face ** 6) * dark * lights; spot(x + hx * (front - 0.1) - hz * hw * s, y + hy + sp * front, z + hz * (front - 0.1) + hx * hw * s, 0.17 + 0.3 * face ** 4, k, k * 0.93, k * 0.8, 1); }
        else if (face < -0.05) { const k = ((lights > 0 ? 0.35 : 0) * dark + brake * (0.25 + 0.9 * night)) * -face; if (k > 0.02) spot(x - hx * (front - 0.08) - hz * rw * s, y + ry - sp * front, z - hz * (front - 0.08) + hx * rw * s, 0.2, k, k * 0.07, k * 0.04, 0.8); }
      }
      if (lights > 0 && night > 0.05 && d > 58 && pool.n < pool.max) { const q = pool.n++ * 4, a = pool.a.array, b = pool.b.array, k = night * lights * 0.16; a[q] = x + hx * front; a[q + 1] = y; a[q + 2] = z + hz * front; a[q + 3] = Math.atan2(hx, -hz); b[q] = k; b[q + 1] = k * 0.92; b[q + 2] = k * 0.78; b[q + 3] = Math.tan(pitch); }
    },
    cast() { shade = far.n; },
    end() {
      shade = Math.min(shade, far.n);
      for (const b of [near, far]) { b.mesh.count = b.n; b.mesh.visible = b.n > 0; for (const a of [b.mesh.instanceMatrix, b.car, b.lit, b.paint]) flush(a as THREE.InstancedBufferAttribute, b.n); }
      for (const q of [glow, pool, under]) { q.g.instanceCount = q.n; q.mesh.visible = q.n > 0; flush(q.a, q.n); flush(q.b, q.n); }
      drawn.near = near.n; drawn.far = far.n;
    },
    dispose() { near.dispose(); far.dispose(); skin.dispose(); plate.dispose(); for (const q of [glow, pool, under]) { q.g.dispose(); q.m.dispose(); } group.removeFromParent(); },
  };
}

/** paints seen in a Montréal street, commonest first: white, black, greys, blues, a few reds, a rare colour */
const PAINTS: Array<[hex: number, weight: number]> = [[0xc3c5c4, 23], [0x101214, 19], [0x4b5056, 15], [0x9b9fa3, 12], [0x2a2e33, 7], [0x1c2f4f, 6], [0x34567c, 4], [0x7c1518, 6], [0x3a2226, 2], [0x2c3b31, 2], [0x8d7f6a, 2], [0xb4551a, 1], [0x5f7f8c, 1], [0xc7b03a, 0.6]];
const SUM = PAINTS.reduce((s, p) => s + p[1], 0), COLORS = PAINTS.map((p) => new THREE.Color(p[0]));
const FIXED = new Map<number, THREE.Color[]>([[KIND.bus, [new THREE.Color(0xc8cbcc)]], [KIND.school, [new THREE.Color(0xe79a0b)]], [KIND.garbage, [new THREE.Color(0xc6c7c3)]], [KIND.plow, [new THREE.Color(0xc6c7c3), new THREE.Color(0xd8640f)]], [KIND.boxTruck, [new THREE.Color(0xe4e5e2), new THREE.Color(0x23415f), new THREE.Color(0xb8bbbd)]], [KIND.scooter, [new THREE.Color(0x8c1a1c), new THREE.Color(0x17191c), new THREE.Color(0x7fa9a5), new THREE.Color(0xc3c5c4)]], [KIND.police, [new THREE.Color(0xc8cacc)]], [KIND.van, [new THREE.Color(0xc3c5c4), new THREE.Color(0xc3c5c4), new THREE.Color(0x9b9fa3), new THREE.Color(0x23282d)]], [KIND.taxi, [new THREE.Color(0xc3c5c4), new THREE.Color(0x101214), new THREE.Color(0x4b5056), new THREE.Color(0x9b9fa3)]]]);
export function paintOf(kind: number, u: number): THREE.Color {
  const f = FIXED.get(kind);
  if (f) return f[Math.floor(u * f.length) % f.length];
  let r = u * SUM;
  for (let i = 0; i < PAINTS.length; i++) if ((r -= PAINTS[i][1]) < 0) return COLORS[i];
  return COLORS[0];
}
