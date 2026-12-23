/** Step 2: the lie of the land, true to scale, smooth enough to roll on. */
import { existsSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { RIDE_BOUNDS } from "../../lib/ride/geo";
import type { RideTerrain } from "../../lib/ride/terrain";
import { toLat, toLon } from "../../lib/geo";
import { loadDem } from "../lib/dem";
import { SURF } from "../../lib/ride/format";
import type { Piece } from "./surfaces";
import type { Raster } from "./raster";
import { evenOdd, areaOf } from "./clip";

const DEM_DIR = ".cache/dem", DX = 12, PAD = 240;

/** fill the shared elevation cache with a plain client name, so loadDem never has to ask */
async function warm(b: { s: number; w: number; n: number; e: number }) {
  const N = 2 ** 13, X = (lon: number) => Math.floor(((lon + 180) / 360) * N);
  const Y = (lat: number) => { const r = (lat * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * N); };
  await mkdir(DEM_DIR, { recursive: true });
  for (let y = Y(b.n); y <= Y(b.s); y++) for (let x = X(b.w); x <= X(b.e); x++) {
    const f = `${DEM_DIR}/13_${x}_${y}.png`;
    if (existsSync(f)) continue;
    const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13/${x}/${y}.png`, { headers: { "User-Agent": "map-build/1.0" } });
    if (!r.ok) throw new Error(`elevation ${x}/${y}: HTTP ${r.status}`);
    await writeFile(f + ".part", Buffer.from(await r.arrayBuffer()));
    await rename(f + ".part", f);
  }
}

function blur(h: Float32Array, nx: number, ny: number, sigma: number) {
  const R = Math.ceil(sigma * 3), k = Array.from({ length: 2 * R + 1 }, (_, i) => Math.exp(-((i - R) ** 2) / (2 * sigma * sigma))), sum = k.reduce((a, b) => a + b);
  const t = new Float32Array(h.length);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let s = 0; for (let q = -R; q <= R; q++) s += k[q + R] * h[j * nx + Math.max(0, Math.min(nx - 1, i + q))]; t[j * nx + i] = s / sum; }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let s = 0; for (let q = -R; q <= R; q++) s += k[q + R] * t[Math.max(0, Math.min(ny - 1, j + q)) * nx + i]; h[j * nx + i] = s / sum; }
}

export async function buildTerrain(pieces: Piece[], raster: Raster): Promise<RideTerrain> {
  const x0 = RIDE_BOUNDS.x0 - PAD, y0 = RIDE_BOUNDS.y0 - PAD;
  const nx = Math.ceil((RIDE_BOUNDS.x1 + PAD - x0) / DX) + 1, ny = Math.ceil((RIDE_BOUNDS.y1 + PAD - y0) / DX) + 1;
  const box = { s: toLat(y0) - 0.002, n: toLat(y0 + ny * DX) + 0.002, w: toLon(x0) - 0.002, e: toLon(x0 + nx * DX) + 0.002 };
  await warm(box);
  const dem = await loadDem(box, DEM_DIR);
  const raw = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) raw[j * nx + i] = dem.at(toLat(y0 + j * DX), toLon(x0 + i * DX));
  const at = (f: Float32Array, x: number, y: number) => f[Math.max(0, Math.min(ny - 1, Math.round((y - y0) / DX))) * nx + Math.max(0, Math.min(nx - 1, Math.round((x - x0) / DX)))];

  // land heights under water come from the banks, so quays do not slump into the river
  const wet = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) wet[j * nx + i] = raster.at(x0 + i * DX, y0 + j * DX) === SURF.water ? 1 : 0;
  const deep = new Uint8Array(nx * ny); // more than two cells from any land
  for (let j = 2; j < ny - 2; j++) for (let i = 2; i < nx - 2; i++) {
    let all = 1;
    for (let q = -2; q <= 2 && all; q++) for (let p = -2; p <= 2; p++) if (!wet[(j + q) * nx + i + p]) { all = 0; break; }
    deep[j * nx + i] = all;
  }
  const h = raw.slice();
  let front: number[] = [];
  const known = new Uint8Array(nx * ny);
  for (let k = 0; k < h.length; k++) if (!wet[k]) known[k] = 1;
  for (let pass = 0; pass < 6; pass++) {
    front = [];
    for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      if (known[k]) continue;
      let s = 0, c = 0;
      for (const d of [-1, 1, -nx, nx, -nx - 1, -nx + 1, nx - 1, nx + 1]) if (known[k + d]) { s += h[k + d]; c++; }
      if (c) { h[k] = s / c; front.push(k); }
    }
    for (const k of front) known[k] = 1;
  }
  // the source was drawn from 1 m contours: on gentle ground they read as steps every 30 m, so level ground is
  // smoothed widely and only real slopes (the mountain, the Sherbrooke escarpment) keep their detail
  const wide = h.slice(), mid = h.slice();
  blur(wide, nx, ny, 6); blur(mid, nx, ny, 3.2); blur(h, nx, ny, 1.7);
  const steep = new Float32Array(nx * ny);
  for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const k = j * nx + i, s = Math.hypot(mid[k + 1] - mid[k - 1], mid[k + nx] - mid[k - nx]) / (2 * DX), t = Math.max(0, Math.min(1, (s - 0.03) / 0.045));
    steep[k] = t * t * (3 - 2 * t);
  }
  blur(steep, nx, ny, 2);
  for (let k = 0; k < h.length; k++) h[k] = wide[k] + (h[k] - wide[k]) * Math.min(1, steep[k] * 1.25);

  // each body of water lies flat, a little under its lowest shore
  const X1 = x0 + nx * DX, Y1 = y0 + ny * DX, within = (x: number, y: number) => x > x0 && x < X1 && y > y0 && y < Y1;
  let river = 7, riverArea = 0;
  for (const p of pieces) {
    if (p.s !== SURF.water) continue;
    const zs: number[] = [], shore: number[] = [];
    let area = 0;
    for (const r of evenOdd(p.paths)) {
      area += areaOf(r);
      const step = Math.max(1, Math.floor(r.length / 4000));
      for (let i = 0; i < r.length; i += step) if (within(r[i].X / 1000, r[i].Y / 1000)) shore.push(at(h, r[i].X / 1000, r[i].Y / 1000));
    }
    for (let y = Math.max(p.y0, y0); y <= Math.min(p.y1, Y1); y += DX) for (let x = Math.max(p.x0, x0); x <= Math.min(p.x1, X1); x += DX) if (raster.at(x, y) === SURF.water) zs.push(at(raw, x, y));
    zs.sort((a, b) => a - b); shore.sort((a, b) => a - b);
    const bank = shore[Math.floor(shore.length * 0.2)] ?? 20, own = zs.length ? zs[Math.floor(zs.length * 0.3)] : bank;
    const z = area < 3000 ? bank - 0.25 : Math.min(own, bank - 0.6);
    p.z = Math.round(z * 100);
    if (area > riverArea) { riverArea = area; river = z; }
  }
  for (const p of pieces) if (p.z != null && Math.abs(p.z / 100 - river) < 1.2 && (p.x1 - p.x0) > 150) p.z = Math.round(river * 100);
  for (const p of pieces) {
    if (p.z == null) continue;
    const i0 = Math.max(0, Math.floor((p.x0 - x0) / DX)), i1 = Math.min(nx - 1, Math.ceil((p.x1 - x0) / DX));
    const j0 = Math.max(0, Math.floor((p.y0 - y0) / DX)), j1 = Math.min(ny - 1, Math.ceil((p.y1 - y0) / DX));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (deep[j * nx + i] && raster.at(x0 + i * DX, y0 + j * DX) === SURF.water) h[j * nx + i] = p.z / 100;
  }
  // decks and banks stay dry: the source shows a bridge at water level
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; if (!deep[k] && h[k] < river + 1.5) h[k] = river + 1.5; }
  return { nx, ny, x0, y0, dx: DX, water: river, h };
}
