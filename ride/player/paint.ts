/**
 * The one material of a bike: paint, roughness, metalness, lamps and wear come from the vertices (kit.ts).
 * With `instanced`, the accent colour is the instance's colour and lamps follow the hour.
 */
import * as THREE from "three";

export interface LampUniforms { uLamp: { value: THREE.Vector2 }; uAccent: { value: THREE.Color } }

export const RED = new THREE.Color("#c8102e"), BLUE = new THREE.Color("#0a5fb4");

/** cranks turn about the bottom bracket (y, z) by `phase`; without the attribute that is 0 */
const TURN = (chunk: string, v: string, bb: string) => `${chunk}
if (abs(pbr.z - 4.0) < 0.5) { float c = cos(phase), s = sin(-phase); vec2 q = ${v}.yz - vec2(${bb}); ${v}.yz = vec2(q.x * c - q.y * s, q.x * s + q.y * c) + vec2(${bb}); }`;

export function bikeMaterial(o: { instanced?: boolean } = {}): THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial {
  const u: LampUniforms = { uLamp: { value: new THREE.Vector2(0, 0) }, uAccent: { value: RED.clone() } };
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  m.userData.uniforms = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>
attribute vec4 pbr; varying vec4 vPbr; varying vec3 vObj; uniform vec3 uAccent;${o.instanced ? "\nattribute float phase;" : ""}`)
      .replace("#include <beginnormal_vertex>", o.instanced ? TURN("#include <beginnormal_vertex>", "objectNormal", "0.0, 0.0") : "#include <beginnormal_vertex>")
      .replace("#include <begin_vertex>", o.instanced ? TURN("#include <begin_vertex>", "transformed", "0.29, 0.1") : "#include <begin_vertex>")
      .replace("#include <color_vertex>", `vPbr = pbr; vObj = position;
vColor.rgb = color.rgb;
if (abs(pbr.z - 1.0) < 0.5) {
#ifdef USE_INSTANCING_COLOR
  vColor.rgb = instanceColor.rgb;
#else
  vColor.rgb = uAccent;
#endif
}`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>
varying vec4 vPbr; varying vec3 vObj; uniform vec2 uLamp;
float bkH(vec3 p) { p = fract(p * 0.3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float bkN(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(bkH(i), bkH(i + vec3(1,0,0)), f.x), mix(bkH(i + vec3(0,1,0)), bkH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(bkH(i + vec3(0,0,1)), bkH(i + vec3(1,0,1)), f.x), mix(bkH(i + vec3(0,1,1)), bkH(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace("#include <roughnessmap_fragment>", `float roughnessFactor = vPbr.x;
float bkFade = 1.0 - smoothstep(1.5, 6.0, length(vViewPosition));
if (vPbr.w > 0.0) {
  float smudge = bkN(vObj * 46.0) * 0.6 + bkN(vObj * 130.0) * 0.4;
  roughnessFactor += (smudge - 0.45) * 0.34 * vPbr.w;
  if (bkFade > 0.0) {
    // scratches: thin stretched noise, a few of them deep enough to show bright metal
    float sc = smoothstep(0.80, 0.86, bkN(vObj * vec3(900.0, 60.0, 120.0) + 7.0)) * smoothstep(0.55, 0.75, bkN(vObj * 38.0 + 3.0));
    sc += smoothstep(0.83, 0.88, bkN(vObj * vec3(90.0, 800.0, 70.0) + 31.0)) * smoothstep(0.58, 0.8, bkN(vObj * 31.0 + 13.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.25 + 0.05, min(1.0, sc) * 0.55 * vPbr.w * bkFade);
    roughnessFactor += sc * 0.12 * bkFade;
  }
  diffuseColor.rgb *= 1.0 - 0.16 * vPbr.w * smoothstep(0.5, 0.9, bkN(vObj * 17.0 + 9.0));
}
roughnessFactor = clamp(roughnessFactor, 0.05, 1.0);`)
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vPbr.y;")
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
if (vPbr.z > 1.5 && vPbr.z < 2.5) totalEmissiveRadiance += vec3(1.0, 0.95, 0.86) * uLamp.x;
else if (vPbr.z > 2.5 && vPbr.z < 3.5) totalEmissiveRadiance += vec3(1.0, 0.05, 0.03) * uLamp.y;`);
  };
  m.customProgramCacheKey = () => `bike${o.instanced ? "-i" : ""}`;
  return m;
}
export const lampsOf = (m: THREE.Material): LampUniforms => m.userData.uniforms as LampUniforms;
