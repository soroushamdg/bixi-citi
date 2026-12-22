/** Fences, hedges, walls, wires and painted walls: long or one-off things baked into the tile. */
import { BARRIER, type RideBarrier } from "@/lib/ride/format";
import { mulberry, type BuildCtx } from "../../core/build";
import { MAT, type MeshWriter, type RGB } from "../../core/mesh";
import type { V } from "./shapes";

const BLACK: RGB = [36, 38, 40], GALV: RGB = [176, 180, 182];
/** calls f at every `step` metres along a segment with the ground height there */
export function barriers(b: BuildCtx, w: MeshWriter, list: RideBarrier[], ground: (x: number, y: number) => number) {
  // pickets, wires and boards get sparser where a tile has a lot of fence
  const run = [0, 0, 0, 0, 0, 0];
  for (const q of list) for (let i = 0; i + 3 < q.p.length; i += 2) run[q.k] += Math.hypot(q.p[i + 2] - q.p[i], q.p[i + 3] - q.p[i + 1]) / 100;
  const pick = (k: number, few: number, many: number, fine: number, mid: number, wide: number) => (run[k] < few ? fine : run[k] < many ? mid : wide);
  const gap = pick(BARRIER.iron, 250, 700, 0.125, 0.17, 0.32), mesh = pick(BARRIER.chain, 100, 300, 0.24, 0.42, 0.6), board = pick(BARRIER.wood, 200, 500, 0.15, 0.19, 0.28);
  for (const q of list) for (let i = 0; i + 3 < q.p.length; i += 2) {
    const x0 = q.p[i] / 100, y0 = q.p[i + 1] / 100, x1 = q.p[i + 2] / 100, y1 = q.p[i + 3] / 100, L = Math.hypot(x1 - x0, y1 - y0), H = q.h / 100;
    if (L < 0.15) continue;
    const dx = (x1 - x0) / L, dy = (y1 - y0) / L, rng = mulberry((q.p[i] * 31 + q.p[i + 1]) | 0);
    const at = (s: number, up: number, side = 0): V => { const x = x0 + dx * s - dy * side, y = y0 + dy * s + dx * side; return [x, ground(x, y) + up, -y]; };
    b.seg(x0, -y0, x1, -y1, Math.max(ground(x0, y0), ground(x1, y1)) + H);
    if (b.lod) {
      // from afar a fence is a line of tone: only the solid ones are drawn
      if (q.k === BARRIER.hedge || q.k === BARRIER.wall || q.k === BARRIER.wood) {
        w.style(q.k === BARRIER.hedge ? MAT.leaves : q.k === BARRIER.wall ? MAT.concrete : MAT.wood, q.k === BARRIER.hedge ? [120, 150, 84] : [200, 190, 176]);
        w.quad(at(0, 0), at(L, 0), at(L, H), at(0, H)); w.quad(at(L, 0), at(0, 0), at(0, H), at(L, H));
      }
      continue;
    }
    const posts = (step: number, f: (s: number) => void) => { const n = Math.max(1, Math.round(L / step)); for (let k = 0; k <= n; k++) f((L * k) / n); };
    // rails follow the ground in short runs
    const rail = (up: number, r: number, seg = 4) => { const n = Math.max(1, Math.ceil(L / 5)); for (let k = 0; k < n; k++) w.bar(at((L * k) / n, up), at((L * (k + 1)) / n, up), r, seg); };
    switch (q.k) {
      case BARRIER.iron:
        w.style(MAT.metalPaint, BLACK);
        posts(2.2, (s) => { w.bar(at(s, -0.05), at(s, H + 0.05), 0.02, 5); });
        rail(H - 0.08, 0.012); rail(0.12, 0.012);
        for (let s = gap / 2; s < L; s += gap) w.bar(at(s, 0.06), at(s, H), 0.0065, 3);
        break;
      case BARRIER.railing:
        w.style(MAT.metalPaint, [70, 74, 78]);
        posts(1.8, (s) => { w.bar(at(s, 0), at(s, H), 0.022, 6); });
        rail(H, 0.024, 6); rail(H * 0.66, 0.012); rail(H * 0.33, 0.012);
        break;
      case BARRIER.chain: {
        w.style(MAT.metalPaint, GALV);
        posts(2.6, (s) => { w.bar(at(s, 0), at(s, H + 0.04), 0.026, 6); });
        rail(H, 0.018, 5); rail(0.06, 0.004, 3);
        for (let s = -H; s < L; s += mesh) for (const k of [1, -1]) {
          // each wire climbs at 45° both ways, cut at the ends
          const a = k > 0 ? s : s + H, e = k > 0 ? s + H : s, lo = Math.max(0, Math.min(L, a)), hi = Math.max(0, Math.min(L, e));
          if (Math.abs(hi - lo) < 0.05) continue;
          const u0 = Math.abs(lo - a), u1 = Math.abs(hi - a);
          w.bar(at(lo, u0), at(hi, u1), 0.0028, 3);
        }
        break;
      }
      case BARRIER.wood: {
        const base = 0.75 + rng() * 0.35, warm = rng();
        w.style(MAT.wood, [150, 128, 104]);
        posts(2.4, (s) => { w.bar(at(s, 0, -0.05), at(s, H - 0.05, -0.05), 0.045, 4); });
        const n = Math.max(1, Math.round(L / board)), W = L / n;
        for (let k = 0; k < n; k++) {
          const t = base * (0.86 + rng() * 0.26), top = H - rng() * 0.02, a = k * W + 0.006, c = (k + 1) * W - 0.006;
          w.style(MAT.wood, [205 * t, (180 + warm * 10) * t, (150 + warm * 20) * t]);
          for (const [s, e, o] of [[a, c, 0.012], [c, a, -0.012]]) w.quad(at(s, 0.03, -o), at(e, 0.03, -o), at(e, top, -o), at(s, top, -o));
        }
        break;
      }
      case BARRIER.wall: {
        const n = Math.max(1, Math.ceil(L / 5)), stone = rng() < 0.5;
        for (let k = 0; k < n; k++) {
          const a = (L * k) / n, c = (L * (k + 1)) / n, t = 0.14;
          w.style(stone ? MAT.greystone : MAT.concrete, stone ? [230, 228, 222] : [214, 210, 202]);
          w.quad(at(a, -0.1, -t), at(c, -0.1, -t), at(c, H - 0.08, -t), at(a, H - 0.08, -t), [a, 0, c, H]); w.quad(at(c, -0.1, t), at(a, -0.1, t), at(a, H - 0.08, t), at(c, H - 0.08, t), [-c, 0, -a, H]);
          w.style(MAT.concrete, [232, 228, 220]);
          const o = t + 0.04;
          w.quad(at(a, H - 0.08, -o), at(c, H - 0.08, -o), at(c, H, -o), at(a, H, -o)); w.quad(at(c, H - 0.08, o), at(a, H - 0.08, o), at(a, H, o), at(c, H, o)); w.quad(at(a, H, -o), at(c, H, -o), at(c, H, o), at(a, H, o));
          for (const [s, d] of [[0, -1], [L, 1]]) if ((d < 0 && k === 0) || (d > 0 && k === n - 1)) w.quad(at(s, -0.1, -t * d), at(s, -0.1, t * d), at(s, H, t * d), at(s, H, -t * d));
        }
        break;
      }
      case BARRIER.hedge: {
        // a clipped hedge: five points across, pushed about by noise
        const n = Math.max(2, Math.round(L / 0.45)), prof = [[-0.3, 0.02], [-0.36, H * 0.55], [-0.24, H * 0.95], [0.02, H], [0.26, H * 0.95], [0.36, H * 0.5], [0.3, 0.02]], g = 0.85 + rng() * 0.3, turn = b.season === "autumn" ? rng() : 0;
        let prev = -1;
        for (let k = 0; k <= n; k++) {
          const s = (L * k) / n, end = k === 0 || k === n ? 0.7 : 1, v = w.n;
          prof.forEach(([d, u], j) => {
            const r = rng(), o = d * end * (0.86 + r * 0.3), p = at(s + (k && k < n ? (rng() - 0.5) * 0.12 : 0), u * (0.95 + r * 0.09) * (end < 1 ? 0.93 : 1), o), t = g * (0.8 + r * 0.3);
            w.style(MAT.leaves, [Math.min(255, (120 + turn * 90) * t), Math.min(255, (160 - turn * 20) * t), 78 * t], { ao: u < 0.1 ? 0.35 : 0.7 + 0.3 * (u / H) });
            const a = (j / 6 - 0.5) * 2.6; w.vert(p[0], p[1], p[2], -dy * Math.sin(a), Math.cos(a), -dx * Math.sin(a), s, j * 0.3);
          });
          if (prev >= 0) for (let j = 0; j < 6; j++) w.tri(prev + j, v + j, v + j + 1).tri(prev + j, v + j + 1, prev + j + 1);
          else for (let j = 1; j < 5; j++) w.tri(v, v + j, v + j + 1);
          if (k === n) for (let j = 1; j < 5; j++) w.tri(v, v + j + 1, v + j);
          prev = v;
        }
        break;
      }
    }
  }
}

/** a hanging wire between two points */
export function wire(w: MeshWriter, a: V, b: V, sag: number, r: number, n = 7) {
  let p = a;
  for (let k = 1; k <= n; k++) {
    const t = k / n, q: V = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    w.bar(p, q, r, 3);
    p = q;
  }
}

const INKS: RGB[][] = [
  [[238, 90, 60], [250, 196, 70], [38, 92, 130], [246, 236, 214], [24, 40, 62]], [[64, 150, 130], [244, 214, 160], [226, 88, 96], [44, 50, 92], [250, 242, 228]],
  [[244, 160, 180], [120, 70, 140], [252, 214, 90], [50, 130, 190], [250, 246, 238]], [[230, 120, 40], [120, 40, 60], [246, 220, 180], [70, 130, 90], [30, 34, 44]],
];
/** our own abstract art on real painted walls: a mosaic of flat colour, so there are no layers to flicker */
export function mural(b: BuildCtx, w: MeshWriter, x: number, y: number, base: number, heading: number, W: number, H: number, seed: number) {
  const rng = mulberry(seed), ink = INKS[Math.floor(rng() * INKS.length)], n = b.lod ? 10 : Math.min(44, Math.round(W * 3)), m = b.lod ? 8 : Math.min(36, Math.round(H * 3)), out = b.lod ? 0.12 : 0.035;
  // outwards is `heading`; seen from the street, left to right runs along (−cos, sin) in x, y
  const ux = -Math.cos(heading), uy = Math.sin(heading), ox = Math.sin(heading) * out, oy = Math.cos(heading) * out;
  const suns = Array.from({ length: 4 }, () => [rng() * W, rng() * H, (0.12 + rng() * 0.3) * Math.min(W, H), Math.floor(rng() * 5)]), tilt = (rng() - 0.5) * 1.6, f = 1.2 + rng() * 2, ph = rng() * 6;
  const colour = (u: number, v: number): RGB => {
    for (const [cx, cy, r, c] of suns) { const d = Math.hypot(u - cx, v - cy); if (d < r) return ink[(c + (Math.floor((d / r) * 3) % 2)) % 5]; }
    const band = v + tilt * u + Math.sin((u / W) * f * 6.28 + ph) * H * 0.12;
    return ink[(((Math.floor((band / H) * 7) % 5) + 5) % 5)];
  };
  const p = (i: number, j: number) => {
    const e = i > 0 && j > 0 && i < n && j < m ? 0.32 : 0, r = Math.sin(i * 127.1 + j * 311.7 + seed) * 43758.5, q = Math.sin(i * 269.5 + j * 183.3 + seed) * 43758.5;
    return [((i + (r - Math.floor(r) - 0.5) * e) / n) * W, ((j + (q - Math.floor(q) - 0.5) * e) / m) * H] as const;
  };
  const nx = Math.sin(heading), nz = -Math.cos(heading);
  const put = (a: readonly [number, number]) => { const s = a[0] - W / 2; return w.vert(x + ux * s + ox, base + 0.4 + a[1], -(y + uy * s + oy), nx, 0, nz, a[0], a[1]); };
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
    const a = p(i, j), c = p(i + 1, j), d = p(i + 1, j + 1), e = p(i, j + 1);
    for (const t of (i + j) % 2 ? [[a, c, d], [a, d, e]] : [[a, c, e], [c, d, e]]) {
      w.style(MAT.brickPainted, colour((t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3));
      const v = put(t[0]); put(t[1]); put(t[2]);
      w.tri(v, v + 1, v + 2);
    }
  }
}
