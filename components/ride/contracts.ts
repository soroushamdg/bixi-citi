/**
 * What the interface expects from game modules, reached through `ctx.get(name)`.
 * Every method is optional at run time: the interface works, with less, when a module is missing.
 */
import type { RideHandle } from "@/ride/core/game";

export type RideCtxLike = RideHandle["ctx"];

/** "map": the city seen from above. The interface sets phase "map"; the module moves the camera and picks points on the canvas. */
export interface MapLabel {
  key: string;
  name: string;
  /** CSS pixels from the canvas's top left */
  x: number; y: number;
  /** false when behind the camera or hidden by a nearer label */
  on: boolean;
}
export interface MapApi {
  /** read once per animation frame; may return the same array every time */
  places(): readonly MapLabel[];
  /** fly down and ride from here; the module sets phase "ride" when it lands */
  choose(to: string | { lat: number; lon: number; heading?: number }): void;
  /** back to where the ride was left; the module sets phase "ride" */
  close(): void;
}

/** "photo": a free camera. The interface sets phase "photo"; the module handles drag, scroll and movement on the canvas. */
export interface PhotoApi {
  /** full-frame focal length in mm, 14 to 135 */
  focal: number;
  /** distance in focus, metres; null focuses on the middle of the picture */
  focus: number | null;
  set(p: { focal?: number; focus?: number | null }): void;
  /** draw one frame at full quality, without the interface */
  shutter(): Promise<Blob>;
}

/** "stations": BIXI docks near the ride. */
export interface StationMark { id: string; name: string; x: number; z: number; bikes: number; docks: number }
export interface StationsApi {
  /** live counts when known; `bikes` is −1 when not */
  list(): readonly StationMark[];
}

/** "trips": real rides from the open data. */
export interface TripsApi {
  /** ride along a real trip, from /ride?trip=ID */
  start(id: string): Promise<boolean> | boolean;
  /** the way to the destination as x, z pairs, or null */
  route(): Float32Array | null;
}

/** "hud": draws the minimap. */
export interface HudApi {
  /** start drawing into this canvas; returns the way to stop */
  attach(canvas: HTMLCanvasElement): () => void;
}
