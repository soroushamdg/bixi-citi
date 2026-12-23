"use client";
/** The running ride and what the interface knows about the person at it. Small: the first screen loads this. */
import { createStore } from "zustand/vanilla";
import { useStore } from "zustand";
import type { RideHandle } from "@/ride/core/game";

export type InputMode = "keys" | "pad" | "touch";
interface Runtime {
  ride: RideHandle | null;
  /** the first screen has been left */
  started: boolean;
  input: InputMode;
  /** a find or a trick, richer than a plain toast */
  news: { kind: "find" | "trick"; title: string; line: string; at: number } | null;
}
const START: Runtime = { ride: null, started: false, input: "keys", news: null };
export const runtime = createStore<Runtime>(() => START);
export const useRuntime = <T,>(sel: (s: Runtime) => T) => useStore(runtime, sel);
export const resetRuntime = () => runtime.setState((s) => ({ ...START, input: s.input }));
export const setInput = (input: InputMode) => { if (runtime.getState().input !== input) runtime.setState({ input }); };

/** a game module's interface, if that module is there and has it */
export const moduleApi = <T,>(name: string): Partial<T> | undefined => runtime.getState().ride?.ctx.get<Partial<T>>(name);

/** remembers which controls have been taught */
export const TAUGHT_KEY = "bixi-ride.taught.v1";
