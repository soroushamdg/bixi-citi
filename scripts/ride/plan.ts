/**
 * The drawn plan of Montréal used by the ride's first screen and by the minimap's water and parks.
 * OpenStreetMap extract (.cache/osm) → public/ride/ui/plan.bin.gz (lib/ride/plan.ts reads it).
 *
 *   npx tsx scripts/ride/plan.ts
 *
 * Zigzag varints, 4 m steps from the plan's south-west corner. Per layer: item count, then per item
 * its ring count, then per ring its point count and deltas that carry on from the previous point.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { project } from "../../lib/geo";
import { PLAN, PLAN_LAYERS } from "../../lib/ride/plan";
import { assembleRings, type Ring } from "../city/geom";
import { loadPbf } from "../city/pbf";
import type { OsmElement } from "../lib/overpass";

type Pt = [number, number];
type Tags = Record<string, string>;
const MAJOR = /^(motorway|trunk|primary|secondary|tertiary)$/, MINOR = /^(residential|unclassified|living_street|pedestrian)$/;
const isWater = (t: Tags) => (t.natural === "water" || t.waterway === "riverbank") && t.water !== "pool" && t.water !== "wastewater" && t.intermittent !== "yes";
const isGreen = (t: Tags) => /^(park|garden|golf_course|nature_reserve)$/.test(t.leisure ?? "") || /^(cemetery|recreation_ground)$/.test(t.landuse ?? "");
const isBike = (t: Tags) => t.highway === "cycleway";

const { x0, y0, x1, y1, step, inner } = PLAN;
const inside = ([x, y]: Pt) => x >= inner.x0 && x <= inner.x1 && y >= inner.y0 && y <= inner.y1;
const inPlan = ([x, y]: Pt) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
const xy = (p: { lat: number; lon: number }): Pt => project(p.lat, p.lon);

/** Douglas–Peucker */
function simplify(p: Pt[], tol: number): Pt[] {
  if (p.length < 3) return p;
  const keep = new Uint8Array(p.length), todo: Array<[number, number]> = [[0, p.length - 1]];
  keep[0] = keep[p.length - 1] = 1;
  for (let j = todo.pop(); j; j = todo.pop()) {
    const [a, b] = j, dx = p[b][0] - p[a][0], dy = p[b][1] - p[a][1], L = Math.hypot(dx, dy);
    let best = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const ex = p[i][0] - p[a][0], ey = p[i][1] - p[a][1], d = L > 0.01 ? Math.abs(dx * ey - dy * ex) / L : Math.hypot(ex, ey);
      if (d > best) { best = d; at = i; }
    }
    if (best > tol) { keep[at] = 1; todo.push([a, at], [at, b]); }
  }
  return p.filter((_, i) => keep[i]);
}

/** Clip a ring to the plan's box (Sutherland–Hodgman) */
function clip(r: Pt[]): Pt[] {
  const sides: Array<[axis: 0 | 1, at: number, sign: 1 | -1]> = [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]];
  for (const [ax, at, s] of sides) {
    const out: Pt[] = [];
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], ia = (a[ax] - at) * s >= 0, ib = (b[ax] - at) * s >= 0;
      if (ia) out.push(a);
      if (ia !== ib) { const t = (at - a[ax]) / (b[ax] - a[ax]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    r = out;
  }
  return r;
}
const area = (r: Pt[]) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);

function rings(el: OsmElement): Pt[][] {
  if (el.type === "way") return [(el.geometry ?? []).map(xy)];
  const of = (inn: boolean): Ring[] => assembleRings((el.members ?? []).filter((m) => m.type === "way" && m.geometry && (m.role === "inner") === inn).map((m) => m.geometry!.map(xy)));
  return [...of(false), ...of(true)] as Pt[][];
}

/** Join pieces of the same street end to end: fewer, longer strokes */
function chain(lines: Pt[][]): Pt[][] {
  const key = (p: Pt) => `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)}`, ends = new Map<string, number[]>();
  const live = lines.map((l) => l as Pt[] | null);
  const add = (i: number) => { for (const p of [live[i]![0], live[i]!.at(-1)!]) { const k = key(p), a = ends.get(k); if (a) a.push(i); else ends.set(k, [i]); } };
  lines.forEach((_, i) => add(i));
  for (let i = 0; i < live.length; i++) {
    for (let grown = true; grown && live[i]; ) {
      grown = false;
      const l = live[i]!, end = l.at(-1)!;
      for (const j of ends.get(key(end)) ?? []) {
        const m = live[j];
        if (j === i || !m) continue;
        const fwd = key(m[0]) === key(end);
        if (!fwd && key(m.at(-1)!) !== key(end)) continue;
        const o = fwd ? m : [...m].reverse(), a = l.at(-2)!, b = o[1];
        const t = Math.abs(Math.atan2(end[1] - a[1], end[0] - a[0]) - Math.atan2(b[1] - end[1], b[0] - end[0]));
        if (Math.min(t, 2 * Math.PI - t) > 0.6) continue;
        live[i] = [...l, ...o.slice(1)];
        live[j] = null;
        ends.get(key(live[i]!.at(-1)!))?.push(i);
        grown = true;
        break;
      }
    }
  }
  return live.filter((l): l is Pt[] => !!l);
}

async function main() {
  const els = await loadPbf((t) => isWater(t) || isGreen(t) || (!!t.highway && (MAJOR.test(t.highway) || MINOR.test(t.highway) || isBike(t))));
  const layers: Record<(typeof PLAN_LAYERS)[number], Pt[][][]> = { water: [], green: [], major: [], minor: [], bike: [] };
  for (const el of els) {
    const t = el.tags ?? {};
    if (isWater(t) || isGreen(t)) {
      const w = isWater(t), rs = rings(el).map(clip).filter((r) => r.length > 2);
      if (!rs.length) continue;
      const near = rs[0].some(inside), a = area(rs[0]);
      if (a < (near ? (w ? 400 : 1200) : 60000)) continue;
      layers[w ? "water" : "green"].push(rs.map((r) => simplify([...r, r[0]], near ? 4 : 18).slice(0, -1)).filter((r) => r.length > 2 && area(r) > (near ? 250 : 20000)));
    } else if (el.geometry) {
      const l = el.geometry.map(xy), near = l.some(inside);
      if (!l.some(inPlan)) continue;
      if (isBike(t)) { if (near) layers.bike.push([l]); }
      else if (MAJOR.test(t.highway)) layers.major.push([l]);
      else if (near) layers.minor.push([l]);
    }
  }
  for (const k of ["major", "minor", "bike"] as const) {
    layers[k] = chain(layers[k].map((x) => x[0]))
      .map((l) => simplify(l, l.some(inside) ? 5 : 14))
      .filter((l) => l.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - l[i][0], p[1] - l[i][1]), 0) > (k === "bike" ? 80 : 45))
      .map((l) => [l.map(([x, y]): Pt => [Math.min(x1, Math.max(x0, x)), Math.min(y1, Math.max(y0, y))])]);
  }

  const bytes: number[] = [];
  const varint = (v: number) => { for (; v > 127; v >>>= 7) bytes.push((v & 127) | 128); bytes.push(v); };
  const zig = (v: number) => varint(v < 0 ? -v * 2 - 1 : v * 2);
  for (const k of PLAN_LAYERS) {
    // neighbours next to each other: small first deltas
    const items = layers[k].filter((i) => i.length).sort((a, b) => Math.floor(a[0][0][0] / 500) - Math.floor(b[0][0][0] / 500) || a[0][0][1] - b[0][0][1]);
    let px = 0, py = 0;
    varint(items.length);
    for (const it of items) {
      varint(it.length);
      for (const r of it) {
        const q = r.map(([x, y]) => [Math.round((x - x0) / step), Math.round((y - y0) / step)]).filter((p, i, a) => !i || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
        varint(q.length);
        for (const [x, y] of q) { zig(x - px); zig(y - py); px = x; py = y; }
      }
    }
    console.log(`${k}: ${items.length}`);
  }
  const gz = gzipSync(Buffer.from(bytes), { level: 9 });
  mkdirSync("public/ride/ui", { recursive: true });
  writeFileSync("public/ride/ui/plan.bin.gz", gz);
  console.log(`plan.bin.gz ${(gz.length / 1024).toFixed(1)} kB`);
}
main().catch((e) => { console.error(e); process.exit(1); });
