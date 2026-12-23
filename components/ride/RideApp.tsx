"use client";
/** The ride's interface: which layer shows in which phase, and the keys that move between them. */
import dynamic from "next/dynamic";
import { Suspense, useEffect, useRef, useState } from "react";
import { rideUI, setSetting, useRide, type Phase } from "@/lib/ride/store";
import { Failure } from "./Failure";
import { Hud } from "./Hud";
import { Menu } from "./Menu";
import { goTo, menuBack } from "./phase";
import { runtime, setInput, useRuntime } from "./runtime";
import { bootRide } from "./start";
import { startRiding } from "./Opening";
import { Touch } from "./Touch";

/** a screen that could not be downloaded: say so and ride on, instead of losing the ride to an error */
function Missing() {
  useEffect(() => { rideUI.setState({ toast: { text: "That could not be downloaded. Check your connection and reload the page.", at: performance.now() } }); goTo("ride"); }, []);
  return null;
}
const missing = () => ({ default: Missing });
const CityMap = dynamic(() => import("./CityMap").catch(missing), { ssr: false });
const Photo = dynamic(() => import("./Photo").catch(missing), { ssr: false });
const DataSlot = dynamic(() => import("./DataSlot").catch(missing), { ssr: false });

const typing = (e: KeyboardEvent) => (e.target as HTMLElement).matches?.("input:not([type=range]),textarea,select");
const PHASE_KEY: Record<string, Phase> = { KeyM: "map", KeyP: "photo", KeyT: "data" };

function useKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { phase, settings } = rideUI.getState();
      if (phase === "loading" || !runtime.getState().started || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if (e.code === "Escape") {
        if (e.defaultPrevented) return;
        e.preventDefault();
        if (phase === "paused") menuBack(); else goTo(phase === "ride" ? "paused" : "ride");
        return;
      }
      if (typing(e) || phase === "paused") return;
      const to = PHASE_KEY[e.code];
      if (to) { e.preventDefault(); goTo(phase === to ? "ride" : to); }
      else if (e.code === "KeyH" && phase === "ride") setSetting("hud", !settings.hud);
    };
    const onHide = () => { if (document.hidden && rideUI.getState().phase === "ride" && runtime.getState().started) goTo("paused"); };
    // leaving full screen with Esc means "stop": show the menu
    const onFs = () => { if (!document.fullscreenElement && rideUI.getState().phase === "ride" && runtime.getState().started) goTo("paused"); };
    addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", onHide);
    document.addEventListener("fullscreenchange", onFs);
    return () => { removeEventListener("keydown", onKey); document.removeEventListener("visibilitychange", onHide); document.removeEventListener("fullscreenchange", onFs); };
  }, []);
}

/** Start and View on a gamepad, outside the menu (which reads the pad itself). */
function usePadButtons() {
  useEffect(() => {
    let was = 0;
    const t = setInterval(() => {
      const p = [...(navigator.getGamepads?.() ?? [])].find((g) => g?.connected);
      if (!p) return;
      const now = (p.buttons[9]?.pressed ? 1 : 0) | (p.buttons[8]?.pressed ? 2 : 0) | (p.buttons[0]?.pressed ? 4 : 0), hit = now & ~was;
      was = now;
      if (!hit) return;
      const { phase } = rideUI.getState();
      if (!runtime.getState().started) { if (runtime.getState().ride) { setInput("pad"); startRiding(); } return; }
      if (hit & 1 && phase !== "paused") goTo(phase === "ride" ? "paused" : "ride");
      if (hit & 2 && (phase === "ride" || phase === "map")) goTo(phase === "ride" ? "map" : "ride");
    }, 60);
    return () => clearInterval(t);
  }, []);
}

/** Pointer still: the buttons go. Everything still: the whole read-out goes, and the street is yours. */
function useIdle() {
  const [idle, setIdle] = useState<"" | "pointer" | "all">("");
  useEffect(() => {
    let pointer = performance.now(), any = pointer;
    const point = () => { pointer = any = performance.now(); setIdle(""); }, act = () => { any = performance.now(); setIdle((i) => (i === "all" ? "pointer" : i)); };
    const t = setInterval(() => {
      const now = performance.now(), s = rideUI.getState();
      if (s.phase !== "ride" || !runtime.getState().started || Math.abs(s.speed) > 0.3 || s.prompt || s.hint || s.trip) any = now;
      setIdle(now - pointer < 3000 ? "" : now - any > 12000 ? "all" : "pointer");
    }, 400);
    addEventListener("pointermove", point, { passive: true });
    addEventListener("pointerdown", point, { passive: true });
    addEventListener("keydown", act);
    return () => { clearInterval(t); removeEventListener("pointermove", point); removeEventListener("pointerdown", point); removeEventListener("keydown", act); };
  }, []);
  return idle;
}

export default function RideApp() {
  const box = useRef<HTMLDivElement>(null);
  const phase = useRide((s) => s.phase), failed = useRide((s) => s.failed), started = useRuntime((s) => s.started), input = useRuntime((s) => s.input);
  const idle = useIdle();
  useKeys();
  usePadButtons();
  useEffect(() => {
    if (matchMedia("(pointer:coarse)").matches) setInput("touch");
    return bootRide(box.current!);
  }, []);
  // while riding, no button may hold the focus: Space hops
  useEffect(() => {
    if (started && phase === "ride") (document.activeElement as HTMLElement | null)?.blur?.();
  }, [started, phase]);

  return (
    <div className="rd-app" data-phase={phase} data-input={input} data-idle={(phase === "ride" && idle) || undefined}>
      <div ref={box} className="rd-stage" />
      {failed ? <Failure why={failed} /> : started && (
        // nothing in here may suspend past this point: the game itself lives beside it
        <Suspense>
          {phase === "ride" && <Hud />}
          {phase === "ride" && input === "touch" && <Touch />}
          {phase === "paused" && <Menu />}
          {phase === "map" && <CityMap />}
          {phase === "photo" && <Photo />}
          {phase === "data" && <DataSlot />}
        </Suspense>
      )}
      <p className="rd-credit">© OpenStreetMap contributors · Ville de Montréal<span>, CC BY 4.0</span> · BIXI<span> Montréal</span> open data</p>
    </div>
  );
}
