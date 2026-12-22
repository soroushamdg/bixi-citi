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

/** Read saved progress, then keep saving it (at most once a second). Browser only. */
export function persistRide(): () => void {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Saved> | null;
    if (s) rideUI.setState({ ...s, settings: { ...DEFAULTS, ...s.settings } });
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
  return () => { un(); clearTimeout(timer); removeEventListener("pagehide", save); };
}
