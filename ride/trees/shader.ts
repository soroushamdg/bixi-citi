/** GLSL shared by the trees' colour, shadow and impostor passes. */
import * as THREE from "three";
import { STORE_W } from "./mesh";
import { BARKS } from "./layers";

export interface TreeUniforms {
  uStore: { value: THREE.Texture | null }; uVerts: { value: number };
  uLeaves: { value: THREE.Texture | null }; uBark: { value: THREE.Texture | null };
  uEye: { value: THREE.Vector3 }; uBand: { value: THREE.Vector4 }; uWind: { value: THREE.Vector3 }; uTime: { value: number };
  uSun: { value: THREE.Vector3 }; uSnow: { value: number }; uDay: { value: number };
}

/** screen noise that never lines up with the MSAA grid */
export const NOISE = /* glsl */ `
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

const COMMON = /* glsl */ `
uniform highp usampler2D uStore; uniform int uVerts;
uniform vec3 uEye; uniform vec4 uBand; uniform vec3 uWind; uniform float uTime;
attribute vec4 iPos;  // x, y, z, heading
attribute vec4 iForm; // sideways, upwards, slot, seed
attribute uvec4 iCol; // outer colour + leaves kept, inner colour + evergreen, bark + snow, spare
varying vec3 vUvL; varying vec4 vLook; varying vec3 vColA; varying vec3 vColB; varying vec3 vBarkC; varying vec2 vDith;
vec3 srgb(uint c) { return pow(vec3(c & 255u, (c >> 8) & 255u, (c >> 16) & 255u) / 255.0, vec3(2.2)); }
vec3 tPos, tNor; float tHide;
void treeVertex() {
  int id = gl_VertexID + int(iForm.z + 0.5) * uVerts;
  uvec4 t = texelFetch(uStore, ivec2(id % ${STORE_W}, id / ${STORE_W}), 0);
  vec3 p = vec3(float(t.x >> 16), float(t.x & 0xffffu), float(t.y >> 16)) * 0.001 - 32.768;
  vec2 o = vec2(float((t.y >> 8) & 255u), float(t.y & 255u)) / 127.5 - 1.0;
  vec3 n = vec3(o.x, 1.0 - abs(o.x) - abs(o.y), o.y);
  if (n.y < 0.0) n.xz = (1.0 - abs(n.zx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.z >= 0.0 ? 1.0 : -1.0);
  vec2 uv = vec2(float(t.z >> 16) / 256.0, float(t.z & 0xffffu) / 512.0) - 1.0;
  float layer = float(t.w >> 26), leaf = float((t.w >> 25) & 1u), open = float((t.w >> 19) & 63u) / 63.0;
  float flex = float((t.w >> 13) & 63u) / 63.0, phase = float((t.w >> 7) & 63u) / 63.0, rnd = float(t.w & 127u) / 127.0;
  float kept = float(iCol.x >> 24) / 255.0, ever = float(iCol.y >> 24) / 255.0, seed = iForm.w;
  tHide = t.x == 0u ? 1.0 : 0.0;
  // sprays that have dropped their leaves: some become bare twigs, the rest go
  if (leaf > 0.5 && ever < 0.5 && rnd + 0.004 > kept * 1.02) { if (fract(rnd * 31.0 + seed) < 0.62) { layer = fract(rnd * 57.0) < 0.5 ? 16.0 : 17.0; leaf = 2.0; } else tHide = 1.0; }
  float c = cos(iPos.w), s = sin(iPos.w);
  vec3 q = vec3(p.x * iForm.x, p.y * iForm.y, p.z * iForm.x);
  q = vec3(q.x * c - q.z * s, q.y, q.x * s + q.z * c);
  tNor = normalize(vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c));
  // the whole tree leans, limbs swing, leaves flutter; every tree and limb in its own time
  float w = length(uWind.xz), gust = 0.55 + 0.45 * sin(uTime * 0.37 + dot(iPos.xz, vec2(0.021, 0.017))), f = w * gust / (1.0 + 0.06 * w);
  vec2 wd = uWind.xz / max(w, 1e-3);
  float ph = phase * 6.283 + seed * 40.0;
  q.xz += wd * f * q.y * q.y * 0.00035 * (1.0 + 0.6 * sin(uTime * 0.9 + seed * 6.283));
  q += vec3(wd.x, 0.35, wd.y) * f * flex * 0.075 * sin(uTime * 1.7 + ph);
  if (leaf > 0.5) q += tNor * f * flex * 0.04 * sin(uTime * (5.5 + phase * 3.0) + ph * 3.0 + uv.x * 2.5);
  tPos = iPos.xyz + q;
  float d = distance(iPos.xz, uEye.xz), a = smoothstep(uBand.x, uBand.y, d), b = smoothstep(uBand.z, uBand.w, d);
  float turn = leaf > 0.5 ? rnd * 0.98 : 0.5; // the wood itself in one go
  vDith = TREE_BAND;
  if (vDith.x >= vDith.y || tHide > 0.5) { tPos = iPos.xyz; tHide = 1.0; }
  vUvL = vec3(uv, layer); vLook = vec4(leaf, open, rnd, seed);
  // each card leans a little to its own side of the palette
  vColA = srgb(iCol.x); vColB = srgb(iCol.y); vBarkC = srgb(iCol.z);
}`;

const FRAG = /* glsl */ `
uniform mediump sampler2DArray uLeaves; uniform mediump sampler2DArray uBark; uniform vec3 uSun; uniform float uSnow; uniform float uDay;
varying vec3 vUvL; varying vec4 vLook; varying vec3 vColA; varying vec3 vColB; varying vec3 vBarkC; varying vec2 vDith;
${NOISE}
/**
 * Coverage of a leaf texel. Close up the edge is sharpened to a pixel; further away the mips average whole
 * leaves with the gaps between them, so the value is used as it is: a share of the samples, not a yes or no.
 */
float leafAlpha(float a) {
  vec2 dx = dFdx(vUvL.xy) * 512.0, dy = dFdy(vUvL.xy) * 512.0;
  float l = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)) + 1e-6));
  return clamp((a - 0.42) * mix(1.0 / max(fwidth(a), 0.12), 3.0, smoothstep(2.0, 5.0, l)) + 0.5, 0.0, 1.0);
}
vec3 leafColour(vec3 t, float open, float rnd, float seed) {
  float id = t.g;
  // sunlit outer leaves have turned furthest; every leaf goes its own way a little
  float k = clamp(open * 1.15 - 0.2 + (id - 0.55) * 0.9 + (rnd - 0.5) * 0.55, 0.0, 1.0);
  vec3 c = mix(vColB, vColA, k);
  c *= mix(vec3(0.82, 0.9, 1.0), vec3(1.16, 1.06, 0.85), fract(id * 7.3 + rnd * 3.1));
  return c * min(1.7, t.r / 0.6);
}`;

/** near hands over to mid spray by spray (no pixel pattern right in front of you), mid to far through the noise */
const BANDS = { near: "vec2(0.0, turn < a ? 0.0 : 1.0)", mid: "vec2(0.0, turn < a ? 1.0 - b : 0.0)", all: "vec2(0.0, 1.0)", mini: "vec2(0.0, 1.0 - a)" };
export type Band = keyof typeof BANDS;

const inject = (src: string, at: string, add: string) => src.replace(`#include <${at}>`, `#include <${at}>\n${add}`);

/** Give a lit material the trees' vertices and leaf shading. */
export function treeMaterial(m: THREE.MeshStandardMaterial, u: TreeUniforms, band: Band) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = inject(s.vertexShader, "common", COMMON.replace("TREE_BAND", BANDS[band]))
      .replace("#include <beginnormal_vertex>", "treeVertex();\nvec3 objectNormal = tNor;")
      .replace("#include <begin_vertex>", "vec3 transformed = tPos;");
    s.fragmentShader = inject(s.fragmentShader, "common", FRAG);
    s.fragmentShader = inject(s.fragmentShader, "map_fragment", /* glsl */ `
      { float nz = ign(gl_FragCoord.xy); if (nz < vDith.x || nz >= vDith.y) discard; }
      bool isLeaf = vLook.x > 0.5; float back = 0.0;
      if (isLeaf) {
        vec3 t = texture(uLeaves, vUvL, -1.4).rgb;
        diffuseColor.a = leafAlpha(t.b);
        // a card seen edge on is a smear, not a spray: let it go
        vec3 cn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
        diffuseColor.a *= smoothstep(0.3, 0.64, abs(dot(cn, normalize(vViewPosition))));
        #ifdef ALPHA_TO_COVERAGE
          if (diffuseColor.a < 0.08) discard;
        #else
          if (diffuseColor.a <= ign(gl_FragCoord.yx + 5.7) * 0.8 + 0.1) discard;
          diffuseColor.a = 1.0;
        #endif
        diffuseColor.rgb = t.g < 0.08 ? vBarkC * 0.75 * t.r / 0.6 : leafColour(t, vLook.y, vLook.z, vLook.w);
        // flower heads: ids at the very top of the range
        if (vUvL.z > 21.5 && t.g > 0.96) diffuseColor.rgb = vBarkC * min(1.6, t.r / 0.6) * 1.2;
        diffuseColor.rgb *= 0.55 + 0.45 * vLook.y;
        rideAO = 0.3 + 0.7 * vLook.y;
      } else {
        vec4 bk = texture(uBark, vUvL);
        diffuseColor.rgb = vBarkC * pow(bk.rgb * 2.0, vec3(2.0)) * (0.55 + 0.45 * vLook.y);
      }`);
    s.fragmentShader = inject(s.fragmentShader, "normal_fragment_begin", /* glsl */ `
      if (isLeaf) {
        #ifdef DOUBLE_SIDED
          normal *= faceDirection;
        #endif
        float lh = fract(texture(uLeaves, vUvL).g * 13.7 + vLook.z);
        normal = normalize(normal + (vec3(lh, fract(lh * 7.1), fract(lh * 13.3)) - 0.5) * 0.7);
        // a blade lets the sun through: turn the shading normal towards the light instead of adding a pass
        vec3 L = normalize((viewMatrix * vec4(uSun, 0.0)).xyz), V = normalize(vViewPosition);
        float nl = dot(normal, L), glow = pow(clamp(dot(V, -L), 0.0, 1.0), 3.0);
        back = clamp(0.35 - nl, 0.0, 1.0) * uDay;
        float want = clamp(max(nl * 0.75 + 0.25, 0.32 + 0.55 * glow), 0.0, 1.0);
        vec3 side = normal - L * nl; float sl = length(side);
        side = sl > 1e-3 ? side / sl : normalize(cross(L, vec3(0.3, 0.9, 0.1)));
        normal = mix(normal, normalize(L * want + side * sqrt(max(0.0, 1.0 - want * want))), uDay);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(1.25, 1.12, 0.62), back * (0.45 + 0.55 * glow));
      } else {
        // relief from the scan's height
        float hh = texture(uBark, vUvL).a; vec2 dH = vec2(dFdx(hh), dFdy(hh)) * 0.02;
        vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px);
        float det = dot(px, r1) * (gl_FrontFacing ? 1.0 : -1.0);
        normal = normalize(abs(det) * normal - sign(det) * (dH.x * r1 + dH.y * r2));
      }
      if (uSnow > 0.0) {
        // by the spray, not by the needle: that would be a pattern of black and white dots
        float up = isLeaf ? abs((vec4(nonPerturbedNormal, 0.0) * viewMatrix).y) : (vec4(normal, 0.0) * viewMatrix).y;
        // snow lies along the tops of limbs and on boughs; twigs carry a dusting
        float lie = vLook.x > 1.5 ? 0.22 : isLeaf ? smoothstep(0.25, 0.8, up + (vLook.y - 0.6) * 0.5) * 0.85 : smoothstep(0.35, 0.75, up);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.84, 0.9), lie * uSnow);
      }`);
    // light goes into a leaf more than off it
    s.fragmentShader = inject(s.fragmentShader, "lights_fragment_end", "if (isLeaf) { reflectedLight.directSpecular *= 0.3; reflectedLight.indirectSpecular *= 0.25; }");
  };
  m.customProgramCacheKey = () => `tree-${band}`;
  return m;
}

/** depth only, for shadow maps: the coarse tree, no dither */
export function treeDepth(u: TreeUniforms): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = inject(s.vertexShader, "common", COMMON.replace("TREE_BAND", BANDS.all)).replace("#include <begin_vertex>", "treeVertex();\nvec3 transformed = tPos;");
    s.fragmentShader = inject(s.fragmentShader, "common", `uniform mediump sampler2DArray uLeaves; varying vec3 vUvL; varying vec4 vLook;\n${NOISE}`);
    s.fragmentShader = inject(s.fragmentShader, "map_fragment", "if (vLook.x > 0.5 && texture(uLeaves, vUvL, -1.0).b * 1.4 < 0.15 + 0.6 * ign(gl_FragCoord.xy)) discard;");
  };
  m.customProgramCacheKey = () => "tree-depth";
  return m;
}

/* ---------- impostors ---------- */
/** views per tree: six around at eye level, two from above; 4 × 2 frames */
export const FRAMES = { x: 4, y: 2, side: 6, lowEl: 0.12, highEl: 0.92, spread: 1.28 };

/** draws one tree into a frame: r, g = normal in view, b = leaf (upper half) or bark (lower half) × brightness, a = coverage */
export function bakeMaterial(u: TreeUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...u } as unknown as Record<string, THREE.IUniform>, side: THREE.DoubleSide,
    vertexShader: `${COMMON.replace("TREE_BAND", BANDS.all)}\nvarying vec3 vN;\nvoid main() { treeVertex(); vN = mat3(viewMatrix) * tNor; gl_Position = projectionMatrix * viewMatrix * vec4(tPos, 1.0); if (tHide > 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: /* glsl */ `${FRAG}
      varying vec3 vN;
      void main() {
        vec3 n = normalize(vN); float v;
        if (vLook.x > 0.5) {
          vec3 t = texture(uLeaves, vUvL).rgb;
          if (leafAlpha(t.b) < 0.45) discard;
          bool twig = t.g < 0.08;
          v = twig ? 0.2 : 0.5 + 0.5 * clamp(t.r / 0.6 * (0.45 + 0.55 * vLook.y) * (0.82 + 0.36 * t.g) * 0.72, 0.02, 1.0);
          if (n.z < 0.0) n = -n;
        } else v = 0.5 * clamp(texture(uBark, vUvL).g * (0.6 + 0.4 * vLook.y), 0.0, 0.9);
        gl_FragColor = vec4(n.xy * 0.5 + 0.5, v, 1.0);
      }`,
  });
}

/** `sizes`: per far slot, half extent and centre height of the baked square */
export function farMaterial(m: THREE.MeshStandardMaterial, u: TreeUniforms, atlas: { value: THREE.Texture }, sizes: { value: THREE.Vector2[] }) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, { uAtlas: atlas, uSizes: sizes });
    s.vertexShader = inject(s.vertexShader, "common", /* glsl */ `
      uniform vec3 uEye; uniform vec4 uBand; uniform vec2 uSizes[${sizes.value.length}];
      attribute vec4 iPos; attribute vec4 iForm; attribute uvec4 iCol;
      varying vec4 vFr; varying vec3 vPick; varying vec3 vRight; varying vec3 vUp; varying vec3 vFwd; varying vec3 vColA; varying vec3 vColB; varying vec3 vBarkC; varying vec2 vDith; varying vec2 vQ;
      vec3 srgb(uint c) { return pow(vec3(c & 255u, (c >> 8) & 255u, (c >> 16) & 255u) / 255.0, vec3(2.2)); }
      vec3 fPos;
      vec2 frame(float k) { return vec2(mod(k, 4.0), floor(k / 4.0)); }
      void farVertex() {
        int slot = int(iForm.z + 0.5); vec2 z = uSizes[slot], q = position.xy; vQ = q;
        vec3 c = iPos.xyz + vec3(0.0, z.y * iForm.y, 0.0), v = uEye - c; float flatD = length(v.xz), d = distance(iPos.xz, uEye.xz);
        vec3 f = vec3(v.x, 0.0, v.z) / max(flatD, 1e-3); // towards the eye
        float el = atan(v.y, flatD), high = smoothstep(0.42, 0.62, el) > fract(iForm.w * 91.7) ? 1.0 : 0.0;
        vRight = vec3(f.z, 0.0, -f.x);
        float e = high > 0.5 ? ${FRAMES.highEl} : 0.0;
        vUp = vec3(-f.x * sin(e), cos(e), -f.z * sin(e)); vFwd = cross(vRight, vUp);
        float half_ = z.x * (high > 0.5 ? ${FRAMES.spread} : 1.0);
        fPos = c + vRight * q.x * half_ * iForm.x + vUp * q.y * half_ * iForm.y;
        // which baked views are nearest to this one, seen from the tree's own north
        float az = atan(f.z, f.x) - iPos.w, k = fract(az / 6.2831853) * ${FRAMES.side}.0;
        float k0 = floor(k);
        vec2 a = high > 0.5 ? frame(6.0 + step(0.5, fract(az / 6.2831853))) : frame(k0), b = high > 0.5 ? a : frame(mod(k0 + 1.0, ${FRAMES.side}.0));
        vFr = vec4(a, b); vPick = vec3(k - k0, iForm.z, iForm.w);
        vDith = vec2(1.0 - smoothstep(uBand.z, uBand.w, d), 1.0);
        if (vDith.x >= 1.0) fPos = iPos.xyz;
        vColA = srgb(iCol.x); vColB = srgb(iCol.y); vBarkC = srgb(iCol.z);
      }`)
      .replace("#include <beginnormal_vertex>", "farVertex();\nvec3 objectNormal = vFwd;")
      .replace("#include <begin_vertex>", "vec3 transformed = fPos;");
    s.fragmentShader = inject(s.fragmentShader, "common", /* glsl */ `
      uniform mediump sampler2DArray uAtlas; uniform vec3 uSun; uniform float uSnow; uniform float uDay;
      varying vec4 vFr; varying vec3 vPick; varying vec3 vRight; varying vec3 vUp; varying vec3 vFwd; varying vec3 vColA; varying vec3 vColB; varying vec3 vBarkC; varying vec2 vDith; varying vec2 vQ;
      ${NOISE}
      vec4 far4;`);
    s.fragmentShader = inject(s.fragmentShader, "map_fragment", /* glsl */ `
      { float nz = ign(gl_FragCoord.xy); if (nz < vDith.x || nz >= vDith.y) discard;
        // one of the two nearest views, chosen per pixel, so that turning shows no jump
        vec2 fr = ign(gl_FragCoord.yx + 17.3) < smoothstep(0.2, 0.8, vPick.x) ? vFr.zw : vFr.xy, uv = clamp(vQ * 0.5 + 0.5, 0.012, 0.988);
        // the view jumps between neighbouring pixels, so the mip level has to come from the square itself
        far4 = textureGrad(uAtlas, vec3((fr + uv) / vec2(4.0, 2.0), vPick.y), dFdx(vQ) / vec2(8.0, 4.0), dFdy(vQ) / vec2(8.0, 4.0)); }
      #ifdef ALPHA_TO_COVERAGE
        diffuseColor.a = clamp((far4.a - 0.5) / max(fwidth(far4.a), 0.02) + 0.5, far4.a * 0.8, 1.0);
        if (diffuseColor.a < 0.08) discard;
      #else
        if (far4.a < 0.45) discard;
      #endif
      bool fLeaf = far4.b > 0.5; float back = 0.0;
      if (fLeaf) {
        float v = (far4.b - 0.5) * 2.0 / 0.72;
        diffuseColor.rgb = mix(vColB, vColA, clamp(v * 1.5 - 0.35 + (fract(vPick.z * 17.0) - 0.5) * 0.3, 0.0, 1.0)) * (0.2 + 0.8 * v); // they get no shadows, so a little darker than the near ones
      } else diffuseColor.rgb = vBarkC * (0.25 + 1.6 * far4.b);`);
    s.fragmentShader = inject(s.fragmentShader, "normal_fragment_begin", /* glsl */ `
      { vec2 xy = far4.rg * 2.0 - 1.0; vec3 w = vRight * xy.x + vUp * xy.y + vFwd * sqrt(max(0.02, 1.0 - dot(xy, xy)));
        vec3 wn = normalize(w); float nl = dot(wn, uSun);
        if (fLeaf) {
          vec3 V = normalize(vViewPosition), L = normalize((viewMatrix * vec4(uSun, 0.0)).xyz); float glow = pow(clamp(dot(V, -L), 0.0, 1.0), 3.0);
          float want = clamp(max(nl * 0.75 + 0.25, 0.3 + 0.5 * glow), 0.0, 1.0);
          vec3 side = wn - uSun * nl; side /= max(length(side), 1e-3);
          wn = mix(wn, normalize(uSun * want + side * sqrt(1.0 - want * want)), uDay);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(1.25, 1.12, 0.62), clamp(0.35 - nl, 0.0, 1.0) * uDay * (0.45 + 0.55 * glow));
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.84, 0.9), uSnow * smoothstep(0.2, 0.8, wn.y) * (fLeaf ? 0.7 : 0.45));
        normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz); }`);
    s.fragmentShader = inject(s.fragmentShader, "lights_fragment_end", "reflectedLight.directSpecular *= 0.3; reflectedLight.indirectSpecular *= 0.25;");
  };
  m.customProgramCacheKey = () => `tree-far-${sizes.value.length}`;
  return m;
}
export const BARK_LAYERS = BARKS.length;
