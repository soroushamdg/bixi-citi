/** Road paint, thermoplastic and worn: lines, bars, bike symbols, arrows. Rules of the Québec MTQ Tome V as painted in Montréal. */
import { MARK } from "@/lib/ride/format";
import { KIND, MAT, type Mat, type MeshWriter, type RGB } from "../../core/mesh";
import { noise, type Plan } from "./plan";

const WHITE: RGB = [222, 222, 215], YELLOW: RGB = [226, 164, 36], GREEN: RGB = [62, 142, 88];
const LIFT = 0.008;

type Pt = [number, number];
/** strokes of a symbol: x across (right +), y along the way it points, metres */
type Shape = { poly?: number[][]; line?: Array<[w: number, ...p: number[]]>; ring?: Array<[x: number, y: number, r: number, w: number]> };

/** bicycle seen from the side, stretched 1.6 × along the road so a rider reads it at a glance */
const BIKE: Shape = {
  ring: [[-0.33, 0.36, 0.235, 0.075], [0.33, 0.36, 0.235, 0.075]],
  line: [[0.075, -0.33, 0.36, -0.12, 0.84, 0.2, 0.84, -0.02, 0.4, -0.12, 0.84], [0.075, -0.33, 0.36, -0.02, 0.4], [0.075, 0.33, 0.36, 0.17, 1.02, 0.31, 1.06], [0.08, -0.22, 0.98, -0.02, 0.98], [0.07, -0.14, 0.84, -0.12, 0.98]],
};
const ARROW: Shape = { poly: [[-0.075, 0, 0.075, 0, 0.075, 1.9, -0.075, 1.9], [-0.3, 1.8, 0.3, 1.8, 0, 3]] };
const BEND: Shape = { poly: [[-0.075, 0, 0.075, 0, 0.075, 1.7, -0.075, 1.95], [-0.075, 1.95, 0.075, 1.7, 0.45, 1.95, 0.45, 2.2], [0.4, 1.7, 1.0, 2.08, 0.4, 2.46]] };
const BEND_LEFT: Shape = { poly: BEND.poly!.map((q) => { const o: number[] = []; for (let i = q.length - 2; i >= 0; i -= 2) o.push(-q[i], q[i + 1]); return o; }) };
const CHEVRONS: Shape = { line: [[0.13, -0.42, 1.55, 0, 2.05, 0.42, 1.55], [0.13, -0.42, 2.0, 0, 2.5, 0.42, 2.0]] };
const DIAMOND: Shape = { line: [[0.13, 0, 0, 0.42, 1.25, 0, 2.5, -0.42, 1.25, 0, 0]] };

export function marks(P: Plan, w: MeshWriter) {
  let mat: Mat = MAT.asphalt;
  const under = (x: number, y: number) => { const k = P.at(x, y); mat = k >= 0 ? P.polys[k].mat : MAT.asphalt; };
  const paint = (c: RGB, wear: number, rings: number[], lift = LIFT) => {
    w.style(mat, c, { kind: KIND.paint, extra: Math.max(0, Math.min(255, Math.round(wear))) });
    P.D.patch(w, rings, lift);
  };
  const wearAt = (x: number, y: number, base: number) => base + 40 + 150 * (noise((x + P.ox) / 31, (y + P.oy) / 31) - 0.35);
  const bar = (a: Pt, b: Pt, width: number, c: RGB, wear: number, lift?: number) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.03) return;
    const nx = (-(b[1] - a[1]) / L) * (width / 2), ny = ((b[0] - a[0]) / L) * (width / 2);
    paint(c, wear, [a[0] - nx, a[1] - ny, b[0] - nx, b[1] - ny, b[0] + nx, b[1] + ny, a[0] + nx, a[1] + ny], lift);
  };
  /** a line along points, mitred, on for `on` metres then off for `off` */
  const line = (p: number[], width: number, c: RGB, base: number, on = Infinity, off = 0) => {
    const n = p.length / 2, m: Pt[] = [];
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      const u = i > 0 ? [p[i * 2] - p[a * 2], p[i * 2 + 1] - p[a * 2 + 1]] : [p[b * 2] - p[0], p[b * 2 + 1] - p[1]];
      const v = i < n - 1 ? [p[b * 2] - p[i * 2], p[b * 2 + 1] - p[i * 2 + 1]] : u;
      const lu = Math.hypot(u[0], u[1]) || 1, lv = Math.hypot(v[0], v[1]) || 1;
      const x = -u[1] / lu - v[1] / lv, y = u[0] / lu + v[0] / lv, l = Math.hypot(x, y) || 1, cos = Math.max(0.5, ((x * -u[1]) / lu + (y * u[0]) / lu) / l);
      m.push([x / l / cos, y / l / cos]);
    }
    let run = 0;
    for (let i = 0; i + 1 < n; i++) {
      const L = Math.hypot(p[i * 2 + 2] - p[i * 2], p[i * 2 + 3] - p[i * 2 + 1]);
      if (L < 0.01) continue;
      for (let s = 0; s < L - 0.01; ) {
        const phase = on === Infinity ? 0 : (run + s) % (on + off), left = on === Infinity ? 9 : phase < on ? on - phase : 0;
        if (!left) { s += on + off - phase; continue; }
        const e = Math.min(L, s + left, s + 9), q = (t: number, k: number) => {
          const f = t / L, x = p[i * 2] + (p[i * 2 + 2] - p[i * 2]) * f, y = p[i * 2 + 1] + (p[i * 2 + 3] - p[i * 2 + 1]) * f;
          const nx = m[i][0] + (m[i + 1][0] - m[i][0]) * f, ny = m[i][1] + (m[i + 1][1] - m[i][1]) * f;
          return [x + nx * k * width * 0.5, y + ny * k * width * 0.5];
        };
        const [mx, my] = q((s + e) / 2, 0);
        under(mx, my);
        paint(c, wearAt(mx, my, base), [...q(s, -1), ...q(e, -1), ...q(e, 1), ...q(s, 1)]);
        s = e;
      }
      run += L;
    }
  };
  /** a symbol at (x, y) pointing along (dx, dy) */
  const symbol = (S: Shape, x: number, y: number, dx: number, dy: number, sx: number, sy: number, c: RGB, wear: number) => {
    const at = (a: number, b: number): Pt => [x + dy * a * sx + dx * b * sy, y - dx * a * sx + dy * b * sy];
    under(x, y);
    for (const q of S.poly ?? []) { const r: number[] = []; for (let i = 0; i < q.length; i += 2) r.push(...at(q[i], q[i + 1])); paint(c, wear, r); }
    for (const [lw, ...q] of S.line ?? []) for (let i = 0; i + 3 < q.length; i += 2) bar(at(q[i], q[i + 1]), at(q[i + 2], q[i + 3]), lw * sx, c, wear);
    for (const [cx, cy, R, lw] of S.ring ?? []) for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2, b = ((k + 1) / 14) * Math.PI * 2, i = R - lw, p = (r: number, t: number) => at(cx + Math.cos(t) * r, cy + Math.sin(t) * r);
      paint(c, wear, [...p(R, a), ...p(R, b), ...p(i, b), ...p(i, a)]);
    }
  };

  for (const k of P.tile.mark) {
    const p = k.p.map((v) => v / 100), x = p[0], y = p[1];
    let dx = p.length > 3 ? p[2] - x : 0, dy = p.length > 3 ? p[3] - y : 1;
    const L = Math.hypot(dx, dy) || 1, W = k.w / 100;
    dx /= L; dy /= L;
    const wear = wearAt(x, y, 90);
    switch (k.k) {
      case MARK.centre: line(p, W || 0.12, YELLOW, 80); break;
      case MARK.centreDash: line(p, W || 0.12, YELLOW, 80, 3, 6); break;
      case MARK.lane: line(p, W || 0.12, WHITE, 90, 3, 6); break;
      case MARK.edge: case MARK.bikeEdge: line(p, W || 0.12, WHITE, 80); break;
      case MARK.stop: line(p, W || 0.4, WHITE, 100); break;
      case MARK.zebra: {
        // bars lie along the traffic; tyres wear the ones in the wheel tracks
        const n = Math.max(2, Math.round((L - 0.3) / 1.0)), step = L / n;
        for (let i = 0; i < n; i++) {
          const c = (i + 0.5) * step, cx = x + dx * c, cy = y + dy * c;
          if (P.polys[P.at(cx, cy)]?.up) continue;
          under(cx, cy);
          bar([cx + dy * W * 0.5, cy - dx * W * 0.5], [cx - dy * W * 0.5, cy + dx * W * 0.5], 0.5, WHITE, wear + 60 * noise(i * 0.9, x + y));
        }
        break;
      }
      case MARK.crossLines: for (const s of [-0.5, 0.5]) line([x + dy * W * s, y - dx * W * s, x + dx * L + dy * W * s, y + dy * L - dx * W * s], 0.2, WHITE, 100); break;
      case MARK.bikeSymbol: symbol(BIKE, x, y, dx, dy, 1, 1.6, WHITE, wear); break;
      case MARK.sharrow: symbol(BIKE, x, y, dx, dy, 1, 1.35, WHITE, wear + 20); symbol(CHEVRONS, x, y, dx, dy, 1, 1, WHITE, wear + 20); break;
      case MARK.arrow: {
        // a third point says which way it bends
        const side = p.length > 5 ? Math.sign((p[4] - x) * dy - (p[5] - y) * dx) : 0;
        symbol(side ? (side > 0 ? BEND : BEND_LEFT) : ARROW, x, y, dx, dy, 1, 1, WHITE, wear);
        break;
      }
      case MARK.diamond: symbol(DIAMOND, x, y, dx, dy, 1, 1, WHITE, wear); break;
      case MARK.parkingT: line(p, W || 0.1, WHITE, 110); break;
      case MARK.bikeCross: {
        // green carpet between two rows of white elephant's feet
        const n = Math.max(1, Math.round(L / 1.0)), step = L / n;
        for (let i = 0; i < n; i++) {
          const a: Pt = [x + dx * i * step, y + dy * i * step], b: Pt = [x + dx * (i + 1) * step, y + dy * (i + 1) * step], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
          if (P.polys[P.at(mx, my)]?.up) continue;
          under(mx, my);
          bar(a, b, Math.max(0.6, W - 0.5), GREEN, wear * 0.8);
          const q = step * 0.25;
          for (const s of [-0.5, 0.5]) {
            const ox = dy * W * s, oy = -dx * W * s;
            bar([mx - dx * q + ox, my - dy * q + oy], [mx + dx * q + ox, my + dy * q + oy], 0.4, WHITE, wear);
          }
        }
        break;
      }
    }
  }
}
