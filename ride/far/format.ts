/**
 * The city beyond the streamed tiles, written by bake.mts to public/ride/far:
 *
 *   city.bin.gz   prisms: merged rows and single large buildings, chunk by chunk (below)
 *   city-far.bin.gz  the same, coarser: what stands for a chunk from a couple of kilometres on
 *   land.bin.gz   one triangulated height field out to the horizon, water at its own level
 *   near.webp     5 m a pixel over NEAR: r streets, g tree canopy, b water 0 · built ground 128 · grass 255
 *   wide.webp     20 m a pixel over WIDE, same channels
 *   lamps.bin.gz  street lamps: Int16 x, y in 0.5 m from (0, 0), then height above the sea in 0.5 m
 *   trees.bin.gz  every tree of the ride, by bake-trees.mts
 *   bridges.json  decks at true height
 *
 * World metres, x east, y north, true scale.
 */
import { RIDE_TILES } from "@/lib/ride/geo";

export interface Rect { x0: number; y0: number; w: number; h: number; m: number }
export const NEAR: Rect = { x0: -5000, y0: -6000, w: 12000, h: 12000, m: 5 };
export const WIDE: Rect = { x0: -30800, y0: -16000, w: 43600, h: 37500, m: 20 };
/** building heights as a picture: NEAR's square at 5 m a pixel, k metres a step */
export const HIGH = { x0: NEAR.x0, y0: NEAR.y0, w: NEAR.w, m: 5, k: 0.8 };
/** side of a chunk: the unit of culling */
export const CHUNK = 1200;
export const NU = RIDE_TILES.u1 - RIDE_TILES.u0, NW = RIDE_TILES.w1 - RIDE_TILES.w0;
/** index of a ride tile in the visibility mask; 0 = outside, always shown */
export const maskOf = (u: number, w: number) => (u < RIDE_TILES.u0 || w < RIDE_TILES.w0 || u >= RIDE_TILES.u1 || w >= RIDE_TILES.w1 ? 0 : (w - RIDE_TILES.w0) * NU + (u - RIDE_TILES.u0) + 1);

export const ROOF = { tar: 0, white: 1, metal: 2, slate: 3, church: 4 } as const;
/** added to the roof: this outline is one building, not a row run together */
export const LONE = 8;
export interface Prism {
  /** outline, counter-clockwise, x east, y north, not closed */
  r: number[];
  /** ground-floor level, how far the walls reach below it, and height above it */
  base: number; foot: number; h: number;
  mat: number; rgb: readonly [number, number, number];
  /** façade code of KIND.facade (pattern | storey height << 4) and storeys */
  extra: number; n: number; rand: number; roof: number; tile: number;
}
const MAGIC = 0x46415243, REC = 16;

export function encodeCity(list: Prism[]): Uint8Array {
  const at = (p: Prism) => [Math.floor(p.r[0] / CHUNK), Math.floor(p.r[1] / CHUNK)];
  const chunks = new Map<string, Prism[]>();
  for (const p of list) { const k = at(p).join(); const l = chunks.get(k); if (l) l.push(p); else chunks.set(k, [p]); }
  const pts = list.reduce((s, p) => s + p.r.length / 2, 0), nc = chunks.size;
  const buf = new ArrayBuffer(16 + nc * 8 + list.length * REC + pts * 4), dv = new DataView(buf);
  dv.setInt32(0, MAGIC, true); dv.setInt32(4, nc, true); dv.setInt32(8, list.length, true); dv.setInt32(12, pts, true);
  let c = 16, o = 16 + nc * 8, q = o + list.length * REC;
  for (const [k, l] of chunks) {
    const [cu, cw] = k.split(",").map(Number);
    dv.setInt16(c, cu, true); dv.setInt16(c + 2, cw, true); dv.setInt32(c + 4, l.length, true); c += 8;
    for (const p of l) {
      dv.setInt16(o, Math.round(p.base * 10), true); dv.setUint16(o + 2, Math.round(p.h * 10), true); dv.setUint16(o + 4, p.tile, true);
      [p.r.length / 2, p.mat, p.rgb[0], p.rgb[1], p.rgb[2], p.extra, Math.min(255, p.n), p.rand, p.roof, Math.min(255, Math.round(p.foot * 10))].forEach((v, i) => dv.setUint8(o + 6 + i, v));
      o += REC;
      for (let i = 0; i < p.r.length; i += 2, q += 4) { dv.setInt16(q, Math.round((p.r[i] - cu * CHUNK) * 4), true); dv.setInt16(q + 2, Math.round((p.r[i + 1] - cw * CHUNK) * 4), true); }
    }
  }
  return new Uint8Array(buf);
}

export interface CityChunk { u: number; w: number; list: Prism[] }
export function decodeCity(buf: ArrayBuffer): CityChunk[] {
  const dv = new DataView(buf);
  if (dv.getInt32(0, true) !== MAGIC) throw new Error("not a far city file");
  const nc = dv.getInt32(4, true), n = dv.getInt32(8, true), out: CityChunk[] = [];
  let o = 16 + nc * 8, q = o + n * REC;
  for (let i = 0, c = 16; i < nc; i++, c += 8) {
    const u = dv.getInt16(c, true), w = dv.getInt16(c + 2, true), m = dv.getInt32(c + 4, true), list: Prism[] = [];
    for (let k = 0; k < m; k++, o += REC) {
      const b = (j: number) => dv.getUint8(o + 6 + j), r: number[] = [];
      for (let j = b(0); j > 0; j--, q += 4) r.push(dv.getInt16(q, true) / 4 + u * CHUNK, dv.getInt16(q + 2, true) / 4 + w * CHUNK);
      list.push({ r, base: dv.getInt16(o, true) / 10, h: dv.getUint16(o + 2, true) / 10, tile: dv.getUint16(o + 4, true), mat: b(1), rgb: [b(2), b(3), b(4)], extra: b(5), n: b(6), rand: b(7), roof: b(8), foot: b(9) / 10 });
    }
    out.push({ u, w, list });
  }
  return out;
}

/** land.bin: Int32 vertices, triangles, chunks, 0 · Int32 triangles per chunk [chunks] · Float32 x, y, z(up) per vertex · Uint32 indices */
export interface Land { pos: Float32Array; idx: Uint32Array; chunks: Int32Array }
export function encodeLand(l: Land): Uint8Array {
  const buf = new ArrayBuffer(16 + l.chunks.byteLength + l.pos.byteLength + l.idx.byteLength);
  new Int32Array(buf, 0, 4).set([l.pos.length / 3, l.idx.length / 3, l.chunks.length, 0]);
  new Int32Array(buf, 16, l.chunks.length).set(l.chunks);
  new Float32Array(buf, 16 + l.chunks.byteLength, l.pos.length).set(l.pos);
  new Uint32Array(buf, 16 + l.chunks.byteLength + l.pos.byteLength).set(l.idx);
  return new Uint8Array(buf);
}
export function decodeLand(buf: ArrayBuffer): Land {
  const [nv, nt, nc] = new Int32Array(buf, 0, 3), a = 16 + nc * 4, b = a + nv * 12;
  return { chunks: new Int32Array(buf, 16, nc), pos: new Float32Array(buf, a, nv * 3), idx: new Uint32Array(buf, b, nt * 3) };
}

export interface FarBridge {
  key: string; kind: "cantilever" | "cablestayed" | "truss" | "deck"; clearance: number;
  /** carriageways: points [x, y, deck height, over water]; the first carries the main span a…b (metres along it) */
  paths: Array<{ w: number; pts: Array<[number, number, number, number]> }>;
  main: { a: number; b: number } | null;
}

/** trees.bin, column by column so that it packs well: Uint32 count · Int16 x, y [2 per metre] · Int16 crown middle [4 per metre] · Uint16 seed · Uint8 radius [10 per metre] · Uint8 species */
export interface FarTree { x: number; y: number; z: number; r: number; seed: number; kind: number }
export interface FarTrees { n: number; x: Int16Array; y: Int16Array; z: Int16Array; seed: Uint16Array; r: Uint8Array; kind: Uint8Array }
export function decodeTrees(buf: ArrayBuffer): FarTrees {
  const n = new Uint32Array(buf, 0, 1)[0], at = (k: number) => 4 + n * 2 * k;
  return { n, x: new Int16Array(buf, at(0), n), y: new Int16Array(buf, at(1), n), z: new Int16Array(buf, at(2), n), seed: new Uint16Array(buf, at(3), n), r: new Uint8Array(buf, at(4), n), kind: new Uint8Array(buf, at(4) + n, n) };
}
export function encodeTrees(l: FarTree[]): Uint8Array {
  const buf = new ArrayBuffer(4 + l.length * 10); new Uint32Array(buf, 0, 1)[0] = l.length;
  const t = decodeTrees(buf);
  l.forEach((p, i) => { t.x[i] = Math.round(p.x * 2); t.y[i] = Math.round(p.y * 2); t.z[i] = Math.round(p.z * 4); t.seed[i] = Math.round(p.seed * 65535); t.r[i] = Math.min(255, Math.round(p.r * 10)); t.kind[i] = p.kind; });
  return new Uint8Array(buf);
}
