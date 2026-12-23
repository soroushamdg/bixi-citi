/** Cloth without textures: weave, creases, quilting and knit are carved into the normals from the rest pose. */
import * as THREE from "three";

export type Cloth = "shell" | "quilt" | "jersey" | "leather" | "wool";
/** height in metres over the skin at rest position p; l = metres along the limb (attribute `limb`) */
const HEIGHT: Record<Cloth, string> = {
  shell: `float h = fold(p, l) * 0.0050 + (cN(p * 420.0) - .5) * 0.00018 * near;`,
  quilt: `float q = abs(sin(l * 3.14159 / 0.062 + (cN(p * 9.0) - .5) * .5)); q = q * (2.0 - q) * smoothstep(0.0, 0.22, q); float h = q * 0.0095 + (cN(p * vec3(34.0, 90.0, 34.0)) - .5) * 0.0045 * (1.0 - q * .55) + (cN(p * 380.0) - .5) * 0.0001 * near;`,
  jersey: `float h = fold(p, l) * 0.0052 + (cN(p * 700.0) - .5) * 0.00012 * near;`,
  leather: `float h = (cN(p * 260.0) - .5) * 0.0005 * near + (cN(p * 900.0) - .5) * 0.00018 * near + cN(p * 60.0) * 0.0012;`,
  wool: `float h = (sin(l * 1250.0) * sin((p.x + p.z) * 900.0) * 0.00045 + (cN(p * 800.0) - .5) * 0.0006) * near + cN(p * 40.0) * 0.0016;`,
};
const ROUGH: Record<Cloth, number> = { shell: 0.78, quilt: 0.5, jersey: 0.95, leather: 0.62, wool: 1 };

export function fabric(kind: Cloth, color: THREE.ColorRepresentation): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness: ROUGH[kind], metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float limb; varying vec3 vRest; varying float vLimb;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest = position; vLimb = limb;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
varying vec3 vRest; varying float vLimb;
float cH(vec3 p) { p = fract(p * 0.3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float cN(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(cH(i), cH(i + vec3(1,0,0)), f.x), mix(cH(i + vec3(0,1,0)), cH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(cH(i + vec3(0,0,1)), cH(i + vec3(1,0,1)), f.x), mix(cH(i + vec3(0,1,1)), cH(i + vec3(1,1,1)), f.x), f.y), f.z); }
float sq(float x) { return x * x; } // pow() of a negative number is undefined, and NaN on Metal
/* creases run round the limb and gather where it bends: elbow near .6, waist near .74 */
float fold(vec3 p, float l) {
  float w = cN(p * 13.0) * 3.2 + cN(p * 31.0) * 1.1;
  float a = pow(abs(sin(l * 34.0 + w)), 1.6), b = pow(abs(sin(l * 71.0 + w * 1.9 + 2.0)), 2.0);
  float k = 0.35 + 0.9 * exp(-sq((l - 0.60) / 0.08)) + 0.5 * exp(-sq((l - 0.74) / 0.08));
  return (a * 0.7 + b * 0.35) * k * (0.45 + cN(p * 7.0 + 5.0));
}
float clothH(vec3 p, float l, float near) { ${HEIGHT[kind]} return h; }`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
{
  float near = 1.0 - smoothstep(1.2, 4.0, length(vViewPosition));
  float hh = clothH(vRest, vLimb, near);
  vec3 sx = dFdx(vViewPosition), sy = dFdy(vViewPosition), nn = normal;
  vec3 r1 = cross(sy, nn), r2 = cross(nn, sx);
  float det = dot(sx, r1);
  vec3 grad = sign(det) * (dFdx(hh) * r1 + dFdy(hh) * r2);
  normal = normalize(abs(det) * nn + grad);
}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
diffuseColor.rgb *= 0.86 + 0.26 * cN(vRest * 24.0) ;
${kind === "quilt" ? "diffuseColor.rgb *= 0.55 + 0.45 * smoothstep(0.0, 0.3, abs(sin(vLimb * 3.14159 / 0.062 + (cN(vRest * 9.0) - .5) * .5)));" : ""}`);
  };
  m.customProgramCacheKey = () => `cloth-${kind}`;
  return m;
}
