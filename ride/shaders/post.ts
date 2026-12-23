/** From the lit scene to the screen: occlusion, bloom, depth of field, exposure, film curve. */
export const FS_VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const DEPTH = /* glsl */ `
uniform highp sampler2D tDepth;
uniform vec2 uScale; // part of the target in use (dynamic resolution)
uniform vec4 uProj;  // near, far, tan(fov/2) * aspect, tan(fov/2)
float viewZ(vec2 uv) {
  highp float z = textureLod(tDepth, uv * uScale, 0.0).r;
#ifdef USE_REVERSED_DEPTH_BUFFER
  return uProj.x * uProj.y / (uProj.x + z * (uProj.y - uProj.x));
#else
  return uProj.x * uProj.y / (uProj.y - z * (uProj.y - uProj.x));
#endif
}
vec3 viewPos(vec2 uv) { float z = viewZ(uv); return vec3((uv * 2.0 - 1.0) * uProj.zw * z, -z); }
`;

/** half resolution, horizon search in DIRS × STEPS; out: occlusion, depth */
export const AO_FRAG = /* glsl */ `
varying vec2 vUv;
${DEPTH}
uniform vec2 uPx; // one pixel of this target in uv
void main() {
  vec3 p = viewPos(vUv);
  if (-p.z > 90.0) { gl_FragColor = vec4(1.0, 1.0, 0.0, 1.0); return; }
  vec3 l = viewPos(vUv - vec2(uPx.x, 0.0)), r = viewPos(vUv + vec2(uPx.x, 0.0)), b = viewPos(vUv - vec2(0.0, uPx.y)), t = viewPos(vUv + vec2(0.0, uPx.y));
  // the nearer neighbour on each axis keeps normals clean at edges
  vec3 dx = abs(l.z - p.z) < abs(r.z - p.z) ? p - l : r - p, dy = abs(b.z - p.z) < abs(t.z - p.z) ? p - b : t - p;
  vec3 n = normalize(cross(dx, dy)), v = normalize(-p);
  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float jit = fract(ign * 7.31 + 0.37);
  float R = RADIUS, pr = min(R / (-p.z * uProj.w) * 0.5, 0.22); // radius in uv.y
  float vis = 0.0;
  for (int i = 0; i < DIRS; i++) {
    float a = (float(i) + ign) * 3.14159265 / float(DIRS);
    vec2 d = vec2(cos(a) * uProj.w / uProj.z, sin(a));
    vec3 dv = vec3(cos(a), sin(a), 0.0);
    vec3 ax = normalize(cross(dv, v)), od = dv - v * dot(dv, v);
    vec3 pn = n - ax * dot(n, ax); float pl = max(length(pn), 1e-4);
    float cn = clamp(dot(pn, v) / pl, -1.0, 1.0), g = sign(dot(od, pn)) * acos(cn);
    float h0 = -1.0, h1 = -1.0;
    for (int s = 0; s < STEPS; s++) {
      float k = (float(s) + jit) / float(STEPS); k = k * k * pr + uPx.y * 1.2;
      vec3 a0 = viewPos(vUv - d * k) - p, a1 = viewPos(vUv + d * k) - p;
      float l0 = length(a0), l1 = length(a1);
      // samples past the radius fade out, so railings do not throw wide halos
      h0 = max(h0, mix(-1.0, dot(a0, v) / l0, clamp(2.0 - 2.0 * l0 / R, 0.0, 1.0)));
      h1 = max(h1, mix(-1.0, dot(a1, v) / l1, clamp(2.0 - 2.0 * l1 / R, 0.0, 1.0)));
    }
    float t0 = g + max(-acos(clamp(h0, -1.0, 1.0)) - g, -1.5708), t1 = g + min(acos(clamp(h1, -1.0, 1.0)) - g, 1.5708);
    vis += pl * 0.25 * ((-cos(2.0 * t0 - g) + cn + 2.0 * t0 * sin(g)) + (-cos(2.0 * t1 - g) + cn + 2.0 * t1 * sin(g)));
  }
  vis = clamp(vis / float(DIRS), 0.0, 1.0);
  gl_FragColor = vec4(mix(vis, 1.0, smoothstep(50.0, 90.0, -p.z)), -p.z / 100.0, 0.0, 1.0);
}`;

export const BLUR_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tAO; uniform vec2 uDir;
void main() {
  vec2 c = textureLod(tAO, vUv, 0.0).rg; float s = c.r, w = 1.0;
  for (int i = -3; i <= 3; i++) { if (i == 0) continue; vec2 q = textureLod(tAO, vUv + uDir * float(i), 0.0).rg; float k = exp(-float(i * i) * 0.12) * max(0.0, 1.0 - abs(q.g - c.g) / (0.0025 + c.g * 0.04)); s += q.r * k; w += k; }
  gl_FragColor = vec4(s / w, c.g, 0.0, 1.0);
}`;

/** 13 taps down; the first step also tames single very bright pixels */
export const DOWN_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc; uniform vec2 uPx, uScale; uniform float uFirst, uExposure;
vec3 s(vec2 o) {
  // clamped from below too: one broken pixel must not spread over the picture
  vec3 c = min(max(textureLod(tSrc, (vUv * uScale) + o * uPx, 0.0).rgb, vec3(0.0)), vec3(400.0));
  if (uFirst > 0.5) { c *= uExposure; float l = max(c.r, max(c.g, c.b)); c *= smoothstep(0.85, 2.6, l); c /= 1.0 + 0.12 * l; }
  return c;
}
void main() {
  vec3 c = s(vec2(0)) * 0.125 + (s(vec2(-1, -1)) + s(vec2(1, -1)) + s(vec2(-1, 1)) + s(vec2(1, 1))) * 0.125;
  c += (s(vec2(-2, 0)) + s(vec2(2, 0)) + s(vec2(0, -2)) + s(vec2(0, 2))) * 0.0625 + (s(vec2(-2, -2)) + s(vec2(2, -2)) + s(vec2(-2, 2)) + s(vec2(2, 2))) * 0.03125;
  gl_FragColor = vec4(max(c, vec3(0.0)), 1.0);
}`;
export const UP_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc; uniform vec2 uPx; uniform float uGain;
vec3 s(float x, float y) { return textureLod(tSrc, vUv + vec2(x, y) * uPx, 0.0).rgb; }
void main() {
  vec3 c = s(0., 0.) * 4.0 + (s(-1., 0.) + s(1., 0.) + s(0., -1.) + s(0., 1.)) * 2.0 + s(-1., -1.) + s(1., -1.) + s(-1., 1.) + s(1., 1.);
  gl_FragColor = vec4(c / 16.0 * uGain, 1.0);
}`;

/** one gather pass over a golden-angle disc; blurred things in front bleed over, sharp ones do not */
export const DOF_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc; uniform vec2 uPx; uniform float uFocus, uAperture;
${DEPTH}
float coc(float z) { return clamp(abs(1.0 / uFocus - 1.0 / z) * uAperture, 0.0, 22.0); }
void main() {
  float z = viewZ(vUv), c = coc(z);
  vec3 col = textureLod(tSrc, vUv * uScale, 0.0).rgb; float tot = 1.0, r = 0.6;
  for (int i = 0; i < 110 && r < 22.0; i++) {
    float a = float(i) * 2.39996323; vec2 q = vUv + vec2(cos(a), sin(a)) * uPx * r;
    q = clamp(q, vec2(0.001), vec2(0.999));
    float zs = viewZ(q), cs = coc(zs);
    if (zs > z) cs = min(cs, c * 2.0);
    vec3 s = min(textureLod(tSrc, q * uScale, 0.0).rgb, vec3(60.0));
    col += mix(col / tot, s, smoothstep(r - 0.6, r + 0.6, cs)); tot += 1.0;
    r += 1.1 / r + 0.02;
  }
  gl_FragColor = vec4(col / tot, 1.0);
}`;

export const FINAL_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc, tBloom, tAO;
uniform vec2 uScale, uPx, uLook; uniform float uExposure, uBloom, uAO, uNight, uTime, uSharp;
/* AgX (Troy Sobotka), Benjamin Wrensch's fit, with a firmer contrast look */
vec3 agx(vec3 v) {
  v = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104) * v;
  v = clamp((log2(max(v, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);
  vec3 x2 = v * v, x4 = x2 * x2;
  v = 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + 0.4298 * x2 + 0.1191 * v - 0.00232;
  v = pow(max(v, 0.0), vec3(uLook.x));
  v = mix(vec3(dot(v, vec3(0.2126, 0.7152, 0.0722))), v, uLook.y);
  return mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116) * v;
}
void main() {
  vec2 uv = vUv * uScale;
  vec3 c = textureLod(tSrc, uv, 0.0).rgb;
  // light sharpening against the resolve, limited by the neighbours so nothing rings
  vec3 n = textureLod(tSrc, min(uv + vec2(0.0, uPx.y), uScale - uPx), 0.0).rgb, s = textureLod(tSrc, max(uv - vec2(0.0, uPx.y), uPx), 0.0).rgb;
  vec3 e = textureLod(tSrc, min(uv + vec2(uPx.x, 0.0), uScale - uPx), 0.0).rgb, w = textureLod(tSrc, max(uv - vec2(uPx.x, 0.0), uPx), 0.0).rgb;
  vec3 lo = min(c, min(min(n, s), min(e, w))), hi = max(c, max(max(n, s), max(e, w)));
#ifdef FXAA
  // one-pass edge smoothing for the setting without multisampling
  vec3 W = vec3(0.3, 0.59, 0.11) * uExposure;
  float ln = sqrt(dot(n, W)), ls = sqrt(dot(s, W)), le = sqrt(dot(e, W)), lw = sqrt(dot(w, W)), lc = sqrt(dot(c, W));
  float mx = max(lc, max(max(ln, ls), max(le, lw))), mn = min(lc, min(min(ln, ls), min(le, lw)));
  if (mx - mn > max(0.04, mx * 0.12)) {
    vec2 g = vec2(ln - ls, le - lw); g = vec2(g.x, -g.y); g = g / max(min(abs(g.x), abs(g.y)) + (mx + mn) * 0.06, 1e-3); g = clamp(g, -6.0, 6.0) * uPx;
    vec3 a = 0.5 * (textureLod(tSrc, clamp(uv + g * 0.17, uPx, uScale - uPx), 0.0).rgb + textureLod(tSrc, clamp(uv - g * 0.17, uPx, uScale - uPx), 0.0).rgb);
    vec3 b = a * 0.5 + 0.25 * (textureLod(tSrc, clamp(uv + g * 0.5, uPx, uScale - uPx), 0.0).rgb + textureLod(tSrc, clamp(uv - g * 0.5, uPx, uScale - uPx), 0.0).rgb);
    float lb = sqrt(dot(b, W)); c = lb < mn || lb > mx ? a : b;
  } else
#endif
  c = clamp(c + (4.0 * c - n - s - e - w) * uSharp, lo, hi);
  if (uAO > 0.0) {
    float ao = textureLod(tAO, vUv, 0.0).r;
    // sunlit surfaces keep more of their light: occlusion is about the sky
    float l = dot(c, vec3(0.3, 0.59, 0.11)) * uExposure;
    c *= mix(1.0, ao, uAO * (1.0 - 0.55 * smoothstep(0.25, 1.3, l)));
  }
  c *= uExposure;
  if (uBloom > 0.0) c += textureLod(tBloom, vUv, 0.0).rgb * uBloom;
  vec2 q = vUv - 0.5; c *= 1.0 - 0.38 * smoothstep(0.12, 0.62, dot(q, q));
  // blue hour and night lean cool in the shadows, day a touch warm
  float y = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c *= mix(mix(vec3(0.985, 1.0, 1.02), vec3(1.015, 1.0, 0.975), smoothstep(0.02, 0.6, y)), mix(vec3(0.93, 0.98, 1.1), vec3(1.02, 1.0, 0.97), smoothstep(0.0, 0.3, y)), uNight);
  c = clamp(agx(c), 0.0, 1.0);
  // the curve already answers display-encoded values
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy + uTime * 37.0, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}`;
