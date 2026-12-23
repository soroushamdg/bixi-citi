/** Small signal tools for the sound recipes. Buffers are mono Float32Array; "ring" helpers write past the end into the start, so loops have no seam. */
export type Rng = () => number;
export const TAU = Math.PI * 2;

export function rngFrom(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const between = (r: Rng, a: number, b: number) => a + (b - a) * r();

export function white(n: number, r: Rng): Float32Array {
  const o = new Float32Array(n);
  for (let i = 0; i < n; i++) o[i] = r() * 2 - 1;
  return o;
}
export function pink(n: number, r: Rng): Float32Array {
  const o = new Float32Array(n);
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < n; i++) {
    const w = r() * 2 - 1;
    a = 0.99765 * a + w * 0.099046; b = 0.963 * b + w * 0.2965164; c = 0.57 * c + w * 1.0526913;
    o[i] = (a + b + c + w * 0.1848) * 0.25;
  }
  return o;
}

/** RBJ biquad. */
export class Biquad {
  private b0 = 1; private b1 = 0; private b2 = 0; private a1 = 0; private a2 = 0;
  private x1 = 0; private x2 = 0; private y1 = 0; private y2 = 0;
  constructor(readonly kind: "lp" | "hp" | "bp", f: number, q: number, readonly sr: number) { this.tune(f, q); }
  tune(f: number, q: number) {
    const w = (TAU * Math.min(f, this.sr * 0.47)) / this.sr, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
    if (this.kind === "lp") { this.b1 = (1 - c) / a0; this.b0 = this.b2 = this.b1 / 2; }
    else if (this.kind === "hp") { this.b1 = -(1 + c) / a0; this.b0 = this.b2 = -this.b1 / 2; }
    else { this.b0 = al / a0; this.b1 = 0; this.b2 = -al / a0; }
    this.a1 = (-2 * c) / a0; this.a2 = (1 - al) / a0;
  }
  tick(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}
export function filter(x: Float32Array, kind: "lp" | "hp" | "bp", f: number, q: number, sr: number): Float32Array {
  const b = new Biquad(kind, f, q, sr);
  for (let i = 0; i < x.length; i++) x[i] = b.tick(x[i]);
  return x;
}

/** Make a seamless loop of n samples out of a longer take: its overhang fades, at equal power, into the start. */
export function seam(x: Float32Array, n: number): Float32Array {
  const o = x.slice(0, n), m = x.length - n;
  for (let i = 0; i < m; i++) {
    const k = (i / m) * (Math.PI / 2);
    o[i] = x[i] * Math.sin(k) + x[n + i] * Math.cos(k);
  }
  return o;
}
/** Steady filtered noise as a loop. */
export function noiseLoop(n: number, sr: number, r: Rng, make: (x: Float32Array) => Float32Array, src: typeof white = white): Float32Array {
  return seam(make(src(n + Math.floor(sr * 0.5), r)), n);
}

export function mix(into: Float32Array, x: Float32Array, g = 1, at = 0): Float32Array {
  const n = into.length;
  for (let i = 0; i < x.length; i++) into[(at + i) % n] += x[i] * g;
  return into;
}
/** Multiply by a slow periodic curve: whole cycles per loop keep it seamless. Returns 0…1. */
export function swell(n: number, r: Rng, cycles: number[]): (i: number) => number {
  const ph = cycles.map(() => r() * TAU);
  return (i) => {
    let s = 0;
    for (let k = 0; k < cycles.length; k++) s += Math.sin((i / n) * TAU * cycles[k] + ph[k]);
    return 0.5 + (0.5 * s) / cycles.length;
  };
}

/** A struck resonance: damped sine, 0.4 ms attack. */
export function ping(out: Float32Array, at: number, f: number, decay: number, a: number, sr: number, ring = true) {
  const n = out.length, len = Math.min(Math.floor(decay * 7 * sr), ring ? n : n - at), w = (TAU * f) / sr, k = Math.exp(-1 / (decay * sr)), att = 0.0004 * sr;
  let e = a;
  for (let i = 0; i < len; i++) { out[ring ? (at + i) % n : at + i] += e * Math.sin(w * i) * Math.min(1, i / att); e *= k; }
}
/** A puff of band-passed noise. */
export function puff(out: Float32Array, at: number, f: number, q: number, attack: number, decay: number, a: number, r: Rng, sr: number, ring = true) {
  const n = out.length, len = Math.min(Math.floor((attack + decay * 6) * sr), ring ? n : n - at), b = new Biquad("bp", f, q, sr), k = 1 / Math.sqrt(1 / q + 0.05);
  for (let i = 0; i < len; i++) {
    const t = i / sr, e = t < attack ? t / attack : Math.exp(-(t - attack) / decay);
    out[ring ? (at + i) % n : at + i] += b.tick(r() * 2 - 1) * e * a * k;
  }
}
/** A gliding tone through [time, Hz, level] points, with harmonics; used for birds, horns and chimes. */
export function glide(out: Float32Array, at: number, pts: Array<[t: number, f: number, a: number]>, harm: number[], sr: number, vib = 0, vibHz = 0, ring = false) {
  const n = out.length, T = pts[pts.length - 1][0], len = Math.floor(T * sr);
  let p = 0, k = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    while (k < pts.length - 2 && t > pts[k + 1][0]) k++;
    const [t0, f0, a0] = pts[k], [t1, f1, a1] = pts[k + 1], u = Math.min(1, (t - t0) / (t1 - t0)), s = u * u * (3 - 2 * u);
    p += (TAU * (f0 + (f1 - f0) * u) * (1 + vib * Math.sin(TAU * vibHz * t))) / sr;
    let y = 0;
    for (let h = 0; h < harm.length; h++) if (harm[h]) y += harm[h] * Math.sin(p * (h + 1));
    const j = at + i;
    if (ring || j < n) out[j % n] += y * (a0 + (a1 - a0) * s);
  }
}

export const rms = (x: Float32Array) => { let s = 0; for (const v of x) s += v * v; return Math.sqrt(s / x.length); };
export const peak = (x: Float32Array) => { let p = 0; for (const v of x) p = Math.max(p, Math.abs(v)); return p; };
function scale(x: Float32Array, k: number) { for (let i = 0; i < x.length; i++) x[i] *= k; return x; }
/** Loops: −20 dBFS RMS; rare spikes are rounded off below full scale. */
export function levelLoop(x: Float32Array): Float32Array {
  let m = 0;
  for (const v of x) m += v;
  m /= x.length;
  for (let i = 0; i < x.length; i++) x[i] -= m;
  scale(x, 0.1 / (rms(x) || 1));
  for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > 0.6) x[i] = Math.sign(x[i]) * (0.6 + 0.38 * Math.tanh((a - 0.6) / 0.38)); }
  return x;
}
/** One-shots: peak at −2 dBFS, and the last 8 ms fade so nothing ends in a click. */
export function levelShot(x: Float32Array, sr: number): Float32Array {
  const f = Math.min(x.length, Math.floor(sr * 0.008));
  for (let i = 0; i < f; i++) x[x.length - 1 - i] *= i / f;
  return scale(x, 0.8 / (peak(x) || 1));
}
