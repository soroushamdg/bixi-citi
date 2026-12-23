/**
 * What a plough leaves behind: a ragged bank along the kerb, slush in front of it, and two bare, wet wheel tracks per lane.
 * The road part is flat and drawn by the world shader (KIND.paint with rand 1): red = metres from the kerb / 8,
 * green = metres from kerb to middle of the road / 8, blue = how much traffic follows this kerb.
 */
import { SURF } from "@/lib/ride/format";
import { RIDE_TILE } from "@/lib/ride/geo";
import { KIND, MAT, type MeshWriter } from "../../core/mesh";
import { noise, type Plan } from "./plan";

const T = RIDE_TILE, SCALE = 8, REACH = 6;
/** the vertex shader turns sRGB into light with a plain power; distances must survive it */
const code = (v: number) => 255 * Math.min(1, Math.max(0, v)) ** (1 / 2.2);
const wheels = (s: number) => s === SURF.road || s === SURF.alley || s === SURF.greenAlley || s === SURF.bikeway || s === SURF.parking;
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const tint: [number, number, number] = [0, 0, 0];

/** the strip beside a bike path or an alley is a narrow one */
const slim = (s: number) => s === SURF.bikeway || s === SURF.alley || s === SURF.greenAlley;

export function winter(P: Plan, w: MeshWriter) {
  // which strips meet at a kerb's ends: 1 a wide one, 2 a narrow one
  const meets = new Map<string, number[]>(), spot = (p: number[], i: number) => `${Math.round(p[i * 2] * 5)},${Math.round(p[i * 2 + 1] * 5)}`;
  for (const k of P.kerbs) if (wheels(k.low) && !k.closed) for (const i of [0, k.p.length / 2 - 1]) { const s = spot(k.p, i); meets.set(s, [...(meets.get(s) ?? []), slim(k.low) ? 2 : 1]); }
  for (const k of P.kerbs) {
    if (!wheels(k.low)) continue;
    const p = k.p, n = p.length / 2, narrow = slim(k.low);
    let run = 0; const last: Ring = { at: -1, h: 0 };
    /** offsets into the road that keep strips joined where the kerb bends */
    const mx = new Float64Array(n), my = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = i > 0 ? i - 1 : k.closed ? n - 2 : 0, b = i > 0 ? i : k.closed ? n - 1 : 1, c = i < n - 1 ? i : k.closed ? 0 : i - 1, d = i < n - 1 ? i + 1 : k.closed ? 1 : i;
      const e0x = p[b * 2] - p[a * 2], e0y = p[b * 2 + 1] - p[a * 2 + 1], e1x = p[d * 2] - p[c * 2], e1y = p[d * 2 + 1] - p[c * 2 + 1], l0 = Math.hypot(e0x, e0y) || 1, l1 = Math.hypot(e1x, e1y) || 1;
      const x = e0y / l0 + e1y / l1, y = -e0x / l0 - e1x / l1, l = Math.hypot(x, y) || 1, cos = Math.max(0.5, ((x * e0y) / l0 - (y * e0x) / l0) / l);
      mx[i] = x / l / cos; my[i] = y / l / cos;
    }
    let whole = 0;
    for (let i = 0; i + 1 < n; i++) whole += Math.hypot(p[i * 2 + 2] - p[i * 2], p[i * 2 + 3] - p[i * 2 + 1]);
    /** goes on in the next tile */
    const border = (i: number) => p[i * 2] < 0.1 || p[i * 2 + 1] < 0.1 || p[i * 2] > T - 0.1 || p[i * 2 + 1] > T - 0.1;
    /** wheel tracks run through this point: not where the kerb ends or turns a corner */
    const through = (i: number) => {
      if (border(i)) return true;
      if (i === 0 || i === n - 1) return false;
      const ax = p[i * 2] - p[i * 2 - 2], ay = p[i * 2 + 1] - p[i * 2 - 1], bx = p[i * 2 + 2] - p[i * 2], by = p[i * 2 + 3] - p[i * 2 + 1], la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
      return la >= 1.5 && lb >= 1.5 && ax * bx + ay * by > 0.97 * la * lb;
    };
    /** the bank slopes down to nothing at a kerb's ends */
    const ends = { from: !k.closed && border(0) ? -9 : 0, to: !k.closed && border(n - 1) ? whole + 9 : whole };
    /** the snow draws back to the kerb where its strip ends or one of another width takes over */
    const back = (i: number) => {
      if (k.closed || border(i)) return 0;
      const all = meets.get(spot(p, i))!, others = all.filter((v, j) => j !== all.indexOf(narrow ? 2 : 1));
      return others.includes(narrow ? 2 : 1) ? 0 : 3;
    };
    const from = back(0), to = back(n - 1), taper = (at: number) => Math.max(from * (1 - at / 3), to * (1 - (whole - at) / 3), 0);
    for (let i = 0; i + 1 < n; i++) {
      const x0 = p[i * 2], y0 = p[i * 2 + 1], ex = p[i * 2 + 2] - x0, ey = p[i * 2 + 3] - y0, L = Math.hypot(ex, ey);
      if (L < 0.05) continue;
      // right of the kerb line is the road
      const nx = ey / L, ny = -ex / L, parts = Math.max(1, Math.ceil(L / 7));
      /** metres of road in front of this point, up to the kerb across the street */
      const width = (t: number) => {
        let d = 0.5;
        for (; d < 17; d += 0.5) { const q = P.at(x0 + ex * t + nx * d, y0 + ey * t + ny * d); if (q < 0 || P.polys[q].up) break; }
        return d;
      };
      const wd = Array.from({ length: parts }, (_, s) => width((s + 0.5) / parts));
      // where a street opens up, narrows or turns, the tracks thin out before their strip changes shape
      const busy = Array.from({ length: parts + 1 }, (_, j) => {
        const a = wd[Math.max(0, j - 1)], b = wd[Math.min(parts - 1, j)];
        return a < 16 && b < 16 && Math.abs(a - b) < 2.1 && (j > 0 || through(i)) && (j < parts || through(i + 1)) ? 1 : 0;
      });
      for (let s = 0; s < parts; s++) {
        const t0 = s / parts, t1 = (s + 1) / parts, half = Math.min(SCALE - 0.1, wd[s] / 2), W = Math.min(REACH, half);
        const cx = x0 + ex * (t0 + t1) / 2 + nx * W / 2, cy = y0 + ey * (t0 + t1) / 2 + ny * W / 2, q = P.at(cx, cy);
        if (q < 0 || W < 0.6) continue;
        const mat = P.polys[q].mat, a = [x0 + ex * t0, y0 + ey * t0], b = [x0 + ex * t1, y0 + ey * t1];
        const out = (t: number) => [x0 + ex * t + (mx[i] + (mx[i + 1] - mx[i]) * t) * W, y0 + ey * t + (my[i] + (my[i + 1] - my[i]) * t) * W];
        P.D.patch(w, [a[0], a[1], ...out(t0), ...out(t1), b[0], b[1]], (x, y) => {
          const d = (x - x0) * nx + (y - y0) * ny, u = ((x - x0) * ex + (y - y0) * ey) / (L * L);
          tint[0] = code((d + taper(run + u * L)) / SCALE); tint[1] = code(half / SCALE); tint[2] = code(busy[s] + (busy[s + 1] - busy[s]) * Math.max(0, Math.min(1, (u - t0) * parts)));
          w.style(mat, tint, { kind: KIND.paint, rand: 1.5 / 255, extra: narrow ? 1 : 0 });
          return 0.0065;
        });
      }
      if (!narrow && k.high !== SURF.none) bank(P, w, x0, y0, ex, ey, L, nx, ny, run, ends, i === n - 2, last); else last.at = -1;
      run += L;
    }
  }
}

interface Ring { at: number; h: number }
/** across the bank: metres from the kerb into the road, share of the height, how white */
const SHAPE = [[-0.34, 0, 1], [-0.06, 0.92, 1], [0.24, 0.8, 0.8], [0.72, 0, 0.3]] as const;
function bank(P: Plan, w: MeshWriter, x0: number, y0: number, ex: number, ey: number, L: number, nx: number, ny: number, run: number, ends: { from: number; to: number }, final: boolean, last: Ring) {
  const steps = Math.max(1, Math.round(L / 0.95));
  for (let s = 0; s < steps + (final ? 1 : 0); s++) {
    const f = s / steps, x = x0 + ex * f, y = y0 + ey * f;
    if (x < 0 || y < 0 || x > T || y > T) { last.at = -1; continue; }
    const X = x + P.ox, Y = y + P.oy;
    // dropped kerbs are shovelled clear, and here and there somebody dug out a car
    const lift = P.lift(x - nx * 0.05, y - ny * 0.05), keep = smooth(0.1, 0.149, lift) * smooth(0.3, 0.46, noise(X / 6.3 + 40, Y / 6.3));
    const end = smooth(0, 6, Math.min(run + L * f - ends.from, ends.to - run - L * f)), h = end * keep * (0.09 + 0.24 * noise(X / 1.15, Y / 1.15) ** 1.4 + 0.1 * noise(X / 9, Y / 9));
    // low snow is a narrow heap that lies on the road, not a wall standing at the kerb
    const full = smooth(0, 0.14, h), v = w.n;
    for (const [o, k, c] of SHAPE) {
      const out = o * (0.25 + 0.75 * full) * (0.8 + 0.5 * noise((X + o * 7) / 0.8, Y / 0.8)), px = x + nx * out, py = y + ny * out, under = o < 0 ? lift : 0;
      // the crest stands on the kerb, the foot on the road
      const top = P.D.h(px, py) + (k ? Math.max(under, lift * 0.6 * full) + h * k - (h < 0.03 ? 0.05 : 0) : under - 0.006), g = 0.55 + 0.4 * noise((X + o) / 0.5, (Y - o) / 0.5);
      tint[0] = code(c); tint[1] = code(g); tint[2] = code(run / 1000);
      w.style(MAT.concrete, tint, { kind: KIND.paint, rand: 2.5 / 255, ao: k ? 1 : 0.8 });
      const tilt = o < -0.2 ? -0.75 : o > 0.5 ? 0.62 : o > 0 ? 0.42 : -0.12, u = Math.sqrt(1 - tilt * tilt);
      w.vert(px, top, -py, nx * tilt, u, -ny * tilt, px, py);
    }
    // raised side first: faces up. Also from bare road up to the first snow, or the bank would begin with a cut
    if (last.at >= 0 && (h >= 0.02 || last.h >= 0.02)) for (let c = 0, a = last.at; c < 3; c++) w.tri(a + c, a + c + 1, v + c + 1).tri(a + c, v + c + 1, v + c);
    last.at = v; last.h = h;
  }
}
