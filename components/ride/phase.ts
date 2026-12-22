"use client";
import { rideUI, type Phase } from "@/lib/ride/store";
import type { MapApi } from "./contracts";
import { runtime } from "./runtime";

export const goTo = (phase: Phase) => {
  const from = rideUI.getState().phase;
  if (from === phase) return;
  // the map lands the rider itself when it can
  const map = runtime.getState().ride?.ctx.get<Partial<MapApi>>("map");
  if (from === "map" && phase === "ride" && map?.close) map.close();
  else rideUI.setState({ phase, page: "none" });
};

/** a key press the game understands, for buttons without a keyboard */
export function pressKey(code: string, key: string, hold = 60) {
  dispatchEvent(new KeyboardEvent("keydown", { code, key, bubbles: true }));
  setTimeout(() => dispatchEvent(new KeyboardEvent("keyup", { code, key, bubbles: true })), hold);
}

/** Esc in the menu: from a page to the list, from the list to the street */
export function menuBack() {
  const { page } = rideUI.getState();
  if (page === "none") { goTo("ride"); return; }
  rideUI.setState({ page: "none" });
  const focus = () => document.querySelector<HTMLElement>(`.rd-menu [data-page=${page}]`)?.focus();
  focus();
  // on small screens the list only appears with the next frame
  requestAnimationFrame(focus);
}
