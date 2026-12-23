/**
 * GLSL every lit material gets through light.setup(): sun with cascaded shadows, sky light, street
 * lamps, the bike's beam, snow and air. Injected into three's own chunks, so instancing, skinning,
 * alpha tests and other people's onBeforeCompile keep working.
 */
import { ShaderChunk } from "three";

/** worldNormal in, xyz of the ground plane as metres; see light.ts for what the uniforms hold */
export const PARS = /* glsl */ `
#define RIDE_LIT
varying highp vec3 vRideW;
uniform vec3 rideSH[9];
uniform vec3 rideSunDir;
uniform vec4 rideNight; // x night 0…1, y lamps on 0…1, z snow 0…1, w time
uniform vec3 rideFogSun, rideFogSide, rideFogAnti;
uniform vec4 rideFogB; // rgb extinction per metre at the ground, w 1 / scale height
uniform highp vec4 rideFieldNear, rideFieldFar; // centre x, z, 1 / size, on
uniform sampler2D rideLampA, rideLampB, rideNoise;
uniform highp vec4 rideBeamP, rideBeamD; // position and range; direction and strength
uniform highp vec2 rideDith; // moves the dither patterns from frame to frame, so that they average out over time
uniform float rideMip; // pictures are read as finely as the finished image can show, not as coarsely as the scene is drawn
uniform float rideLow; // 1 on the lowest setting: fewer lookups
uniform vec4 rideShadowTexel; // world size of a texel per cascade

vec3 rideAmbient(vec3 n) {
  return max(vec3(0.0), rideSH[0] + rideSH[1] * n.y + rideSH[2] * n.z + rideSH[3] * n.x + rideSH[4] * (n.x * n.y) + rideSH[5] * (n.y * n.z)
    + rideSH[6] * (3.0 * n.z * n.z - 1.0) + rideSH[7] * (n.x * n.z) + rideSH[8] * (n.x * n.x - n.y * n.y));
}
/** light added and lost between the camera and a point */
vec3 rideAir(vec3 col, highp vec3 w) {
  highp vec3 v = w - cameraPosition;
  float d = length(v), k = v.y * rideFogB.w;
  float a = exp(-max(cameraPosition.y - 20.0, -50.0) * rideFogB.w) * (abs(k) > 0.001 ? (1.0 - exp(-k)) / k : 1.0);
  vec3 t = exp(-rideFogB.rgb * min(d * a, 60000.0));
  float c = d > 0.0 ? dot(v.xz, normalize(rideSunDir.xz + vec2(1e-5, 0.0))) / d : 0.0;
  vec3 s = c > 0.0 ? mix(rideFogSide, rideFogSun, c * c * c) : mix(rideFogSide, rideFogAnti, -c);
  return col * t + s * (1.0 - t);
}
/** street lamps and moving lights: colour (irradiance facing the lamp) and direction, from the field painted by light.ts */
void rideLamps(highp vec3 w, out vec3 col, out vec3 dir, out vec3 soft) {
  highp vec2 q = (w.xz - rideFieldNear.xy) * rideFieldNear.z;
  vec2 a = abs(q);
  vec2 uv;
  float edge = 1.0;
  if (max(a.x, a.y) < 0.48) uv = vec2(q.x * 0.5 + 0.25, q.y + 0.5);
  else {
    q = (w.xz - rideFieldFar.xy) * rideFieldFar.z; a = abs(q);
    edge = 1.0 - smoothstep(0.42, 0.49, max(a.x, a.y));
    q = clamp(q, -0.498, 0.498);
    uv = vec2(q.x * 0.5 + 0.75, q.y + 0.5);
  }
  vec4 A = textureLod(rideLampA, uv, 0.0), B = textureLod(rideLampB, uv, 0.0);
  float k = 1.0 / max(A.a, 1e-4);
  vec2 o = B.xy * k;
  float h = B.z * k - w.y, g = B.w * k, o2 = dot(o, o);
  float r = min((o2 + g + 1.0) / (o2 + h * h + 1.0), 7.0);
  dir = normalize(vec3(o.x, h, o.y) + vec3(0.0, 1e-3, 0.0));
  // a street lamp shines down; low sources (headlights) shine all round
  float down = mix(1.0, smoothstep(-0.12, 0.35, dir.y), smoothstep(4.0, 14.0, g));
  edge *= rideNight.y;
  col = A.rgb * (edge * r * down);
  soft = A.rgb * (edge * 0.1);
}
float rideHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

#ifdef USE_SHADOWMAP
#if NUM_DIR_LIGHT_SHADOWS > 0
uniform highp mat4 directionalShadowMatrix[NUM_DIR_LIGHT_SHADOWS];
#endif
#endif
`;

/** after three's shadow declarations: one lookup that walks the cascades */
const SHADOW = /* glsl */ `
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
// 5 × 5 tent from 9 bilinear comparisons (Castaño); fixed pattern, so nothing crawls
float ridePcf5(highp sampler2DShadow m, vec2 size, highp vec3 c) {
  highp vec2 uv = c.xy * size, b = floor(uv + 0.5);
  vec2 st = uv + 0.5 - b; vec2 ts = 1.0 / size; b = (b - 0.5) * ts;
  vec3 uw = vec3(4.0 - 3.0 * st.x, 7.0, 1.0 + 3.0 * st.x), vw = vec3(4.0 - 3.0 * st.y, 7.0, 1.0 + 3.0 * st.y);
  vec3 u = vec3((3.0 - 2.0 * st.x) / uw.x - 2.0, (3.0 + st.x) / uw.y, st.x / uw.z + 2.0) * ts.x;
  vec3 v = vec3((3.0 - 2.0 * st.y) / vw.x - 2.0, (3.0 + st.y) / vw.y, st.y / vw.z + 2.0) * ts.y;
  float s = uw.x * vw.x * texture(m, vec3(b + vec2(u.x, v.x), c.z)) + uw.y * vw.x * texture(m, vec3(b + vec2(u.y, v.x), c.z)) + uw.z * vw.x * texture(m, vec3(b + vec2(u.z, v.x), c.z));
  s += uw.x * vw.y * texture(m, vec3(b + vec2(u.x, v.y), c.z)) + uw.y * vw.y * texture(m, vec3(b + vec2(u.y, v.y), c.z)) + uw.z * vw.y * texture(m, vec3(b + vec2(u.z, v.y), c.z));
  s += uw.x * vw.z * texture(m, vec3(b + vec2(u.x, v.z), c.z)) + uw.y * vw.z * texture(m, vec3(b + vec2(u.y, v.z), c.z)) + uw.z * vw.z * texture(m, vec3(b + vec2(u.z, v.z), c.z));
  return s / 144.0;
}
float ridePcf3(highp sampler2DShadow m, vec2 size, highp vec3 c) {
  vec2 h = 0.5 / size;
  return 0.25 * (texture(m, vec3(c.xy + vec2(-h.x, -h.y), c.z)) + texture(m, vec3(c.xy + vec2(h.x, -h.y), c.z)) + texture(m, vec3(c.xy + vec2(-h.x, h.y), c.z)) + texture(m, vec3(c.xy + h, c.z)));
}
#ifdef USE_REVERSED_DEPTH_BUFFER
#define RIDE_IN_DEPTH(z) ((z) > 0.0)
#else
#define RIDE_IN_DEPTH(z) ((z) < 1.0)
#endif
float rideIn(highp vec3 c, float m) { vec2 a = abs(c.xy - 0.5); return max(a.x, a.y) < m && RIDE_IN_DEPTH(c.z) ? 1.0 : 0.0; }
float rideSunShadow(highp vec3 w, vec3 n) {
  if (!receiveShadow) return 1.0;
  // push the point off its own surface: more at grazing light
  vec3 off = n * (0.7 + 1.9 * (1.0 - clamp(dot(n, rideSunDir), 0.0, 1.0)));
  // cascades hand over in a dithered band
  float m = 0.485 - 0.035 * fract(52.9829189 * fract(dot(gl_FragCoord.xy + rideDith, vec2(0.06711056, 0.00583715))));
  highp vec3 c = (directionalShadowMatrix[0] * vec4(w + off * rideShadowTexel.x, 1.0)).xyz;
  if (rideIn(c, m) > 0.5) return rideLow > 0.5 ? ridePcf3(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, c) : ridePcf5(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, c);
#if NUM_DIR_LIGHT_SHADOWS > 1
  c = (directionalShadowMatrix[1] * vec4(w + off * rideShadowTexel.y, 1.0)).xyz;
#if NUM_DIR_LIGHT_SHADOWS > 2
  if (rideIn(c, m) > 0.5) return rideLow > 0.5 ? ridePcf3(directionalShadowMap[1], directionalLightShadows[1].shadowMapSize, c) : ridePcf5(directionalShadowMap[1], directionalLightShadows[1].shadowMapSize, c);
  c = (directionalShadowMatrix[2] * vec4(w + off * rideShadowTexel.z, 1.0)).xyz;
#if NUM_DIR_LIGHT_SHADOWS > 3
  if (rideIn(c, m) > 0.5) return ridePcf3(directionalShadowMap[2], directionalLightShadows[2].shadowMapSize, c);
  c = (directionalShadowMatrix[3] * vec4(w + off * rideShadowTexel.w, 1.0)).xyz;
#endif
#endif
#endif
  // the last map holds buildings far away
  vec2 a = abs(c.xy - 0.5);
  float f = smoothstep(0.42, 0.49, max(a.x, a.y));
  if (f >= 1.0 || !RIDE_IN_DEPTH(c.z)) return 1.0;
  return mix(ridePcf3(directionalShadowMap[NUM_DIR_LIGHT_SHADOWS - 1], directionalLightShadows[NUM_DIR_LIGHT_SHADOWS - 1].shadowMapSize, c), 1.0, f);
}
#else
float rideSunShadow(highp vec3 w, vec3 n) { return 1.0; }
#endif
/** 1 in the sun, 0 in shadow: set while lighting, free to use after it */
float rideShade = 1.0;
/** scales ambient light and sky reflections; materials with baked occlusion set it before lighting */
float rideAO = 1.0;
/** how readily snow lies on this material; lower it before lighting */
float rideSnowK = 1.0;
`;

const has = (s: string, part: string) => { if (!s.includes(part)) throw new Error(`three.js shader changed: ${part.slice(0, 60)}`); return s; };
const between = (s: string, a: string, b: string) => { const i = s.indexOf(a), j = s.indexOf(b, i); if (i < 0 || j < 0) throw new Error(`three.js shader changed: ${a.slice(0, 60)}`); return [i, j] as const; };

const shadowPars = has(ShaderChunk.shadowmap_pars_fragment, "varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];").replace("varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];", "");

/** three's light loop with the directional part replaced: one sun, lamps and the beam as directional lights */
const lightsBegin = (() => {
  const s = ShaderChunk.lights_fragment_begin, [i, j] = between(s, "#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )", "#if ( NUM_RECT_AREA_LIGHTS > 0 )");
  return s.slice(0, i) + /* glsl */ `
#ifdef RE_Direct
  vec3 rideN = transformNormalByInverseViewMatrix(geometryNormal, viewMatrix);
  #define RIDE_LIGHT RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight)
  #if NUM_DIR_LIGHTS > 0
  directLight.color = directionalLights[0].color;
  directLight.direction = directionalLights[0].direction;
  directLight.visible = true;
  float rideNL = dot(rideN, rideSunDir);
  #ifdef RIDE_LEAF
    rideShade = rideSunShadow(vRideW, rideNL < 0.0 ? -rideN : rideN);
    // sun through a leaf: strongest when you look towards it
    reflectedLight.directDiffuse += directLight.color * rideShade * float(RIDE_LEAF) * (max(-rideNL, 0.0) * 0.75 + 0.35 * pow(saturate(dot(geometryViewDir, -directLight.direction)), 4.0)) * RECIPROCAL_PI * diffuseColor.rgb * mix(vec3(1.0), diffuseColor.rgb * 3.0, 0.5);
  #else
    if (rideNL > 0.0) rideShade = rideSunShadow(vRideW, transformNormalByInverseViewMatrix(nonPerturbedNormal, viewMatrix));
  #endif
  directLight.color *= rideShade;
  if (rideNL > 0.0) RIDE_LIGHT;
  #endif
  vec3 rideSoft = vec3(0.0);
  #ifndef RIDE_NO_LAMPS
  if (rideFieldFar.w > 0.0) {
    vec3 ld;
    rideLamps(vRideW, directLight.color, ld, rideSoft);
    directLight.direction = (viewMatrix * vec4(ld, 0.0)).xyz;
    RIDE_LIGHT;
    highp vec3 bv = rideBeamP.xyz - vRideW;
    float bd = length(bv);
    if (bd < rideBeamP.w && rideBeamD.w > 0.0) {
      bv /= bd;
      float ca = -dot(bv, rideBeamD.xyz);
      // an oval hot spot with a soft skirt, cut off above the horizon like a real bike lamp
      float cone = smoothstep(0.86, 0.985, ca) + 0.12 * smoothstep(0.62, 0.9, ca);
      directLight.color = vec3(1.0, 0.95, 0.86) * (rideBeamD.w * cone * (1.0 - smoothstep(0.7, 1.0, bd / rideBeamP.w)) / (bd * bd * 0.55 + 1.2));
      directLight.direction = (viewMatrix * vec4(bv, 0.0)).xyz;
      RIDE_LIGHT;
    }
  }
  #endif
#endif
` + has(s.slice(j), "irradiance = getAmbientLightIrradiance( ambientLightColor );").replace("irradiance = getAmbientLightIrradiance( ambientLightColor );", /* glsl */ `irradiance = getAmbientLightIrradiance( ambientLightColor );
  {
    vec3 rideAmb = rideAmbient(transformNormalByInverseViewMatrix(geometryNormal, viewMatrix)) * rideAO + rideSoft * (0.4 + 0.6 * rideAO);
    #ifdef STANDARD
      iblIrradiance += rideAmb;
    #else
      irradiance += rideAmb;
    #endif
  }`);
})();

/** image based light: sharp reflections read the sky map, dull ones reuse the ambient term */
const lightsMaps = (() => {
  let s = has(ShaderChunk.lights_fragment_maps, "iblIrradiance += getIBLIrradiance( geometryNormal );").replace("iblIrradiance += getIBLIrradiance( geometryNormal );", "");
  const call = "vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );";
  s = has(s, call).replace(call, /* glsl */ `vec3 iblRadiance;
    vec3 rideR = reflect(-geometryViewDir, geometryNormal);
    if (material.roughness > 0.55) iblRadiance = rideAmbient(transformNormalByInverseViewMatrix(normalize(mix(rideR, geometryNormal, material.roughness * material.roughness)), viewMatrix)) * RECIPROCAL_PI;
    else iblRadiance = getIBLRadiance(geometryViewDir, geometryNormal, material.roughness);
    iblRadiance *= mix(1.0, rideAO, 0.8);`);
  return s;
})();

/** white ground: before the lighting model reads the surface */
const SNOW = /* glsl */ `
#ifndef RIDE_NO_SNOW
if (rideNight.z > 0.0) {
  vec3 snN = transformNormalByInverseViewMatrix(nonPerturbedNormal, viewMatrix);
  float snF = texture2D(rideNoise, vRideW.xz * 0.09).r + 0.4 * texture2D(rideNoise, vRideW.xz * 0.7).r - 0.7;
  float sn = smoothstep(0.25, 0.75, snN.y + snF * 0.7) * smoothstep(0.08, 0.5, rideNight.z * rideSnowK + snF * 0.55 * step(0.001, rideSnowK));
  sn *= smoothstep(0.0, 0.15, rideSnowK);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.79, 0.83, 0.89), sn);
  #ifdef STANDARD
    roughnessFactor = mix(roughnessFactor, 0.72, sn); metalnessFactor *= 1.0 - sn;
    normal = normalize(mix(normal, nonPerturbedNormal, sn * 0.8));
  #endif
}
#endif
`;

export interface Shader { vertexShader: string; fragmentShader: string; uniforms: Record<string, unknown> }

/** put the light into a built-in material's program; anything without three's chunks is left alone */
export function injectLight(s: Shader) {
  const V = s.vertexShader, F = s.fragmentShader;
  if (!V.includes("#include <project_vertex>") || !F.includes("#include <common>")) return;
  s.vertexShader = V.replace("#include <common>", "#include <common>\nvarying highp vec3 vRideW;")
    .replace("#include <project_vertex>", /* glsl */ `#include <project_vertex>
{
  vec4 rideP = vec4(transformed, 1.0);
  #ifdef USE_BATCHING
    rideP = batchingMatrix * rideP;
  #endif
  #ifdef USE_INSTANCING
    rideP = instanceMatrix * rideP;
  #endif
  vRideW = (modelMatrix * rideP).xyz;
}`)
    // shadow coordinates are worked out per pixel instead of in four varyings
    .replace("#include <shadowmap_pars_vertex>", "").replace("#include <shadowmap_vertex>", "");
  // everybody's own screen noise goes along
  let f = F.replace(/gl_FragCoord\.(xy|yx)/g, "(gl_FragCoord.$1 + rideDith.$1)").replace("#include <common>", `#include <common>\n${PARS}`);
  f = f.replace("#include <shadowmap_pars_fragment>", `${shadowPars}\n${SHADOW}`);
  f = f.replace("#include <lights_fragment_begin>", lightsBegin).replace("#include <lights_fragment_maps>", lightsMaps);
  f = f.replace(/#include <lights_(physical|lambert|phong|toon)_fragment>/, (m) => `${SNOW}\n${m}`);
  f = f.replace("#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.rgb = rideAir(max(gl_FragColor.rgb, vec3(0.0)), vRideW);").replace("#include <fog_fragment>", "");
  s.fragmentShader = f;
}
