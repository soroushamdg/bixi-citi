/**
 * Grows a tree: branches reach for free space inside the species' outline (space colonisation), limbs
 * thicken by the pipe rule, leaf sprays sit on the young wood. Pure arithmetic from a seed, no three.js.
 */
import { SPECIES, STAGES, heightOf, radiusOf, type Species } from "./species";

/** points x, y, z, radius */
export interface Chain { p: number[] }
export interface Spray { x: number; y: number; z: number; dx: number; dy: number; dz: number; nx: number; ny: number; nz: number; size: number; bend: number; open: number; rnd: number }
export interface Grown { sp: Species; kind: number; h: number; r: number; base: number; trunk: number; chains: Chain[]; sprays: Spray[] }

type Rng = () => number;
const rng = (a: number): Rng => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const norm = (v: number[]) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; };
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const TIP = 0.011;

class Skeleton {
  x: number[] = []; y: number[] = []; z: number[] = []; up: number[] = []; r: number[] = [];
  add(x: number, y: number, z: number, up: number) { this.x.push(x); this.y.push(y); this.z.push(z); this.up.push(up); return this.x.length - 1; }
  /** a limb from `from`, as nodes every `step` */
  limb(R: Rng, from: number, dir: number[], len: number, step: number, wobble: number, lift = 0): number {
    let i = from; const d = norm([...dir]);
    for (let n = Math.max(1, Math.round(len / step)); n > 0; n--) {
      d[0] += (R() - 0.5) * wobble; d[1] += (R() - 0.5) * wobble + lift; d[2] += (R() - 0.5) * wobble; norm(d);
      i = this.add(this.x[i] + d[0] * step, this.y[i] + d[1] * step, this.z[i] + d[2] * step, i);
    }
    return i;
  }
  thicken(trunk: number) {
    const n = this.x.length, s = new Float64Array(n), E = 2.35;
    for (let i = n - 1; i >= 0; i--) { if (!s[i]) s[i] = TIP ** E; if (i) s[this.up[i]] += s[i]; }
    const base = s[0] ** (1 / E), k = Math.log(trunk / TIP) / Math.log(base / TIP);
    this.r = Array.from(s, (v) => TIP * (v ** (1 / E) / TIP) ** k);
  }
  chains(): Chain[] {
    const n = this.x.length, kids: number[][] = Array.from({ length: n }, () => []);
    for (let i = 1; i < n; i++) kids[this.up[i]].push(i);
    const out: Chain[] = [], todo: Array<[number, number]> = [[-1, 0]];
    while (todo.length) {
      const [from, first] = todo.pop()!, p: number[] = [];
      if (from >= 0) p.push(this.x[from], this.y[from], this.z[from], this.r[first]);
      let i = first;
      for (;;) {
        p.push(this.x[i], this.y[i], this.z[i], this.r[i]);
        const k = kids[i];
        if (!k.length) break;
        let b = k[0]; for (const c of k) if (this.r[c] > this.r[b]) b = c;
        for (const c of k) if (c !== b) todo.push([i, c]);
        i = b;
      }
      out.push({ p });
    }
    return out;
  }
}
/** drop points that a straight, evenly tapering piece would pass through anyway */
export function simplify(p: number[], tol: number): number[] {
  const n = p.length / 4, keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const go = (a: number, b: number) => {
    let m = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const t = (i - a) / (b - a), d = Math.hypot(p[i * 4] - p[a * 4] - t * (p[b * 4] - p[a * 4]), p[i * 4 + 1] - p[a * 4 + 1] - t * (p[b * 4 + 1] - p[a * 4 + 1]), p[i * 4 + 2] - p[a * 4 + 2] - t * (p[b * 4 + 2] - p[a * 4 + 2])) / (1 + 6 * p[i * 4 + 3]);
      if (d > m) { m = d; at = i; }
    }
    if (m > tol && at > 0) { keep[at] = 1; go(a, at); go(at, b); }
  };
  go(0, n - 1);
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(p[i * 4], p[i * 4 + 1], p[i * 4 + 2], p[i * 4 + 3]);
  return out;
}

export const SPRAYS = 1900;

export function grow(kind: number, stage: number): Grown {
  const sp = SPECIES[kind], dbh = sp.dbh * STAGES[stage], h = heightOf(sp, dbh), r = radiusOf(sp, dbh), trunk = dbh / 200, R = rng(kind * 97 + stage * 13 + 5);
  // young street trees are limbed up to keep the pavement clear
  const base = Math.min(h * 0.4, Math.max(h * sp.base, sp.habit === "stems" || sp.habit === "spruce" ? 0.15 : 1.9 + R() * 0.3));
  const g: Grown = { sp, kind, h, r, base, trunk, chains: [], sprays: [] };
  if (sp.habit === "spruce" || sp.habit === "pine") conifer(g, R); else broadleaf(g, R, stage);
  return g;
}

function broadleaf(g: Grown, R: Rng, stage: number) {
  const { sp, h, r, base } = g, crown = h - base, S = new Skeleton();
  const step = Math.max(0.16, Math.min(0.42, r * 0.055));
  // lobes keep the outline from looking turned on a lathe
  const lobes = Array.from({ length: 5 }, () => [R() * 6.283, R() * 6.283, 1 + Math.floor(R() * 3), 2 + R() * 4]);
  const reach = (az: number, t: number) => { let k = 1; for (const [a, b, m, f] of lobes) k += 0.075 * Math.sin(az * m + a + Math.sin(t * f + b) * 1.4); return sp.outline(Math.max(0, Math.min(1, t))) * r * k; };

  /* trunk and first limbs */
  let i = S.add(0, -0.3, 0, 0);
  const lean = [(R() - 0.5) * 0.06, 1, (R() - 0.5) * 0.06], tips: number[] = [];
  if (sp.habit === "stems") {
    for (let k = 0; k < sp.leaders; k++) { const a = (k / sp.leaders) * 6.283 + R(), t = ((sp.angle * Math.PI) / 180) * (0.4 + R()); tips.push(S.limb(R, i, [Math.cos(a) * Math.sin(t), Math.cos(t), Math.sin(a) * Math.sin(t)], h * (0.35 + R() * 0.2), step, 0.16, 0.02)); }
  } else if (sp.habit === "fork") {
    i = S.limb(R, i, lean, base * (0.9 + R() * 0.15) + 0.3, step, 0.05, 0.02);
    const n = stage ? sp.leaders : Math.min(4, sp.leaders), a0 = R() * 6.283;
    for (let k = 0; k < n; k++) {
      const a = a0 + ((k + (R() - 0.5) * 0.5) / n) * 6.283, t = ((sp.angle * Math.PI) / 180) * (k === 0 ? 0.25 : 0.7 + R() * 0.55), from = Math.max(1, i - Math.floor(R() * Math.min(5, i * 0.25)));
      tips.push(S.limb(R, k ? from : i, [Math.cos(a) * Math.sin(t), Math.cos(t), Math.sin(a) * Math.sin(t)], crown * (0.34 + R() * 0.2), step, 0.13, sp.pull * 0.12));
    }
  } else {
    const t0 = S.limb(R, i, lean, base + 0.3, step, 0.04, 0.02), top = S.limb(R, t0, lean, crown * 0.86, step, 0.07, 0.05);
    let a = R() * 6.283;
    for (let k = 0; k < sp.leaders; k++) {
      const u = k / sp.leaders, at = Math.min(top, t0 + Math.floor((top - t0) * (u * 0.9 + R() * 0.06))), t = (S.y[at] - base) / crown;
      a += 2.4 + (R() - 0.5) * 0.7;
      const el = ((sp.angle * Math.PI) / 180) * (1.12 - 0.4 * u), len = Math.max(0.3, reach(a, t + 0.12) * (0.42 + R() * 0.25));
      S.limb(R, at, [Math.cos(a) * Math.sin(el), Math.cos(el), Math.sin(a) * Math.sin(el)], len, step, 0.12, sp.pull * 0.12);
    }
  }

  /* colonise the crown */
  const want = stage === 0 ? 240 : stage === 1 ? 460 : 700, ax: number[] = [], ay: number[] = [], az: number[] = [];
  for (let tries = 0; ax.length < want && tries < want * 20; tries++) {
    const t = R(), a = R() * 6.283, q = reach(a, t), u = R() ** 0.42;
    if (R() * r > q) continue;
    ax.push(Math.cos(a) * q * u); ay.push(base + t * crown); az.push(Math.sin(a) * q * u);
  }
  const N = ax.length, near = new Int32Array(N).fill(-1), nd = new Float64Array(N).fill(1e9), infl = (r * 0.75) ** 2, kill = (step * 1.9) ** 2;
  let seen = 0;
  const cap = stage === 0 ? 420 : stage === 1 ? 900 : 1500;
  for (let it = 0; it < 90 && S.x.length < cap; it++) {
    const n = S.x.length, first = S.y.findIndex((y) => y > base * 0.85);
    for (; seen < n; seen++) {
      if (seen < first) continue;
      for (let k = 0; k < N; k++) if (nd[k] >= 0) { const d = (ax[k] - S.x[seen]) ** 2 + (ay[k] - S.y[seen]) ** 2 + (az[k] - S.z[seen]) ** 2; if (d < nd[k]) { nd[k] = d; near[k] = seen; } }
    }
    const pull = new Map<number, number[]>();
    for (let k = 0; k < N; k++) {
      if (nd[k] < 0) continue;
      if (nd[k] < kill) { nd[k] = -1; continue; }
      if (nd[k] > infl) continue;
      const m = near[k], l = Math.sqrt(nd[k]); let v = pull.get(m); if (!v) pull.set(m, (v = [0, 0, 0]));
      v[0] += (ax[k] - S.x[m]) / l; v[1] += (ay[k] - S.y[m]) / l; v[2] += (az[k] - S.z[m]) / l;
    }
    if (!pull.size) break;
    for (const [m, v] of pull) {
      norm(v);
      const q = S.up[m], back = norm([S.x[m] - S.x[q], S.y[m] - S.y[q], S.z[m] - S.z[q]]);
      const d = norm([v[0] + back[0] * 0.35 + (R() - 0.5) * 0.3, v[1] + back[1] * 0.35 + sp.pull * 0.6 + (R() - 0.5) * 0.3, v[2] + back[2] * 0.35 + (R() - 0.5) * 0.3]);
      S.add(S.x[m] + d[0] * step, S.y[m] + d[1] * step, S.z[m] + d[2] * step, m);
    }
  }
  /* long limbs sag towards their ends */
  if (sp.sag) for (let k = 1; k < S.x.length; k++) { const q = Math.hypot(S.x[k], S.z[k]) / r; S.y[k] -= sp.sag * (r / sp.r) * q ** 2.4; }
  S.thicken(g.trunk);
  g.chains = S.chains();

  /* sprays on young wood */
  const n = S.x.length, kids = new Uint8Array(n);
  for (let k = 1; k < n; k++) kids[S.up[k]]++;
  const spots: number[] = [];
  const thin = Math.max(0.02, g.trunk * 0.1);
  for (let k = 2; k < n; k++) if (S.y[k] > base * 0.95 && (S.r[k] < thin || !kids[k])) { spots.push(k); if (!kids[k]) spots.push(k, k); }
  const count = Math.round(SPRAYS * sp.dense * (stage === 0 ? 0.42 : stage === 1 ? 0.75 : 1)), size = sp.card * (stage === 0 ? 0.72 : stage === 1 ? 0.88 : 1), cy = base + crown * 0.45;
  for (let k = 0; k < count && spots.length; k++) {
    const m = spots[Math.floor(((k + R()) / count) * spots.length)], q = S.up[m], u = R();
    const x = S.x[q] + (S.x[m] - S.x[q]) * u, y = S.y[q] + (S.y[m] - S.y[q]) * u, z = S.z[q] + (S.z[m] - S.z[q]) * u;
    const b = norm([S.x[m] - S.x[q], S.y[m] - S.y[q], S.z[m] - S.z[q]]), o = norm([x, (y - cy) * 0.6, z]);
    const d = norm([b[0] * 0.6 + o[0] * 0.5 + (R() - 0.5) * 1.5, b[1] * 0.6 + o[1] * 0.4 - sp.hang * (0.3 + R() * 0.9) + (R() - 0.5) * 0.9, b[2] * 0.6 + o[2] * 0.5 + (R() - 0.5) * 1.5]);
    const t = (y - base) / crown, open = Math.min(1, Math.hypot(x, z) / Math.max(0.4, reach(Math.atan2(z, x), t))) * 0.8 + 0.3 * Math.max(0, t - 0.4);
    g.sprays.push(sprayAt(R, x, y, z, d, size * (0.75 + R() * 0.55), 0.35 + R() * 0.5, open, R() < 0.5 ? 1 : 0.15));
  }
}
/** `flat` pulls the blade towards facing the sky, as leaves do */
function sprayAt(R: Rng, x: number, y: number, z: number, d: number[], size: number, bend: number, open: number, flat: number): Spray {
  let s = cross(d, [(R() - 0.5) * 0.8, 1, (R() - 0.5) * 0.8]);
  if (Math.hypot(s[0], s[1], s[2]) < 0.1) s = [1, 0, 0];
  norm(s);
  let n = cross(s, d);
  const roll = (R() - 0.5) * 3.14 * (1.15 - flat), c = Math.cos(roll), q = Math.sin(roll);
  n = norm([n[0] * c + s[0] * q, n[1] * c + s[1] * q, n[2] * c + s[2] * q]);
  if (n[1] < 0) { n[0] = -n[0]; n[1] = -n[1]; n[2] = -n[2]; }
  return { x, y, z, dx: d[0], dy: d[1], dz: d[2], nx: n[0], ny: n[1], nz: n[2], size, bend, open: Math.max(0, Math.min(1, open)), rnd: R() };
}

function conifer(g: Grown, R: Rng) {
  const { sp, h, r, base } = g, spruce = sp.habit === "spruce", tr = [0, -0.3, 0, g.trunk * 1.02];
  const bend = [(R() - 0.5) * 0.3, (R() - 0.5) * 0.3], at = (y: number) => [bend[0] * Math.sin((y / h) * 3), bend[1] * Math.sin((y / h) * 2.4)];
  for (let k = 1; k <= 10; k++) { const y = (k / 10) * h, [x, z] = at(y); tr.push(x, y, z, Math.max(0.012, g.trunk * (1 - y / h) ** 0.9)); }
  g.chains.push({ p: tr });
  const gap = spruce ? Math.max(0.24, h * 0.03) : Math.max(0.4, h * 0.062), size = sp.card * Math.min(1, Math.max(0.55, h / sp.h));
  let a0 = R() * 6.283;
  for (let y = base; y < h * 0.985; y += gap * (0.75 + R() * 0.5)) {
    const t = (y - base) / (h - base), n = spruce ? 7 + Math.floor(R() * 2) : 4 + Math.floor(R() * 2);
    a0 += 0.7;
    for (let k = 0; k < n; k++) {
      const a = a0 + ((k + (R() - 0.5) * 0.45) / n) * 6.283, len = Math.max(0.25, sp.outline(t) * r * (spruce ? 0.78 + R() * 0.32 : 0.45 + R() * 0.65)), [tx, tz] = at(y), ca = Math.cos(a), sa = Math.sin(a);
      // spruce boughs dip and turn up at the end; pine boughs rise
      const dip = spruce ? len * (0.34 - 0.5 * t) : -len * (0.1 + 0.55 * t), rad = Math.max(0.012, g.trunk * 0.24 * (1 - 0.7 * t)), P: number[] = [];
      const yy = (u: number) => y - dip * u + (spruce ? len * 0.22 * u ** 3 : 0);
      const J = 4;
      for (let j = 0; j <= J; j++) { const u = j / J; P.push(tx + ca * len * u, yy(u), tz + sa * len * u, Math.max(0.008, rad * (1 - u * 0.85))); }
      if (len > r * 0.18) g.chains.push({ p: P });
      if (spruce) {
        const m = Math.max(1, Math.round(len / (size * 0.42)));
        for (let j = 0; j < m; j++) for (const s of j === m - 1 ? [0] : [-1, 1]) {
          const u = Math.min(1, (j + 0.35 + R() * 0.4) / m), da = a + s * (0.75 + R() * 0.35), d = norm([Math.cos(da), -0.18 - R() * 0.25 + 0.3 * u, Math.sin(da)]);
          g.sprays.push(sprayAt(R, tx + ca * len * u * 0.94, yy(u), tz + sa * len * u * 0.94, d, size * (0.7 + R() * 0.4) * (1 - 0.25 * u), 0.5, 0.25 + 0.75 * u, 1));
        }
      } else {
        const m = Math.max(2, Math.round(len / 0.42));
        for (let j = 1; j <= m; j++) for (let q = 0; q < 4; q++) {
          const u = 0.25 + 0.75 * (j / m), da = a + (R() - 0.5) * 2.6 * (j === m ? 0.6 : 1), off = 0.5 * (1 - u * 0.5), d = norm([Math.cos(da), 0.25 + R() * 0.7, Math.sin(da)]);
          g.sprays.push(sprayAt(R, tx + ca * len * u + Math.cos(da) * off * R(), yy(u) + R() * 0.12, tz + sa * len * u + Math.sin(da) * off * R(), d, size * (0.7 + R() * 0.5), 0.15, 0.25 + 0.75 * u, 0.3));
        }
      }
    }
  }
  if (spruce) for (let k = 0; k < 5; k++) { const a = k * 1.3, [x, z] = at(h); g.sprays.push(sprayAt(R, x, h - size * 0.75, z, norm([Math.cos(a) * 0.25, 1, Math.sin(a) * 0.25]), size * 0.95, 0, 1, 0)); }
}
