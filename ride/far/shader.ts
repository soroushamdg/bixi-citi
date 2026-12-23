/** GLSL of the distance: who is hidden by a streamed tile, shadows from the height picture, land from the map pictures, water. */
import { NEAR, HIGH, NU, NW, WIDE } from "./format";
import { RIDE_TILES } from "@/lib/ride/geo";

const f = (n: number) => (Number.isInteger(n) ? `${n}.0` : String(n));

/** pull everything past 10 km in front of the far plane, keeping its order */
export const SQUEEZE = /* glsl */ `
{
  float fw = gl_Position.w;
  if (fw > 10000.0) { float e = 10000.0 + (fw - 10000.0) / (1.0 + (fw - 10000.0) / 3400.0); gl_Position.z = (projectionMatrix[2][2] * -e + projectionMatrix[3][2]) * fw / e; }
}`;
/** goes after the light's PARS */
export const DITHER = /* glsl */ `
float farDither() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy + rideDith, vec2(0.06711056, 0.00583715)))); }`;

/** heights of buildings: 1 in the sun, and how open the sky is */
export const HIGH_PARS = /* glsl */ `
uniform sampler2D farHigh;
uniform float farSteps;
float farTop(highp vec2 p, float lod) { highp vec2 q = (p - vec2(${f(HIGH.x0)}, ${f(HIGH.y0)})) * ${f(1 / HIGH.w)}; return q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0 ? 0.0 : textureLod(farHigh, q, lod).r * ${f(HIGH.k * 255)}; }
/** w world, h height over the ground there */
float farSun(highp vec3 w, float h) {
  if (farSteps < 1.0) return 1.0;
  vec2 d = vec2(rideSunDir.x, -rideSunDir.z); float l = length(d), t = rideSunDir.y / max(l, 1e-3); d /= max(l, 1e-3);
  float s = 1.0, q = 5.5; highp vec2 p = vec2(w.x, -w.z);
  // farther casters are read from softer pictures: the edge widens with distance and no step shows
  for (float i = 0.0; i < farSteps; i++) { s = min(s, 1.0 - clamp((farTop(p + d * q, clamp(log2(q * 0.028), 0.0, 2.2)) - h - q * t - 1.0) * 0.4, 0.0, 1.0)); q *= 1.46; if (h + q * t > 200.0) break; }
  return s;
}
/** how much sky the neighbours leave a point at height h over the ground */
float farSkyOpen(highp vec2 p, float h) {
  float a = farTop(p, 1.6) - h, b = farTop(p, 3.4) - h;
  return 1.0 - 0.38 * clamp(a * 0.09, 0.0, 1.0) - 0.34 * clamp(b * 0.09 + 0.1, 0.0, 1.0);
}`;

/** roofs of the city: every building its own, by what people really lay on flat ones. h: a number of its own, m: metres over the roof, px: metres a pixel */
export const ROOF_PARS = /* glsl */ `
vec3 farRoof(vec3 tex, float h, vec2 m, float px, inout float ro) {
  float l = clamp(dot(tex, vec3(0.33)) / 0.13, 0.55, 1.6), k = h1(h * 3.17 + 0.3), b = h1(h * 5.3 + 1.9);
  // tar and gravel, old and new; grey and white membranes; now and then a red or a green one
  vec3 c = k < 0.3 ? vec3(0.036, 0.036, 0.040) * (0.8 + 0.7 * b) : k < 0.52 ? mix(vec3(0.120, 0.110, 0.096), vec3(0.185, 0.172, 0.150), b) : k < 0.72 ? mix(vec3(0.082, 0.086, 0.094), vec3(0.150, 0.156, 0.166), b)
    : k < 0.86 ? mix(vec3(0.42, 0.42, 0.41), vec3(0.66, 0.66, 0.645), b) : k < 0.965 ? mix(vec3(0.105, 0.058, 0.042), vec3(0.16, 0.10, 0.072), b) : vec3(0.085, 0.135, 0.115);
  float near = clamp(1.6 - px * 1.1, 0.0, 1.0);
  c *= mix(1.0, l, 0.7) * (0.86 + 0.28 * texture2D(rideNoise, m * 0.031 + h).r);
  if (near > 0.0) {
    // hatches, skylights and vents, each with a little shade beside it
    vec2 g = m / vec2(4.6, 5.8), i = floor(g), q = (g - i - 0.5) * vec2(4.6, 5.8) + (vec2(h1(i.x * 3.1 + i.y * 7.7 + h), h1(i.x * 9.2 + i.y * 1.3 + h)) - 0.5) * 2.4;
    float r = h1(i.x * 5.7 + i.y * 13.1 + h * 2.0);
    if (r > 0.62) {
      vec2 s = r > 0.9 ? vec2(0.95, 0.75) : vec2(0.42, 0.42);
      float box = cov(q.x, -s.x, s.x, px) * cov(q.y, -s.y, s.y, px), shade = cov(q.x - 0.5, -s.x, s.x, px) * cov(q.y - 0.5, -s.y, s.y, px);
      c = mix(c * (1.0 - 0.55 * shade * near), r > 0.78 ? vec3(0.42, 0.43, 0.44) : vec3(0.05, 0.055, 0.06), box * near);
    }
  }
  ro = k > 0.72 && k < 0.86 ? 0.7 : 0.92;
  return c;
}`;

/** walls of a merged row: one front after another, each with its own brick */
export const FRONT_PARS = /* glsl */ `
vec3 farFront(vec3 tint, float h) {
  float k = h1(h * 2.71 + 0.7), b = 0.8 + 0.42 * h1(h * 7.9 + 0.2);
  return tint * b * (k < 0.3 ? vec3(1.06, 0.95, 0.88) : k < 0.55 ? vec3(1.32, 0.84, 0.68) : k < 0.78 ? vec3(0.66, 0.6, 0.58) : k < 0.91 ? vec3(1.42, 1.32, 1.14) : vec3(1.7, 1.78, 1.8));
}`;

/** the last kilometres of air: what the distance loses to the sky right behind it, so land and sky meet without a line. Needs SKY_PARS. */
export const HAZE_PARS = /* glsl */ `
vec3 farHaze(vec3 col, highp vec3 w) {
  highp vec3 v = w - cameraPosition; float d = length(v) * (1.0 + 0.35 * rideNight.z);
  if (d < 2500.0) return col;
  vec3 h = farSkyTable(normalize(vec3(v.x, 0.0, v.z))) + rideNight.x * vec3(0.0282, 0.0253, 0.034);
  float k = 1.0 - exp(-pow((d - 2500.0) / 24000.0, 1.7));
  // the first veils are blue, only the last is the colour of the horizon
  return mix(col, h * mix(vec3(0.62, 0.80, 1.06), vec3(1.0), smoothstep(0.25, 0.95, k)), k);
}`;

export const SKY_PARS = /* glsl */ `
uniform sampler2D rideSky;
uniform vec3 uSun, uMoonDir, uSunTrue;
uniform float uCloud, uMoon;
vec3 farSkyTable(vec3 d) {
  float el = asin(clamp(d.y, 0.0, 1.0));
  float c = dot(normalize(d.xz + vec2(1e-5, 0.0)), normalize(uSunTrue.xz + vec2(1e-5, 0.0)));
  vec2 s = vec2(textureSize(rideSky, 0)) * vec2(0.5, 1.0);
  vec2 uv = clamp(vec2(acos(clamp(c, -0.9999, 0.9999)) / 3.14159265, sqrt((el + 0.01) / 1.5708)), 0.5 / s, 1.0 - 0.5 / s);
  float ct = clamp(dot(d, uSunTrue), -1.0, 1.0), g = 0.76;
  float ph = 0.1193662 * (1.0 - g * g) * (1.0 + ct * ct) / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * ct, 1.5));
  return textureLod(rideSky, vec2(uv.x * 0.5, uv.y), 0.0).rgb + textureLod(rideSky, vec2(uv.x * 0.5 + 0.5, uv.y), 0.0).rgb * min(ph, 1.5);
}
/** the sky a rough mirror sees: same colours and the same clouds as overhead, softened */
vec3 farSky(vec3 d) {
  vec3 col = farSkyTable(d);
  col += rideNight.x * (vec3(0.0042, 0.0068, 0.0165) + vec3(0.024, 0.0185, 0.0175) * exp(-asin(clamp(d.y, 0.0, 1.0)) * 3.2));
  vec2 p = d.xz / (d.y + 0.09) * 0.052 + vec2(0.13, 0.41) + rideNight.w * vec2(0.00012, 0.00005);
  float a = textureLod(rideNoise, p, 0.0).r * 0.62 + textureLod(rideNoise, p * 3.1 + 0.3, 0.0).r * 0.26 + 0.055, c0 = 1.0 - uCloud * 0.62;
  float k = smoothstep(c0 - 0.2, c0 + 0.14, a) * smoothstep(0.015, 0.2, d.y);
  return mix(col, uSun * 0.1 + farSkyTable(vec3(0.0, 1.0, 0.0)) * 1.8 + rideNight.x * vec3(0.026, 0.022, 0.024), k * 0.85);
}`;

/** needs HIGH_PARS, SKY_PARS and the light's own GLSL */
export const WATER_PARS = /* glsl */ `
vec2 farRipple(highp vec2 p, float d) {
  float t = rideNight.w;
  vec2 s = (texture2D(rideNoise, p * 0.0121 + t * vec2(0.0031, 0.0017)).rg - 0.5) * 0.10;
  s += (texture2D(rideNoise, p.yx * 0.047 - t * vec2(0.0072, 0.0043)).rg - 0.5) * 0.12;
  if (d < 900.0) s += (texture2D(rideNoise, p * 0.21 + t * vec2(0.021, -0.014)).rg - 0.5) * 0.13 * smoothstep(900.0, 150.0, d);
  if (d < 90.0) s += (texture2D(rideNoise, p.yx * 0.83 - t * vec2(0.055, 0.04)).rg - 0.5) * 0.11 * smoothstep(90.0, 15.0, d);
  return s;
}
/** still = ponds and basins: smaller waves, and ice in winter. open: 1 = nothing between here and the sun */
vec3 farWater(highp vec3 w, float still, float open) {
  highp vec3 v = w - cameraPosition; float d = length(v); v /= d;
  vec2 rp = farRipple(w.xz, d) * mix(1.0, 0.35, still);
  vec3 n = normalize(vec3(rp.x, 1.0, rp.y));
  float up = max(-v.y, 0.0), nv = max(dot(n, -v), 0.02);
  // waves tilt away from a low eye: distant water mirrors less than a flat one, and mirrors higher sky
  float F = 0.02 + 0.98 * pow(1.0 - clamp(nv + 0.07 * (1.0 - still * 0.6), 0.0, 1.0), 5.0);
  vec3 r = reflect(v, n); r.y = abs(r.y) + 0.035 * (1.0 - still * 0.7); r = normalize(r);
  vec3 sky = farSky(r);
  // the far bank stands in the water: a few steps through the height picture
  vec2 h = normalize(r.xz + vec2(1e-5, 0.0)); float t = r.y / max(length(r.xz), 1e-3), bank = 0.0; vec3 glow = vec3(0.0);
  float q = 14.0 + 10.0 * farDither();
  for (int i = 0; i < 9; i++) {
    highp vec2 p = vec2(w.x + h.x * q, -(w.z + h.y * q)); float top = farTop(p, clamp(log2(q * 0.02), 0.0, 4.0));
    bank = max(bank, smoothstep(-1.0, 3.0, top - q * t));
    if (rideNight.y > 0.0 && top > 1.0) glow += vec3(1.0, 0.62, 0.3) * (smoothstep(1.0, 9.0, top) * exp(-pow(abs(q * t - top * 0.4) / (top * 0.5 + 6.0), 2.0)) * 0.05);
    q *= 1.62;
  }
  vec3 amb = rideAmbient(vec3(0.0, 1.0, 0.0)), wall = rideAmbient(vec3(-h.x, 0.1, -h.y)) * 0.075 + uSun * 0.012 * max(dot(-h, uSunTrue.xz), 0.0);
  vec3 col = mix(sky, wall, bank * 0.8) + glow * rideNight.y;
  // lamps near by, stretched towards you
  if (rideFieldFar.w > 0.0) for (int i = 1; i <= 4; i++) {
    highp vec2 g = (w.xz + h * float(i * i) * 7.0 - rideFieldFar.xy) * rideFieldFar.z;
    if (max(abs(g.x), abs(g.y)) < 0.49) col += textureLod(rideLampA, vec2(g.x * 0.5 + 0.75, g.y + 0.5), 0.0).rgb * 0.16 / float(i) * (0.6 + 6.0 * abs(rp.x));
  }
  float shoal = texture2D(rideNoise, w.xz * 0.0009 + 0.3).r, gust = texture2D(rideNoise, w.xz * vec2(0.00041, 0.00017) + rideNight.w * 0.0002).g;
  vec3 body = mix(mix(vec3(0.006, 0.026, 0.053), vec3(0.012, 0.038, 0.058), shoal) * (0.75 + 0.5 * gust), vec3(0.017, 0.030, 0.017), still);
  col = col * F + body * (1.0 - F) * (amb * 0.75 + uSun * max(uSunTrue.y, 0.0) * 0.5 * open);
  // the sun's (or the moon's) path: slopes that would mirror it into your eye
  vec3 L = uSunTrue; vec3 lc = uSun; if (uMoon > 0.0) { L = uMoonDir; lc = vec3(0.09, 0.1, 0.13) * uMoon; }
  if (L.y > 0.0) {
    vec3 hv = normalize(L - v); vec2 m = hv.xz / max(hv.y, 0.05) - rp * 1.6; float s2 = mix(0.0042, 0.0011, still);
    float D = exp(-dot(m, m) / s2) / (3.1416 * s2 * 4.0);
    float gl = d < 500.0 ? smoothstep(0.35, 0.8, texture2D(rideNoise, w.xz * 0.9 + rideNight.w * 0.13).a) * 1.6 : 1.0;
    // from high up every wave is a mirror for a moment: a wide, broken shimmer round the bright path
    if (d > 500.0) D += exp(-dot(m, m) * 0.5) * 3.0 * smoothstep(0.5, 0.85, texture2D(rideNoise, w.xz * 0.011 + rideNight.w * 0.004).g * 0.6 + texture2D(rideNoise, w.zx * 0.037 - rideNight.w * 0.007).r * 0.45 + 0.2 * (gust - 0.5)) * (1.0 - still) * step(uMoon, 0.0);
    col += lc * min(D, 14.0) * (0.02 + 0.98 * pow(1.0 - clamp(dot(hv, -v), 0.0, 1.0), 5.0)) * open * gl;
  }
  if (rideNight.z > 0.0) {
    // ponds freeze over; the river carries floes along its banks
    float a = texture2D(rideNoise, w.xz * 0.0021).r + 0.35 * texture2D(rideNoise, w.xz * 0.034).r;
    float ice = max(still, smoothstep(0.68, 0.86, a)) * rideNight.z;
    vec3 white = mix(vec3(0.42, 0.5, 0.56), vec3(0.75, 0.8, 0.85), smoothstep(0.35, 0.7, texture2D(rideNoise, w.xz * 0.03 + 0.4).r));
    col = mix(col, white * (amb * 0.318 + uSun * max(uSunTrue.y, 0.0) * 0.318 * open), ice * 0.92);
  }
  return col;
}`;

/** hide where a tile is drawn; -1 … outside the streamed area */
export const MASK_PARS = /* glsl */ `
uniform sampler2D farMask;
float farShown(highp vec2 p) {
  highp vec2 q = floor(p / 200.0) - vec2(${f(RIDE_TILES.u0)}, ${f(RIDE_TILES.w0)});
  return q.x < 0.0 || q.y < 0.0 || q.x >= ${f(NU)} || q.y >= ${f(NW)} ? 1.0 : texelFetch(farMask, ivec2(q), 0).r;
}`;

export const LAND_PARS = /* glsl */ `
uniform sampler2D farNear, farWide;
uniform vec4 farSeason; // summer, autumn, winter, 1 = seen from the map
${MASK_PARS}
vec3 farCanopy(highp vec2 p, float g) {
  // one colour per crown, not per pixel
  vec2 c = floor(p / 9.0 + (texture2D(rideNoise, p * 0.02).rg - 0.5) * 2.0);
  float a = rideHash(c), b = texture2D(rideNoise, p * 0.0023).r + (a - 0.5) * 0.55;
  vec3 green = mix(vec3(0.030, 0.062, 0.016), vec3(0.060, 0.098, 0.026), a);
  vec3 fall = b < 0.27 ? vec3(0.27, 0.06, 0.018) : b < 0.46 ? vec3(0.34, 0.125, 0.02) : b < 0.66 ? vec3(0.38, 0.215, 0.035) : mix(vec3(0.085, 0.10, 0.03), vec3(0.21, 0.155, 0.035), a);
  vec3 bare = mix(vec3(0.085, 0.072, 0.062), vec3(0.14, 0.122, 0.105), a);
  return green * farSeason.x + fall * 0.8 * farSeason.y + bare * farSeason.z;
}`;

/** in place of the normal map chunk of a standard material */
export const LAND_FRAG = /* glsl */ `
highp vec2 farP = vec2(vRideW.x, -vRideW.z);
float farWet = 0.0, farOpen = 1.0;
{
  if (farShown(farP) <= farDither()) discard;
  highp vec2 a = (farP - vec2(${f(NEAR.x0)}, ${f(NEAR.y0)})) * ${f(1 / NEAR.w)}, b = (farP - vec2(${f(WIDE.x0)}, ${f(WIDE.y0)})) / vec2(${f(WIDE.w)}, ${f(WIDE.h)});
  vec3 mn = texture2D(farNear, a).rgb, mw = texture2D(farWide, clamp(b, 0.001, 0.999)).rgb;
  vec2 e = abs(a - 0.5), e2 = abs(b - 0.5); vec3 m = max(e.x, e.y) < 0.499 ? mn : mw;
  if (max(e2.x, e2.y) > 0.499) m = vec3(0.04, 0.3, 0.8);
  farWet = 1.0 - smoothstep(0.2, 0.3, m.b);
  float street = smoothstep(0.3, 0.72, m.r), walk = smoothstep(0.08, 0.26, m.r) * (1.0 - smoothstep(0.34, 0.6, m.r)), tree = smoothstep(0.2, 0.62, m.g + (texture2D(rideNoise, farP * 0.031).r - 0.5) * 0.35), grass = smoothstep(0.55, 0.95, m.b);
  vec3 n1 = texture2D(rideNoise, farP * 0.017).rgb;
  vec3 yard = mix(vec3(0.074, 0.078, 0.056), vec3(0.132, 0.122, 0.098), n1.r);
  vec3 lawn = mix(vec3(0.062, 0.095, 0.028), vec3(0.098, 0.125, 0.042), n1.g) * farSeason.x + mix(vec3(0.052, 0.082, 0.022), vec3(0.108, 0.112, 0.036), n1.g) * farSeason.y + vec3(0.13, 0.12, 0.09) * farSeason.z;
  vec3 col = mix(yard, lawn, grass);
  col = mix(col, vec3(0.19, 0.185, 0.172), walk * 0.75);
  col = mix(col, vec3(0.046, 0.047, 0.051) * (0.85 + 0.3 * n1.g), street);
  // open country past the pictures: fields in long strips
  float fld = smoothstep(9000.0, 15000.0, max(abs(farP.x), abs(farP.y))) * grass * (1.0 - tree);
  col = mix(col, col * (0.75 + 0.6 * rideHash(floor(vec2(farP.x * 0.8 + farP.y * 0.6, farP.y * 0.8 - farP.x * 0.6) / vec2(140.0, 620.0)))), fld);
  float dist = length(vRideW - cameraPosition);
  col = mix(col, farCanopy(farP, m.g), tree);
  // crowns are round: shade them so that woods do not lie flat
  vec2 cr = (texture2D(rideNoise, farP * 0.071).rg - 0.5) + (texture2D(rideNoise, farP * 0.19).rg - 0.5) * 0.6;
  normal = normalize(normal + (viewMatrix * vec4(cr.x, 0.0, -cr.y, 0.0)).xyz * tree * 1.5);
  diffuseColor.rgb = col;
  roughnessFactor = 0.95;
  rideAO = mix(farSkyOpen(farP, 0.0), 0.72 + 0.5 * cr.x, tree * 0.8);
  rideSnowK = mix(mix(0.95, 0.2, street), 0.13, tree);
  farOpen = farSun(vRideW, tree * 6.0);
  // streets glow by night, long after single lamps are too small to see
  totalEmissiveRadiance += rideNight.y * street * (1.0 - 0.7 * tree) * vec3(1.0, 0.56, 0.24) * (0.028 + 0.02 * farSeason.z) * (0.7 + 0.5 * smoothstep(0.3, 0.75, texture2D(rideNoise, farP * 0.019 + 0.4).g)) * smoothstep(350.0, 900.0, dist);
}`;

/** crowns as shaded balls: one point a tree. Goes with the light's PARS and SKY_PARS. */
export const TREE_VERT = /* glsl */ `
attribute vec4 colour;
uniform float farPx; uniform vec4 farSeason;
varying highp vec3 vRideW; varying vec3 vC; flat varying vec2 vS;
${MASK_PARS}
void main() {
  vec3 w = vec3(position.x * 0.5, position.z * 0.25, -position.y * 0.5); float r = colour.a * 25.5;
  vRideW = w; vC = pow(colour.rgb, vec3(2.2)); vC = mix(vec3(dot(vC, vec3(0.3, 0.6, 0.1))), vC, 0.82) * 0.5; vS = vec2(farShown(vec2(w.x, -w.z)), fract(position.x * 0.37 + position.y * 0.71));
  vec4 p = viewMatrix * vec4(w, 1.0); gl_Position = projectionMatrix * p; ${SQUEEZE}
  // the streets' own far trees are upright pictures, thin from above: on the map these crowns fill them out
  vS.x = max(vS.x, farSeason.w * smoothstep(500.0, 850.0, -p.z));
  float s = 1.85 * r * farPx / -p.z; gl_PointSize = clamp(s, 1.0, 64.0);
  // too small to see: thin them out evenly
  if (vS.x < 0.004 || s < 0.7 || -p.z < 40.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
export const treeFrag = (pars: string) => /* glsl */ `
${pars}
varying vec3 vC; flat varying vec2 vS;
${DITHER}${HIGH_PARS}${SKY_PARS}${HAZE_PARS}
uniform vec4 farSeason;
void main() {
  if (vS.x <= farDither()) discard;
  vec2 q = gl_PointCoord * 2.0 - 1.0; float px = length(fwidth(gl_PointCoord));
  vec2 lump = texture2D(rideNoise, gl_PointCoord * 0.16 + vS.y * 7.0).rg - 0.5; float leaf = texture2D(rideNoise, gl_PointCoord * 0.55 + vS.y * 3.0).g - 0.5;
  float r2 = dot(q, q) * (1.12 + lump.x * 2.2 + lump.y * 1.2 + leaf * 1.3 * smoothstep(0.16, 0.04, px)); if (r2 > 1.0) discard;
  if (farSeason.z > 0.5 && fract(farDither() + vS.y) > 0.5 - 0.25 * r2) discard; // bare crowns: you see through
  vec3 n = vec3(q.x, -q.y, sqrt(max(0.0, 1.0 - r2))) + vec3(lump, 0.0) * 1.1 * smoothstep(0.4, 0.05, px);
  n = normalize(vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * n.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * n.y + vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]) * n.z);
  float s = farSun(vRideW, 6.0), up = 0.55 + 0.45 * n.y;
  vec3 sun = uMoon > 0.0 ? uMoon * vec3(0.055, 0.075, 0.125) : uSun * (1.0 + 0.3 * farSeason.w);
  // woods turn hill by hill, not tree by tree
  float turn = texture2D(rideNoise, vRideW.xz * 0.0016).r;
  vec3 leafC = vC * (farSeason.y > 0.5 ? mix(vec3(0.5, 0.84, 0.6), vec3(0.95, 0.88, 0.85), smoothstep(0.38, 0.66, turn)) : vec3(0.85 + 0.3 * turn));
  float hollow = 1.0 + leaf * 2.2 * smoothstep(0.2, 0.05, px); // gaps between boughs
  // some light comes through a crown, so the shaded side is not black
  vec3 col = leafC * (rideAmbient(n) * up + sun * s * (max(dot(n, rideSunDir), 0.0) * 0.8 + 0.16)) * 0.318 * clamp(hollow, 0.35, 1.5);
  col += vC * vec3(1.0, 0.6, 0.3) * rideNight.y * 0.05 * smoothstep(0.3, -0.6, n.y);
  gl_FragColor = vec4(farHaze(rideAir(col, vRideW), vRideW), 1.0);
}`;
