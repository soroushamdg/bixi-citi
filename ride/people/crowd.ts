/**
 * Draws everybody on foot in two calls: detailed bodies nearby, coarse ones farther away, which also throw all the
 * shadows. Clothes are painted by where a point lies on the resting body: hems, sleeves, collars and hairlines are
 * numbers of each person, so no two look alike and nothing needs a texture.
 *
 *   const c = await createCrowd(light);  scene.add(c.group)
 *   each frame: c.begin(), c.add(…) nearest first, c.cast() once shadows no longer matter, c.end()
 */
import * as THREE from "three";
import type { Lighting } from "../core/types";
import { riderFile } from "../models/rider";
import { bake, FRAMES, START, UNSEEN, WEAR, type Clip } from "./body";
import type { Season } from "@/lib/ride/store";

export interface Look {
  height: number; girth: number; woman: number; wear: number;
  top: THREE.Color; legs: THREE.Color; skin: THREE.Color; hair: THREE.Color; extra: THREE.Color;
  /** where the sleeve ends (1 = wrist), where the trousers end (rest height), how thick the coat is */
  sleeve: number; hem: number; thick: number;
}

const SKIN = [0xd9ae92, 0xcc9a79, 0xd3a587, 0xba825e, 0xa76f4b, 0x7c4e34, 0x553525], HAIR = [0x1a1410, 0x2a1c13, 0x3d2817, 0x5a3b20, 0x8a6236, 0xa9834e, 0x8f8b86, 0xc4c0ba, 0x6d2f1b];
const TOPS = { summer: [0xd9d6cd, 0x23262b, 0x7c93a8, 0xb4473a, 0x3f5d4a, 0xd3a53b, 0xc9b8a0, 0x365070, 0x8a5a78, 0xe0a99a], autumn: [0x23262b, 0x3c4a3a, 0x6b4a31, 0x8c8072, 0x27364f, 0x7a2f2a, 0xb08d57, 0x4d5157, 0x5b6b72, 0xa3622c], winter: [0x15181c, 0x1f2a38, 0x3a3f36, 0x5b2226, 0x4a4d52, 0x7d7468, 0x2c4a4a, 0x8f8a80, 0x283a5c] };
const LEGS = [0x26313f, 0x34455c, 0x17191c, 0x4a4b4d, 0x6e604c, 0x5a6d84, 0x2b2b2e, 0x7b7466], EXTRA = [0x9d2b2b, 0x1d2226, 0xb98c3a, 0x2f5a52, 0x6d7f8e, 0xcfc6b4, 0x40315a, 0xc2652e];
const col = (l: number[]) => l.map((h) => new THREE.Color(h)), C = { skin: col(SKIN), hair: col(HAIR), summer: col(TOPS.summer), autumn: col(TOPS.autumn), winter: col(TOPS.winter), legs: col(LEGS), extra: col(EXTRA) };
/** somebody new, dressed for the weather */
export function lookOf(r: () => number, season: Season): Look {
  const pick = <T,>(l: T[]) => l[Math.floor(r() * l.length) % l.length], w = r() < 0.5, on = (b: number, p: number) => (r() < p ? 1 << b : 0), old = r() < 0.16;
  const l: Look = { height: (w ? 0.925 : 1) + (r() + r() - 1) * 0.055, girth: Math.max(0, r() - 0.45) * (old ? 0.09 : 0.065), woman: w ? 0.7 + r() * 0.3 : 0, wear: 0, top: pick(C[season]), legs: pick(C.legs), skin: pick(C.skin), hair: old ? C.hair[6 + Math.floor(r() * 2)] : C.hair[Math.floor(r() * 6 + (r() < 0.06 ? 3 : 0))], extra: pick(C.extra), sleeve: 0.97, hem: 0, thick: 0.006 };
  if (w) l.wear |= r() < 0.55 ? 1 << WEAR.longHair : r() < 0.4 ? 1 << WEAR.bun : 0;
  if (season === "summer") {
    l.sleeve = 0.28 + r() * 0.14; if (r() < 0.45) l.hem = 0.5 + r() * 0.1; l.thick = 0.003;
    if (w && r() < 0.35) { l.wear |= 1 << WEAR.skirt; l.hem = 0.7; if (r() < 0.5) l.legs = l.top; }
    l.wear |= on(WEAR.cap, 0.14);
  } else if (season === "autumn") {
    l.thick = 0.006 + r() * 0.01; if (r() < 0.3) { l.wear |= 1 << WEAR.coat; l.thick = 0.014; } l.wear |= on(WEAR.scarf, 0.28) | on(WEAR.tuque, 0.13) | on(WEAR.cap, 0.06);
  } else { l.thick = 0.022 + r() * 0.014; l.sleeve = 1; l.wear |= on(WEAR.coat, 0.62) | on(WEAR.scarf, 0.5) | on(WEAR.tuque, 0.72); }
  l.wear |= on(WEAR.backpack, 0.24);
  return l;
}

const DECL = /* glsl */ `
uniform highp sampler2D uPoses; attribute float vid; attribute vec2 reg; attribute vec4 iPose; attribute vec4 iTop; attribute vec4 iLegs; attribute vec4 iSkin; attribute vec4 iHair; attribute vec4 iExtra;
vec3 pN; vec3 pP;
float sq(float x) { return x * x; } // pow() of a negative number is undefined, and NaN on Metal
vec3 pOct(float w) { vec2 e = vec2(floor(w / 1024.0), mod(w, 1024.0)) / 1023.0 * 2.0 - 1.0; vec3 v = vec3(e.x, 1.0 - abs(e.x) - abs(e.y), e.y); if (v.y < 0.0) v.xz = (1.0 - abs(v.zx)) * vec2(v.x < 0.0 ? -1.0 : 1.0, v.z < 0.0 ? -1.0 : 1.0); return normalize(v); }
void pFetch() {
  vec4 a = texelFetch(uPoses, ivec2(int(vid + 0.5), int(iPose.x + 0.5)), 0), b = texelFetch(uPoses, ivec2(int(vid + 0.5), int(iPose.y + 0.5)), 0);
  pP = mix(a.xyz, b.xyz, iPose.z); pN = normalize(mix(pOct(a.w), pOct(b.w), iPose.z));
  int code = int(reg.x + 0.5), mask = int(iPose.w + 0.5); float y = position.y, arm = reg.y;
  if (code < 1) {
    float cloth = arm > 0.0 ? 1.0 - smoothstep(iTop.w - 0.03, iTop.w, arm) : y > 1.5 ? 0.0 : smoothstep(iLegs.w - 0.01, iLegs.w + 0.02, y) * mix(0.55, 1.0, smoothstep(0.9, 1.0, y));
    float hair = step(1.6, y) * smoothstep(0.0, 0.03, y - mix(1.705, 1.6, smoothstep(-0.12, 0.02, position.z)));
    float belly = arm > 0.0 ? 0.12 : exp(-sq((y - 1.08) / 0.16)) * (position.z < 0.0 ? 1.4 : 0.6) + 0.4 * smoothstep(0.5, 0.9, y) * step(y, 1.4);
    float bust = arm > 0.0 ? 0.0 : iHair.w * exp(-(sq((abs(position.x) - 0.075) / 0.055) + sq((y - 1.265) / 0.06))) * step(position.z, 0.0) * 0.032, hips = arm > 0.0 ? 0.0 : iHair.w * 0.016 * exp(-sq((y - 0.93) / 0.1)) - iHair.w * 0.014 * exp(-sq((y - 1.12) / 0.09));
    pP += pN * (cloth * iExtra.w * (arm > 0.0 ? 0.6 : 1.0) + 0.004 * cloth + hair * 0.013 + belly * iSkin.w + bust + hips + (y < 0.1 ? 0.007 : 0.0));
  } else if (code >= 10) {
    if ((mask >> (code - 10) & 1) == 0) pP = vec3(0.0, 1.0, 0.0);
    else if (code == 12 || code == 13 || code == 14) pP += pN * (iSkin.w * 0.9 + iExtra.w * (code == 14 ? 1.2 : 0.5));
  }
}`;
const FRAG = /* glsl */ `
varying vec3 vRest; varying vec2 vReg; flat varying vec4 vPose; flat varying vec4 vTop; flat varying vec4 vLegs; flat varying vec4 vSkin; flat varying vec4 vHair; flat varying vec4 vExtra;
float pRough; float pSheen;
float sq(float x) { return x * x; } // pow() of a negative number is undefined, and NaN on Metal
float pH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float pN2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(pH(i), pH(i + vec2(1, 0)), f.x), mix(pH(i + vec2(0, 1)), pH(i + vec2(1, 1)), f.x), f.y); }
vec3 pColor() {
  float code = floor(vReg.x + 0.5), arm = vReg.y; vec3 p = vRest, c; float seed = fract(vTop.r * 37.0 + vLegs.g * 91.0 + vHair.r * 53.0 + vTop.w * 17.0); bool cold = vExtra.w > 0.02; int mask = int(vPose.w + 0.5);
  pRough = 0.92;
  float wr = pN2(vec2(p.y * 26.0 + p.x * 14.0, p.x * 9.0 - p.y * 6.0 + p.z * 11.0 + seed * 40.0)), fold = 0.7 + 0.32 * wr + 0.16 * pN2(vec2(p.y * 60.0 - p.x * 31.0, p.x * 22.0 + p.z * 40.0));
  if (code < 0.5) {
    float line = mix(1.705, 1.6, smoothstep(-0.12, 0.02, p.z)) + 0.0025 * sin(p.x * 110.0) + 0.012 * smoothstep(0.03, 0.06, abs(p.x)) * step(p.z, -0.1);
    bool torso = arm <= 0.001;
    float nk = length(vec2(p.x, p.z + 0.012));
    if (torso && (p.y > 1.535 || (p.y > 1.468 + 0.3 * abs(p.x) && nk < 0.08))) {
      c = vSkin.rgb; pRough = 0.58;
      if (p.y > 1.58 && p.z < -0.08) {
        float ax = abs(p.x);
        // cheeks and lips a little redder, brows, the shade of the sockets and under the chin
        c = mix(c, c * vec3(1.05, 0.72, 0.66), 0.5 * exp(-(sq((ax - 0.042) / 0.02) + sq((p.y - 1.612) / 0.018))));
        c *= 1.0 - 0.3 * exp(-(sq((ax - 0.032) / 0.017) + sq((p.y - 1.652) / 0.009)));
        c = mix(c, vHair.rgb * 0.7, 0.75 * (1.0 - smoothstep(0.003, 0.0055, abs(p.y - 1.671 + (ax - 0.032) * (ax - 0.032) * 6.0))) * step(0.014, ax) * step(ax, 0.052));
      }
      if (p.z < -0.1) c = mix(c, vec3(0.42, 0.14, 0.12) * (0.4 + vSkin.r), 0.55 * exp(-(sq(sq(p.x / 0.019)) + sq((p.y - 1.578) / 0.0065))));
      if (vHair.w < 0.01 && fract(seed * 7.0) < 0.35 && p.z < -0.03) c = mix(c, vHair.rgb, 0.7 * (1.0 - smoothstep(1.585, 1.605, p.y - 0.35 * max(0.0, abs(p.x) - 0.03))) * smoothstep(1.525, 1.54, p.y) * smoothstep(-0.03, -0.06, p.z));
      if (p.y < 1.545) c *= 0.8;
      if (p.y > line && !(vHair.w < 0.01 && fract(seed * 13.0) < 0.1)) { c = vHair.rgb * (0.7 + 0.5 * pN2(vec2(p.x * 260.0, p.z * 40.0 + p.y * 30.0))); pRough = 0.62; }
    } else if (!torso && arm > vTop.w) { bool hand = arm > 0.97; c = cold && hand ? vec3(0.03, 0.028, 0.03) : vSkin.rgb; pRough = cold && hand ? 0.85 : 0.6; }
    else if (!torso || p.y > (cold ? 0.88 : 0.955)) {
      c = vTop.rgb * fold; float kind = fract(seed * 5.0);
      if (cold && kind < 0.55) c *= 0.72 + 0.34 * pow(abs(sin((torso ? p.y * 42.0 : arm * 24.0))), 0.5); // quilting
      else if (kind > 0.86 && torso) c = mix(c, vec3(0.75, 0.73, 0.68), step(0.5, fract(p.y * 17.0)) * 0.85); // stripes
      else if (kind > 0.74) { float g = step(0.6, fract((torso ? p.x : arm * 0.5) * 18.0)) + step(0.6, fract((torso ? p.y : p.z * 2.0) * 18.0)); c *= 1.0 - 0.34 * g; } // checks
      if (torso && p.z < 0.0 && vTop.w > 0.6 && fract(seed * 3.0) < 0.75) {
        // open jacket over a shirt, or a zip
        float open = fract(seed * 11.0) < 0.4 && !cold ? 0.022 + 0.05 * smoothstep(1.15, 1.45, p.y) : 0.0;
        if (abs(p.x) < open) c = mix(vec3(0.62, 0.6, 0.56), vExtra.rgb, step(0.5, fract(seed * 23.0))) * fold; else if (abs(p.x) < open + 0.005) c *= 0.35;
      }
      if (torso && p.y > 1.45 && nk < 0.092) c *= 0.7;
      if (!torso && arm > vTop.w - 0.035) c *= 0.7;
    } else {
      bool shoe = p.y < 0.095, boot = cold && p.y < 0.3;
      if (shoe || boot) { float k = fract(seed * 29.0); c = boot || k < 0.45 ? vec3(0.022, 0.02, 0.019) : k < 0.7 ? vec3(0.62, 0.61, 0.58) : k < 0.85 ? vec3(0.16, 0.085, 0.045) : vExtra.rgb; if (p.y < 0.022 && !boot && k > 0.45) c = vec3(0.66); pRough = 0.6; }
      else if (p.y < vLegs.w) { c = vSkin.rgb; pRough = 0.6; }
      else { c = vLegs.rgb * (0.7 + 0.5 * pN2(vec2(p.x * 30.0, p.y * 15.0))); c *= 1.0 + 0.22 * exp(-sq((p.y - 0.62) / 0.13)) * step(p.z, 0.0); if (abs(p.y - 0.95) < 0.009) c = vec3(0.03, 0.022, 0.017); }
      if (abs(p.x) < 0.03 && p.y > 0.6 && p.y < 0.85) c *= 0.55;
    }
  } else if (code < 1.5) { c = abs(abs(p.x) - 0.0315) < 0.0065 ? vec3(0.03, 0.02, 0.015) : vec3(0.6, 0.58, 0.56); pRough = 0.15; }
  else if (code < 10.5) { c = vHair.rgb * (0.65 + 0.6 * pN2(vec2(atan(p.x, p.z) * 34.0, p.y * 6.0))); pRough = 0.6; }
  else if (code < 11.5) { float rib = 0.75 + 0.35 * abs(sin(atan(p.x, p.z + 0.046) * 22.0)); c = vExtra.rgb * (p.y > 1.8 ? 1.15 : rib) * (p.y < 1.72 && p.y > 1.715 ? 0.6 : 1.0); }
  else if (code < 12.5) { c = vTop.rgb * fold; if (fract(seed * 5.0) < 0.55 && cold) c *= 0.72 + 0.34 * pow(abs(sin(p.y * 42.0)), 0.5); if (abs(p.x) < 0.006 && p.z < 0.0) c *= 0.4; c *= 0.75 + 0.25 * smoothstep(0.52, 0.8, p.y); }
  else if (code < 13.5) c = vLegs.rgb * fold * 1.15 * (0.7 + 0.3 * smoothstep(0.45, 0.75, p.y));
  else if (code < 14.5) { c = mix(vExtra.rgb, vec3(0.03), step(0.5, fract(seed * 41.0))) * (0.8 + 0.3 * pN2(p.xy * 18.0)); if (abs(p.y - 1.2) < 0.004 || (p.z > 0.255 && abs(abs(p.x) - 0.1) < 0.004)) c *= 0.4; }
  else if (code < 15.5) { float k = fract(seed * 19.0); c = k < 0.4 ? vec3(0.36, 0.24, 0.14) : k < 0.75 ? vec3(0.62, 0.6, 0.54) : vExtra.rgb; pRough = 0.8; }
  else if (code < 16.5) { c = vec3(0.015); pRough = 0.2; }
  else if (code < 17.5) { c = fract(p.y * 13.0) > 0.4 ? vec3(0.72, 0.7, 0.66) : vec3(0.35, 0.2, 0.11); pRough = 0.7; }
  else if (code < 18.5) c = vExtra.rgb.gbr * 0.8 * (0.7 + 0.4 * abs(sin(atan(p.x, p.z) * 30.0 + p.y * 200.0)));
  else if (code < 19.5) { c = vHair.rgb * 0.95; pRough = 0.6; }
  else { c = vExtra.rgb * 0.8; }
  // the ground and the body itself keep light away
  rideAO = mix(0.55, 1.0, smoothstep(0.0, 0.5, p.y)) * (code > 0.5 && code < 1.5 ? 0.7 : 1.0);
  return c;
}`;

export interface Crowd {
  group: THREE.Group;
  begin(): void;
  /** `phase` in loops of the clip, whole numbers count; `d` metres from the eye */
  add(l: Look, clip: Clip, phase: number, x: number, y: number, z: number, heading: number, wear: number, d: number): void;
  cast(): void;
  end(): void;
  /** closer than this somebody gets the detailed body */
  near: number;
  readonly drawn: { near: number; far: number }; readonly tris: { near: number; far: number };
  dispose(): void;
}

export async function createCrowd(light: Pick<Lighting, "setup">, o: { near?: number; far?: number } = {}): Promise<Crowd> {
  const file = await riderFile(), group = new THREE.Group(), drawn = { near: 0, far: 0 }; group.name = "people"; group.matrixAutoUpdate = false;
  const batch = (near: boolean, max: number) => {
    const b = bake(file, near), g = b.geometry, m = new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide }), uPoses = { value: b.tex };
    const at = ["iPose", "iTop", "iLegs", "iSkin", "iHair", "iExtra"].map((n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; });
    m.name = near ? "people" : "people far";
    m.onBeforeCompile = (s) => {
      s.uniforms.uPoses = uPoses;
      s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${DECL}\nvarying vec3 vRest; varying vec2 vReg; flat varying vec4 vPose; flat varying vec4 vTop; flat varying vec4 vLegs; flat varying vec4 vSkin; flat varying vec4 vHair; flat varying vec4 vExtra;`)
        .replace("#include <beginnormal_vertex>", `pFetch(); vRest = position; vReg = reg; vPose = iPose; vTop = iTop; vLegs = iLegs; vSkin = iSkin; vHair = iHair; vExtra = iExtra;\nif (iPose.w > ${UNSEEN}.0 - 0.5) pP = vec3(0.0, -60.0, 0.0);\nvec3 objectNormal = pN;`)
        .replace("#include <begin_vertex>", "vec3 transformed = pP;");
      s.fragmentShader = s.fragmentShader.replace("#include <shadowmap_pars_fragment>", `#include <shadowmap_pars_fragment>\n${FRAG}`).replace("#include <color_fragment>", "diffuseColor.rgb = pColor();").replace("#include <roughnessmap_fragment>", "float roughnessFactor = pRough;");
    };
    m.customProgramCacheKey = () => "people";
    light.setup(m, { snow: false });
    const mesh = new THREE.InstancedMesh(g, m, max); mesh.name = m.name; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = !near; mesh.matrixAutoUpdate = false; mesh.count = 0; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (!near) {
      const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      d.onBeforeCompile = (s) => { s.uniforms.uPoses = uPoses; s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${DECL}`).replace("#include <begin_vertex>", "pFetch(); vec3 transformed = pP - pN * 0.012;"); };
      d.customProgramCacheKey = () => "people-depth"; mesh.customDepthMaterial = d;
    }
    group.add(mesh);
    return { mesh, at, max, n: 0, tris: b.tris, dispose() { b.tex.dispose(); g.dispose(); m.dispose(); mesh.customDepthMaterial?.dispose(); mesh.dispose(); } };
  };
  const near = batch(true, o.near ?? 40), far = batch(false, o.far ?? 160);
  let shade = 0;
  far.mesh.onBeforeShadow = () => { far.mesh.count = shade; }; far.mesh.onAfterShadow = () => { far.mesh.count = far.n; };
  const E = new Float32Array(16); E[15] = 1;
  const four = (a: THREE.InstancedBufferAttribute, i: number, c: THREE.Color, w: number) => { const q = i * 4, r = a.array; r[q] = c.r; r[q + 1] = c.g; r[q + 2] = c.b; r[q + 3] = w; };
  const put = (b: typeof near, l: Look, clip: Clip, phase: number, mask: number) => {
    if (b.n >= b.max) return;
    const i = b.n++, n = FRAMES[clip], f = (phase - Math.floor(phase)) * n, k = Math.floor(f) % n, p = b.at[0].array, q = i * 4;
    (b.mesh.instanceMatrix.array as Float32Array).set(E, i * 16);
    p[q] = START[clip] + k; p[q + 1] = START[clip] + ((k + 1) % n); p[q + 2] = f - Math.floor(f); p[q + 3] = mask;
    four(b.at[1], i, l.top, l.sleeve); four(b.at[2], i, l.legs, l.hem); four(b.at[3], i, l.skin, l.girth); four(b.at[4], i, l.hair, l.woman); four(b.at[5], i, l.extra, l.thick);
  };
  const flush = (a: THREE.InstancedBufferAttribute, n: number) => { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = n > 0; };
  const api: Crowd = {
    group, drawn, near: 13, tris: { near: near.tris, far: far.tris },
    begin() { near.n = far.n = 0; shade = far.max; },
    add(l, clip, phase, x, y, z, heading, wear, d) {
      const s = l.height, c = Math.cos(heading) * s, n = Math.sin(heading) * s;
      E[0] = c; E[2] = n; E[5] = s; E[8] = -n; E[10] = c; E[12] = x; E[13] = y; E[14] = z;
      if (d < api.near && near.n < near.max) { put(near, l, clip, phase, wear); put(far, l, clip, phase, wear | UNSEEN); } else put(far, l, clip, phase, wear);
    },
    cast() { shade = far.n; },
    end() { shade = Math.min(shade, far.n); for (const b of [near, far]) { b.mesh.count = b.n; b.mesh.visible = b.n > 0; flush(b.mesh.instanceMatrix as THREE.InstancedBufferAttribute, b.n); for (const a of b.at) flush(a, b.n); } drawn.near = near.n; drawn.far = far.n; },
    dispose() { near.dispose(); far.dispose(); group.removeFromParent(); },
  };
  return api;
}
