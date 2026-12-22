/**
 * The ride's world: true-scale metres on the site's shared projection
 * (lib/geo.ts). Data uses (x east, y north); three.js uses (x, up, -y).
 */
import { project } from "../geo";

/** Playable area: Old Montréal to Little Italy, Mount Royal to the Olympic Stadium. */
export const RIDE_REGION = { s: 45.487, n: 45.562, w: -73.628, e: -73.535 } as const;

/** Side of a data tile in metres. Tile (u, w) covers [u·T, (u+1)·T) east and [w·T, (w+1)·T) north. */
export const RIDE_TILE = 200;

export const tileOf = (x: number, y: number): [number, number] => [Math.floor(x / RIDE_TILE), Math.floor(y / RIDE_TILE)];
export const tileKey = (u: number, w: number) => `${u}_${w}`;

const [X0, Y0] = project(RIDE_REGION.s, RIDE_REGION.w);
const [X1, Y1] = project(RIDE_REGION.n, RIDE_REGION.e);
/** the area snapped outwards to whole tiles, in tile indices (u1 and w1 exclusive) */
export const RIDE_TILES = {
  u0: Math.floor(X0 / RIDE_TILE), w0: Math.floor(Y0 / RIDE_TILE),
  u1: Math.ceil(X1 / RIDE_TILE), w1: Math.ceil(Y1 / RIDE_TILE),
} as const;
export const RIDE_BOUNDS = {
  x0: RIDE_TILES.u0 * RIDE_TILE, y0: RIDE_TILES.w0 * RIDE_TILE,
  x1: RIDE_TILES.u1 * RIDE_TILE, y1: RIDE_TILES.w1 * RIDE_TILE,
} as const;
