/**
 * Daylight on the CPU: single scattering through a real atmosphere (Rayleigh, haze, ozone) plus an
 * isotropic term for light scattered many times, after Hillaire 2020. The result is a small table the
 * sky shader reads, the colour of the sun at the ground, and the ambient light of a street under that sky.
 * One table takes a few milliseconds and changes slowly, so nothing is ever read back from the GPU.
 *
 * Units: the sun above the air is ~10 (irradiance). A white wall at noon comes out near 3.
 */
type V3 = [number, number, number];
const Rg = 6360, Rt = 6460;
const RAY: V3 = [5.802e-3, 13.558e-3, 33.1e-3], OZ: V3 = [0.65e-3, 1.881e-3, 0.085e-3];
const MIE = 5.2e-3, MIE_A = 1.1e-3;
/** sunlight above the air, balanced so that a high sun is neutral white */
export const SUN0: V3 = [10.2, 10.2, 10.6];

export const LUT_W = 40, LUT_H = 40;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/* transmittance from height h (km) towards zenith cosine mu, up to space */
const TW = 64, TH = 24, T = new Float32Array(TW * TH * 3);
const muAt = (i: number) => { const x = (i / (TW - 1)) * 2 - 1; return Math.sign(x) * x * x; };
const hits = (r: number, mu: number) => mu < 0 && r * r * (mu * mu - 1) + Rg * Rg >= 0;
const exitD = (r: number, mu: number, R: number) => -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + R * R));
const dens = (h: number): V3 => [Math.exp(-h / 8), Math.exp(-h / 1.2), Math.max(0, 1 - Math.abs(h - 25) / 15)];
for (let j = 0; j < TH; j++)
  for (let i = 0; i < TW; i++) {
    const h = (j / (TH - 1)) ** 2 * 99.9, r = Rg + h, mu = muAt(i), o = (j * TW + i) * 3;
    if (hits(r, mu)) continue;
    const L = exitD(r, mu, Rt), n = 40;
    let a = 0, b = 0, c = 0;
    for (let k = 0; k < n; k++) { const t = ((k + 0.5) / n) ** 2 * L, dt = ((k + 1) ** 2 - k ** 2) / (n * n) * L, d = dens(Math.sqrt(r * r + t * t + 2 * r * t * mu) - Rg); a += d[0] * dt; b += d[1] * dt; c += d[2] * dt; }
    for (let q = 0; q < 3; q++) T[o + q] = Math.exp(-(a * RAY[q] + b * (MIE + MIE_A) + c * OZ[q]));
  }
const tr = [0, 0, 0];
function trans(h: number, mu: number) {
  const y = Math.sqrt(clamp(h, 0, 99.9) / 99.9) * (TH - 1), x = ((Math.sign(mu) * Math.sqrt(Math.abs(mu)) + 1) / 2) * (TW - 1);
  const j = Math.min(TH - 2, y | 0), i = Math.min(TW - 2, x | 0), fy = y - j, fx = x - i, o = (j * TW + i) * 3;
  for (let q = 0; q < 3; q++) tr[q] = (T[o + q] * (1 - fx) + T[o + 3 + q] * fx) * (1 - fy) + (T[o + TW * 3 + q] * (1 - fx) + T[o + TW * 3 + 3 + q] * fx) * fy;
}

/** colour of the sun at the ground for a given height above the horizon (radians) */
export function sunColour(alt: number): V3 {
  // the disc sinks over about half a degree
  const k = clamp((alt + 0.012) / 0.024, 0, 1);
  trans(0.05, Math.sin(Math.max(alt, -0.004)));
  return [tr[0] * SUN0[0] * k, tr[1] * SUN0[1] * k, tr[2] * SUN0[2] * k];
}

const elevAt = (v: number) => v * v * (Math.PI / 2) - 0.01;
/**
 * Sky table: left half = light with the smooth phase already applied, right half = haze light still to be
 * multiplied by its phase (sharp around the sun). x: azimuth from the sun 0…π, y: √elevation.
 */
export function skyTable(alt: number, out: Float32Array) {
  const ms = Math.sin(alt), cs = Math.cos(alt);
  // light that has bounced around: fades with the sun, bluer when it is low
  const day = clamp((alt + 0.14) / 0.4, 0, 1) ** 1.6, psi = 0.055;
  for (let j = 0; j < LUT_H; j++) {
    const el = elevAt((j + 0.5) / LUT_H), mv = Math.sin(el), cv = Math.cos(el), r0 = Rg + 0.05;
    const L = hits(r0, mv) ? -r0 * mv - Math.sqrt(Math.max(0, r0 * r0 * (mv * mv - 1) + Rg * Rg)) : exitD(r0, mv, Rt);
    for (let i = 0; i < LUT_W; i++) {
      const az = ((i + 0.5) / LUT_W) * Math.PI, cosT = clamp(ms * mv + cs * cv * Math.cos(az), -1, 1), pr = (3 / (16 * Math.PI)) * (1 + cosT * cosT);
      let a = 0, b = 0, c = 0, r = 0, g = 0, l = 0, mr = 0, mg = 0, ml = 0;
      const n = 18;
      for (let k = 0; k < n; k++) {
        const t = ((k + 0.5) / n) ** 2 * L, dt = (((k + 1) ** 2 - k ** 2) / (n * n)) * L;
        const R = Math.sqrt(r0 * r0 + t * t + 2 * r0 * t * mv), h = R - Rg, d = dens(h);
        a += d[0] * dt; b += d[1] * dt; c += d[2] * dt;
        // sun's zenith angle where the ray is now: the earth curves away
        const mu = (r0 * ms + t * cosT) / R;
        if (hits(R, mu)) tr[0] = tr[1] = tr[2] = 0; else trans(h, mu);
        const e0 = Math.exp(-(a * RAY[0] + b * (MIE + MIE_A) + c * OZ[0])) * dt, e1 = Math.exp(-(a * RAY[1] + b * (MIE + MIE_A) + c * OZ[1])) * dt, e2 = Math.exp(-(a * RAY[2] + b * (MIE + MIE_A) + c * OZ[2])) * dt;
        const m = psi * day * Math.exp(-h / 30);
        r += e0 * (d[0] * RAY[0] * (tr[0] * pr + m) + d[1] * MIE * m); g += e1 * (d[0] * RAY[1] * (tr[1] * pr + m) + d[1] * MIE * m); l += e2 * (d[0] * RAY[2] * (tr[2] * pr + m) + d[1] * MIE * m);
        mr += e0 * d[1] * MIE * tr[0]; mg += e1 * d[1] * MIE * tr[1]; ml += e2 * d[1] * MIE * tr[2];
      }
      const o = (j * LUT_W * 2 + i) * 4, p = o + LUT_W * 4;
      out[o] = r * SUN0[0]; out[o + 1] = g * SUN0[1]; out[o + 2] = l * SUN0[2]; out[o + 3] = 1;
      out[p] = mr * SUN0[0]; out[p + 1] = mg * SUN0[1]; out[p + 2] = ml * SUN0[2]; out[p + 3] = 1;
    }
  }
}
/** haze phase (Cornette-Shanks); the shader has the same line */
export const phaseM = (c: number) => { const g = 0.76; return ((3 / (8 * Math.PI)) * ((1 - g * g) * (1 + c * c))) / ((2 + g * g) * (1 + g * g - 2 * g * c) ** 1.5); };

/** read the table: elevation and azimuth from the sun in radians */
export function skyAt(lut: Float32Array, el: number, az: number, alt: number, out: V3): V3 {
  const y = clamp(Math.sqrt(Math.max(0, (el + 0.01) / (Math.PI / 2))) * LUT_H - 0.5, 0, LUT_H - 1.001), x = clamp((Math.abs(az) / Math.PI) * LUT_W - 0.5, 0, LUT_W - 1.001);
  const j = y | 0, i = x | 0, fy = y - j, fx = x - i, W = LUT_W * 2;
  const ph = phaseM(clamp(Math.sin(alt) * Math.sin(el) + Math.cos(alt) * Math.cos(el) * Math.cos(az), -1, 1));
  for (let q = 0; q < 3; q++) {
    const s = (o: number) => (lut[o + q] * (1 - fx) + lut[o + 4 + q] * fx) * (1 - fy) + (lut[o + W * 4 + q] * (1 - fx) + lut[o + W * 4 + 4 + q] * fx) * fy;
    const o = (j * W + i) * 4;
    out[q] = s(o) + s(o + LUT_W * 4) * ph;
  }
  return out;
}

/** what the lower part of a street's surroundings sends back: lit walls and ground, one value each */
export function bounce(lut: Float32Array, sun: V3, alt: number, snow: number): { ground: V3; wall: V3; sky: V3 } {
  const c: V3 = [0, 0, 0], sky: V3 = [0, 0, 0], n = 60;
  for (let k = 0; k < n; k++) {
    const mu = (k + 0.5) / n, az = (k * 2.399963) % (Math.PI * 2);
    skyAt(lut, Math.asin(mu), az > Math.PI ? 2 * Math.PI - az : az, alt, c);
    for (let q = 0; q < 3; q++) sky[q] += (c[q] * mu * 2 * Math.PI) / n;
  }
  const s = Math.max(0, Math.sin(alt)), cz = Math.cos(alt);
  const gA: V3 = [0.17 + 0.5 * snow, 0.16 + 0.52 * snow, 0.14 + 0.56 * snow], wA: V3 = [0.32, 0.25, 0.2];
  return {
    sky,
    // half of the ground and a third of the walls are in the sun on average; low sun reaches less
    ground: [0, 1, 2].map((q) => (gA[q] * (sun[q] * s * 0.5 + sky[q] * 0.75)) / Math.PI) as V3,
    wall: [0, 1, 2].map((q) => (wA[q] * (sun[q] * cz * 0.22 * clamp(alt / 0.35, 0, 1) + sky[q] * 0.42 + sun[q] * s * 0.06)) / Math.PI) as V3,
  };
}

/** night sky glow over the city: deep blue above, sodium and LED haze low down */
export const nightSky = (el: number, night: number, out: V3) => {
  const h = Math.exp(-Math.max(0, el) * 3.2);
  out[0] += night * (0.0042 + 0.024 * h); out[1] += night * (0.0068 + 0.0185 * h); out[2] += night * (0.0165 + 0.0175 * h);
};

/**
 * Ambient light as nine spherical-harmonic colours already convolved with the cosine lobe:
 * irradiance(n) = c0 + c1 y + c2 z + c3 x + c4 xy + c5 yz + c6 (3z²−1) + c7 xz + c8 (x²−y²).
 * The world a rider sees is a street: below ~35° most of the sky is walls.
 */
export function ambientSH(lut: Float32Array, alt: number, az: number, st: { ground: V3; wall: V3 }, night: number, cloud: number, sun: V3, out: Float32Array) {
  out.fill(0);
  const N = 256, c: V3 = [0, 0, 0], w = (4 * Math.PI) / N, A0 = Math.PI, A1 = (2 * Math.PI) / 3, A2 = Math.PI / 4;
  for (let k = 0; k < N; k++) {
    const y = 1 - (2 * (k + 0.5)) / N, r = Math.sqrt(1 - y * y), t = k * 2.39996323;
    // three.js axes: x east, −z north; azimuth clockwise from north
    const x = r * Math.sin(t), z = -r * Math.cos(t), el = Math.asin(y);
    if (el < 0) { c[0] = st.ground[0]; c[1] = st.ground[1]; c[2] = st.ground[2]; if (night > 0) { c[0] += 0.012 * night; c[1] += 0.0095 * night; c[2] += 0.007 * night; } } else {
      let d = Math.abs(t - az) % (Math.PI * 2);
      if (d > Math.PI) d = Math.PI * 2 - d;
      skyAt(lut, el, d, alt, c);
      const cl = cloud * 0.5, cb = Math.max(0, Math.sin(alt) + 0.12) * 0.13;
      for (let q = 0; q < 3; q++) c[q] = c[q] * (1 - cl) + cl * (c[q] * 0.7 + sun[q] * cb);
      nightSky(el, night, c);
      const wall = clamp((0.62 - el) / 0.25, 0, 1) * 0.6;
      for (let q = 0; q < 3; q++) c[q] += (st.wall[q] + [0.022, 0.016, 0.01][q] * night - c[q]) * wall;
    }
    for (let q = 0; q < 3; q++) {
      const L = c[q] * w;
      out[q] += L * 0.282095 * 0.282095 * A0;
      const a = L * 0.488603 * 0.488603 * A1; out[3 + q] += a * y; out[6 + q] += a * z; out[9 + q] += a * x;
      const b = L * 1.092548 * 1.092548 * A2; out[12 + q] += b * x * y; out[15 + q] += b * y * z; out[21 + q] += b * x * z;
      out[18 + q] += L * 0.315392 * 0.315392 * A2 * (3 * z * z - 1); out[24 + q] += L * 0.546274 * 0.546274 * A2 * (x * x - y * y);
    }
  }
}
