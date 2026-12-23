/**
 * The city's one material: texture layers in real metres, and the KINDs of ride/core/mesh.ts drawn by
 * formula (rooms behind windows, shops, curtain walls, LOD 1 façades, worn paint, signs).
 * Everything is sampled with explicit gradients, so branches are safe on every driver.
 */
export const WORLD_VERT_PARS = /* glsl */ `
attribute vec4 color;
attribute vec4 mat;
uniform vec4 uLayer[32];  // 1 / tile size, index in its array (+64 when 1024 px), snow, variation
uniform vec4 uLayer2[32]; // kept roughness scale, stains, second copy against repetition, wet
flat varying vec4 wMat;
flat varying vec4 wL;
flat varying vec4 wL2;
flat varying vec4 wF;   // façade: bay, storey, window w, h
flat varying vec4 wG;   // façade: sill, frame kind, extras, home base
varying vec4 wCol;
varying highp vec2 wUv;
const vec4 FAC[16] = vec4[16](
  vec4(2.5, 1.0, 1.8, 0.7), vec4(2.4, 1.05, 2.0, 0.6), vec4(2.6, 1.1, 1.6, 0.8), vec4(3.2, 1.9, 1.4, 0.9),
  vec4(3.0, 1.8, 1.7, 0.7), vec4(3.4, 2.6, 2.2, 0.3), vec4(1.5, 1.38, 2.5, 0.15), vec4(3.0, 2.0, 1.6, 0.8),
  vec4(2.8, 1.7, 2.1, 0.8), vec4(2.4, 0.95, 1.7, 0.7), vec4(4.0, 2.9, 2.4, 0.8), vec4(6.0, 4.6, 0.8, 2.0),
  vec4(3.2, 2.1, 2.0, 0.8), vec4(4.5, 1.4, 3.8, 1.0), vec4(5.0, 3.0, 2.2, 0.0), vec4(3.8, 3.1, 2.3, 0.45));
`;
export const WORLD_VERT = /* glsl */ `
{
  int l = int(mat.x + 0.5);
  wMat = mat; wL = uLayer[l]; wL2 = uLayer2[l];
  wUv = uv;
  wCol = vec4(pow(color.rgb, vec3(2.2)), color.a);
  int ex = int(mat.w + 0.5);
  vec4 f = FAC[ex & 15];
  wF = vec4(f.x, 2.6 + 0.2 * float(ex >> 4), f.y, f.z);
  wG = vec4(f.w, float(ex & 15), 0.0, 0.0);
  // paint and lettering sit millimetres above their ground: a nudge in depth beats rounding at any distance
  #ifdef USE_REVERSED_DEPTH_BUFFER
  if (mat.y > 5.5) gl_Position.z *= 1.0003;
  #else
  if (mat.y > 5.5) gl_Position.z -= 5e-6 * gl_Position.w;
  #endif
}`;

export const WORLD_PARS = /* glsl */ `
flat varying vec4 wMat, wL, wL2, wF, wG;
varying vec4 wCol;
varying highp vec2 wUv;
uniform highp sampler2DArray uHi, uLo, uNrm;
uniform sampler2D uSign;
uniform vec4 uTrade[40]; // colour of the goods, fitting + 0.5 when open
uniform vec4 uLit;       // homes, offices awake; season: autumn, summer
uniform vec3 uDay;       // daylight that reaches into a room (irradiance)
float wF0 = 0.04;

float h1(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
float cov(float x, float a, float b, float px) { return clamp((x - a) / px + 0.5, 0.0, 1.0) - clamp((x - b) / px + 0.5, 0.0, 1.0); }
vec3 layerAt(vec2 p, vec2 gx, vec2 gy) {
  return wL.y > 63.5 ? textureGrad(uHi, vec3(p, wL.y - 64.0), gx, gy).rgb : textureGrad(uLo, vec3(p, wL.y), gx, gy).rgb;
}
vec3 lampColour(float h) { return h < 0.12 ? vec3(0.62, 0.78, 1.0) : mix(vec3(1.0, 0.5, 0.19), vec3(1.0, 0.7, 0.38), h); }

/**
 * A room behind the wall. p: metres from the pane's lower left corner; v: view ray in (right, up, inwards).
 * box: x0, x1, floor, ceiling; returns light coming out, before the glass.
 */
vec3 room(vec2 p, vec3 v, vec4 box, float depth, float seed, vec3 lamp, float on) {
  vec3 iv = 1.0 / (v + vec3(1e-5, 1e-5, 0.0));
  float tx = ((v.x > 0.0 ? box.y : box.x) - p.x) * iv.x, ty = ((v.y > 0.0 ? box.w : box.z) - p.y) * iv.y, tz = depth * iv.z;
  float t = min(min(tx, ty), tz);
  vec3 q = vec3(p, 0.0) + v * t;
  float a = h1(seed + 1.7), b = h1(seed + 4.1);
  vec3 paint = a < 0.4 ? vec3(0.6, 0.55, 0.46) : a < 0.55 ? vec3(0.3, 0.4, 0.42) : a < 0.7 ? vec3(0.5, 0.24, 0.16) : a < 0.85 ? vec3(0.34, 0.42, 0.28) : vec3(0.62, 0.5, 0.26);
  vec3 alb;
  float w = box.y - box.x, hgt = box.w - box.z, y = (q.y - box.z) / hgt;
  if (t == ty) alb = v.y > 0.0 ? vec3(0.78) : mix(vec3(0.3, 0.19, 0.11), vec3(0.42, 0.3, 0.2), step(0.5, fract(q.x * 3.0)));
  else {
    alb = paint;
    float s = t == tz ? (q.x - box.x) / w : q.z / depth;
    // picture frame or bookcase, then a low sideboard or sofa
    vec2 c = vec2(s - 0.35 - 0.3 * b, y - 0.62);
    if (b > 0.5) { if (abs(c.x) < 0.1 && abs(c.y) < 0.11) alb = mix(vec3(0.12), vec3(0.75, 0.6, 0.35), h1(floor(c.x * 30.0) + seed)); }
    else if (abs(c.x) < 0.2 && y < 0.8 && y > 0.05) { float sh = fract(y * 6.0); alb = sh < 0.12 ? vec3(0.28, 0.18, 0.1) : mix(vec3(0.5, 0.2, 0.14), vec3(0.16, 0.3, 0.36), h1(floor(s * 55.0) + floor(y * 6.0) * 7.0 + seed)) * (0.6 + 0.6 * h1(floor(s * 55.0))); }
    if (y < 0.27 + 0.08 * a && s > 0.12 && s < 0.12 + 0.55 * a + 0.2) alb = mix(vec3(0.2, 0.16, 0.13), vec3(0.3, 0.32, 0.36), a);
  }
  vec3 L = vec3(box.x + w * (0.35 + 0.3 * a), box.w - 0.55, depth * 0.5) - q;
  float il = 1.0 / (0.7 + dot(L, L) * 0.55);
  vec3 col = alb * (lamp * on * (0.26 * il + 0.018) + uDay * 0.11 * exp(-q.z * 0.42));
  // the lamp itself
  if (t == ty && v.y > 0.0) { vec2 d = q.xz - vec2(box.x + w * (0.35 + 0.3 * a), depth * 0.5); col += lamp * on * 1.1 * smoothstep(0.2, 0.12, length(d)); }
  return col;
}
/** blinds and drapes in the plane of the pane: rgb cloth, a cover. s: 0…1 over the pane, m: metres */
vec4 cloth(vec2 s, vec2 m, float home, float k) {
  float t = h1(home + 9.1), c = h1(home + 2.3), px = max(fwidth(m.x), 1e-3);
  vec3 tint = mix(vec3(0.72, 0.69, 0.62), c > 0.8 ? vec3(0.42, 0.2, 0.17) : c > 0.65 ? vec3(0.28, 0.34, 0.4) : vec3(0.76, 0.75, 0.73), 0.8);
  if (t < 0.4) {
    // drapes at both sides, sometimes drawn
    float w = 0.13 + 0.16 * h1(home + k * 3.3 + 1.0); if (h1(home * 1.7 + k) > 0.8) w = 0.52;
    float d = min(s.x, 1.0 - s.x);
    return vec4(tint * (0.72 + 0.28 * sin(m.x * 62.0 + 2.0 * sin(m.y * 1.3 + home))), step(d, w));
  }
  if (t < 0.66) { float d = 0.15 + 0.75 * h1(home * 2.1 + k * 5.7); return vec4(tint * 1.05 * (1.0 - 0.35 * smoothstep(0.03, 0.0, abs(s.y - 1.0 + d))), step(1.0 - d, s.y)); }
  if (t < 0.8) { float d = 0.3 + 0.7 * h1(home * 1.3 + k * 2.9), sl = fract(m.y * 26.0); return vec4(vec3(0.74, 0.73, 0.7) * (0.6 + 0.5 * sl), step(1.0 - d, s.y) * mix(0.72, step(0.24, sl), clamp(1.6 - px * 40.0, 0.0, 1.0))); }
  return vec4(0.0);
}
/** muted colours of real things, not of a paint box */
vec3 thing(float h) { vec3 c = vec3(h1(h * 7.0), h1(h * 17.0), h1(h * 27.0)); return mix(vec3(dot(c, vec3(0.333))), c, 0.35) * h1(h * 41.0) * 0.8 + 0.03; }
float awake(float home, float k) { return step(h1(home * 3.7 + 0.5), uLit.x) * step(h1(home + k * 13.7 + 5.0), 0.72); }

/** goods on boards; c: metres along and up, returns colour and cover */
vec4 shelf(vec2 c, vec3 tint, float seed, float pitch) {
  float row = floor(c.y / pitch), y = fract(c.y / pitch) * pitch, w = 0.09 + 0.16 * h1(row + seed);
  float i = floor(c.x / w), h = h1(i * 1.31 + row * 17.0 + seed), x = fract(c.x / w);
  if (y < 0.03) return vec4(0.34, 0.27, 0.2, 1.0);
  float top = pitch * (0.35 + 0.5 * h);
  return vec4(mix(tint, thing(h), 0.55) * (0.45 + 0.7 * h1(h * 5.0)), step(y, top) * step(0.08, x) * step(0.1, h));
}
`;

export const WORLD_FRAG = /* glsl */ `
{
  int kind = int(wMat.y + 0.5);
  float rnd = wMat.z, ex = wMat.w;
  highp vec2 uv = wUv;
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  float px = max(max(abs(dx.x) + abs(dy.x), abs(dx.y) + abs(dy.y)), 1e-4); // metres (or cells) per pixel
  vec3 Nw = transformNormalByInverseViewMatrix(normal, viewMatrix);
  vec3 tint = wCol.rgb;
  float ao = wCol.a;
  vec3 alb = tint, em = vec3(0.0), nT = vec3(0.0, 0.0, 1.0);
  float ro = 0.8, me = 0.0;
  vec3 view = normalize(vRideW - cameraPosition);
  rideSnowK = wL.z * smoothstep(0.3, 0.62, ao);

  if (kind == 0 || kind == 5 || kind == 6) {
    /* ---- photographed surface ---- */
    bool paint = kind == 6;
    bool flatG = abs(Nw.y) > 0.6;
    vec2 off = rnd > 0.5 && kind != 6 ? vec2(h1(rnd), h1(rnd + 7.3)) : vec2(0.0);
    vec2 p = uv * vec2(wL.x, -wL.x) + off, gx = dx * vec2(wL.x, -wL.x), gy = dy * vec2(wL.x, -wL.x);
    vec3 tex = layerAt(p, gx, gy);
    vec4 nz = vec4(textureGrad(rideNoise, vRideW.xz * 0.021, dx * 0.021, dy * 0.021)); // slow variation over the ground
    // far away this reads one flat texel per layer: cheap, and no line on the ground where detail would start
    vec3 nm = textureGrad(uNrm, vec3(p, wMat.x), gx, gy).rgb;
    if (wL2.z > 0.5 && flatG && rideLow < 0.5) {
      // a second copy, turned a quarter and shifted, takes over in soft islands: no grid of repeats
      vec2 q = vRideW.zx * wL.x * 0.83 + 0.37;
      float b = smoothstep(0.42, 0.58, texture2D(rideNoise, vRideW.xz * 0.047 + 0.2).r + (tex.g - 0.12) * 0.4);
      if (b > 0.01) {
        tex = mix(tex, layerAt(q, gx * 0.83, gy * 0.83), b);
        float nb = b * smoothstep(0.1, 0.05, px);
        if (nb > 0.0) { vec3 n2 = textureGrad(uNrm, vec3(q, wMat.x), gx * 0.83, gy * 0.83).rgb; nm = mix(nm, vec3(n2.y, 1.0 - n2.x, n2.z), nb); }
      }
    }
    alb = tex * tint;
    if (wMat.x < 0.5) alb = mix(vec3(dot(alb, vec3(0.3, 0.6, 0.1))), alb, 0.86) * 0.94; // Montréal brick: brown in the red
    ro = nm.z * wL2.x;
    nT.xy = nm.xy * 2.0 - 1.0;
    /* tone: whole-building shift, blotches metres wide, rain streaks down walls */
    if (!paint) {
      float wv = wL.w;
      if (flatG) alb *= 1.0 + wv * (nz.r - 0.5) * 1.5 + wv * (texture2D(rideNoise, vRideW.xz * 0.13).g - 0.5) * 0.7;
      else {
        vec2 w = uv * 0.043 + off * 5.0;
        alb *= 1.0 + wv * (texture2D(rideNoise, w).r - 0.5) * 1.3 + (rnd > 0.5 ? (h1(rnd + 3.1) - 0.5) * wv * 0.7 : 0.0);
        alb *= mix(vec3(1.0), vec3(0.62, 0.6, 0.57), wL2.y * smoothstep(0.5, 0.78, texture2D(rideNoise, vec2(uv.x * 0.35 + off.x * 9.0, uv.y * 0.02 + off.y)).r));
      }
    }
    int layer = int(wMat.x + 0.5);
    if (layer == 8 || layer == 9 || paint) {
      /* ---- road: crazed patches, long cracks, oil, tar ---- */
      if (paint) { alb = tex; if (flatG) alb *= 1.0 + wL.w * (nz.r - 0.5) * 1.5; }
      float worn = layer == 9 ? 1.0 : 0.55;
      vec4 c = texture2D(rideNoise, vRideW.xz * 0.43 + 0.13);
      float zone = smoothstep(0.64 - 0.05 * worn, 0.74, texture2D(rideNoise, vRideW.zx * 0.037 + 0.61).r + (c.r - 0.5) * 0.35);
      float cr = (1.0 - smoothstep(0.03, 0.13 + px * 4.0, c.b)) * zone * clamp(1.4 - px * 14.0, 0.0, 1.0);
      float lc = 1.0 - smoothstep(0.004, 0.02 + px * 0.2, abs(texture2D(rideNoise, vRideW.xz * 0.017 + 0.4).r - 0.52));
      if (rideLow > 0.5) lc = 0.0;
      lc *= smoothstep(0.52, 0.6, nz.g) * worn * clamp(1.4 - px * 14.0, 0.0, 1.0);
      alb *= (1.0 - 0.5 * max(cr, lc)) * mix(1.0, 0.68, smoothstep(0.7, 0.86, texture2D(rideNoise, vRideW.xz * 0.06 + 0.77).g) * 0.8);
      ro = mix(ro, 1.0, max(cr, lc));
      if (paint) {
        float w0 = ex / 255.0;
        float rub = texture2D(rideNoise, vRideW.xz * 0.31).r * 0.5 + texture2D(rideNoise, vRideW.xz * 1.7).r * 0.3 + (1.0 - clamp(dot(tex, vec3(3.2)), 0.0, 1.0)) * 0.42;
        float keep = 1.0 - smoothstep(0.86 - w0 * 0.55, 1.0 - w0 * 0.55, rub + cr * 0.4 + lc * 0.3);
        vec3 pc = tint * (0.78 + 0.25 * nz.r) * (0.86 + 0.5 * clamp(dot(tex, vec3(1.3)), 0.0, 0.4));
        alb = mix(alb, pc, keep * 0.94); ro = mix(ro, 0.62, keep); nT.xy *= 1.0 - 0.6 * keep;
      }
      if (rideNight.z > 0.0) { float wet = 0.75 - 0.4 * c.r; alb *= 1.0 - 0.42 * wet; ro = mix(ro, 0.32, wet * 0.8); nT.xy *= 1.0 - wet * 0.6; }
    } else if (layer == 14) {
      // grass follows the year
      alb *= mix(vec3(1.0), vec3(1.12, 0.98, 0.78), uLit.z * (0.4 + nz.g)); alb *= mix(vec3(1.0), vec3(0.82, 1.08, 0.75), uLit.w);
    } else if (layer == 18) me = 0.35;
    else if (layer == 28 || layer == 19) nT.xy *= 0.6;
    if (ex > 0.5 && kind == 0) rideSnowK = 0.0;
  }

  if (kind == 5) {
    /* ---- LOD 1 façade ---- */
    int st = int(wG.y + 0.5);
    float B = wF.x, H = wF.y, wx = wF.z, wy = wF.w, sill = wG.x;
    float bay = floor(uv.x / B), fl = floor(uv.y / H), home0 = rnd * 3.1;
    vec2 q = vec2((fract(uv.x / B) - 0.5) * B, fract(uv.y / H) * H);
    float r1 = h1(bay * 7.3 + fl * 31.0 + home0);
    vec3 frame = vec3(0.72, 0.71, 0.68), stone = vec3(0.4, 0.385, 0.355);
    if (rnd > 0.5 && h1(home0 + 5.0) > 0.6) frame = h1(home0 + 6.0) > 0.5 ? vec3(0.05, 0.05, 0.055) : vec3(0.12, 0.05, 0.035);
    float bars = 1.0, rail = 0.0, sur = 0.0, arch = 0.0, sheds = 0.0;
    if (st == 0) { rail = 0.5; sur = 0.16; if (mod(bay + floor(h1(home0) * 3.0), 3.0) < 0.5) { sill = 0.05; wy = 2.15; wx = 0.95; frame = mix(frame, vec3(0.16, 0.07, 0.05), h1(home0 + 2.0)); } }
    else if (st == 1) { rail = 0.5; sur = 0.2; arch = 0.18; }
    else if (st == 2) { rail = 0.5; sur = 0.12; }
    else if (st == 3) { bars = 2.0; if (mod(bay, 3.0) < 0.5) { sill = 0.05; wy = 2.05; sheds = 1.0; } }
    else if (st == 4 || st == 5) { bars = 2.0; frame = vec3(0.045); if (st == 5 && mod(bay, 2.0) < 0.5) sheds = 1.0; }
    else if (st == 6) { frame = vec3(0.16, 0.17, 0.18); }
    else if (st == 7) { bars = 2.0; frame = vec3(0.2); }
    else if (st == 8) { sur = 0.22; rail = 0.62; bars = 2.0; }
    else if (st == 9) { sur = 0.2; bars = 2.0; rail = 0.5; }
    else if (st == 10) { bars = 6.0; rail = 0.2; frame = vec3(0.06, 0.075, 0.07); sur = 0.1; arch = 0.22; }
    else if (st == 11) { bars = 5.0; frame = vec3(0.3); sill = H - 1.4; }
    else if (st == 12) { bars = 3.0; rail = 0.4; sur = 0.14; }
    else if (st == 13) { arch = 0.9; sur = 0.2; wy = H * 0.68; bars = 2.0; rail = 0.25; }
    else if (st == 15) { bars = 2.0; frame = vec3(0.07, 0.065, 0.06); }
    float hw = wx * 0.5, low = step(0.0, uv.y);
    float dome = arch > 0.0 ? arch * (1.0 - q.x * q.x / (hw * hw)) - arch : 0.0; // segmental head
    float ix = cov(q.x, -hw, hw, px), iy = cov(q.y, sill, sill + wy + dome, px), win = ix * iy * low;
    if (sur > 0.0) {
      float s2 = cov(q.x, -hw - sur * 0.6, hw + sur * 0.6, px) * (cov(q.y, sill - 0.14, sill, px) + cov(q.y, sill + wy + dome, sill + wy + dome + sur, px));
      if (st == 1 || st == 8 || st == 9) s2 = max(s2, cov(q.x, -hw - sur, hw + sur, px) * cov(q.y, sill - 0.14, sill + wy + dome + sur, px));
      alb = mix(alb, stone * (0.85 + 0.3 * h1(home0 + 8.0)), clamp(s2, 0.0, 1.0) * (1.0 - win) * 0.85 * low);
      ao *= 1.0 - 0.35 * cov(q.x, -hw - 0.1, hw + 0.1, px) * cov(q.y, sill - 0.42, sill - 0.14, px) * low;
    }
    if (st == 7 || st == 8 || st == 12) alb = mix(alb, stone * 1.05, cov(q.y, 0.0, 0.24, px) * 0.75 * low);
    if (st == 9 && h1(home0 + 4.0) > 0.55) { float sh = (cov(abs(q.x), hw + 0.02, hw + 0.42, px)) * iy * low; alb = mix(alb, h1(home0 + 3.0) > 0.5 ? vec3(0.03, 0.08, 0.06) : vec3(0.12, 0.03, 0.025), sh); }
    if (st == 14) {
      float d = cov(q.x, -1.45, 1.45, px) * cov(q.y, 0.0, 2.2, px) * low;
      alb = mix(alb, mix(vec3(0.55), vec3(0.2, 0.11, 0.06), step(0.5, h1(home0 + bay))) * (0.86 + 0.14 * step(0.08, fract(q.y * 2.0))), d); win = 0.0;
    }
    if (st == 15) {
      float sg = cov(q.x, -1.78, 1.78, px) * cov(q.y, 2.95, 3.55, px); vec3 sc = vec3(h1(home0 + bay), h1(home0 + bay * 3.0), h1(home0 + bay * 5.0));
      alb = mix(alb, mix(vec3(0.05), sc * 0.45, 0.7), sg); em += sg * sc * rideNight.y * 0.12 * step(0.4, r1);
    }
    if (win > 0.001) {
      vec2 s = vec2(q.x / wx + 0.5, (q.y - sill) / wy);
      float fr = 0.055, k = bay;
      float bx = abs(fract(s.x * bars + 0.5) - 0.5) / bars * wx, pane = 1.0 - max(max(cov(bx, -0.03, 0.03, px), 1.0 - cov(q.x, -hw + fr, hw - fr, px) / max(ix, 0.01)), max(rail > 0.0 ? cov(s.y * wy, rail * wy - 0.03, rail * wy + 0.03, px) : 0.0, 1.0 - cov(q.y, sill + fr, sill + wy + dome - fr, px) / max(iy, 0.01)));
      pane = clamp(pane, 0.0, 1.0);
      float home = floor(h1(home0 + fl * 5.0 + floor(bay / 3.0) * 11.0) * 63.0), office = st == 8 || st == 12 || st == 7 && h1(home0) > 0.5 || st == 10 ? 1.0 : 0.0;
      float on = office > 0.5 ? step(h1(floor(bay / 3.0) * 3.0 + fl * 17.0 + home0), uLit.y) : step(h1(home * 3.7 + 0.5 + bay * 0.01), uLit.x) * step(r1, 0.72);
      if (st == 15) on = step(0.25, h1(home0 + bay)) * smoothstep(0.0, 0.3, uLit.x + uLit.y * 0.5);
      if (st == 13) on = 0.35 * rideNight.y;
      vec4 cl = st == 15 || st == 13 || office > 0.5 ? vec4(0.0) : cloth(s, vec2(q.x, q.y), home, mod(bay, 4.0));
      vec3 lamp = office > 0.5 ? vec3(0.95, 0.93, 0.82) : st == 13 ? vec3(0.9, 0.5, 0.3) : lampColour(h1(home + 7.0));
      vec3 inside = uDay * mix(0.012, 0.03, r1) * (0.5 + s.y) + lamp * on * 0.1 * (0.6 + 0.6 * s.y);
      vec3 wa = cl.rgb * cl.a * 0.5;
      // the reveal throws a shadow on the head of the window
      float rev = 1.0 - 0.55 * cov(q.y, sill + wy + dome - 0.22, sill + wy + dome + 0.02, px);
      alb = mix(alb, mix(frame, wa * rev, pane), win);
      em = mix(em, mix(vec3(0.0), inside * mix(vec3(1.0), cl.rgb * 0.75, cl.a), pane), win);
      float gl = win * pane;
      ro = mix(ro, 0.07, step(0.5, gl)); wF0 = mix(wF0, 0.1, gl); nT.xy = mix(nT.xy, (vec2(r1, h1(r1 * 77.0)) - 0.5) * 0.045, win);
      ao = mix(ao, max(ao, 0.8), gl);
    }
    if (sheds > 0.5 && fl > 0.5) {
      // balcony: slab edge, rail, and the shade under it
      float bw = cov(q.x, -B * 0.44, B * 0.44, px);
      alb = mix(alb, vec3(0.34), bw * cov(q.y, 0.0, 0.16, px)); 
      float bar = cov(q.y, 0.16, 1.1, px) * bw * (0.3 + 0.7 * cov(q.y, 1.03, 1.1, px)) * 0.75;
      alb = mix(alb, vec3(0.03), bar); em *= 1.0 - bar * 0.8;
      ao *= 1.0 - 0.45 * bw * smoothstep(H - 0.9, H, q.y);
    }
  } else if (kind == 1 || kind == 2) {
    /* ---- glass with something behind it ---- */
    vec3 T = normalize(vec3(Nw.z, 0.0, -Nw.x) + vec3(1e-5, 0.0, 0.0)), Bv = cross(Nw, T);
    vec3 v = vec3(dot(view, T), dot(view, Bv), max(-dot(view, Nw), 0.03));
    float far = clamp((px - 0.05) / 0.1, 0.0, 1.0); // rooms dissolve into their mean colour
    if (kind == 1) {
      int e = int(ex + 0.5);
      vec2 size = e == 0 ? vec2(1.0, 1.6) : vec2(float(e & 15) + 1.0, float(e >> 4) + 1.0) * 0.2;
      float home = floor(rnd * 0.25), k = rnd - home * 4.0;
      vec2 s = clamp(uv / size, 0.0, 1.0);
      float on = awake(home, k), seed = home * 5.0 + k * 1.9;
      vec3 lamp = lampColour(h1(home + 7.0));
      // somebody watches television
      if (on > 0.5 && h1(seed + 3.0) > 0.93) lamp = vec3(0.35, 0.5, 1.0) * (0.35 + 0.5 * h1(floor(rideNight.w * 5.0) + seed));
      float side = 0.5 + h1(seed) * 1.2;
      vec3 in0 = room(uv, v, vec4(-side, size.x + side * 0.8, -0.75, size.y + 0.45), 3.4 + h1(seed + 8.0) * 1.8, seed, lamp, on);
      in0 = mix(in0, lamp * on * 0.09 + uDay * 0.016, far);
      vec4 c = cloth(s, uv, home, k);
      em = mix(in0, c.rgb * lamp * on * 0.13 * (0.5 + 0.6 * s.y), c.a) * tint * 0.88;
      alb = c.rgb * c.a * 0.62 * tint;
      nT.xy = (vec2(h1(seed + 1.0), h1(seed + 2.0)) - 0.5) * 0.02 + (texture2D(rideNoise, uv * 0.11 + seed * 0.13).rg - 0.5) * 0.025;
    } else {
      int tr = int(ex + 0.5);
      vec4 td = uTrade[min(tr, 39)];
      int fit = int(td.a); float open = step(0.3, fract(td.a));
      float on = open * (0.75 + 0.35 * h1(rnd)) + (1.0 - open) * 0.07 * step(0.4, h1(rnd + 2.0)) * rideNight.y;
      if (fit == 4) on = 0.0;
      float cell = floor(uv.x / 6.0), x0 = cell * 6.0;
      vec3 lamp = mix(vec3(1.0, 0.72, 0.42), vec3(1.0, 0.93, 0.8), fit == 1 ? 0.1 : fit == 2 ? 0.6 : 0.8);
      vec3 iv = 1.0 / (v + vec3(1e-5, 1e-5, 0.0));
      float D = 5.5, tx = ((v.x > 0.0 ? x0 + 6.0 : x0) - uv.x) * iv.x, ty = ((v.y > 0.0 ? 3.3 : 0.0) - uv.y) * iv.y, tz = D * iv.z, t = min(min(tx, ty), tz);
      vec3 q = vec3(uv, 0.0) + v * t;
      vec3 a; float glowy = 0.0;
      if (t == ty) {
        a = v.y > 0.0 ? vec3(0.55) : mix(vec3(0.3, 0.22, 0.15), vec3(0.42), step(0.5, h1(rnd + 5.0)));
        if (v.y > 0.0) { vec2 g = abs(fract(q.xz * vec2(0.5, 0.6)) - 0.5); glowy = fit == 1 ? smoothstep(0.1, 0.06, length(g)) * 0.9 : step(g.x, 0.09) * step(g.y, 0.36) * 1.1; }
      } else {
        vec2 c = vec2(t == tz ? q.x : q.z + 3.7, q.y);
        a = mix(vec3(0.5, 0.48, 0.44), td.rgb, 0.25);
        if (fit == 0) { vec4 g = shelf(c, td.rgb, rnd, 0.42); a = mix(a * 0.35, g.rgb, g.a * step(c.y, 2.5)); if (c.y > 2.5) a = td.rgb * 0.7; }
        else if (fit == 1) { a = mix(vec3(0.26, 0.15, 0.1), td.rgb, 0.3); if (c.y > 1.1 && c.y < 2.2) { vec4 g = shelf(c, vec3(0.5, 0.3, 0.12), rnd, 0.36); a = mix(a, g.rgb, g.a); } }
        else if (fit == 2) { if (c.y > 0.5 && c.y < 1.75) { float i = floor(c.x * 14.0); a = mix(td.rgb, thing(h1(i)), 0.65) * (0.35 + 0.6 * h1(i + 9.0)) * (0.7 + 0.3 * sin(c.x * 88.0)); } }
      }
      float fall = 0.35 + 0.65 / (1.0 + 0.12 * q.z * q.z);
      vec3 in0 = a * (lamp * on * 0.3 * fall * (0.7 + 0.3 * q.y / 3.3) + uDay * 0.12 * exp(-q.z * 0.45)) + lamp * glowy * on * 0.9;
      /* a row of things half way in, and one just behind the glass: they slide against each other as you pass */
      for (int i = 1; i >= 0; i--) {
        float z = i == 0 ? 0.55 : 2.4; vec2 r = uv + v.xy * (z * iv.z);
        if (r.y < 0.0 || r.y > 3.2) continue;
        float w = fit == 2 && i == 0 ? 0.95 : fit == 1 ? 1.25 : 0.42, id = floor(r.x / w), h = h1(id + rnd * 1.7 + float(i) * 31.0), x = (fract(r.x / w) - 0.5) * w, y = r.y;
        float m = 0.0; vec3 c = mix(td.rgb * 0.7, thing(h), 0.6) * (0.4 + 0.6 * h);
        if (fit == 4) { if (i == 0 && h > 0.35) { m = step(0.0, y) * step(y, 2.6); c = vec3(0.5, 0.47, 0.4) * (0.85 + 0.15 * h1(floor(y * 3.0) + id)); } }
        else if (fit == 2 && i == 0) { float b = y - 0.5; m = max(step(length(vec2(x, (b - 1.55) * 0.8)), 0.1), step(abs(x), 0.21 - 0.07 * abs(b - 1.05) + 0.05 * step(b, 0.75)) * step(0.02, b) * step(b, 1.4)) * step(0.3, h); if (b > 1.42) c = vec3(0.62, 0.58, 0.52); }
        else if (fit == 1) { // tables, chairs, somebody sitting there
          m = max(step(abs(x), 0.4) * step(abs(y - 0.74), 0.03), step(abs(x), 0.03) * step(y, 0.74)); c = vec3(0.16, 0.1, 0.07);
          float px2 = abs(x) - 0.42; if (h > 0.42 && open > 0.5) { float b = max(step(length(vec2(px2, y - 1.24)), 0.11), step(abs(px2), 0.17 - 0.1 * smoothstep(0.95, 1.12, y)) * step(0.45, y) * step(y, 1.12)); if (b > 0.5) { m = 1.0; c = y > 1.15 ? vec3(0.32, 0.2, 0.14) : thing(h * 3.0) * 0.7; } }
          float pend = step(length(vec2(x, (y - 2.25) * 1.3)), 0.13); if (i == 1 && pend > 0.5) { m = 1.0; c = vec3(3.0, 2.1, 1.1) * (0.2 + on); }
        } else if (fit == 3) { if (i == 1) { m = step(abs(x), 0.19) * step(y, 1.1) * step(0.55, h); c = vec3(0.45, 0.47, 0.5); } }
        else { float top = 0.62 + (i == 0 ? 0.5 : 0.75) * h; m = step(abs(x), 0.17) * step(0.55, y) * step(y, top); if (y < 0.6 && y > 0.5) { m = 1.0; c = vec3(0.3, 0.22, 0.15); } if (y <= 0.5) { m = 1.0; c = vec3(0.12, 0.1, 0.09); } }
        in0 = mix(in0, c * (lamp * on * (i == 0 ? 0.34 : 0.26) + uDay * (i == 0 ? 0.13 : 0.06)), m);
      }
      in0 = mix(in0, lamp * on * 0.15 + uDay * 0.02, far);
      em = in0 * tint * 0.9; alb = vec3(0.0);
      nT.xy = (texture2D(rideNoise, uv * 0.05 + rnd).rg - 0.5) * 0.012;
    }
    ro = 0.06; wF0 = 0.085; rideSnowK = 0.0;
  } else if (kind == 4) {
    /* ---- curtain wall ---- */
    int e = int(ex + 0.5); int fr = e & 3, gt = (e >> 2) & 3; bool homes = (e & 16) != 0;
    vec2 id = floor(uv), f = uv - id;
    vec3 gc = gt == 0 ? vec3(0.8) : gt == 1 ? vec3(0.55, 0.72, 0.9) : gt == 2 ? vec3(0.55, 0.78, 0.7) : vec3(0.85, 0.62, 0.42);
    float mw = fr == 2 ? 0.1 : fr == 3 ? 0.012 : 0.035, sp = fr == 1 ? 0.36 : fr == 3 ? 0.04 : 0.17;
    float mul = 1.0 - cov(f.x, mw, 1.0 - mw, px), band = 1.0 - cov(f.y, sp, 0.985, px);
    float solid = clamp(max(fr == 1 ? mul * 0.4 : mul, band), 0.0, 1.0);
    float zone = floor(id.x / (homes ? 4.0 : 6.0)), hz = h1(zone * 7.0 + id.y * 13.0 + rnd * 1.9);
    float on = homes ? step(hz, uLit.x) : step(hz, uLit.y);
    vec3 T = normalize(vec3(Nw.z, 0.0, -Nw.x) + vec3(1e-5, 0.0, 0.0));
    vec3 v = vec3(dot(view, T), view.y, max(-dot(view, Nw), 0.05));
    // looking up you see the ceiling's strip lights, looking down the floor
    vec2 p = vec2(uv.x * 1.5, f.y * 3.6);
    float t = (v.y > 0.0 ? 3.45 - p.y : p.y - 0.1) / max(abs(v.y), 0.02), D = 7.0 + 3.0 * h1(hz * 9.0); bool backW = t * v.z > D; t = min(t, D / v.z);
    vec2 q = vec2(p.x + v.x * t, v.z * t);
    vec3 lamp = homes ? lampColour(h1(hz * 5.0)) : vec3(0.95, 0.96, 0.9);
    float strip = !backW && v.y > 0.0 ? step(abs(fract(q.x / 2.4) - 0.5), 0.06) * step(0.2, fract(q.y / 1.6)) : 0.0;
    vec3 in0 = (backW ? vec3(0.45) : v.y > 0.0 ? vec3(0.7) : vec3(0.2)) * (lamp * on * (homes ? 0.14 : 0.2) + uDay * 0.07 * exp(-q.y * 0.35)) + lamp * strip * on * 0.8;
    float fade = clamp(px * 1.6 - 0.25, 0.0, 1.0);
    in0 = mix(in0, lamp * on * 0.12 + uDay * 0.012, fade);
    vec4 c = homes ? cloth(f, p, hz * 63.0, mod(id.x, 4.0)) : vec4(vec3(0.6), step(1.0 - 0.6 * h1(hz * 3.0 + id.x), f.y) * 0.65 * step(0.6, h1(hz * 21.0)));
    in0 = mix(in0, lamp * on * c.rgb * 0.16, c.a);
    alb = mix(c.rgb * c.a * 0.3 * gc, tint * (fr == 3 ? 0.4 : 0.8), solid);
    em = in0 * gc * 0.8 * (1.0 - solid);
    ro = mix(0.05, 0.38, solid); me = solid * 0.4;
    wF0 = mix(0.2, 0.05, solid);
    nT.xy = (vec2(h1(id.x * 3.1 + id.y * 17.0 + rnd), h1(id.x * 5.3 + id.y * 11.0 + rnd)) - 0.5) * 0.016 * (1.0 - solid);
    rideSnowK = 0.0;
  } else if (kind == 3) {
    float k = ex < 0.5 ? 1.0 : ex < 200.5 ? ex / 20.0 : (ex - 200.0) / 10.0;
    alb = tint * 0.75; ro = 0.35; em = tint * k * (ex > 200.5 ? 0.9 / max(0.35, rideNight.x * 2.0) : rideNight.y); rideSnowK = 0.0;
  } else if (kind == 7) {
    vec4 a = textureGrad(uSign, uv, dx, dy);
    alb = mix(tint, a.rgb, a.a); ro = 0.5; rideSnowK = 0.0;
    em = alb * (ex / 255.0) * rideNight.y * 0.75;
  }

  diffuseColor.rgb = alb;
  roughnessFactor = clamp(ro, 0.04, 1.0); metalnessFactor = me;
  totalEmissiveRadiance += em;
  rideAO = ao;
  if (dot(nT.xy, nT.xy) > 1e-6) {
    nT.z = sqrt(max(0.05, 1.0 - dot(nT.xy, nT.xy)));
    vec3 T, Bt;
    if (abs(Nw.y) < 0.6) { T = normalize(vec3(Nw.z, 0.0, -Nw.x)); Bt = cross(Nw, T); T = (viewMatrix * vec4(T, 0.0)).xyz; Bt = (viewMatrix * vec4(Bt, 0.0)).xyz; }
    else {
      // ground: the frame comes from how uv runs over the surface
      vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
      vec3 a = cross(q1, normal), b = cross(normal, q0);
      T = a * dx.x + b * dy.x; Bt = a * dx.y + b * dy.y;
      float m = max(dot(T, T), dot(Bt, Bt)), s = m > 0.0 ? inversesqrt(m) : 0.0; T *= s; Bt *= s;
    }
    normal = normalize(T * nT.x + Bt * nT.y + normal * nT.z);
  }
}`;
/** glass mirrors more than plaster: two panes, or a metal coating */
export const WORLD_F0 = /* glsl */ `
// a rough surface hides its own mirror-like grains at a flat angle; without this a dry road turns white towards a low sun
material.specularF90 = mix(1.0, 0.25, smoothstep(0.3, 0.75, material.roughness));
material.specularColor = vec3(wF0); material.specularColorBlended = mix(vec3(wF0), diffuseColor.rgb, metalnessFactor);`;
