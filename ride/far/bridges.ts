/** The bridges at true scale: decks from bridges.json, steel and concrete after the real ones. Runs in the far worker. */
import { MAT, MeshWriter, type MeshData, type RGB } from "../core/mesh";
import type { FarBridge } from "./format";

type V = [number, number, number];
type Pt = [x: number, y: number, z: number, wet: number];
/** lights: x, y, z, kind: 0 deck lamp, 1 truss light (animated), 2 cable light, 3 red beacon */
export interface BridgeMeshes { mesh: MeshData; lights: Float32Array }

const GREEN: RGB = [98, 134, 118], STEEL: RGB = [128, 132, 130], CONC: RGB = [222, 220, 214], WHITE: RGB = [236, 238, 240];

/** a line you can walk along by metres */
class Way {
  len: number[] = [0];
  constructor(readonly p: Pt[]) { for (let i = 1; i < p.length; i++) this.len.push(this.len[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); }
  get L() { return this.len[this.len.length - 1]; }
  /** three.js position on the deck, direction along the way and whether water lies below */
  at(s: number): { x: number; y: number; z: number; ax: number; az: number; wet: number } {
    const { p, len } = this;
    let i = 1;
    while (i < p.length - 1 && len[i] < s) i++;
    const d = len[i] - len[i - 1] || 1, k = Math.max(0, Math.min(1, (s - len[i - 1]) / d)), a = p[i - 1], b = p[i];
    return { x: a[0] + (b[0] - a[0]) * k, y: a[2] + (b[2] - a[2]) * k, z: -(a[1] + (b[1] - a[1]) * k), ax: (b[0] - a[0]) / d, az: -(b[1] - a[1]) / d, wet: k < 0.5 ? a[3] : b[3] };
  }
}

export function buildBridges(list: FarBridge[], ground: (x: number, z: number) => number, water: number): BridgeMeshes {
  const m = new MeshWriter(true), lights: number[] = [];
  const steel = (c: RGB) => m.style(MAT.metalPaint, c, { ao: 0.92 });
  for (const b of list) {
    b.paths.forEach((path, pi) => {
      const w = new Way(path.pts), hw = path.w / 2, main = pi === 0 ? b.main : null;
      const off = (s: number, d: number, up: number): V => { const q = w.at(s); return [q.x - q.az * d, q.y + up, q.z + q.ax * d]; };
      const thick = b.kind === "cablestayed" ? 3.2 : b.kind === "deck" ? 2 : 1.6;
      /* deck, in pieces short enough to follow the curve */
      const cuts: number[] = [];
      for (let i = 1; i < path.pts.length; i++) { const a = w.len[i - 1], l = w.len[i] - a, n = Math.max(1, Math.round(l / 60)); for (let k = 0; k < n; k++) cuts.push(a + (l * k) / n); }
      cuts.push(w.L);
      for (let i = 1; i < cuts.length; i++) {
        const [s0, s1] = [cuts[i - 1], cuts[i]], a0 = off(s0, -hw, 0), a1 = off(s1, -hw, 0), b0 = off(s0, hw, 0), b1 = off(s1, hw, 0), dn = (v: V, d: number): V => [v[0], v[1] - d, v[2]], up = (v: V, d: number): V => [v[0], v[1] + d, v[2]];
        m.style(MAT.asphalt, [228, 226, 224]).quad(b0, b1, a1, a0, [s0, 0, s1, path.w]);
        m.style(MAT.concrete, b.kind === "cablestayed" ? WHITE : CONC, { ao: 0.9 }).quad(dn(b0, thick), dn(b1, thick), up(b1, 1), up(b0, 1)).quad(dn(a1, thick), dn(a0, thick), up(a0, 1), up(a1, 1));
        m.quad(up(b1, 1), b1, b0, up(b0, 1)).quad(up(a0, 1), a0, a1, up(a1, 1));
        m.shade(0.4).quad(dn(a0, thick), dn(a1, thick), dn(b1, thick), dn(b0, thick));
      }
      for (let s = 12, k = 0; s < w.L; s += 45, k++) { const q = off(s, (k & 1 ? 1 : -1) * (hw - 0.6), 9); lights.push(q[0], q[1], q[2], 0); }
      /* piers, except under the main span */
      const gap = b.kind === "cablestayed" ? 84 : b.kind === "deck" ? 60 : b.kind === "truss" ? 70 : 75;
      for (let s = gap / 2; s < w.L; s += gap) {
        if (main && s > main.a - 12 && s < main.b + 12) continue;
        const q = w.at(s), g = ground(q.x, q.z), foot = Math.min(g, q.wet ? water - 4 : g - 1);
        if (q.y - thick - g < 4) continue;
        m.style(b.key === "victoria" ? MAT.greystone : MAT.concrete, b.kind === "cablestayed" ? WHITE : CONC, { ao: 0.8 });
        const top = q.y - thick;
        if (b.kind === "cablestayed") { // a W of concrete arms
          for (const e of [-1, 1]) { const lo = off(s, e * hw * 0.22, 0), hi = off(s, e * hw * 0.8, 0); lo[1] = foot; hi[1] = top; m.bar(lo, hi, 1.7, 4); }
          m.box([q.x, 0, q.z], -q.az, q.ax, -hw * 0.9, hw * 0.9, top - 2.4, top, -1.6, 1.6, "");
        } else m.box([q.x, 0, q.z], -q.az, q.ax, -hw * 0.72, hw * 0.72, foot, top, -1.5, 1.5, "bt");
      }
      if (b.kind === "truss") trussed(b, w, off, hw);
      if (main && b.kind === "cantilever") cantilever(w, main, off, hw);
      if (main && b.kind === "cablestayed") cables(w, main, off, hw);
    });
  }

  /** Pont Victoria: a long row of equal through spans on ice-breaking stone piers */
  function trussed(b: FarBridge, w: Way, off: (s: number, d: number, up: number) => V, hw: number) {
    steel(STEEL);
    const span = 74, H = 11;
    const wet = (s: number) => w.at(s).wet > 0;
    for (let s = 0; s + span <= w.L; s += span) {
      if (!wet(s) || !wet(s + span)) continue;
      for (const e of [-1, 1]) {
        const d = e * (hw + 0.4), n = 8, x = (k: number) => s + 1 + ((span - 2) * k) / n;
        m.bar(off(x(1), d, H), off(x(n - 1), d, H), 0.4, 4).bar(off(x(0), d, 0.6), off(x(1), d, H), 0.4, 4).bar(off(x(n), d, 0.6), off(x(n - 1), d, H), 0.4, 4);
        for (let k = 1; k < n; k++) { m.bar(off(x(k), d, 0.6), off(x(k), d, H), 0.22, 3); if (k < n - 1) m.bar(off(x(k), d, k & 1 ? H : 0.6), off(x(k + 1), d, k & 1 ? 0.6 : H), 0.24, 3); }
      }
      for (const k of [1, 4, 7]) m.bar(off(s + 1 + ((span - 2) * k) / 8, -hw - 0.4, H), off(s + 1 + ((span - 2) * k) / 8, hw + 0.4, H), 0.22, 3);
    }
  }

  /** Pont Jacques-Cartier: a 334 m span hung between two 104 m steel peaks, the anchor arms behind them */
  function cantilever(w: Way, main: { a: number; b: number }, off: (s: number, d: number, up: number) => V, hw: number) {
    // the river piers stand 334 m apart; the data only marks the raised part
    const c0 = (main.a + main.b) / 2, a = c0 - 167, b = c0 + 167, span = b - a, arm = Math.min(a, span * 0.38, w.L - b), peak = 47, low = 13, n = 34;
    const s0 = a - arm;
    /** top chord over the deck and bottom chord under it: high at the towers, sagging between */
    const top = (s: number) => {
      const t = s < a ? (a - s) / arm : s > b ? (s - b) / arm : Math.min(s - a, b - s) / (span / 2);
      return low + (peak - low) * Math.max(0, 1 - t) ** (s < a || s > b ? 1.55 : 1.9);
    };
    const bot = (s: number) => { const t = s < a ? (a - s) / arm : s > b ? (s - b) / arm : Math.min(s - a, b - s) / (span / 2); return -3.5 - 17 * Math.max(0, 1 - t * 1.7) ** 1.6; };
    // panels land on the towers
    const S: number[] = [];
    const na = Math.round((n * arm) / (span + 2 * arm)), nm = n - 2 * na + (n & 1 ? 1 : 0);
    for (let k = 0; k <= na; k++) S.push(s0 + (arm * k) / na);
    for (let k = 1; k <= nm; k++) S.push(a + (span * k) / nm);
    for (let k = 1; k <= na; k++) S.push(b + (arm * k) / na);
    const hd = hw + 0.8;
    steel(GREEN);
    for (const e of [-1, 1]) for (let i = 0; i < S.length; i++) {
      const s = S[i], d = e * hd, at = (q: number, up: number) => off(q, d, up), tower = Math.abs(s - a) < 0.1 || Math.abs(s - b) < 0.1;
      m.bar(at(s, bot(s)), at(s, top(s)), tower ? 1.15 : 0.42, 4);
      if (i) {
        const r = S[i - 1];
        m.bar(at(r, top(r)), at(s, top(s)), 0.72, 4).bar(at(r, bot(r)), at(s, bot(s)), 0.72, 4);
        const hang = Math.abs((r + s) / 2 - (a + b) / 2) < span * 0.2, inward = s <= a || (s > (a + b) / 2 && s <= b);
        const [p, q] = inward !== hang ? [r, s] : [s, r];
        m.bar(at(p, bot(p)), at(q, top(q)), 0.38, 4);
        if (top(s) > 24) m.bar(at(p, bot(p) * 0.5 + top(p) * 0.5), at(q, (bot(q) + top(q)) / 2), 0.26, 3);
      }
      // light points along both chords, as on the real one since 2017
      const lamp = (q: number) => { const u = at(q, top(q) + 0.8), l = at(q, bot(q) - 0.6); lights.push(u[0], u[1], u[2], 1, l[0], l[1], l[2], 1); const c = at(q, (top(q) + bot(q)) / 2); lights.push(c[0], c[1], c[2], 1); };
      lamp(s); if (i) lamp((s + S[i - 1]) / 2);
    }
    for (const s of S) if (top(s) > 8) { m.bar(off(s, -hd, top(s)), off(s, hd, top(s)), 0.36, 3); if (top(s) > 16) m.bar(off(s, -hd, 8), off(s, hd, 8), 0.36, 3); }
    for (let i = 1; i < S.length; i++) m.bar(off(S[i - 1], -hd, top(S[i - 1])), off(S[i], hd, top(S[i])), 0.2, 3);
    /* the four finials at the peaks and the stone piers under them */
    for (const s of [a, b]) {
      for (const e of [-1, 1]) { m.bar(off(s, e * hd, top(s)), off(s, e * hd, top(s) + 9), 0.35, 4); const p = off(s, e * hd, top(s) + 9.5); lights.push(p[0], p[1], p[2], 3); }
      const q = w.at(s), g = Math.min(ground(q.x, q.z), water) - 3;
      m.style(MAT.greystone, [235, 232, 226], { ao: 0.9 });
      for (const e of [-1, 1]) { const c = off(s, e * hd, 0); m.box([c[0], 0, c[2]], -q.az, q.ax, -5, 5, g, q.y + bot(s), -4.5, 4.5, "b"); }
      steel(GREEN);
    }
  }

  /** Pont Samuel-De Champlain: one 170 m pylon, a fan of white stays in two planes */
  function cables(w: Way, main: { a: number; b: number }, off: (s: number, d: number, up: number) => V, hw: number) {
    // the pylon stands at the end nearer the south shore; its fan reaches over the seaway
    const span = Math.min(240, main.b - main.a), s = main.a + (main.b - main.a) * 0.5, q = w.at(s), H = 168 - q.y + water, back = 124;
    m.style(MAT.concrete, WHITE, { ao: 0.95 });
    const leg = (e: number) => { const lo = off(s, e * hw * 0.55, 0), mid = off(s, e * (hw + 3.5), 4), hi = off(s, e * 5, H * 0.62), t = off(s, e * 1.9, H); lo[1] = water - 4; m.bar(lo, mid, 3, 6).bar(mid, hi, 2.6, 6).bar(hi, t, 2.1, 6); };
    leg(-1); leg(1);
    m.bar(off(s, -hw - 3, 2), off(s, hw + 3, 2), 1.9, 4);
    m.style(MAT.metalPaint, WHITE);
    for (const e of [-1, 1]) for (const dir of [-1, 1]) for (let k = 1; k <= 15; k++) {
      const reach = (dir < 0 ? back : span) * (k / 15), z = Math.max(0, Math.min(w.L, s + dir * reach)), t = off(s, e * (5 - 3 * (k / 15)), H * (0.6 + 0.38 * (k / 15)));
      m.bar(off(z, e * (hw - 1), 0.8), t, 0.2, 3);
      const f = 0.12; lights.push(...lerp(off(z, e * (hw - 1), 0.8), t, f), 2, ...lerp(off(z, e * (hw - 1), 0.8), t, 0.5), 2);
    }
    const p = off(s, 0, H + 1.5); lights.push(p[0], p[1], p[2], 3);
  }
  return { mesh: m.finish(), lights: new Float32Array(lights) };
}
const lerp = (a: V, b: V, k: number): V => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
