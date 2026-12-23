/**
 * Unpacks the distance and builds its geometry off the main thread. Far buildings come once, whole; near ones chunk by
 * chunk as the camera asks for them. Posts plain typed arrays, all transferred.
 */
import { decodeRideTerrain, heightAt } from "@/lib/ride/terrain";
import { RIDE_BOUNDS } from "@/lib/ride/geo";
import { buildBridges } from "./bridges";
import { buildChunk, type CityMesh } from "./prism";
import { decodeCity, decodeLand, decodeTrees, HIGH, type FarTrees, type CityChunk, type FarBridge, type Prism } from "./format";
import { fill } from "../build/street/raster";

export interface FarChunk extends CityMesh { u: number; w: number }
export type FarReply =
  | { kind: "coarse"; chunks: FarChunk[]; fine: Array<[number, number]> }
  | { kind: "fine"; chunk: FarChunk }
  | { kind: "land"; position: Float32Array; normal: Float32Array; index: Uint32Array }
  | { kind: "high"; data: Uint8Array }
  | { kind: "lamps"; position: Int16Array }
  | { kind: "trees"; trees: FarTrees }
  | { kind: "bridges"; mesh: CityMesh["mesh"]; lights: Float32Array };
export type FarAsk = { base: string } | { u: number; w: number };

const gz = async (url: string) => {
  let r = await fetch(url).catch(() => null);
  // a dropped connection comes back: once more, a little later
  if (!r?.ok) { await new Promise((ok) => setTimeout(ok, 2000)); r = await fetch(url); }
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const buf = await r.arrayBuffer(), b = new Uint8Array(buf);
  return b[0] === 0x1f && b[1] === 0x8b ? new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : buf;
};
const post = (m: FarReply, t: ArrayBufferView[]) => self.postMessage(m, { transfer: [...new Set(t.map((a) => a.buffer as ArrayBuffer))] });
const parts = (c: CityMesh) => [...Object.values(c.mesh), c.tile] as ArrayBufferView[];
let fine = new Map<string, CityChunk>();

function land(buf: ArrayBuffer) {
  const { pos, idx } = decodeLand(buf), n = pos.length / 3, position = new Float32Array(pos.length), normal = new Float32Array(pos.length), index = idx.slice();
  for (let i = 0; i < n; i++) { position[i * 3] = pos[i * 3]; position[i * 3 + 1] = pos[i * 3 + 2]; position[i * 3 + 2] = -pos[i * 3 + 1]; }
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3, P = position;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) { normal[k] += nx; normal[k + 1] += ny; normal[k + 2] += nz; }
  }
  for (let k = 0; k < normal.length; k += 3) { const l = Math.hypot(normal[k], normal[k + 1], normal[k + 2]) || 1; normal[k] /= l; normal[k + 1] /= l; normal[k + 2] /= l; }
  post({ kind: "land", position, normal, index }, [position, normal, index]);
}
/** building heights over the ground, for shadows and shade beyond the shadow maps */
function high(sets: Iterable<Prism>[]) {
  const n = Math.round(HIGH.w / HIGH.m), d = new Uint8Array(n * n), B = RIDE_BOUNDS;
  sets.forEach((set, i) => {
    for (const p of set) {
      // coarse blocks only where there are no fine ones
      if (i && (p.r[0] > B.x0 && p.r[0] < B.x1 && p.r[1] > B.y0 && p.r[1] < B.y1)) continue;
      const r = p.r.map((v, k) => v - (k & 1 ? HIGH.y0 : HIGH.x0));
      if (r.some((v) => v < 0 || v > HIGH.w)) continue;
      fill(d, n, HIGH.m, [r], Math.max(1, Math.min(255, Math.round(p.h / HIGH.k))));
    }
  });
  post({ kind: "high", data: d }, [d]);
}
const all = function* (l: Iterable<CityChunk>) { for (const c of l) yield* c.list; };

self.onmessage = ({ data }: MessageEvent<FarAsk>) => {
  if ("u" in data) {
    const c = fine.get(`${data.u},${data.w}`);
    if (c) { const m = { u: c.u, w: c.w, ...buildChunk(c.list, true) }; post({ kind: "fine", chunk: m }, parts(m)); }
    return;
  }
  // thrown outside the promise it reaches the page as an error event
  load(data.base).catch((e) => setTimeout(() => { throw e; }));
};
async function load(base: string) {
  const file = (n: string) => gz(`${base}/ride/far/${n}`);
  const near = file("city.bin.gz"), lamps = file("lamps.bin.gz"), bridges = file("bridges.json"), terrain = gz(`${base}/ride/terrain.bin.gz`);
  land(await file("land.bin.gz"));
  const coarse = decodeCity(await file("city-far.bin.gz"));
  const nearBuf = decodeCity(await near);
  fine = new Map(nearBuf.map((c) => [`${c.u},${c.w}`, c]));
  const chunks = coarse.map((c) => ({ u: c.u, w: c.w, ...buildChunk(c.list, false) }));
  post({ kind: "coarse", chunks, fine: nearBuf.map((c) => [c.u, c.w]) }, chunks.flatMap(parts));
  const trees = decodeTrees(await file("trees.bin.gz"));
  post({ kind: "trees", trees }, [trees.x]);
  high([all(nearBuf), all(coarse)]);
  const l = new Int16Array(await lamps);
  post({ kind: "lamps", position: l }, [l]);
  const t = decodeRideTerrain(await terrain), b = buildBridges(JSON.parse(new TextDecoder().decode(await bridges)) as FarBridge[], (x, z) => heightAt(t, x, -z), t.water);
  post({ kind: "bridges", mesh: b.mesh, lights: b.lights }, [...Object.values(b.mesh) as ArrayBufferView[], b.lights]);
}
