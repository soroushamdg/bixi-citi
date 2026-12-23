/**
 * What the tile worker returns, and the builders it runs. A builder is a pure
 * function of the tile: no three.js, no DOM. Register it in ride/build/index.ts.
 */
import type { RideTile } from "@/lib/ride/format";
import { heightAt, type RideTerrain } from "@/lib/ride/terrain";
import { RIDE_TILE } from "@/lib/ride/geo";
import { MeshWriter } from "./mesh";
import { pack, type TileMesh } from "./pack";

/** SurfaceGrid: what is underfoot, 0.5 m cells, row 0 at the south edge */
export const SURF_CELL = 0.5;
export const SURF_N = RIDE_TILE / SURF_CELL;
/** height of raised ground over the carriageway */
export const KERB = 0.15;

/**
 * One instance = 8 floats, tile-local like MeshData:
 * x, y, z, heading (rad, clockwise from north), scale, variant, seed 0…1, extra
 */
export const INST = 8;

export interface TileBuilt {
  lod: 0 | 1;
  /** everything the builders wrote, as one mesh the core draws with ctx.worldMaterial; null once it is on the card */
  mesh: TileMesh | null;
  /** instance lists by prototype name; the module that owns the prototype draws them */
  inst: Record<string, Float32Array>;
  /** any other typed arrays a builder wants to hand to its main-thread module */
  extra: Record<string, Float32Array | Uint8Array | Uint16Array | Uint32Array>;
  /** walls: x0, z0, x1, z1, top y — tile-local */
  seg: Float32Array;
  /** posts and trunks: x, z, radius, top y — tile-local */
  cir: Float32Array;
  /** SurfaceGrid; from the ground builder, LOD 0 and 1 */
  surf: Uint8Array | null;
  /** street lights: x, y, z, r, g, b, range, 0 — tile-local */
  lamp: Float32Array;
  /** how long the builders took, ms */
  ms: number;
}

export interface BuildCtx {
  tile: RideTile;
  lod: 0 | 1;
  season: "summer" | "autumn" | "winter";
  /** terrain height at tile-local x east, y north, both in metres */
  h(x: number, y: number): number;
  /** deterministic 0…1 stream */
  rng(seed: number): () => number;
  /** a writer whose mesh is returned under this name (add ":ns" for geometry that casts no shadow) */
  mesh(name: string): MeshWriter;
  inst(name: string, x: number, y: number, z: number, heading: number, scale?: number, variant?: number, seed?: number, extra?: number): void;
  seg(x0: number, z0: number, x1: number, z1: number, top: number): void;
  cir(x: number, z: number, r: number, top: number): void;
  lamp(x: number, y: number, z: number, rgb: readonly [number, number, number], range: number): void;
  extra: TileBuilt["extra"];
  /** set by the ground builder, which runs first; later builders may read it */
  surf: Uint8Array | null;
  surfAt(x: number, y: number): number;
}
export type Builder = (b: BuildCtx) => void;

export const mulberry = (a: number) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export function runBuilders(tile: RideTile, terrain: RideTerrain, lod: 0 | 1, season: BuildCtx["season"], builders: Array<[string, Builder]>): TileBuilt {
  const t0 = performance.now(), ox = tile.u * RIDE_TILE, oy = tile.w * RIDE_TILE;
  const meshes = new Map<string, MeshWriter>(), inst = new Map<string, number[]>();
  const seg: number[] = [], cir: number[] = [], lamp: number[] = [];
  const b: BuildCtx = {
    tile, lod, season, surf: null, extra: {},
    h: (x, y) => heightAt(terrain, ox + x, oy + y),
    rng: mulberry,
    mesh(name) { let m = meshes.get(name); if (!m) meshes.set(name, (m = new MeshWriter(lod === 0))); return m; },
    inst(name, x, y, z, heading, scale = 1, variant = 0, seed = 0, extra = 0) {
      let l = inst.get(name); if (!l) inst.set(name, (l = []));
      l.push(x, y, z, heading, scale, variant, seed, extra);
    },
    seg: (...a) => void seg.push(...a),
    cir: (...a) => void cir.push(...a),
    lamp: (x, y, z, c, range) => void lamp.push(x, y, z, c[0], c[1], c[2], range, 0),
    surfAt(x, y) {
      const i = Math.floor(x / SURF_CELL), j = Math.floor(y / SURF_CELL);
      return this.surf && i >= 0 && j >= 0 && i < SURF_N && j < SURF_N ? this.surf[j * SURF_N + i] : 0;
    },
  };
  for (const [name, f] of builders) {
    try { f(b); } catch (e) { console.error(`tile ${tile.u}_${tile.w} builder ${name}`, e); }
  }
  const mesh = pack([...meshes], lod ? 100 : 25);
  for (const m of meshes.values()) m.release();
  return {
    lod, mesh,
    inst: Object.fromEntries([...inst].map(([k, l]) => [k, new Float32Array(l)])),
    extra: b.extra, seg: new Float32Array(seg), cir: new Float32Array(cir), surf: b.surf, lamp: new Float32Array(lamp), ms: performance.now() - t0,
  };
}
export const transfers = (t: TileBuilt): ArrayBuffer[] => {
  const s = new Set<ArrayBuffer>();
  const add = (a: ArrayBufferView | null | undefined) => { if (a && a.byteLength) s.add(a.buffer as ArrayBuffer); };
  if (t.mesh) for (const a of Object.values(t.mesh)) if (ArrayBuffer.isView(a)) add(a);
  Object.values(t.inst).forEach(add); Object.values(t.extra).forEach(add);
  [t.seg, t.cir, t.surf, t.lamp].forEach(add);
  return [...s];
};
