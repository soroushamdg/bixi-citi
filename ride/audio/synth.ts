/**
 * Every sound of the ride, made from arithmetic: nothing is downloaded and nothing is sampled.
 * Runs in synth.worker.ts; pure, so tests render it in Node. Loops come out at −20 dBFS RMS with
 * no seam, one-shots at −2 dBFS peak: the mixer (engine.ts) sets how loud things are.
 */
import { TAU, Biquad, between, filter, glide, levelLoop, levelShot, mix, noiseLoop, ping, pink, puff, rngFrom, seam, swell, white, type Rng } from "./dsp";

export const RATE = 32000;
const S = RATE;
type Make = (r: Rng) => Float32Array;
const loop = (sec: number, f: (n: number, r: Rng) => Float32Array): Make => (r) => levelLoop(f(Math.round(sec * S), r));
const shot = (sec: number, f: (o: Float32Array, r: Rng) => void): Make => (r) => { const o = new Float32Array(Math.round(sec * S)); f(o, r); return levelShot(o, S); };
/** random grains along a ring; loudness is log-normal, as with real stones and leaves */
function grains(n: number, r: Rng, perSec: number, f: (at: number, a: number) => void) {
  for (let k = Math.round((n / S) * perSec); k > 0; k--) f(Math.floor(r() * n), Math.exp(between(r, -2.4, 0.5) + between(r, -0.8, 0.8)));
}
const band = (n: number, r: Rng, lo: number, hi: number) => noiseLoop(n, S, r, (x) => filter(filter(x, "hp", lo, 0.7, S), "lp", hi, 0.7, S));

/* ---------- tyres: recorded "at" 5 m/s, played faster or slower ---------- */
const tyres: Record<string, Make> = {
  "tyre.asphalt": loop(5, (n, r) => {
    const o = mix(band(n, r, 90, 420), band(n, r, 500, 1700), 0.5);
    mix(o, band(n, r, 2200, 5200), 0.1);
    grains(n, r, 30, (at, a) => ping(o, at, between(r, 900, 2600), 0.0016, a * 0.18, S));
    return o;
  }),
  "tyre.concrete": loop(5, (n, r) => {
    const o = mix(band(n, r, 120, 600), band(n, r, 900, 2600), 0.42);
    grains(n, r, 45, (at, a) => ping(o, at, between(r, 1400, 3400), 0.0012, a * 0.16, S));
    return o;
  }),
  // setts about 14 cm apart: 36 knocks a second, uneven, and the bike's basket and guards answering
  "tyre.cobble": loop(4, (n, r) => {
    const o = mix(new Float32Array(n), band(n, r, 80, 900), 0.22), N = 36 * 4;
    for (let k = 0; k < N; k++) {
      const at = Math.floor(((k + between(r, -0.3, 0.3) + 1) / N) * n) % n, a = between(r, 0.35, 1);
      ping(o, at, between(r, 75, 130), 0.014, a, S);
      ping(o, at, between(r, 240, 420), 0.007, a * 0.4, S);
      puff(o, at, between(r, 900, 1900), 1, 0.0008, 0.005, a * 0.35, r, S);
      if (r() < 0.22) for (const f of [1870, 2930, 4110]) ping(o, at, f * between(r, 0.98, 1.02), 0.018, a * 0.07, S);
    }
    return o;
  }),
  "tyre.gravel": loop(5, (n, r) => {
    const o = mix(new Float32Array(n), band(n, r, 150, 1200), 0.3);
    grains(n, r, 330, (at, a) => puff(o, at, between(r, 1300, 6500), 2.2, 0.0004, between(r, 0.0015, 0.006), a * 0.5, r, S));
    grains(n, r, 26, (at, a) => ping(o, at, between(r, 380, 900), 0.006, a * 0.35, S));
    return o;
  }),
  "tyre.grass": loop(5, (n, r) => {
    const o = band(n, r, 110, 520), w = band(n, r, 1400, 4200), g = swell(n, r, [9, 14, 23]);
    for (let i = 0; i < n; i++) o[i] = o[i] * 0.8 + w[i] * 0.35 * (0.4 + g(i));
    return o;
  }),
  // Mount Royal's forest floor: packed earth, twigs, a few stones
  "tyre.forest": loop(5, (n, r) => {
    const o = band(n, r, 80, 460);
    grains(n, r, 90, (at, a) => puff(o, at, between(r, 900, 3600), 1.6, 0.0006, between(r, 0.002, 0.009), a * 0.32, r, S));
    grains(n, r, 5, (at, a) => ping(o, at, between(r, 700, 1500), 0.004, a * 0.7, S));
    return o;
  }),
  "over.leaves": loop(6, (n, r) => {
    const o = mix(new Float32Array(n), band(n, r, 2300, 7000), 0.13);
    grains(n, r, 260, (at, a) => puff(o, at, between(r, 2400, 8500), 1.4, 0.0006, between(r, 0.002, 0.012), a * 0.5, r, S));
    grains(n, r, 14, (at, a) => puff(o, at, between(r, 1100, 2600), 1.2, 0.004, 0.03, a * 0.35, r, S));
    return o;
  }),
  // packed snow: a low crumple with the dry squeak of cold crystals giving way in small runs
  "over.snow": loop(6, (n, r) => {
    const o = mix(new Float32Array(n), band(n, r, 130, 700), 0.4);
    grains(n, r, 34, (at) => {
      const f = between(r, 700, 2100), m = 3 + Math.floor(r() * 7);
      for (let k = 0; k < m; k++) puff(o, (at + Math.floor(k * between(r, 0.004, 0.009) * S)) % n, f * between(r, 0.85, 1.2), 3, 0.001, 0.004, 0.55 * between(r, 0.3, 1), r, S);
    });
    return o;
  }),
  "tyre.skid": loop(3, (n, r) => {
    const o = band(n, r, 260, 1400), g = swell(n, r, [31, 47, 78]), hi = band(n, r, 1600, 4800);
    for (let i = 0; i < n; i++) o[i] = (o[i] + hi[i] * 0.35) * (0.45 + 0.8 * g(i));
    for (let i = 0; i < n; i++) o[i] += 0.03 * Math.sin((TAU * Math.round((640 * n) / S) * i) / n + 2.2 * g(i));
    return o;
  }),
};

/* ---------- the machine ---------- */
/** harmonics that fit the loop exactly */
const tone = (o: Float32Array, hz: number, a: number, am?: (i: number) => number) => {
  const n = o.length, w = (TAU * Math.round((hz * n) / S)) / n, p = hz * 7.13;
  for (let i = 0; i < n; i++) o[i] += a * Math.sin(w * i + p) * (am ? am(i) : 1);
};
const bike: Record<string, Make> = {
  // one crank turn a second: 32 links pass, with a soft belt-like whirr under them
  "bike.chain": loop(4, (n, r) => {
    const o = mix(new Float32Array(n), band(n, r, 1600, 4200), 0.05), N = 32 * 4;
    for (let k = 0; k < N; k++) {
      const at = Math.floor(((k + between(r, -0.12, 0.12) + 1) / N) * n) % n, a = (k % 2 ? 0.7 : 1) * between(r, 0.6, 1) * (0.75 + 0.25 * Math.cos((k / 16) * TAU));
      puff(o, at, between(r, 2500, 3600), 2.5, 0.001, 0.004, a, r, S);
      ping(o, at, 1150, 0.005, a * 0.1, S);
    }
    return o;
  }),
  "bike.motor": loop(3, (n, r) => {
    const o = new Float32Array(n), g = swell(n, r, [5, 11]);
    tone(o, 210, 0.5); tone(o, 420, 0.34); tone(o, 630, 0.1);
    tone(o, 1260, 0.3, (i) => 0.7 + 0.3 * g(i)); tone(o, 1272, 0.16); tone(o, 2520, 0.09);
    return mix(o, band(n, r, 900, 2400), 0.06);
  }),
  "bike.squeal": loop(3, (n, r) => {
    const o = new Float32Array(n), g = swell(n, r, [17, 29, 61]);
    tone(o, 940, 0.5, g); tone(o, 1880, 0.45, (i) => 1 - 0.7 * g(i)); tone(o, 2836, 0.28, g); tone(o, 3790, 0.1);
    tone(o, 952, 0.25);
    return mix(o, band(n, r, 500, 3200), 0.25);
  }),
  "bike.wind": loop(8, (n, r) => {
    const o = noiseLoop(n, S, r, (x) => filter(filter(x, "hp", 60, 0.7, S), "lp", 900, 0.6, S), pink), g = swell(n, r, [3, 5, 11, 19]);
    for (let i = 0; i < n; i++) o[i] *= 0.6 + 0.7 * g(i);
    return o;
  }),
};
for (let k = 0; k < 4; k++)
  bike[`bike.tick${k}`] = shot(0.03, (o, r) => {
    ping(o, 0, 3300 + k * 130, 0.0022, 1, S, false); ping(o, 0, 5400 - k * 90, 0.0013, 0.6, S, false);
    puff(o, 0, 4200, 1, 0.0002, 0.001, 0.5, r, S, false);
  });
const metal = (o: Float32Array, at: number, a: number, fs: number[], d: number, r: Rng) => { for (const f of fs) ping(o, at, f * between(r, 0.98, 1.02), d * between(r, 0.6, 1.2), (a * 0.8) / Math.sqrt(fs.length), S, false); };
const secs = (t: number) => Math.floor(t * S);
/** a small struck cup: partials of a thin shell, each split in two so it shimmers */
const cup = (o: Float32Array, at: number, f: number, a: number) => {
  const P: Array<[number, number, number]> = [[1, 1, 0.42], [2.03, 0.5, 0.26], [2.76, 0.62, 0.3], [4.1, 0.3, 0.14], [5.42, 0.26, 0.1], [7.9, 0.12, 0.04]];
  for (const [k, g, d] of P) { ping(o, at, f * k, d, g * a * 0.6, S, false); ping(o, at, f * k * 1.0028, d * 0.9, g * a * 0.4, S, false); }
};
const thud = (o: Float32Array, at: number, f: number, d: number, a: number) => glide(o, at, [[0, f * 1.8, 0], [0.004, f * 1.6, a], [d * 0.4, f, a * 0.5], [d, f * 0.8, 0]], [1, 0.25], S);

const events: Record<string, Make> = {
  "bell": shot(1.7, (o, r) => { puff(o, 0, 5200, 1, 0.0002, 0.002, 0.3, r, S, false); cup(o, 0, 1865, 1); cup(o, secs(0.13), 1865, 0.72); }),
  "gear": shot(0.16, (o, r) => { metal(o, 0, 0.7, [1700, 3100, 4700], 0.006, r); metal(o, secs(0.045), 1, [980, 2250, 3900], 0.009, r); puff(o, secs(0.045), 2600, 1, 0.0005, 0.006, 0.5, r, S, false); }),
  "hop": shot(0.35, (o, r) => { puff(o, 0, 480, 0.8, 0.03, 0.05, 0.9, r, S, false); metal(o, secs(0.02), 0.25, [640, 1480, 2650], 0.02, r); metal(o, secs(0.07), 0.16, [820, 1930], 0.018, r); }),
  "land": shot(0.6, (o, r) => {
    thud(o, 0, 62, 0.16, 1); puff(o, 0, 700, 0.7, 0.001, 0.03, 0.6, r, S, false);
    for (let k = 0; k < 6; k++) metal(o, secs(0.012 + k * between(r, 0.02, 0.04)), 0.5 * Math.pow(0.7, k), [510, 1240, 2070, 3350], 0.03, r);
  }),
  "kerb": shot(0.34, (o, r) => {
    for (const [t, a] of [[0, 1], [0.1, 0.8]]) { thud(o, secs(t), 85, 0.09, a); puff(o, secs(t), 850, 0.8, 0.0008, 0.012, a * 0.45, r, S, false); metal(o, secs(t + 0.008), a * 0.22, [720, 1630, 2890], 0.022, r); }
  }),
  "slab": shot(0.08, (o, r) => { ping(o, 0, 130, 0.011, 1, S, false); puff(o, 0, 1100, 0.9, 0.0006, 0.005, 0.5, r, S, false); }),
  "crash": shot(1.5, (o, r) => {
    thud(o, 0, 70, 0.2, 1); puff(o, 0, 1300, 0.6, 0.001, 0.07, 1, r, S, false);
    let t = 0.01;
    for (let k = 0; k < 15 && t < 1.1; k++) { metal(o, secs(t), 0.9 * Math.pow(0.82, k), [between(r, 380, 620), between(r, 900, 1500), between(r, 1900, 2700), between(r, 3200, 5200)], 0.05, r); t += between(r, 0.03, 0.12); }
    for (let k = 0; k < 12; k++) puff(o, secs(0.55 + k * 0.045 * (1 + k * 0.03)), 3600, 3, 0.0004, 0.002, 0.22 * (1 - k / 13), r, S, false);
  }),
  "dock": shot(0.75, (o, r) => {
    puff(o, 0, 1900, 1.2, 0.02, 0.02, 0.18, r, S, false);
    thud(o, secs(0.07), 95, 0.13, 1); metal(o, secs(0.07), 1, [430, 1010, 1790, 2960], 0.05, r);
    metal(o, secs(0.17), 0.7, [780, 1690, 3300], 0.02, r); thud(o, secs(0.17), 140, 0.06, 0.5);
  }),
  "release": shot(0.5, (o, r) => { metal(o, 0, 0.8, [890, 1900, 3500], 0.014, r); thud(o, secs(0.06), 120, 0.08, 0.8); metal(o, secs(0.06), 0.8, [520, 1230, 2400], 0.04, r); puff(o, secs(0.1), 1500, 1, 0.04, 0.05, 0.2, r, S, false); }),
  "beep.ok": shot(0.34, (o) => { for (const [t, f] of [[0, 1480], [0.13, 1976]]) glide(o, secs(t), [[0, f, 0], [0.006, f, 1], [0.085, f, 0.9], [0.1, f, 0]], [1, 0, 0.12], S); }),
  "beep.go": shot(0.42, (o) => { for (const t of [0, 0.11, 0.22]) glide(o, secs(t), [[0, 1760, 0], [0.005, 1760, 1], [0.055, 1760, 0.9], [0.07, 1760, 0]], [1, 0, 0.12], S); }),
};

/* ---------- on the street ---------- */
const reeds = [1, 0.8, 0.75, 0.5, 0.42, 0.3, 0.22, 0.16, 0.1];
const horn = (fs: number[], d: number): Make => shot(d + 0.06, (o, r) => {
  for (const f of fs) glide(o, 0, [[0, f * 0.97, 0], [0.025, f, 1], [d - 0.03, f, 0.95], [d + 0.03, f * 0.985, 0]], reeds, S);
  puff(o, 0, 1500, 1, 0.01, d / 3, 0.2, r, S, false);
  filter(filter(o, "bp", 1100, 0.4, S), "lp", 4500, 0.7, S);
});
/** combustion: `fire` pulses a second, each a damped thump through the exhaust */
const engine = (sec: number, fire: number, body: number, clatter: number): Make => loop(sec, (n, r) => {
  const o = mix(new Float32Array(n), band(n, r, 60, 380), 0.12), N = Math.round(fire * sec);
  for (let k = 0; k < N; k++) {
    const at = Math.floor(((k + between(r, -0.03, 0.03) + 1) / N) * n) % n, a = [1, 0.86, 0.94, 0.82][k % 4] * between(r, 0.9, 1.05);
    ping(o, at, body, 0.011, a, S); ping(o, at, body * 2.7, 0.005, a * 0.35, S);
    if (clatter) puff(o, at, between(r, 1100, 2300), 1.8, 0.0006, 0.004, a * clatter, r, S);
  }
  return o;
});
const street: Record<string, Make> = {
  "car.engine": engine(3, 74, 98, 0.03),
  "bus.engine": engine(3, 48, 72, 0.3),
  "car.ev": loop(3, (n, r) => { const o = band(n, r, 200, 900); tone(o, 330, 0.12); tone(o, 495, 0.09); tone(o, 1480, 0.03); return o; }),
  "car.tyres": loop(4, (n, r) => { const o = mix(band(n, r, 350, 1500), band(n, r, 80, 300), 0.6), g = swell(n, r, [3, 7]); for (let i = 0; i < n; i++) o[i] *= 0.85 + 0.3 * g(i); return o; }),
  "honk.car": horn([405, 510], 0.42),
  "honk.bus": horn([311, 370], 0.7),
  "honk.truck": horn([185, 233, 277], 0.9),
  // a bird-like chirp: which way it is safe to cross, for people who cannot see the signal
  "signal": shot(0.24, (o) => { glide(o, 0, [[0, 2750, 0], [0.012, 2700, 1], [0.12, 1450, 0.7], [0.15, 1350, 0]], [1, 0.12], S); }),
  // our own three notes, down a third and up a fourth, on soft bars; not the transit operator's
  "metro.chime": shot(2.6, (o) => { [[0, 659.3], [0.36, 554.4], [0.72, 740]].forEach(([t, f]) => { ping(o, secs(t), f, 0.5, 1, S, false); ping(o, secs(t), f * 3.98, 0.1, 0.16, S, false); ping(o, secs(t), f * 2, 0.24, 0.12, S, false); }); }),
  "metro.rumble": loop(9, (n, r) => { const o = noiseLoop(n, S, r, (x) => filter(filter(x, "lp", 110, 0.8, S), "hp", 32, 0.7, S)), g = swell(n, r, [1, 2]); for (let i = 0; i < n; i++) o[i] *= 0.15 + g(i) * g(i); return o; }),
  "works": loop(14, (n, r) => {
    const o = mix(new Float32Array(n), engine(2, 58, 120, 0.12)(r), 0.35);
    for (let k = 1; k < 7; k++) mix(o, engine(2, 58, 120, 0.12)(r), 0.35, k * 2 * S);
    for (const t0 of [1.1, 8.3]) for (let k = 0; k < 6; k++) { // hammer on steel
      const at = secs(t0 + k * between(r, 0.43, 0.49));
      puff(o, at, 2300, 1, 0.0004, 0.006, 1.6, r, S); for (const f of [560, 1380, 2470, 3890]) ping(o, at, f * between(r, 0.99, 1.01), 0.05, 0.35, S);
    }
    const saw = band(secs(2.6), r, 1500, 5200); // a cut-off saw biting into concrete
    for (let i = 0; i < saw.length; i++) { const t = i / saw.length; saw[i] = (saw[i] + 0.1 * Math.sin((TAU * (1900 - 500 * Math.sin(t * Math.PI)) * i) / S)) * Math.sin(t * Math.PI) ** 0.5; }
    mix(o, saw, 0.9, secs(4.6));
    for (let k = 0; k < 5; k++) puff(o, secs(11.2 + k * 0.5), 1900, 1.2, 0.01, 0.1, 0.35, r, S); // broadband reversing alarm
    return o;
  }),
};

/** One voice of a crowd: a buzzing source through two moving formants, in syllables. No words. */
function talker(o: Float32Array, r: Rng, f0: number, a: number) {
  const n = o.length, V = [[730, 1090], [530, 1840], [390, 1990], [440, 1020], [300, 870], [570, 840], [640, 1190]];
  let t = r() * n;
  const end = t + n * 0.93;
  let ph = 0;
  while (t < end) {
    const syl = 3 + Math.floor(r() * 9);
    for (let s = 0; s < syl && t < end; s++) {
      const len = Math.floor(between(r, 0.09, 0.23) * S), v = V[Math.floor(r() * V.length)], sc = f0 > 160 ? 1.15 : 1;
      const A = new Biquad("bp", v[0] * sc, 6, S), B = new Biquad("bp", v[1] * sc, 9, S), f = f0 * (1.12 - (0.25 * s) / syl) * between(r, 0.94, 1.08), g = a * between(r, 0.5, 1);
      for (let i = 0; i < len; i++) {
        ph = (ph + f / S) % 1;
        const x = (1 - 2 * ph) * 0.8 + (r() - 0.5) * 0.25, e = Math.sin((i / len) * Math.PI);
        o[(Math.floor(t) + i) % n] += (A.tick(x) + B.tick(x) * 0.6) * e * g;
      }
      if (r() < 0.3) puff(o, Math.floor(t) % n, between(r, 3200, 5200), 1.5, 0.01, 0.02, a * 0.12, r, S); // a consonant
      t += len * between(r, 0.8, 1.05);
    }
    t += between(r, 0.3, 1.6) * S;
  }
}

/* ---------- beds ---------- */
const beds: Record<string, Make> = {
  "bed.traffic": loop(14, (n, r) => {
    const o = noiseLoop(n, S, r, (x) => filter(filter(x, "lp", 210, 0.6, S), "hp", 35, 0.7, S), pink), g = swell(n, r, [1, 2, 5]);
    for (let i = 0; i < n; i++) o[i] *= 0.7 + 0.5 * g(i);
    for (let k = 0; k < 7; k++) { // far cars going by
      const len = secs(between(r, 2.5, 5)), x = band(len, r, 260, between(r, 700, 1100));
      for (let i = 0; i < len; i++) x[i] *= Math.sin((i / len) * Math.PI) ** 3;
      mix(o, x, between(r, 0.05, 0.13), Math.floor(((k + r() * 0.7) / 7) * n));
    }
    return o;
  }),
  "bed.leaves": loop(11, (n, r) => {
    const o = band(n, r, 1500, 6200), g = swell(n, r, [1, 3, 4]), f = swell(n, r, [41, 67, 113]);
    for (let i = 0; i < n; i++) o[i] *= (0.12 + g(i) ** 2) * (0.7 + 0.5 * f(i));
    grains(n, r, 60, (at, a) => puff(o, at, between(r, 2600, 7000), 1.6, 0.0008, 0.006, a * 0.3 * (0.1 + g(at) ** 2), r, S));
    return o;
  }),
  "bed.wind": loop(13, (n, r) => {
    const x = pink(n + S, r), B = new Biquad("bp", 300, 1.5, S), C = new Biquad("bp", 700, 6, S), g = swell(n, r, [1, 2, 5]), h = swell(n, r, [2, 3, 7]), o = new Float32Array(n + S);
    for (let i = 0; i < o.length; i++) {
      const u = g(i % n);
      if (i % 64 === 0) { B.tune(180 + 420 * u, 1.3); C.tune(480 + 380 * h(i % n), 7); }
      o[i] = B.tick(x[i]) * (0.25 + u * u) + C.tick(x[i]) * 0.5 * h(i % n) ** 3;
    }
    return seam(o, n);
  }),
  "bed.cafe": loop(12, (n, r) => {
    const o = new Float32Array(n);
    for (let k = 0; k < 11; k++) talker(o, r, k % 2 ? between(r, 175, 235) : between(r, 95, 140), between(r, 0.35, 1));
    filter(o, "lp", 2600, 0.6, S);
    for (let k = 0; k < 9; k++) { const at = Math.floor(r() * n), f = between(r, 2300, 4600); ping(o, at, f, 0.05, 0.14, S); ping(o, at, f * 1.71, 0.03, 0.08, S); }
    return o;
  }),
  "bed.crickets": loop(10, (n, r) => {
    const o = new Float32Array(n);
    for (let c = 0; c < 6; c++) { // field crickets: three pulses, a breath
      const f = between(r, 4200, 4900), per = between(r, 0.42, 0.62), N = Math.round(n / S / per), a = between(r, 0.2, 1);
      for (let k = 0; k < N; k++) for (let p = 0; p < 3; p++)
        glide(o, Math.floor(((k + c / 6) / N) * n + p * 0.034 * S) % n, [[0, f, 0], [0.008, f * 1.01, a], [0.02, f * 0.985, 0]], [1, 0.05], S, 0, 0, true);
    }
    const g = swell(n, r, [330, 330]), q = swell(n, r, [1, 2]); // tree crickets behind them
    tone(o, 3050, 0.12, (i) => g(i) * (0.4 + q(i))); tone(o, 3180, 0.08, (i) => (1 - g(i)) * (1.2 - q(i)));
    return o;
  }),
  "bed.hush": loop(9, (n, r) => { const o = noiseLoop(n, S, r, (x) => filter(filter(x, "lp", 420, 0.5, S), "hp", 60, 0.6, S), pink), g = swell(n, r, [1, 2]); for (let i = 0; i < n; i++) o[i] *= 0.6 + 0.5 * g(i); return o; }),
  "bed.water": loop(11, (n, r) => {
    const o = mix(new Float32Array(n), band(n, r, 180, 900), 0.12);
    for (let k = 0; k < 16; k++) puff(o, Math.floor(((k + r() * 0.8) / 16) * n), between(r, 350, 900), 0.7, between(r, 0.12, 0.35), between(r, 0.12, 0.3), between(r, 0.3, 1), r, S);
    grains(n, r, 9, (at, a) => { const f = between(r, 500, 1300); glide(o, at, [[0, f, 0], [0.01, f * 1.1, a * 0.06], [0.05, f * 1.6, 0]], [1], S, 0, 0, true); });
    return o;
  }),
  // a bar's own band heard through a door: eight bars at 104, written here
  "bar.music": (r) => {
    const beat = 60 / 104, n = Math.round(beat * 32 * S), o = new Float32Array(n), at = (b: number) => Math.floor(b * beat * S) % n;
    const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
    const chords = [[45, 60, 64, 67], [45, 60, 64, 67], [50, 60, 65, 69], [50, 60, 65, 69], [41, 57, 60, 64], [41, 57, 60, 64], [43, 59, 62, 65], [40, 59, 62, 68]];
    chords.forEach((c, b) => {
      const B = b * 4;
      for (const [k, st] of [[0, 0], [1.5, 0], [2, 7], [3, 12], [3.5, 10]]) { const f = hz(c[0] + st - 12); glide(o, at(B + k), [[0, f, 0], [0.01, f, 0.9], [0.18, f, 0.5], [0.34, f, 0]], [1, 0.5, 0.25, 0.1], S, 0, 0, true); }
      for (const k of [0.5, 2.5, 3.25]) for (const m of c.slice(1)) { ping(o, at(B + k), hz(m), 0.16, 0.16, S); ping(o, at(B + k), hz(m) * 2, 0.08, 0.05, S); }
      for (const k of [0, 2, 2.5]) glide(o, at(B + k), [[0, 130, 0], [0.004, 110, 1.1], [0.05, 58, 0.8], [0.2, 45, 0]], [1], S, 0, 0, true);
      for (const k of [1, 3]) puff(o, at(B + k), 1700, 0.6, 0.001, 0.05, 0.5, r, S);
      for (let k = 0; k < 8; k++) puff(o, at(B + k / 2 + (k % 2 ? 0.06 : 0)), 7500, 1.2, 0.0008, k % 2 ? 0.035 : 0.014, 0.16, r, S);
    });
    [[76, 0.5], [74, 1.25], [72, 2], [69, 3.5], [72, 9], [74, 9.75], [77, 10.5], [76, 12], [72, 17], [69, 18.5], [67, 25], [68, 28.5]].forEach(([m, b]) => glide(o, at(b), [[0, hz(m) * 0.98, 0], [0.04, hz(m), 0.3], [0.3, hz(m), 0.22], [0.55, hz(m), 0]], [1, 0.4, 0.3, 0.1], S, 0.006, 5.5, true));
    return levelLoop(o);
  },
};

/* ---------- animals and bells ---------- */
const life: Record<string, Make> = {
  "bird.sparrow": shot(1.7, (o, r) => { for (let t = 0; t < 1.45; t += between(r, 0.17, 0.42)) { const f = between(r, 3300, 4300); glide(o, secs(t), [[0, f, 0], [0.015, f * 1.35, 1], [0.05, f * 0.95, 0.7], [0.09, f * 1.1, 0]], [1, 0.25, 0.08], S); } }),
  "bird.chickadee": shot(1.05, (o) => { glide(o, 0, [[0, 4050, 0], [0.04, 4000, 1], [0.32, 3930, 0.9], [0.38, 3900, 0]], [1, 0.02], S); glide(o, secs(0.46), [[0, 3420, 0], [0.03, 3400, 0.9], [0.4, 3370, 0.8], [0.48, 3350, 0]], [1, 0.02], S, 0.002, 8); }),
  "bird.dee": shot(1.1, (o, r) => { glide(o, 0, [[0, 7000, 0], [0.02, 6200, 0.6], [0.07, 4600, 0]], [1], S); for (let k = 0; k < 4; k++) glide(o, secs(0.17 + k * 0.2), [[0, 3500, 0], [0.02, 3700, 0.8], [0.13, 3550, 0.7], [0.16, 3400, 0]], [0.5, 0.4, 0.1], S, 0.09, 420 + between(r, -20, 20)); }),
  "bird.robin": shot(2.6, (o, r) => { let t = 0; for (let k = 0; k < 6; k++) { const f = between(r, 2100, 2900), u = r() < 0.5 ? 1.25 : 0.8, d = between(r, 0.2, 0.32); glide(o, secs(t), [[0, f, 0], [0.03, f * 1.05, 0.9], [d * 0.5, f * u, 1], [d * 0.8, f, 0.7], [d, f * 1.1, 0]], [1, 0.08], S, 0.02, 23); t += d + between(r, 0.06, 0.2); } }),
  "bird.cardinal": shot(2.1, (o) => { for (let k = 0; k < 6; k++) glide(o, secs(k * 0.31), [[0, 4600, 0], [0.03, 4200, 0.8], [0.14, 2500, 1], [0.22, 2150, 0]], [1, 0.05], S); }),
  "bird.crow": shot(1.7, (o, r) => { for (let k = 0; k < 3; k++) { const t = secs(k * 0.5), f = 560 * between(r, 0.96, 1.04); glide(o, t, [[0, f * 0.8, 0], [0.04, f, 1], [0.2, f * 0.93, 0.8], [0.3, f * 0.75, 0]], [0.5, 0.9, 1, 0.8, 0.5, 0.3], S, 0.12, 74); puff(o, t, 1700, 1.4, 0.03, 0.06, 0.8, r, S, false); } filter(o, "bp", 1500, 0.6, S); }),
  "bird.gull": shot(2.3, (o) => { const n = [0.42, 0.26, 0.24, 0.24, 0.28]; let t = 0; n.forEach((d, k) => { const f = k ? 1080 : 940; glide(o, secs(t), [[0, f * 0.7, 0], [d * 0.2, f * 1.15, 1], [d * 0.6, f, 0.8], [d, f * 0.72, 0]], [0.6, 1, 0.6, 0.35, 0.2], S, 0.018, 46); t += d + 0.09; }); }),
  "squirrel": shot(1.9, (o, r) => { for (let t = 0; t < 1.2; t += between(r, 0.085, 0.13)) { puff(o, secs(t), between(r, 2300, 2900), 2.4, 0.003, 0.012, 1, r, S, false); glide(o, secs(t), [[0, 1500, 0], [0.006, 1900, 0.5], [0.03, 1200, 0]], [1, 0.7, 0.5, 0.3], S); } glide(o, secs(1.3), [[0, 2300, 0], [0.05, 2700, 0.5], [0.38, 1900, 0.4], [0.5, 1700, 0]], [0.6, 0.6, 0.4], S, 0.05, 58); }),
  "wings": shot(1.3, (o, r) => { for (let k = 0; k < 13; k++) { const t = 0.085 * k * (1 + k * 0.012); puff(o, secs(t), between(r, 700, 1200), 0.8, 0.012, 0.014, 0.95 ** k, r, S, false); if (k < 5) puff(o, secs(t + 0.004), 2600, 1, 0.001, 0.004, 0.7, r, S, false); } }),
  // one stroke of a big bronze bell: hum, prime, minor third, fifth, octave
  "church": shot(6.5, (o, r) => { const f = 220; const P: Array<[number, number, number]> = [[0.5, 0.7, 2.2], [1, 0.8, 1.2], [1.19, 0.75, 1], [1.5, 0.35, 0.7], [2, 1, 0.8], [2.52, 0.3, 0.45], [3.01, 0.35, 0.35], [4.17, 0.25, 0.2], [5.4, 0.15, 0.11]]; for (const [k, a, d] of P) { ping(o, 0, f * k, d, a * 0.6, S, false); ping(o, 0, f * k * 1.0017, d, a * 0.4, S, false); } puff(o, 0, 1500, 0.7, 0.001, 0.02, 0.3, r, S, false); }),
};

/** In the order they are needed: the bike first. */
export const RECIPES: Record<string, Make> = { ...tyres, ...bike, ...events, ...street, ...beds, ...life };
export type SoundName = string;
export function render(name: SoundName): Float32Array {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return RECIPES[name](rngFrom(h));
}
export const LOOPS = Object.keys(RECIPES).filter((k) => /^(tyre|over|bed|bar)\.|^car\.|^bus\.|^works$|rumble|bike\.(chain|motor|squeal|wind)/.test(k));
/** Stereo room: a few hard slaps off façades, then a short tail that darkens. */
export function impulse(sec = 1.4): [Float32Array, Float32Array] {
  const r = rngFrom(77), n = Math.round(sec * S);
  return [0, 1].map((ch) => {
    const x = white(n, r), o = new Float32Array(n);
    let y = 0;
    for (let i = 0; i < n; i++) { const t = i / S, k = 0.55 * Math.exp(-t * 3.2) + 0.04; y += k * (x[i] - y); o[i] = y * Math.exp(-t * 5.2) * Math.min(1, t / 0.02) * 0.5; }
    for (const [t, a] of [[0.017, 0.7], [0.031, 0.55], [0.052, 0.42], [0.083, 0.3], [0.127, 0.2]]) puff(o, secs(t * (ch ? 1.13 : 1)), 1700, 0.5, 0.0003, 0.0012, a * 2, r, S, false);
    let e = 0;
    for (const v of o) e += v * v;
    for (let i = 0; i < n; i++) o[i] /= Math.sqrt(e);
    return o;
  }) as [Float32Array, Float32Array];
}
