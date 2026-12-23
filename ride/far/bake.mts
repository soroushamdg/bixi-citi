/**
 * Bakes the distance: node_modules/.bin/tsx ride/far/bake.mts   (about a minute, after `npm run ride:build`)
 *
 * Inside the ride the prisms come from the same tiles, colours and window patterns as the streets themselves, so
 * the hand-over is hard to see. Beyond it they come from public/city, whose elevations are true metres.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import type { Path } from "clipper-lib";
import sharp from "sharp";
import { decodeTerrain, groundAt } from "@/lib/formats/terrain";
import { decodeTile, KIND as CK } from "@/lib/formats/city";
import type { BuiltBridge } from "@/lib/bridges";
import { PROP, STYLE, SURF, type RideTile } from "@/lib/ride/format";
import { RIDE_BOUNDS, RIDE_TILE } from "@/lib/ride/geo";
import { decodeRideTerrain, heightAt } from "@/lib/ride/terrain";
import { mulberry, type BuildCtx } from "../core/build";
import { MAT } from "../core/mesh";
import { planOf } from "../build/bld/plan";
import { signatureOf } from "../build/signature";
import { fill } from "../build/street/raster";
import { SPECIES } from "../trees/species";
import { areaOf, grow, simplify, toPath, union } from "../../scripts/ride/clip";
import { insideExtra, SMALL } from "./places";
import { encodeCity, encodeLand, LONE, maskOf, NEAR, ROOF, WIDE, type FarBridge, type Prism, type Rect } from "./format";
import { rtin } from "./rtin";

const OUT = "public/ride/far", t0 = Date.now(), log = (s: string) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${s}`);
const gz = (p: string) => { const b = gunzipSync(readFileSync(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const save = (n: string, d: Uint8Array | string) => { const z = n.endsWith(".gz") ? gzipSync(d, { level: 9 }) : d; writeFileSync(`${OUT}/${n}`, z); log(`${n} ${(z.length / 1024).toFixed(0)} kB`); };
mkdirSync(OUT, { recursive: true });

const city = decodeTerrain(gz("public/city/terrain.bin.gz")), ride = decodeRideTerrain(gz("public/ride/terrain.bin.gz"));
const tiles = readdirSync("public/ride/tiles").map((f) => JSON.parse(gunzipSync(readFileSync(`public/ride/tiles/${f}`)).toString()) as RideTile);
/** 1 well inside the ride's own terrain, 0 outside, a ramp between so that both height models meet */
const B = RIDE_BOUNDS, sure = (x: number, y: number) => Math.max(0, Math.min(1, Math.min(x - B.x0, B.x1 - x, y - B.y0, B.y1 - y) / 150 + 1));
const ground = (x: number, y: number) => { const k = sure(x, y); return k >= 1 ? heightAt(ride, x, y) : k <= 0 ? groundAt(city, x, y) : heightAt(ride, x, y) * k + groundAt(city, x, y) * (1 - k); };
const inRide = (x: number, y: number) => x >= B.x0 && x < B.x1 && y >= B.y0 && y < B.y1;

/* ---------- the two pictures of the ground ---------- */
interface Map3 { r: Rect; w: number; h: number; d: Uint8Array }
const src = await sharp("public/city/ground.webp").raw().toBuffer({ resolveWithObject: true });
const SW = src.info.width, SH = src.info.height, SC = src.info.channels, SX = -30811.749853220426, SY = 21561.930000000033;
const mask = (x: number, y: number, c: number) => {
  const fx = Math.max(0, Math.min(SW - 1.01, (x - SX) / 10 - 0.5)), fy = Math.max(0, Math.min(SH - 1.01, (SY - y) / 10 - 0.5)), i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
  const p = (a: number, b: number) => src.data[((j + b) * SW + i + a) * SC + c];
  return (p(0, 0) * (1 - u) + p(1, 0) * u) * (1 - v) + (p(0, 1) * (1 - u) + p(1, 1) * u) * v;
};
const wet = (x: number, y: number) => mask(x, y, 0) < 118;
const paint = (r: Rect): Map3 => {
  const w = Math.round(r.w / r.m), h = Math.round(r.h / r.m), d = new Uint8Array(w * h * 3);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = r.x0 + (i + 0.5) * r.m, y = r.y0 + (j + 0.5) * r.m, k = (j * w + i) * 3, land = mask(x, y, 0) / 255, g = mask(x, y, 1);
    // woods and cemeteries are the full green; lawns are a little less
    d[k] = mask(x, y, 2) * land; d[k + 1] = g > 243 ? 235 : g > 80 ? 60 : 26; d[k + 2] = land < 0.98 ? 128 * land : 128 + 0.45 * g * (1 - d[k] / 255);
  }
  return { r, w, h, d };
};
const near = paint(NEAR), wide = paint(WIDE);
{ // inside the ride: the surveyed surfaces and every tree
  const N = 80, cell = RIDE_TILE / N, lab = new Uint8Array(N * N), STREET = new Set<number>([SURF.road, SURF.alley, SURF.parking, SURF.bikeway]), GREEN = new Set<number>([SURF.grass, SURF.pitch, SURF.wood]);
  const NW = near.w, S = Math.round(NEAR.m / cell);
  for (const t of tiles) {
    lab.fill(0);
    for (const q of t.surf) fill(lab, N, cell, q.r.map((r) => r.map((v) => v / 100)), q.s === SURF.none ? 0 : q.s);
    const i0 = (t.u * RIDE_TILE - NEAR.x0) / NEAR.m, j0 = (t.w * RIDE_TILE - NEAR.y0) / NEAR.m, C = RIDE_TILE / NEAR.m;
    for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
      let st = 0, gr = 0, wa = 0, no = 0;
      for (let b = 0; b < S; b++) for (let a = 0; a < S; a++) { const s = lab[(j * S + b) * N + i * S + a]; if (s === SURF.alley) st += 0.55; else if (STREET.has(s)) st++; else if (GREEN.has(s)) gr++; else if (s === SURF.water) wa++; else if (s === 0) no++; }
      const n = S * S, k = ((j0 + j) * NW + i0 + i) * 3;
      near.d[k] = (255 * st) / n; near.d[k + 1] = 0; near.d[k + 2] = wa > n / 2 ? 0 : 128 + (127 * (gr + no * 0.42)) / n;
    }
  }
  for (const t of tiles) for (const [kind, x, y, dbh] of t.tree) {
    const s = SPECIES[kind], r = s.r * Math.min(1.1, Math.max(0.35, (dbh / s.dbh) ** 0.6)), X = (t.u * RIDE_TILE + x / 100 - NEAR.x0) / NEAR.m, Y = (t.w * RIDE_TILE + y / 100 - NEAR.y0) / NEAR.m, R = r / NEAR.m;
    for (let j = Math.floor(Y - R - 1); j <= Y + R + 1; j++) for (let i = Math.floor(X - R - 1); i <= X + R + 1; i++) {
      if (i < 0 || j < 0 || i >= NW || j >= near.h) continue;
      const c = Math.max(0, Math.min(1, R + 0.5 - Math.hypot(i + 0.5 - X, j + 0.5 - Y))), k = (j * NW + i) * 3 + 1;
      near.d[k] = Math.min(255, near.d[k] + 225 * c);
    }
  }
}
for (const [n, m] of [["near.webp", near], ["wide.webp", wide]] as const) save(n, await sharp(m.d, { raw: { width: m.w, height: m.h, channels: 3 } }).webp({ quality: 58, smartSubsample: true, effort: 6 }).toBuffer());

/* ---------- prisms ---------- */
/** what is drawn within a couple of kilometres, and what stands for it farther off */
let prisms: Prism[] = [];
/** outline as metres, counter-clockwise, at most 40 points */
const ringOf = (p: Path, tol: number): number[] | null => {
  let q = p, t = tol;
  for (let k = 0; k < 6; k++, t *= 1.5) { q = simplify(p, t); if (q.length <= 40) break; }
  if (q.length < 3 || q.length > 40) return null;
  if (areaOf(q) < 0) q = q.slice().reverse();
  return q.flatMap((v) => [v.X / 1000, v.Y / 1000]);
};
const storey = (fh: number) => Math.max(0, Math.min(15, Math.round((fh - 2.6) / 0.2)));
interface Part { path: Path; area: number; h: number; base: number; foot: number; mat: number; rgb: readonly [number, number, number]; style: number; fh: number; n: number; rand: number; roof: number; tile: number }
const footOf = (r: Path, base: number) => { let lo = base; for (const p of r) lo = Math.min(lo, ground(p.X / 1000, p.Y / 1000)); return base - lo + 1.5; };
const put = (path: Path, p: Part, tol: number, lone = LONE) => { const r = ringOf(path, tol); if (r) prisms.push({ r, base: p.base, foot: Math.max(p.foot, footOf(path, p.base)), h: p.h, mat: p.mat, rgb: p.rgb, extra: p.style | (storey(p.fh) << 4), n: p.n, rand: p.rand, roof: p.roof | lone, tile: p.tile }); };
/** take back what closing the gaps added, then shave off porches and back sheds thinner than twice `open` */
const tidy = (a: Path[], gap: number, open: number) => (open ? grow(grow(a, -gap - open), open) : grow(a, -gap));
/** the smallest box round a ring, turned with its longest side */
function boxed(path: Path): Path {
  const r = simplify(path, 3), n = r.length;
  let best = 0, ux = 1, uy = 0;
  for (let i = 0; i < n; i++) { const a = r[i], b = r[(i + 1) % n], l = Math.hypot(b.X - a.X, b.Y - a.Y); if (l > best) { best = l; ux = (b.X - a.X) / l; uy = (b.Y - a.Y) / l; } }
  let p0 = 1e12, p1 = -1e12, q0 = 1e12, q1 = -1e12;
  for (const v of r) { const p = v.X * ux + v.Y * uy, q = v.Y * ux - v.X * uy; p0 = Math.min(p0, p); p1 = Math.max(p1, p); q0 = Math.min(q0, q); q1 = Math.max(q1, q); }
  return ([[p0, q0], [p1, q0], [p1, q1], [p0, q1]] as const).map(([p, q]) => ({ X: Math.round(p * ux - q * uy), Y: Math.round(p * uy + q * ux) }));
}
const boxy = (path: Path) => { const b = boxed(path); return Math.abs(areaOf(path)) > 0.72 * Math.abs(areaOf(b)) ? b : path; };
/** neighbours of about the same height become one: `gap` closes the space between them */
function merge(list: Part[], gap: number, tol: number, min: number, step: number, open = 0) {
  const bins = new Map<number, Part[]>();
  for (const p of list) { const k = Math.round(p.h / step); const l = bins.get(k); if (l) l.push(p); else bins.set(k, [p]); }
  for (const l of bins.values()) for (const ring of tidy(union(grow(l.map((p) => p.path), gap)), gap, open)) {
    if (areaOf(ring) < min) continue;
    // the one that owns the most of it lends its looks
    let best = l[0], bd = Infinity, h = 0, a = 0, base = 0;
    const xs = ring.map((v) => v.X), ys = ring.map((v) => v.Y), x0 = Math.min(...xs) - 1500, x1 = Math.max(...xs) + 1500, y0 = Math.min(...ys) - 1500, y1 = Math.max(...ys) + 1500;
    for (const p of l) { const c = p.path[0]; if (c.X < x0 || c.X > x1 || c.Y < y0 || c.Y > y1) continue; h += p.h * p.area; base += p.base * p.area; a += p.area; if (-p.area < bd) { bd = -p.area; best = p; } }
    if (!a) continue;
    put(ring, { ...best, h: h / a, base: base / a }, tol, 0);
  }
}
const fine: Prism[] = [], coarse: Prism[] = [];
{
  const stub = (t: RideTile): BuildCtx => ({ tile: t, lod: 1, season: "summer", h: (x: number, y: number) => ground(t.u * RIDE_TILE + x, t.w * RIDE_TILE + y), rng: mulberry }) as unknown as BuildCtx;
  let seen = 0;
  for (const t of tiles) {
    const b = stub(t), low: Part[] = [], tall: Part[] = [], tile = maskOf(t.u, t.w), ox = t.u * RIDE_TILE, oy = t.w * RIDE_TILE;
    for (const g of t.bld) {
      if (g.lm && !SMALL.has(g.lm)) continue;
      const p = planOf(b, t, g);
      if (p) signatureOf(g)?.tune?.(p);
      if (!p || insideExtra(p.cx + ox, oy - p.cz) || (p.area < 42 && p.h < 5)) continue;
      seen++;
      const xy: Array<[number, number]> = [];
      for (let i = 0; i < g.r[0].length; i += 2) xy.push([g.r[0][i] / 100 + ox, g.r[0][i + 1] / 100 + oy]);
      const church = g.s === STYLE.church && !signatureOf(g), white = g.s === STYLE.condo || g.s === STYLE.modernLow || (g.y > 2000 && p.rand < 0.6), f = p.look.front;
      const part: Part = {
        path: toPath(xy), area: p.area, h: church ? p.eave : p.h, base: p.base, foot: (g.m ?? 0) > 0 ? 0 : 1.5, mat: g.s === STYLE.towerGlass ? 255 : f.mat, rgb: f.rgb, style: g.s, fh: church ? 5.6 : p.fh, n: church ? 1 : p.n, rand: Math.floor(p.rand * 255),
        roof: church ? ROOF.church : p.roof === "gable" ? ROOF.metal : p.roof === "mansard" ? ROOF.slate : white ? ROOF.white : ROOF.tar, tile,
      };
      if (p.h > 15 || church || p.area > 900) tall.push(part); else low.push(part);
    }
    prisms = fine;
    for (const q of tall) put(q.path, q, q.h > 40 ? 0.8 : 1.5);
    merge(low, 0.45, 1.7, 48, 1.9, 1.3);
    prisms = coarse;
    for (const q of tall) if (q.h > 21 || q.roof === ROOF.church || q.area > 1400) put(boxy(q.path), q, 4); else low.push(q);
    merge(low, 3.6, 5, 200, 9, 3);
  }
  log(`ride: ${seen} buildings → ${fine.length} prisms near, ${coarse.length} far`);
}
{ // beyond the ride: true footprints for what is tall or large, rows and yards run together, more so with distance
  const all = new Map<string, Part[]>(), out = (x: number, y: number) => Math.max(B.x0 - x, x - B.x1, B.y0 - y, y - B.y1, 0);
  const n0 = fine.length, n1 = coarse.length;
  let seen = 0;
  for (const f of readdirSync("public/city/tiles")) {
    const c = decodeTile(gz(`public/city/tiles/${f}`));
    let ring = 0, pt = 0;
    for (let i = 0; i < c.count; i++) {
      const first = pt, np = c.ringPts[ring];
      for (let k = 0; k < c.rings[i]; k++) pt += c.ringPts[ring + k];
      ring += c.rings[i];
      const xy: Array<[number, number]> = [];
      let sx = 0, sy = 0;
      for (let k = 0; k < np; k++) { const x = c.coords[(first + k) * 2] + c.ox, y = c.coords[(first + k) * 2 + 1] + c.oy; xy.push([x, y]); sx += x / np; sy += y / np; }
      const d = out(sx, sy);
      if (d <= 0 || d > 11000 || insideExtra(sx, sy)) continue;
      const path = toPath(xy), area = Math.abs(areaOf(path)), h = c.height[i], r = mulberry(Math.round(sx * 7 + sy * 13))();
      if (h < 3 || (d > 3000 && h < 14 && area < 90)) continue;
      seen++;
      const kind = c.kind[i], tower = h > 45, brick = !tower && h < 16 && kind !== CK.industrial;
      const mat = tower ? (r < 0.4 ? 255 : MAT.concrete) : kind === CK.industrial ? MAT.metalSheet : r < 0.42 ? MAT.brickBuff : r < 0.75 ? MAT.brickRed : MAT.concrete, l = 205 + Math.floor(45 * r);
      const part: Part = { path, area, h, base: ground(sx, sy) + 0.15, foot: c.minHeight[i] > 0 ? 0 : 1.5, mat, rgb: mat === 255 ? [92, 98, 104] : [l, l, l], style: tower ? STYLE.towerConcrete : kind === CK.industrial ? STYLE.warehouse : h > 11 ? STYLE.walkup : STYLE.modernLow, fh: 3, n: Math.max(1, Math.round((h - 0.6) / 3)), rand: Math.floor(r * 255), roof: brick || r < 0.7 ? ROOF.tar : ROOF.white, tile: 0 };
      const big = h > (d < 2200 ? 14 : 24) || area > (d < 2200 ? 1500 : 6000);
      if (big) { if (d < 2200) { prisms = fine; put(path, part, 1.8); } prisms = coarse; put(boxy(path), part, d < 2200 ? 4 : 9); }
      else { const k = `${Math.floor(sx / 400)},${Math.floor(sy / 400)}`, q = all.get(k); if (q) q.push(part); else all.set(k, [part]); }
    }
  }
  for (const [k, l] of all) {
    const [i, j] = k.split(",").map(Number), d = out(i * 400 + 200, j * 400 + 200);
    if (d < 2200) { prisms = fine; merge(l, 2.2, 2.8, 110, 4, 2.5); }
    prisms = coarse;
    if (d < 4500) merge(l, 8, 9, 900, 30, 6); else merge(l, 13, 22, 4000, 60, 14);
  }
  log(`beyond: ${seen} buildings → ${fine.length - n0} prisms near, ${coarse.length - n1} far`);
}
for (const [n, l] of [["city.bin.gz", fine], ["city-far.bin.gz", coarse]] as const) { log(`${l.reduce((s, p) => s + p.r.length * 1.5 - 2, 0)} triangles`); save(n, encodeCity(l)); }

/* ---------- land and water ---------- */
{
  const size = 2049, m = 24, X0 = B.x0 - 26400, Y0 = B.y0 - 21000, h = new Float32Array(size * size), canopy = new Float32Array(near.w * near.h);
  // the woods stand up from the ground: canopy cover blurred to about 25 m, times the height of a tree
  for (let j = 0; j < near.h; j++) for (let i = 0; i < near.w; i++) canopy[j * near.w + i] = near.d[(j * near.w + i) * 3 + 1] / 255;
  for (const step of [1, near.w]) for (let q = 0; q < 2; q++) { const o = canopy.slice(); for (let k = 3 * step; k < o.length - 3 * step; k++) canopy[k] = (o[k - 3 * step] + o[k - 2 * step] + o[k - step] + o[k] + o[k + step] + o[k + 2 * step] + o[k + 3 * step]) / 7; }
  const wood = (x: number, y: number) => { const i = Math.floor((x - NEAR.x0) / NEAR.m), j = Math.floor((y - NEAR.y0) / NEAR.m); return i < 0 || j < 0 || i >= near.w || j >= near.h ? 0 : Math.max(0, Math.min(1, (canopy[j * near.w + i] - 0.5) / 0.3)); };
  const water = (x: number, y: number) => { // nearest level on the city's grid
    const a = Math.round((x - city.x0) / city.dx), b = Math.round((y - city.y0) / city.dx);
    for (let r = 0; r < 6; r++) for (let q = -r; q <= r; q++) for (let p = -r; p <= r; p++) { const i = a + p, j = b + q; if (i < 0 || j < 0 || i >= city.nx || j >= city.ny) continue; const w = city.water[j * city.nx + i]; if (!Number.isNaN(w)) return w; }
    return NaN;
  };
  // the Monteregian hills that stand on the horizon behind the South Shore: place, height, radius
  const HILLS: Array<[number, number, number, number]> = [[21100, 3700, 190, 3200], [33700, 4100, 390, 2600], [35600, 2200, 330, 2100], [41500, -4200, 350, 3400], [34000, -17300, 230, 1500]];
  const x1 = city.x0 + (city.nx - 1) * city.dx;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = X0 + i * m, y = Y0 + j * m; let z: number;
    if (x >= x1) z = groundAt(city, x1 - 1, y) + 4;
    else if (wet(x, y)) {
      const w = water(x, y), g = ground(x, y);
      z = inRide(x, y) ? ride.water : Number.isNaN(w) ? g : Math.abs(w - ride.water) < 0.8 ? ride.water : Math.max(w, 5);
      if (inRide(x, y)) { const t = tiles.find((q) => q.u === Math.floor(x / 200) && q.w === Math.floor(y / 200)); const lv = t?.surf.filter((s) => s.s === SURF.water && s.z !== undefined).map((s) => s.z! / 100); if (lv?.length) z = lv.reduce((a, b) => (Math.abs(b - g) < Math.abs(a - g) ? b : a)); }
    } else { z = ground(x, y) + wood(x, y) * 10; if (!inRide(x, y)) z = Math.max(z, 5.5); }
    h[j * size + i] = z;
  }
  const far = (i: number, j: number) => { const x = X0 + i * m, y = Y0 + j * m; return Math.hypot(Math.max(B.x0 - x, x - B.x1, 0), Math.max(B.y0 - y, y - B.y1, 0)); };
  const { at, idx } = rtin(h, size, (i, j) => { const d = far(i, j); return d <= 0 ? 1.3 : d < 1500 ? 1.7 : 2.5 + d * 0.0011; });
  const pos: number[] = at.flatMap((k) => [X0 + (k % size) * m, Y0 + Math.floor(k / size) * m, h[k]]);
  // plain land from the grid's edges to 45 km, and the hills
  const quad = (a: number[], b: number[], c: number[], d: number[]) => { const v = pos.length / 3; pos.push(...a, ...b, ...c, ...d); idx.push(v, v + 1, v + 2, v, v + 2, v + 3); };
  const E = 48000, XE = X0 + (size - 1) * m, YE = Y0 + (size - 1) * m, L = 22;
  quad([XE, Y0 - E, L], [XE + E, Y0 - E, L], [XE + E, YE + E, L], [XE, YE + E, L]); quad([X0 - E, Y0 - E, L], [X0, Y0 - E, L], [X0, YE + E, L], [X0 - E, YE + E, L]);
  quad([X0, Y0 - E, L], [XE, Y0 - E, L], [XE, Y0, L], [X0, Y0, L]); quad([X0, YE, L], [XE, YE, L], [XE, YE + E, L], [X0, YE + E, L]);
  for (const [x, y, z, r] of HILLS) {
    const R = mulberry(x), n = 22, v0 = pos.length / 3, rings = 5, w = Array.from({ length: n }, () => 0.8 + R() * 0.4);
    pos.push(x, y, L + z);
    for (let k = 1; k <= rings; k++) for (let a = 0; a < n; a++) { const t = k / rings, q = r * t * (1 + (w[a] - 1) * t); pos.push(x + Math.cos((a / n) * 6.2832) * q, y + Math.sin((a / n) * 6.2832) * q, L - 3 + z * (1 - t) ** 1.25 * (0.86 + 0.28 * R())); }
    for (let a = 0; a < n; a++) { const b = (a + 1) % n; idx.push(v0, v0 + 1 + a, v0 + 1 + b); for (let k = 0; k < rings - 1; k++) { const p = v0 + 1 + k * n; idx.push(p + a, p + n + a, p + n + b, p + a, p + n + b, p + b); } }
  }
  // triangles by chunk, 4 km a side, so that what lies behind the camera costs nothing
  const by = new Map<string, number[]>();
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3], x = (pos[a] + pos[b] + pos[c]) / 3, y = (pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3, k = Math.max(Math.abs(x), Math.abs(y)) > 14000 ? `far${x > 0}${y > 0}` : `${Math.floor(x / 4000)},${Math.floor(y / 4000)}`;
    // up is towards +z here: keep every triangle counter-clockwise from above
    const ccw = (pos[b] - pos[a]) * (pos[c + 1] - pos[a + 1]) - (pos[b + 1] - pos[a + 1]) * (pos[c] - pos[a]) > 0, l = by.get(k) ?? [];
    l.push(idx[i], ccw ? idx[i + 1] : idx[i + 2], ccw ? idx[i + 2] : idx[i + 1]); by.set(k, l);
  }
  log(`land: ${pos.length / 3} points, ${idx.length / 3} triangles, ${by.size} chunks`);
  save("land.bin.gz", encodeLand({ pos: new Float32Array(pos.map((v) => Math.round(v * 10) / 10)), idx: new Uint32Array([...by.values()].flat()), chunks: new Int32Array([...by.values()].map((l) => l.length / 3)) }));
}

/* ---------- lamps ---------- */
{
  const l: number[] = [], add = (x: number, y: number, up: number) => { if (Math.abs(x) < 16000 && Math.abs(y) < 16000) l.push(Math.round(x * 2), Math.round(y * 2), Math.round((ground(x, y) + up) * 2)); };
  for (const t of tiles) for (const p of t.prop) if (p[0] === PROP.lampCobra || p[0] === PROP.lampGlobe) add(t.u * RIDE_TILE + p[1] / 100, t.w * RIDE_TILE + p[2] / 100, p[0] === PROP.lampCobra ? 9 : 4);
  const real = l.length / 3, R = mulberry(5);
  // elsewhere: along the mapped streets, thinner with distance
  for (let y = -13000; y < 13500; y += 38) for (let x = -13500; x < 12700; x += 38) {
    const X = x + R() * 38, Y = y + R() * 38, k = R(); if (inRide(X, Y)) continue;
    const d = Math.max(B.x0 - X, X - B.x1, B.y0 - Y, Y - B.y1), s = mask(X, Y, 2) / 255;
    if (s > 0.3 && k < (s * 0.85) / (1 + d / 2600)) add(X, Y, 9);
  }
  log(`lamps: ${real} on record, ${l.length / 3} in all`);
  save("lamps.bin.gz", new Uint8Array(new Int16Array(l).buffer));
}

/* ---------- bridges at true height ---------- */
{
  const KEYS: Record<string, string> = { "Jacques Cartier Bridge": "cartier", "Samuel De Champlain Bridge": "champlain", "Victoria Bridge": "victoria", "Concorde Bridge": "concorde", "Île-des-Sœurs Bridge": "soeurs", "Clément Bridge": "clement" };
  const out: FarBridge[] = [];
  for (const b of JSON.parse(readFileSync("public/city/bridges.json", "utf8")) as BuiltBridge[]) {
    const key = KEYS[b.name];
    if (!key) continue;
    const paths = b.paths.map((p) => {
      const d = p.pts.map(([x, y, , w]) => (w ? ride.water + b.clearance : ground(x, y) + 1)), s = (i: number) => Math.hypot(p.pts[i][0] - p.pts[i - 1][0], p.pts[i][1] - p.pts[i - 1][1]), g = 0.04;
      for (let i = 1; i < d.length; i++) d[i] = Math.max(d[i], d[i - 1] - g * s(i));
      for (let i = d.length - 2; i >= 0; i--) d[i] = Math.max(d[i], d[i + 1] - g * s(i + 1));
      return { w: p.w, pts: p.pts.map(([x, y, , w], i) => [x, y, Math.round(d[i] * 10) / 10, w] as [number, number, number, number]) };
    });
    out.push({ key, kind: b.kind, clearance: b.clearance, paths, main: b.main && { a: b.main.a, b: b.main.b } });
  }
  save("bridges.json", JSON.stringify(out));
}
