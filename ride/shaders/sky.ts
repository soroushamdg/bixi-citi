/** Sky dome and the tiling noise everything else borrows. */
import { LUT_H, LUT_W } from "./atmosphere";

/** a triangle over the whole screen at the far plane; works for the player's camera and for the cube faces of the reflection map */
export const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vec4 p = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
  vDir = transpose(mat3(viewMatrix)) * (p.xyz / p.w);
  #ifdef USE_REVERSED_DEPTH_BUFFER
  gl_Position = vec4(position.xy, 0.0, 1.0);
  #else
  gl_Position = vec4(position.xy, 1.0, 1.0);
  #endif
}`;

export const SKY_FRAG = /* glsl */ `
varying vec3 vDir;
uniform sampler2D rideSky, rideNoise;
uniform vec3 rideSunDir, uSun, uMoonDir, uSunTrue, uGround, uWall;
uniform vec4 rideNight; // night, lamps, snow, time
uniform float uCloud, uMoon;
vec3 table(vec3 d) {
  float el = asin(clamp(d.y, -1.0, 1.0));
  float c = dot(normalize(d.xz + vec2(1e-5, 0.0)), normalize(uSunTrue.xz + vec2(1e-5, 0.0)));
  vec2 uv = vec2(acos(clamp(c, -0.9999, 0.9999)) / 3.14159265, sqrt(max(0.0, (el + 0.01) / 1.5708)));
  uv = clamp(uv, vec2(0.5 / ${LUT_W}.0, 0.5 / ${LUT_H}.0), vec2(1.0 - 0.5 / ${LUT_W}.0, 1.0 - 0.5 / ${LUT_H}.0));
  float ct = clamp(dot(d, uSunTrue), -1.0, 1.0), g = 0.76;
  float ph = 0.1193662 * (1.0 - g * g) * (1.0 + ct * ct) / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * ct, 1.5));
  return textureLod(rideSky, vec2(uv.x * 0.5, uv.y), 0.0).rgb + textureLod(rideSky, vec2(uv.x * 0.5 + 0.5, uv.y), 0.0).rgb * ph;
}
float dens(vec2 p) {
  float a = textureLod(rideNoise, p, 0.0).r * 0.62 + textureLod(rideNoise, p * 3.1 + 0.3, 0.0).r * 0.26 + textureLod(rideNoise, p * 9.7 + 0.7, 0.0).g * 0.12;
  return a;
}
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec3 d = normalize(vDir);
  vec3 col = table(vec3(d.x, max(d.y, 0.0), d.z));
  float up = max(d.y, 0.0), n = rideNight.x;
  float glow = exp(-asin(up) * 3.2);
  col += n * (vec3(0.0042, 0.0068, 0.0165) + vec3(0.024, 0.0185, 0.0175) * glow);
#ifndef ENV
  // stars, on the cube so that they stay round and still
  if (n > 0.3 && d.y > 0.02) {
    vec3 a = abs(d); float m = max(a.x, max(a.y, a.z));
    vec2 q = (m == a.x ? d.yz : m == a.y ? d.xz : d.xy) / m * 130.0 + (m == a.x ? 200.0 : m == a.y ? 500.0 : 900.0);
    vec2 c = floor(q); float h = h21(c);
    if (h > 0.955) {
      vec2 o = vec2(h21(c + 7.1), h21(c + 3.7)) * 0.7 + 0.15;
      float r = length(q - c - o), w = clamp(max(fwidth(q.x), fwidth(q.y)), 0.02, 0.4) * 0.62;
      float b = pow(h21(c + 1.3), 12.0) * 1.3 + 0.07;
      col += vec3(0.8, 0.9, 1.0) * (smoothstep(0.3, 1.0, n) * b * 0.55 * exp(-r * r / (w * w)) * smoothstep(0.02, 0.35, d.y) * (0.85 + 0.15 * sin(rideNight.w * 3.0 + h * 900.0)));
    }
  }
  float md = dot(d, uMoonDir);
  if (uMoon > 0.0 && md > 0.9995) {
    // a gibbous moon with a few grey seas
    vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), uMoonDir)), u = cross(uMoonDir, r);
    vec2 p = vec2(dot(d, r), dot(d, u)) / 0.0085;
    float rr = dot(p, p);
    if (rr < 1.0) {
      vec3 nn = vec3(p, sqrt(1.0 - rr));
      float l = smoothstep(-0.05, 0.35, dot(nn, normalize(vec3(0.55, 0.25, 0.8))));
      col += uMoon * vec3(1.0, 0.95, 0.86) * (0.75 * l * (0.72 + 0.5 * textureLod(rideNoise, p * 0.09 + 0.2, 0.0).r) * smoothstep(1.0, 0.9, rr));
    }
  }
  if (uMoon > 0.0) col += uMoon * vec3(0.03, 0.035, 0.045) * pow(max(md, 0.0), 220.0);
  float sd = dot(d, uSunTrue);
  // a little glare round the disc: without bloom it would be a bare white dot
  col += uSun * (smoothstep(0.999955, 0.99998, sd) * 28.0 + 0.16 * exp((sd - 1.0) * 1600.0) + 0.035 * exp((sd - 1.0) * 160.0));
#endif
  // one flat layer of fair-weather cloud, lit from the sun's side
  if (d.y > 0.015) {
    vec2 p = d.xz / (d.y + 0.09) * 0.052 + vec2(0.13, 0.41) + rideNight.w * vec2(0.00012, 0.00005);
    float c0 = 1.0 - uCloud * 0.62;
    float a = dens(p), k = smoothstep(c0 - 0.17, c0 + 0.12, a);
    if (k > 0.0) {
      vec2 l = normalize(uSunTrue.xz + vec2(1e-5, 0.0));
      float side = clamp((a - dens(p + l * 0.011)) * 5.5 + 0.55, 0.0, 1.0);
      float fw = pow(max(dot(d, uSunTrue), 0.0), 6.0);
      vec3 amb = table(vec3(0.0, 1.0, 0.0)) * 1.4 + table(normalize(vec3(d.x, 0.12, d.z))) * 0.42;
      vec3 lit = uSun * (0.055 + 0.085 * side + 0.16 * fw * (1.0 - k * 0.8)) + amb + n * vec3(0.026, 0.022, 0.024);
      col = mix(col, lit, k * 0.92 * smoothstep(0.015, 0.16, d.y));
    }
  }
#ifdef ENV
  // the street a window or a car door mirrors: house fronts to about 25°, ground below
  float az = atan(d.x, d.z) * 3.0;
  float top = 0.36 + 0.1 * (h21(vec2(floor(az * 2.0), 1.0)) - 0.5) + 0.04 * step(0.5, fract(az * 2.0));
  float tone = 0.7 + 0.6 * h21(vec2(floor(az * 2.0), 5.0));
  vec3 wall = uWall * tone * 0.62;
  wall *= 1.0 - 0.45 * step(0.35, fract(az * 9.0)) * step(0.4, fract(d.y * 16.0));
  wall += rideNight.y * vec3(1.0, 0.66, 0.34) * (0.012 + 0.06 * step(0.62, h21(floor(vec2(az * 9.0, d.y * 16.0)))) * step(0.35, fract(az * 9.0)) * step(0.4, fract(d.y * 16.0)));
  col = mix(wall, col, smoothstep(top - 0.02, top + 0.02, d.y) );
  // near the horizon the ground is the foot of those fronts, parked cars, shade
  vec3 gr = mix(uWall * 0.4, uGround * 0.6, smoothstep(0.0, -0.5, d.y)) + rideNight.y * vec3(0.03, 0.021, 0.013);
  col = mix(gr, col, smoothstep(-0.03, 0.03, d.y));
#else
  if (d.y < 0.0) col = mix(col, uGround * 0.7 + col * 0.3, smoothstep(0.0, -0.12, d.y));
  // break the bands of a slow gradient
  col *= 1.0 + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) * 0.03;
#endif
  gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
}`;

/**
 * 512² tiling noise, drawn once on the GPU. r: soft clouds of noise, g: billows (blotches, stains),
 * b: distance to a crack network (0 on the crack), a: fine grain.
 */
export const NOISE_FRAG = /* glsl */ `
varying vec2 vUv;
vec2 h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float grad(vec2 p, float per, float seed) {
  vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define G(o) dot(normalize(h2(mod(i + o, per) + seed) * 2.0 - 1.0001), f - o)
  return mix(mix(G(vec2(0, 0)), G(vec2(1, 0)), u.x), mix(G(vec2(0, 1)), G(vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 uv, float per, float seed) { float a = 0.5, s = 0.0; for (int i = 0; i < 6; i++) { s += a * grad(uv * per, per, seed); per *= 2.0; a *= 0.52; seed += 17.0; } return s; }
float cell(vec2 p, float per, float seed) { vec2 i = floor(p), f = fract(p); float m = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y); m = min(m, length(o + h2(mod(i + o, per) + seed) - f)); } return m; }
float crack(vec2 p, float per, float seed) {
  vec2 i = floor(p), f = fract(p), mr = vec2(0), mg = vec2(0); float m = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y), r = o + h2(mod(i + o, per) + seed) - f; float d = dot(r, r); if (d < m) { m = d; mr = r; mg = o; } }
  m = 9.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 o = mg + vec2(x, y), r = o + h2(mod(i + o, per) + seed) - f; if (dot(mr - r, mr - r) > 1e-5) m = min(m, dot(0.5 * (mr + r), normalize(r - mr))); }
  return m;
}
void main() {
  vec2 warp = vec2(fbm(vUv, 16.0, 3.0), fbm(vUv, 16.0, 91.0)) * 0.035;
  float bil = 1.0 - (cell(vUv * 6.0 + warp * 30.0, 6.0, 5.0) * 0.55 + cell(vUv * 14.0 + warp * 40.0, 14.0, 8.0) * 0.3 + cell(vUv * 34.0, 34.0, 11.0) * 0.15);
  gl_FragColor = vec4(clamp(0.5 + fbm(vUv, 4.0, 1.0) * 1.15, 0.0, 1.0), clamp(bil * 1.25 - 0.1, 0.0, 1.0), clamp(crack((vUv + warp * 0.35) * 14.0, 14.0, 23.0) * 3.0, 0.0, 1.0), h2(floor(vUv * 512.0) + 0.5).x);
}`;
