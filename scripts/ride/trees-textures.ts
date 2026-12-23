/**
 * Leaf cards and bark for the ride's trees, composed from CC0 scans.
 *
 *   npx tsx scripts/ride/trees-textures.ts
 *
 * Reads ambientCG leaf sets and Poly Haven barks from .cache/ride/trees (fetched when missing), writes
 *   public/ride/trees/leaves.webp   LAYERS squares stacked vertically: r = leaf detail, g = which leaf (0 = twig), b = coverage
 *   public/ride/trees/bark.webp     BARKS squares stacked vertically: rgb = colour
 *   public/ride/trees/barkh.webp    the same, grey = height
 * The colour of a leaf is decided in the shader: one card serves summer, October and every tree's own tint.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { mulberry } from "../../ride/core/build";
import { BARKS, LAYERS, LEAF_LAYER, TEX } from "../../ride/trees/layers";

const CACHE = ".cache/ride/trees", OUT = "public/ride/trees";
const get = (url: string, to: string) => { if (!existsSync(to)) execFileSync("curl", ["-sfL", "-A", "asset-fetch/1.0", "-o", to, url]); };

/* ---------- sprites ---------- */
interface Sprite { w: number; h: number; a: Float32Array; l: Float32Array; hue: Float32Array }
/** leaf sets and the way their leaves point: degrees to turn so that the stem is at the bottom */
const SETS: Record<string, number> = {
  LeafSet001: 0, LeafSet002: 0, LeafSet004: 0, LeafSet009: 0, LeafSet010: 0, LeafSet012: 90, LeafSet013: 0, LeafSet014: 0,
  LeafSet022: 0, LeafSet023: -90, LeafSet024: 0, LeafSet027: 0, LeafSet029: -90, PineNeedles001: -90,
};
async function sprites(set: string): Promise<Sprite[]> {
  const dir = `${CACHE}/x/${set}`;
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true }); mkdirSync(`${CACHE}/zip`, { recursive: true });
    get(`https://ambientcg.com/get?file=${set}_1K-JPG.zip`, `${CACHE}/zip/${set}.zip`);
    execFileSync("unzip", ["-qoj", `${CACHE}/zip/${set}.zip`, "*.jpg", "-d", dir]);
  }
  const f = (k: string) => `${dir}/${readdirSync(dir).find((n) => n.endsWith(`${k}.jpg`))}`;
  const load = (p: string) => sharp(p).rotate(SETS[set]).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const [c, o] = await Promise.all([load(f("Color")), load(f("Opacity"))]);
  const W = c.info.width, H = c.info.height, cc = c.info.channels, oc = o.info.channels;
  const A = (i: number) => o.data[i * oc] / 255;
  const lab = new Int32Array(W * H), out: Sprite[] = [];
  let id = 0;
  for (let s = 0; s < W * H; s++) {
    if (lab[s] || A(s) < 0.4) continue;
    const st = [s]; lab[s] = ++id;
    let x0 = W, x1 = 0, y0 = H, y1 = 0, n = 0;
    while (st.length) {
      const p = st.pop()!, x = p % W, y = (p / W) | 0;
      n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const X = x + dx, Y = y + dy, q = Y * W + X;
        if (X >= 0 && Y >= 0 && X < W && Y < H && !lab[q] && A(q) >= 0.4) { lab[q] = id; st.push(q); }
      }
    }
    if (n < 900) continue;
    const w = x1 - x0 + 1, h = y1 - y0 + 1, a = new Float32Array(w * h), l = new Float32Array(w * h), hue = new Float32Array(w * h);
    let ml = 0, mh = 0, mn = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = (y + y0) * W + x + x0, i = y * w + x;
      if (lab[p] !== id) continue;
      const r = c.data[p * cc] / 255, g = c.data[p * cc + 1] / 255, b = c.data[p * cc + 2] / 255;
      a[i] = A(p); l[i] = 0.3 * r + 0.6 * g + 0.1 * b; hue[i] = (r - g) / (r + g + 0.05);
      ml += l[i]; mh += hue[i]; mn++;
    }
    ml /= mn; mh /= mn;
    for (let i = 0; i < w * h; i++) { l[i] = a[i] ? l[i] / ml : 1; hue[i] = a[i] ? hue[i] - mh : 0; }
    out.push({ w, h, a, l, hue });
  }
  return out;
}
/** ginkgo has no scan: a fan with fine parallel veins and a notch */
function ginkgo(seed: number): Sprite {
  const R = mulberry(seed), w = 200, h = 200, a = new Float32Array(w * h), l = new Float32Array(w * h).fill(1), hue = new Float32Array(w * h), ph = R() * 9;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (x - 100) / 100, dy = (128 - y) / 128, r = Math.hypot(dx, dy), t = Math.atan2(dx, dy), i = y * w + x;
    const edge = 0.9 + 0.04 * Math.sin(t * 9 + ph) + 0.02 * Math.sin(t * 23) - 0.4 * Math.exp(-((t / 0.07) ** 2));
    if (dy > 0 && Math.abs(t) < 1.15 && r < edge) { a[i] = 1; l[i] = 0.94 + 0.12 * Math.sin(t * 90) + 0.12 * r; hue[i] = (r - 0.6) * 0.1; }
    if (y > 126 && Math.abs(x - 100 - (y - 126) * 0.12) < 2.2) { a[i] = 1; l[i] = 1.1; }
  }
  return { w, h, a, l, hue };
}
function petal(): Sprite {
  const w = 60, h = 60, a = new Float32Array(w * h), l = new Float32Array(w * h).fill(1), hue = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (x - 30) / 29, dy = (y - 30) / 29, r = Math.hypot(dx, dy), t = Math.atan2(dy, dx), i = y * w + x;
    if (r < 0.72 + 0.28 * Math.cos(t * 7)) { a[i] = 1; l[i] = 0.75 + 0.4 * r; }
    if (r < 0.2) { l[i] = 0.5; hue[i] = 0.2; }
  }
  return { w, h, a, l, hue };
}

/* ---------- canvas ---------- */
const S = TEX * 2;
class Canvas {
  l = new Float32Array(S * S).fill(0.6); g = new Float32Array(S * S); a = new Float32Array(S * S);
  needle(x0: number, y0: number, x1: number, y1: number, w: number, shade: number, id: number) {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * S * 1.4), r = w * S;
    for (let k = 0; k <= n; k++) {
      const X = (x0 + ((x1 - x0) * k) / n) * S, Y = (1 - y0 - ((y1 - y0) * k) / n) * S, rr = r * (1 - 0.5 * (k / n));
      for (let j = Math.floor(Y - rr); j <= Y + rr; j++) for (let i = Math.floor(X - rr); i <= X + rr; i++) if (i >= 0 && j >= 0 && i < S && j < S) { const p = j * S + i; this.a[p] = 1; this.g[p] = id; this.l[p] = 0.6 * shade; }
    }
  }
  /** x, y in 0…1 from the bottom left; dir = where the tip points (rad, 0 = up, clockwise); size = length; sx squeezes the blade (turned leaf) */
  leaf(s: Sprite, x: number, y: number, dir: number, size: number, sx: number, shade: number, id: number, lit = 0) {
    const L = size * S, W = (L * s.w) / s.h * sx, c = Math.cos(dir), n = Math.sin(dir), X = x * S, Y = (1 - y) * S, R = Math.ceil(Math.hypot(L, W / 2)) + 1;
    for (let j = Math.max(0, Math.floor(Y - R)); j < Math.min(S, Y + R); j++) for (let i = Math.max(0, Math.floor(X - R)); i < Math.min(S, X + R); i++) {
      const dx = i + 0.5 - X, dy = Y - j - 0.5;
      const along = dx * n + dy * c, across = dx * c - dy * n;
      const u = (across / W + 0.5) * s.w - 0.5, v = (1 - along / L) * s.h - 0.5;
      if (u < 0 || v < 0 || u >= s.w - 1 || v >= s.h - 1) continue;
      const q = (v | 0) * s.w + (u | 0), fu = u % 1, fv = v % 1;
      const bi = (a: Float32Array) => (a[q] * (1 - fu) + a[q + 1] * fu) * (1 - fv) + (a[q + s.w] * (1 - fu) + a[q + s.w + 1] * fu) * fv;
      const al = bi(s.a);
      if (al < 0.5) continue;
      const p = j * S + i;
      this.a[p] = 1;
      this.l[p] = 0.6 * bi(s.l) ** 0.8 * shade * (1 + lit * (across / W));
      this.g[p] = Math.min(1, Math.max(0.12, id + bi(s.hue) * 0.7));
    }
  }
  /** a woody line, tapering */
  twig(x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, shade = 1) {
    const ax = x0 * S, ay = (1 - y0) * S, bx = x1 * S, by = (1 - y1) * S, r = Math.max(w0, w1) * S + 2, l2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
    for (let j = Math.max(0, Math.floor(Math.min(ay, by) - r)); j < Math.min(S, Math.max(ay, by) + r); j++) for (let i = Math.max(0, Math.floor(Math.min(ax, bx) - r)); i < Math.min(S, Math.max(ax, bx) + r); i++) {
      const t = Math.max(0, Math.min(1, ((i - ax) * (bx - ax) + (j - ay) * (by - ay)) / l2)), d = Math.hypot(i - ax - t * (bx - ax), j - ay - t * (by - ay)), w = Math.max(0.75, (w0 + (w1 - w0) * t) * S);
      if (d < w) { const p = j * S + i; this.a[p] = 1; this.g[p] = 0; this.l[p] = 0.6 * shade * (1.1 - 0.5 * (d / w) ** 2); }
    }
  }
  /** half size, colour averaged over covered pixels and bled outwards so that mips do not darken */
  finish(): Buffer {
    const n = TEX * TEX, L = new Float32Array(n), G = new Float32Array(n), A = new Float32Array(n);
    for (let j = 0; j < TEX; j++) for (let i = 0; i < TEX; i++) {
      let l = 0, g = 0, a = 0;
      for (const o of [0, 1, S, S + 1]) { const p = j * 2 * S + i * 2 + o; a += this.a[p]; l += this.l[p] * this.a[p]; g += this.g[p] * this.a[p]; }
      const k = j * TEX + i; A[k] = a / 4; L[k] = a ? l / a : -1; G[k] = a ? g / a : -1;
    }
    for (let pass = 0; pass < 24; pass++) {
      const l2 = L.slice(), g2 = G.slice();
      for (let k = 0; k < n; k++) if (L[k] < 0) {
        let s = 0, l = 0, g = 0;
        for (const o of [-1, 1, -TEX, TEX]) if (k + o >= 0 && k + o < n && L[k + o] >= 0) { s++; l += L[k + o]; g += G[k + o]; }
        if (s) { l2[k] = l / s; g2[k] = g / s; }
      }
      L.set(l2); G.set(g2);
    }
    const b = Buffer.alloc(n * 3);
    // 5 bits of detail are plenty for a leaf 40 px long and halve the file
    for (let k = 0; k < n; k++) { b[k * 3] = Math.min(255, Math.round((L[k] < 0 ? 0.6 : L[k]) * 32) * 8); b[k * 3 + 1] = Math.min(255, Math.round((G[k] < 0 ? 0.5 : G[k]) * 32) * 8); b[k * 3 + 2] = Math.round(A[k] * 15) * 17; }
    return b;
  }
}

/* ---------- sprays ---------- */
interface Spray { set: Sprite[]; size: number; kind: "simple" | "pinnate" | "bipinnate" | "needle" | "tuft"; opposite?: boolean; side: number; droop: number; step: number; blade?: number; /** twig pieces aimed at */ want?: number }
interface Twig { x0: number; y0: number; x1: number; y1: number; lvl: number }
/** a flat spray of twigs growing up from the bottom centre */
function twigs(R: () => number, side: number, droop: number, opposite = false): Twig[] {
  const out: Twig[] = [];
  const grow = (x: number, y: number, dir: number, len: number, lvl: number) => {
    const n = Math.max(3, Math.round(len / 0.06));
    let d = dir;
    for (let i = 0; i < n; i++) {
      const x1 = x + (Math.sin(d) * len) / n, y1 = y + (Math.cos(d) * len) / n;
      // inside an egg, never up to the card's straight edge
      if (((x1 - 0.5) / 0.4) ** 2 + ((y1 - 0.48) / 0.42) ** 2 > 1 && y1 > 0.12) return;
      if (y1 < 0.04) return;
      out.push({ x0: x, y0: y, x1, y1, lvl });
      x = x1; y = y1; d += (R() - 0.5) * 0.35 + droop * Math.sign(d || 1) * 0.06;
      if (lvl < 2 && i < n - 1 && R() < side) for (const k of opposite && R() < 0.8 ? [-1, 1] : [i % 2 ? 1 : -1]) grow(x, y, d + k * (0.55 + R() * 0.5), len * (0.62 - 0.3 * (i / n)) * (0.7 + R() * 0.5), lvl + 1);
    }
  };
  grow(0.5, 0, (R() - 0.5) * 0.2, 0.86, 0);
  return out;
}
/** many tries, one kept: the spray that fills its card evenly without clogging it */
function best(seed: number, side: number, droop: number, opposite: boolean | undefined, want: number): Twig[] {
  let top: Twig[] = [], score = 1e9;
  for (let k = 0; k < 400; k++) {
    const T = twigs(mulberry(seed * 1000 + k), side, droop, opposite);
    const cell = new Set(T.map((t) => ((t.x1 * 7) | 0) + 7 * ((t.y1 * 7) | 0)));
    const mx = T.reduce((s, t) => s + t.x1, 0) / T.length, my = T.reduce((s, t) => s + t.y1, 0) / T.length;
    const e = Math.abs(cell.size / 30 - 1) + Math.abs(mx - 0.5) * 6 + Math.abs(my - 0.52) * 3 + Math.abs(T.length / want - 1);
    if (e < score) { score = e; top = T; }
  }
  return top;
}
function spray(c: Canvas, seed: number, o: Spray) {
  const R = mulberry(seed), T = best(seed, o.side, o.droop, o.opposite, o.want ?? 60);
  for (const t of T) c.twig(t.x0, t.y0, t.x1, t.y1, 0.0042 - t.lvl * 0.0013, 0.0034 - t.lvl * 0.0012, 0.9);
  interface L { x: number; y: number; d: number; s: number; z: number }
  const L: L[] = [];
  for (const t of T) {
    const d = Math.atan2(t.x1 - t.x0, t.y1 - t.y0), len = Math.hypot(t.x1 - t.x0, t.y1 - t.y0), n = Math.max(1, Math.round((len / o.step) * (t.lvl ? 1 : 0.6)));
    for (let k = 0; k < n; k++) {
      const u = (k + R() * 0.6) / n, sides = o.opposite ? [-1, 1] : [R() < 0.5 ? -1 : 1];
      for (const s of sides) L.push({ x: t.x0 + (t.x1 - t.x0) * u, y: t.y0 + (t.y1 - t.y0) * u, d: d + s * (0.5 + R() * 0.8), s: o.size * (0.65 + R() * 0.5), z: R() });
    }
    if (t.lvl) L.push({ x: t.x1, y: t.y1, d: d + (R() - 0.5) * 0.7, s: o.size, z: R() });
  }
  L.sort((a, b) => a.z - b.z);
  for (const q of L) {
    const sp = o.set[(R() * o.set.length) | 0], id = 0.2 + R() * 0.75, shade = 0.6 + 0.45 * q.z, turn = o.blade ?? 1;
    if (o.kind === "simple") {
      const px = q.x + Math.sin(q.d) * q.s * 0.12, py = q.y + Math.cos(q.d) * q.s * 0.12;
      c.leaf(sp, px, py, q.d + (R() - 0.5) * 0.5, q.s * (0.75 + R() * 0.25), (0.45 + R() * 0.55) * turn, shade, id, (R() - 0.5) * 0.5);
    } else if (o.kind === "pinnate" || o.kind === "bipinnate") {
      // a stalk with leaflets in pairs
      const pairs = o.kind === "pinnate" ? 3 : 9, len = q.s * (o.kind === "pinnate" ? 1.7 : 1.4);
      let x = q.x, y = q.y, d = q.d;
      for (let i = 0; i <= pairs; i++) {
        const x1 = x + (Math.sin(d) * len) / pairs, y1 = y + (Math.cos(d) * len) / pairs;
        c.twig(x, y, x1, y1, 0.0014, 0.001, 1.1);
        x = x1; y = y1; d += (R() - 0.5) * 0.15;
        const ls = q.s * (o.kind === "pinnate" ? 0.78 : 0.27) * (0.85 + R() * 0.3);
        for (const k of i === pairs ? [0] : [-1, 1]) c.leaf(o.set[(R() * o.set.length) | 0], x, y, d + k * (o.kind === "pinnate" ? 0.95 : 1.15), ls, (0.55 + R() * 0.45) * turn, shade * (0.92 + R() * 0.16), id + (R() - 0.5) * 0.08);
      }
    }
  }
}
/** spruce: short needles all round every twig */
function needles(c: Canvas, seed: number) {
  const R = mulberry(seed);
  const T: Twig[] = [];
  // a flat fan like a fern: paired branchlets, shorter towards the tip
  for (let i = 0; i < 18; i++) {
    const y = i * 0.052;
    T.push({ x0: 0.5, y0: y, x1: 0.5, y1: y + 0.052, lvl: 0 });
    if (i) for (const k of [-1, 1]) {
      const L = (0.44 * Math.sin(Math.min(1, (18 - i) / 13) * 1.5)) * (0.75 + R() * 0.35), a = 0.95 + R() * 0.2;
      for (let j = 0; j < 5; j++) T.push({ x0: 0.5 + (k * Math.sin(a) * L * j) / 5, y0: y + (Math.cos(a) * L * j) / 5, x1: 0.5 + (k * Math.sin(a) * L * (j + 1)) / 5, y1: y + (Math.cos(a) * L * (j + 1)) / 5, lvl: 1 });
    }
  }
  for (const t of T) c.twig(t.x0, t.y0, t.x1, t.y1, 0.005 - t.lvl * 0.001, 0.004 - t.lvl * 0.001, 0.8);
  for (let pass = 0; pass < 2; pass++) for (const t of T) {
    const d = Math.atan2(t.x1 - t.x0, t.y1 - t.y0), id = 0.3 + R() * 0.5;
    for (let k = 0; k < 13; k++) {
      const u = R(), x = t.x0 + (t.x1 - t.x0) * u, y = t.y0 + (t.y1 - t.y0) * u, a = d + (R() < 0.5 ? -1 : 1) * (0.25 + R() * 0.85), l = 0.028 + R() * 0.022;
      c.needle(x, y, x + Math.sin(a) * l, y + Math.cos(a) * l, 0.0019, (0.65 + pass * 0.3) * (0.8 + R() * 0.4), id + (1 - t.lvl / 3) * 0.1);
    }
  }
}
/** white pine: bundles of long fine needles in tufts at the ends */
function tufts(c: Canvas, seed: number) {
  const R = mulberry(seed), T = best(seed, 0.6, -0.05, false, 60);
  for (const t of T) c.twig(t.x0, t.y0, t.x1, t.y1, 0.0065 - t.lvl * 0.0015, 0.005 - t.lvl * 0.0015, 0.85);
  for (const t of T) {
    if (R() < 0.35 && !t.lvl) continue;
    const d = Math.atan2(t.x1 - t.x0, t.y1 - t.y0), id = 0.3 + R() * 0.5;
    for (let k = 0; k < 26; k++) {
      const a = d + (R() + R() - 1) * 1.5, l = 0.07 + R() * 0.06, m = a + (R() - 0.5) * 0.3;
      const mx = t.x1 + Math.sin(a) * l * 0.5, my = t.y1 + Math.cos(a) * l * 0.5;
      c.needle(t.x1, t.y1, mx, my, 0.0015, 0.7 + R() * 0.5, id); c.needle(mx, my, mx + Math.sin(m) * l * 0.5, my + Math.cos(m) * l * 0.5, 0.0013, 0.8 + R() * 0.5, id);
    }
  }
}
/** winter: fine bare twigs, `n` stems from the bottom */
function bare(c: Canvas, seed: number, side: number) {
  const R = mulberry(seed);
  const go = (x: number, y: number, d: number, len: number, w: number, lvl: number) => {
    const n = Math.max(2, Math.round(len / 0.05));
    for (let i = 0; i < n; i++) {
      const x1 = x + (Math.sin(d) * len) / n, y1 = y + (Math.cos(d) * len) / n;
      if (x1 < 0.03 || x1 > 0.97 || y1 > 0.97 || y1 < 0.01) return;
      const w1 = w * (1 - 0.6 / n);
      c.twig(x, y, x1, y1, w, w1, 0.8 + R() * 0.4);
      x = x1; y = y1; w = w1; d += (R() - 0.5) * 0.4 - d * 0.03;
      if (lvl < 3 && R() < side) go(x, y, d + (R() < 0.5 ? -1 : 1) * (0.45 + R() * 0.5), len * (0.45 + R() * 0.3), w * 0.65, lvl + 1);
    }
  };
  for (let k = 0; k < 3; k++) go(0.5, 0, (k - 1) * 0.42 + (R() - 0.5) * 0.2, 0.85 - Math.abs(k - 1) * 0.15, 0.0052, 0);
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const get1 = new Map<string, Sprite[]>();
  const sheet = async (...sets: string[]) => { const r: Sprite[] = []; for (const s of sets) { if (!get1.has(s)) get1.set(s, await sprites(s)); r.push(...get1.get(s)!); } return r; };
  const gk = [1, 2, 3, 4].map(ginkgo), layers: Buffer[] = [];
  const K = LEAF_LAYER;
  const make = (layer: number, f: (c: Canvas) => void) => { const c = new Canvas(); f(c); layers[layer] = c.finish(); };
  const sp = (layer: number, o: Spray) => make(layer, (c) => spray(c, 100 + layer, o));
  sp(K.maple, { set: await sheet("LeafSet010"), size: 0.165, kind: "simple", opposite: true, side: 0.5, droop: 0.3, step: 0.1, want: 42 });
  sp(K.silverMaple, { set: await sheet("LeafSet027"), size: 0.16, kind: "simple", opposite: true, side: 0.55, droop: 0.8, step: 0.09, blade: 0.85, want: 48 });
  sp(K.ash, { set: await sheet("LeafSet013"), size: 0.13, kind: "pinnate", opposite: true, side: 0.35, droop: 0.4, step: 0.17, blade: 1.25, want: 20 });
  sp(K.linden, { set: await sheet("LeafSet023"), size: 0.13, kind: "simple", side: 0.6, droop: 0.4, step: 0.034, want: 70 });
  sp(K.honeyLocust, { set: await sheet("LeafSet022"), size: 0.15, kind: "bipinnate", side: 0.5, droop: 0.5, step: 0.075 });
  sp(K.elm, { set: await sheet("LeafSet014"), size: 0.115, kind: "simple", side: 0.65, droop: 0.9, step: 0.026, want: 75 });
  sp(K.oak, { set: await sheet("LeafSet012"), size: 0.17, kind: "simple", side: 0.55, droop: 0.1, step: 0.055, blade: 1.1 });
  sp(K.hackberry, { set: await sheet("LeafSet001"), size: 0.115, kind: "simple", side: 0.6, droop: 0.4, step: 0.024, want: 75 });
  sp(K.ginkgo, { set: gk, size: 0.11, kind: "simple", side: 0.45, droop: 0, step: 0.03 });
  sp(K.crabapple, { set: await sheet("LeafSet024"), size: 0.092, kind: "simple", side: 0.7, droop: 0.2, step: 0.021, want: 80 });
  sp(K.lilac, { set: await sheet("LeafSet004"), size: 0.14, kind: "simple", opposite: true, side: 0.5, droop: 0, step: 0.075 });
  sp(K.birch, { set: await sheet("LeafSet014", "LeafSet001"), size: 0.075, kind: "simple", side: 0.65, droop: 1.5, step: 0.019, want: 80 });
  sp(K.poplar, { set: await sheet("LeafSet004"), size: 0.105, kind: "simple", side: 0.6, droop: 0.2, step: 0.03, blade: 1.1, want: 70 });
  make(K.spruce, (c) => needles(c, 7));
  make(K.pine, (c) => tufts(c, 8));
  sp(K.other, { set: await sheet("LeafSet024", "LeafSet009"), size: 0.125, kind: "simple", side: 0.6, droop: 0.4, step: 0.034, want: 70 });
  make(K.bareA, (c) => bare(c, 21, 0.55));
  make(K.bareB, (c) => bare(c, 22, 0.4));
  // single leaves for the ground and the air: 4 × 4 cells in kind order
  const one = [
    (await sheet("LeafSet010"))[0], (await sheet("LeafSet027"))[4], (await sheet("LeafSet013"))[3], (await sheet("LeafSet023"))[1], (await sheet("LeafSet022"))[1], (await sheet("LeafSet014"))[4], (await sheet("LeafSet012"))[2], (await sheet("LeafSet001"))[4],
    gk[0], (await sheet("LeafSet024"))[1], (await sheet("LeafSet004"))[1], (await sheet("LeafSet014"))[1], (await sheet("LeafSet004"))[2], (await sheet("LeafSet010"))[1], (await sheet("LeafSet027"))[1], (await sheet("LeafSet009"))[2],
  ];
  make(K.single, (c) => one.forEach((s, i) => { const L = Math.min(0.23, (0.23 * s.h) / s.w); c.leaf(s, ((i % 4) + 0.5) / 4, 1 - ((i >> 2) + 0.5) / 4 - L / 2, 0, L, 1, 1.15, 0.55); }));
  // a drift: leaves lying over each other, thinning towards the rim
  const mix = [...(await sheet("LeafSet010", "LeafSet027")), ...(await sheet("LeafSet014", "LeafSet023")).slice(0, 5)];
  make(K.drift, (c) => {
    const R = mulberry(5);
    for (let i = 0; i < 620; i++) {
      const r = Math.sqrt(R()) * 0.5 * (0.35 + 0.65 * R()), t = R() * 6.283, x = 0.5 + Math.cos(t) * r * 0.92, y = 0.5 + Math.sin(t) * r * 0.92;
      c.leaf(mix[(R() * mix.length) | 0], x, y, R() * 6.283, 0.085 * (0.7 + R() * 0.6), 0.5 + R() * 0.5, 0.45 + 0.65 * (i / 620) * (0.8 + R() * 0.4), 0.15 + R() * 0.85, (R() - 0.5) * 0.6);
    }
  });
  const ivy = await sheet("LeafSet029");
  make(K.ivy, (c) => {
    const R = mulberry(9);
    for (let i = 0; i < 260; i++) { const r = Math.sqrt(R()) * 0.44, t = R() * 6.283; c.leaf(ivy[(R() * 7) | 0], 0.5 + Math.cos(t) * r, 0.52 + Math.sin(t) * r, 3.14 + (R() - 0.5) * 1.6, 0.11 * (0.6 + R() * 0.6), 0.7 + R() * 0.3, 0.45 + 0.6 * (i / 260), 0.15 + R() * 0.8, (R() - 0.5) * 0.6); }
  });
  sp(K.shrub, { set: await sheet("LeafSet002"), size: 0.17, kind: "simple", side: 0.8, droop: 0, step: 0.05, blade: 1.2 });
  // perennials: strappy leaves with flower heads above; the shader colours ids above 0.96 as petals
  const pt = [petal()], strap = (await sheet("LeafSet013"));
  make(K.flower, (c) => {
    const R = mulberry(12);
    for (let i = 0; i < 90; i++) c.leaf(strap[(R() * strap.length) | 0], 0.5 + (R() - 0.5) * 0.7, 0.01 + R() * 0.25, (R() - 0.5) * 1.5, 0.3 + R() * 0.25, 0.7 + R() * 0.5, 0.45 + 0.6 * (i / 90), 0.2 + R() * 0.5);
    for (let i = 0; i < 34; i++) { const x = 0.5 + (R() - 0.5) * 0.78, y = 0.5 + R() * 0.38 - Math.abs(x - 0.5) * 0.3; c.leaf(pt[0], x, y, R() * 6, 0.1 + R() * 0.04, 0.8 + R() * 0.2, 0.9 + R() * 0.3, 1); }
  });
  const all = Buffer.concat(layers);
  if (layers.length !== LAYERS) throw new Error(`expected ${LAYERS} layers, made ${layers.length}`);
  const img = sharp(all, { raw: { width: TEX, height: TEX * LAYERS, channels: 3 } });
  const f = await img.clone().webp({ lossless: true, effort: 6 }).toBuffer();
  writeFileSync(`${OUT}/leaves.webp`, f);
  console.log(`leaves.webp ${(f.length / 1024).toFixed(0)} kB`, layers.map((b, i) => { let a = 0; for (let k = 2; k < b.length; k += 3) a += b[k]; return `${i}:${(a / 255 / TEX / TEX).toFixed(2)}`; }).join(" "));
  await sharp({ create: { width: TEX / 2 * 8, height: TEX / 2 * Math.ceil(LAYERS / 8), channels: 3, background: "#88aacc" } })
    .composite(await Promise.all(layers.map(async (b, i) => {
      const o = Buffer.alloc(TEX * TEX * 4);
      for (let k = 0; k < TEX * TEX; k++) { const d = b[k * 3] / 255 / 0.6, g = b[k * 3 + 1] / 255, w = g < 0.06; o[k * 4] = Math.min(255, d * (w ? 90 : 190 + 60 * (g - 0.5))); o[k * 4 + 1] = Math.min(255, d * (w ? 70 : 90 + 110 * g)); o[k * 4 + 2] = d * 40; o[k * 4 + 3] = b[k * 3 + 2] > 127 ? 255 : 0; }
      return { input: await sharp(o, { raw: { width: TEX, height: TEX, channels: 4 } }).resize(TEX / 2, TEX / 2).png().toBuffer(), left: (i % 8) * TEX / 2, top: (i >> 3) * TEX / 2 };
    }))).jpeg({ quality: 88 }).toFile(`${CACHE}/leaves-preview.jpg`);

  /* ---------- bark ---------- */
  const cols: Buffer[] = [], hts: Buffer[] = [];
  for (const b of BARKS) {
    const dir = `${CACHE}/bark/${b.src}`;
    mkdirSync(dir, { recursive: true });
    for (const m of ["diff", "disp"]) get(`https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/${b.src}/${b.src}_${m}_1k.jpg`, `${dir}/${m}.jpg`);
    const d = await sharp(`${dir}/diff.jpg`).resize(TEX, TEX, { fit: "fill" }).removeAlpha().raw().toBuffer();
    // slow colour drift (moss, stains) would repeat up the trunk: divide it out
    const tiny = await sharp(d, { raw: { width: TEX, height: TEX, channels: 3 } }).resize(8, 8).raw().toBuffer();
    const low = await sharp(tiny, { raw: { width: 8, height: 8, channels: 3 } }).resize(TEX, TEX, { kernel: "cubic" }).raw().toBuffer();
    const h = await sharp(`${dir}/disp.jpg`).resize(TEX, TEX, { fit: "fill" }).greyscale().normalise().raw().toBuffer();
    const o = Buffer.alloc(TEX * TEX * 3), oh = Buffer.alloc(TEX * TEX * 3), R = mulberry(77);
    for (let k = 0; k < TEX * TEX; k++) {
      const v = [0, 1, 2].map((c) => (d[k * 3 + c] + 4) / (low[k * 3 + c] + 4)), g = (v[0] + v[1] + v[2]) / 3;
      for (let c = 0; c < 3; c++) o[k * 3 + c] = Math.max(0, Math.min(255, 128 * (g + (v[c] - g) * b.sat) ** b.contrast));
      oh[k * 3] = oh[k * 3 + 1] = oh[k * 3 + 2] = h[k];
    }
    if (b.birch) {
      // white paper bark: dark lenticel dashes lying across, a few black scars
      for (let k = 0; k < TEX * TEX; k++) for (let c = 0; c < 3; c++) o[k * 3 + c] = 190 + (o[k * 3 + c] - 128) * 0.35;
      for (let i = 0; i < 420; i++) {
        const big = i < 7, w = big ? 25 + R() * 40 : 6 + R() * 34, hh = big ? 4 + R() * 7 : 0.8 + R() * 1.6, X = R() * TEX, Y = R() * TEX, s = big ? 0.25 : 0.35 + R() * 0.35;
        for (let y = -Math.ceil(hh * 2); y <= hh * 2; y++) for (let x = -Math.ceil(w); x <= w; x++) {
          const e = (x / w) ** 2 + ((y - (big ? Math.abs(x) * 0.25 : 0)) / hh) ** 2;
          if (e > 1) continue;
          const k = ((((Y + y) | 0) + TEX * 2) % TEX) * TEX + ((((X + x) | 0) + TEX * 2) % TEX), m = s + (1 - s) * e ** 2;
          for (let c = 0; c < 3; c++) { o[k * 3 + c] *= m; oh[k * 3 + c] *= 0.5 + 0.5 * m; }
        }
      }
    }
    cols.push(o); hts.push(oh);
  }
  const st = { raw: { width: TEX, height: TEX * BARKS.length, channels: 3 as const } };
  await sharp(Buffer.concat(cols), st).webp({ quality: 82 }).toFile(`${OUT}/bark.webp`);
  await sharp(Buffer.concat(hts), st).greyscale().webp({ quality: 78 }).toFile(`${OUT}/barkh.webp`);
  await sharp(Buffer.concat(cols), st).resize(256).jpeg().toFile(`${CACHE}/bark-preview.jpg`);
}
void main();
