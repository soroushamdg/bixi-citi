"use client";
/** Everything the ride's interface shows or changes. The game loop reads it; React renders it. */
import { createStore } from "zustand/vanilla";
import { useStore } from "zustand";

export type Season = "summer" | "autumn" | "winter";
/** loading → ride ⇄ (paused | map | photo | data) */
export type Phase = "loading" | "ride" | "paused" | "map" | "photo" | "data";
export type MenuPage = "none" | "finds" | "settings" | "controls" | "credits";

export interface Settings {
  sound: boolean;
  volume: number;
  /** minutes after midnight */
  minute: number;
  /** "fixed" keeps the slider's hour, "flow" lets a day pass in 48 min, "live" is Montréal now */
  time: "fixed" | "flow" | "live";
  season: Season;
  view: "handlebars" | "behind";
  picture: "auto" | "low" | "standard" | "high" | "film";
  hud: boolean;
  units: "kmh" | "mph";
  /** real BIXI rides around you, from the trip data */
  ghosts: boolean;
}

export interface RideUI {
  phase: Phase;
  page: MenuPage;
  progress: number;
  loadText: string;
  settings: Settings;
  /** HUD, written a few times a second by the game */
  speed: number;
  street: string; cross: string; hood: string;
  heading: number;
  /** what E would do now, if anything */
  prompt: { key: string; text: string; sub?: string } | null;
  hint: { key?: string; text: string } | null;
  toast: { text: string; at: number } | null;
  say: { text: string; at: number } | null;
  minute: number;
  /** measured, for "Runs on" */
  fps: number; gpu: string; size: string;
  /** progress that is saved */
  finds: Record<string, number>;
  hoods: string[];
  docks: string[];
  metres: number;
  tricks: Record<string, number>;
  /** a real trip being ridden, or a chosen destination */
  trip: { from: string; to: string; metres: number; left: number; realSeconds: number; t: number; done: boolean } | null;
  failed: string | null;
}

export const DEFAULTS: Settings = {
  sound: true, volume: 0.8, minute: 15 * 60 + 30, time: "fixed", season: "autumn",
  view: "handlebars", picture: "auto", hud: true, units: "kmh", ghosts: true,
};
const KEY = "bixi-ride.v1";
type Saved = Pick<RideUI, "settings" | "finds" | "hoods" | "docks" | "metres" | "tricks">;

export const rideUI = createStore<RideUI>(() => ({
  phase: "loading", page: "none", progress: 0, loadText: "Opening the city", settings: DEFAULTS,
  speed: 0, street: "", cross: "", hood: "", heading: 0, prompt: null, hint: null, toast: null, say: null, minute: DEFAULTS.minute,
  fps: 0, gpu: "", size: "", finds: {}, hoods: [], docks: [], metres: 0, tricks: {}, trip: null, failed: null,
}));
export const useRide = <T,>(sel: (s: RideUI) => T) => useStore(rideUI, sel);

export const setSetting = <K extends keyof Settings>(k: K, v: Settings[K]) =>
  rideUI.setState((s) => ({ settings: { ...s.settings, [k]: v } }));

const oneOf = <T,>(v: unknown, among: readonly T[], or: T): T => (among.includes(v as T) ? (v as T) : or);
const num = (v: unknown, lo: number, hi: number, or: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const words = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string"))] : []);
const numbers = (v: unknown) => Object.fromEntries(Object.entries(obj(v)).filter((e): e is [string, number] => Number.isFinite(e[1])));
/** What storage holds may be old, cut short or edited: keep what makes sense, or one bad value stops every later ride. */
export function readSaved(raw: unknown): Saved {
  const r = obj(raw), s = obj(r.settings), D = DEFAULTS, flag = (k: "sound" | "hud" | "ghosts") => oneOf(s[k], [true, false], D[k]);
  return {
    settings: {
      sound: flag("sound"), hud: flag("hud"), ghosts: flag("ghosts"), volume: num(s.volume, 0, 1, D.volume), minute: num(s.minute, 0, 1439, D.minute),
      time: oneOf(s.time, ["fixed", "flow", "live"], D.time), season: oneOf(s.season, ["summer", "autumn", "winter"], D.season),
      view: oneOf(s.view, ["handlebars", "behind"], D.view), picture: oneOf(s.picture, ["auto", "low", "standard", "high", "film"], D.picture), units: oneOf(s.units, ["kmh", "mph"], D.units),
    },
    finds: numbers(r.finds), tricks: numbers(r.tricks), hoods: words(r.hoods), docks: words(r.docks), metres: num(r.metres, 0, 1e9, 0),
  };
}

/** Read saved progress, then keep saving it (at most once a second). Browser only. */
export function persistRide(): () => void {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) rideUI.setState(readSaved(JSON.parse(raw)));
  } catch { /* private mode or old data: start fresh */ }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const save = () => {
    timer = undefined;
    const { settings, finds, hoods, docks, metres, tricks } = rideUI.getState();
    try { localStorage.setItem(KEY, JSON.stringify({ settings, finds, hoods, docks, metres, tricks } satisfies Saved)); } catch { /* full or blocked */ }
  };
  const un = rideUI.subscribe((a, b) => {
    if (a.settings !== b.settings || a.finds !== b.finds || a.hoods !== b.hoods || a.docks !== b.docks || a.tricks !== b.tricks || Math.abs(a.metres - b.metres) > 0) timer ??= setTimeout(save, 1000);
  });
  addEventListener("pagehide", save);
  return () => { un(); if (timer) { clearTimeout(timer); save(); } removeEventListener("pagehide", save); };
}
