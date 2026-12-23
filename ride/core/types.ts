/**
 * The contract between the parts of the ride. Everything on the main thread
 * gets one RideCtx; everything heavy runs in the tile worker as a pure
 * function (see build.ts). World space is metres, true scale: x east, y up,
 * z = −north.
 */
import type * as THREE from "three";
import type { RideIndex, RideTile, StreetGraphFile, Surf } from "@/lib/ride/format";
import type { RideTerrain } from "@/lib/ride/terrain";
import type { TileBuilt } from "./build";
import type { Season, Settings } from "@/lib/ride/store";

/** 0 = full detail (≲150 m), 1 = façades by shader (≲900 m). Beyond that the `far` module draws the city. */
export type Lod = 0 | 1;

export interface Quality {
  level: "low" | "standard" | "high" | "film";
  dpr: number;
  /** tile edge distances (m) at which LOD 0 and LOD 1 end */
  near: number; mid: number;
  shadow: number; shadowRange: number;
  ao: boolean; bloom: boolean;
  /** edges smoothed over several frames, which also lets the scene be drawn smaller than it is shown; without it one pass over the finished picture */
  taa: boolean;
  /** multipliers for how many cars, people and leaves */
  crowd: number; foliage: number;
  mobile: boolean;
}

export interface Clock {
  /** seconds since start, frozen while paused */
  t: number;
  /** this frame, seconds, at most 0.05; 0 while paused */
  dt: number;
  /** real seconds since start: menus and camera flights use this */
  real: number; realDt: number;
  /** minutes after midnight, Montréal; fractional */
  minute: number;
  frame: number;
}

export interface PlayerState {
  /** contact point of the bike on the ground */
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  /** heading in radians: 0 = north (−z), clockwise positive (π/2 = east, +x) */
  heading: number;
  /** m/s along the heading; negative while rolling back */
  speed: number;
  lean: number; steer: number; pitch: number; wheelie: number;
  /** crank angle and cadence (rad, rad/s) */
  crank: number; cadence: number;
  airborne: boolean;
  surface: Surf;
  /** true while the rider may move (not docked, not in a menu) */
  riding: boolean;
  /** put the bike down somewhere, facing `heading` */
  teleport(x: number, z: number, heading: number): void;
}

/** Fired across modules. Keep payloads plain. */
export interface RideEvents {
  bell: { pos: THREE.Vector3 };
  hop: { pos: THREE.Vector3; power: number };
  land: { pos: THREE.Vector3; impact: number; air: number };
  crash: { pos: THREE.Vector3; impact: number; with: "wall" | "car" | "person" | "prop" };
  skid: { pos: THREE.Vector3; on: boolean };
  surface: { from: Surf; to: Surf };
  trick: { name: string; score: number };
  teleport: { x: number; z: number };
  dock: { station: number; bikes: number };
  undock: { station: number; ebike: boolean };
  find: { key: string; title: string; line: string };
  street: { name: string; cross: string; hood: string };
  honk: { pos: THREE.Vector3; kind: "car" | "bus" | "truck" };
  /** a spoken street line, shown as a subtitle */
  say: { text: string; pos?: THREE.Vector3 };
  toast: { text: string; key?: string; ms?: number };
  photo: { blob: Blob };
}
export interface Bus {
  on<K extends keyof RideEvents>(k: K, f: (e: RideEvents[K]) => void): () => void;
  emit<K extends keyof RideEvents>(k: K, e: RideEvents[K]): void;
}

/** Light, sky and shading that every material shares. Owned by modules/light.ts. */
export interface Lighting {
  /**
   * Call once for every lit material in the game, before first use. Adds cascaded sun shadows,
   * street-lamp light, wetness/snow and height fog. Chains any onBeforeCompile already set.
   */
  setup<T extends THREE.Material>(m: T, opts?: { snow?: boolean; lamps?: boolean }): T;
  sunDir: THREE.Vector3;
  /** 0 full day … 1 deep night; lamps and windows come on with it */
  night: { value: number };
  /** 0…1 snow on the ground */
  snow: { value: number };
  wind: { value: THREE.Vector3 };
  time: { value: number };
  /** moving lights this frame (car headlights, bike lamp): call every frame, cheap, capped by distance */
  flash(x: number, y: number, z: number, r: number, g: number, b: number, range: number): void;
  exposure: number;
}

/** A collision answer: push the circle out along (nx, nz) by depth. */
export interface Hit { depth: number; nx: number; nz: number; kind: "wall" | "car" | "person" | "prop"; ref?: number }

export interface World {
  index: RideIndex;
  terrain: RideTerrain;
  /** terrain height under kerbs, at three.js x, z */
  groundY(x: number, z: number): number;
  /** the surface you would roll on: terrain plus kerb, plus what is there */
  surfaceAt(x: number, z: number): { y: number; s: Surf };
  /** upright circle against walls, trees, poles and moving bodies; deepest first */
  collide(x: number, z: number, r: number, y?: number, skip?: number): Hit[];
  /** first static obstacle along a ray in the ground plane (metres), or `max` */
  raycast(x: number, z: number, dx: number, dz: number, max: number): number;
  /** moving bodies: oriented boxes re-registered every frame by traffic and people */
  body(id: number, kind: "car" | "person", x: number, z: number, heading: number, halfL: number, halfW: number): void;
  tile(u: number, w: number): TileState | undefined;
  tiles(): Iterable<TileState>;
  /** resolves when everything within `r` metres of a place is built and on screen */
  ready(x: number, z: number, r?: number): Promise<void>;
  hoodAt(x: number, z: number): string;
  /**
   * true when houses hide an upright thing: centre, radius, absolute height of its top. For the eye of this frame, from late() on;
   * errs on the side of false. Shadows still need what it hides.
   */
  hidden(x: number, z: number, r: number, top: number): boolean;
  /** where tiles stream around; the camera unless a teleport or the map says otherwise */
  focus: THREE.Vector3;
  readonly pending: number;
}
export interface TileState { key: string; u: number; w: number; data: RideTile; built: TileBuilt | null; lod: Lod | -1 }

export interface Graph {
  file: StreetGraphFile;
  /** edge polyline in three.js x, z metres, a → b */
  line(edge: number): Float32Array;
  length(edge: number): number;
  /** edges leaving a node */
  out(node: number): Uint32Array | number[];
  nodePos(node: number): [x: number, z: number];
  /** nearest edge, how far along it (m), and distance */
  nearest(x: number, z: number, max?: number, accept?: (edge: number) => boolean): { edge: number; at: number; d: number } | null;
  /** cycling route as x, z pairs (metres); null when unreachable */
  route(x0: number, z0: number, x1: number, z1: number, mode?: "bike" | "car"): Float32Array | null;
}

export interface RideCtx {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  canvas: HTMLCanvasElement;
  q: Quality;
  clock: Clock;
  bus: Bus;
  light: Lighting;
  world: World;
  graph: Graph;
  player: PlayerState;
  /** the material all baked static geometry uses (modules/materials.ts) */
  worldMaterial: THREE.Material;
  settings(): Settings;
  season(): Season;
  /** other modules by name, typed by the caller; prefer events */
  get<T>(name: string): T | undefined;
  /** a stable 0…1 random stream from a seed */
  rng(seed: number): () => number;
}

export interface RideModule {
  name: string;
  /** load assets; the game shows progress and waits for all of them */
  init?(progress: (p: number) => void): Promise<void>;
  /** a tile arrived or changed LOD; `built` holds what the worker made. Return nothing: keep your own maps by key */
  onTile?(t: TileState): void;
  offTile?(t: TileState): void;
  update?(): void;
  /** after the camera is final, before rendering */
  late?(): void;
  /** quality or season changed */
  retune?(): void;
  dispose?(): void;
}
export type ModuleFactory = (ctx: RideCtx) => RideModule;
