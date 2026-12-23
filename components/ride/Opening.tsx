"use client";
/** The first screen: the city draws itself while the game loads, then one button. Rendered on the server too. */
import Link from "next/link";
import { useEffect, useState } from "react";
import { rideUI, useRide } from "@/lib/ride/store";
import { PlanCanvas } from "./PlanCanvas";
import { runtime, useRuntime } from "./runtime";
import { Key } from "./ui";

export function startRiding() {
  runtime.setState({ started: true });
  rideUI.setState({ phase: "ride", page: "none" });
}

function Go() {
  const progress = useRide((s) => s.progress), text = useRide((s) => s.loadText), ready = useRuntime((s) => s.ride !== null);
  const pct = Math.min(99, Math.round(progress * 100));
  // Enter starts from anywhere on the page
  useEffect(() => {
    if (!ready) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Enter" && !runtime.getState().started && !(e.target as HTMLElement).closest?.("a,button")) startRiding(); };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [ready]);
  return (
    <div className="rd-go">
      {ready ? (
        <button type="button" className="rd-start" onClick={startRiding}>Start riding</button>
      ) : (
        <div className="rd-load" role="progressbar" aria-label="Loading the ride" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={`${text}, ${pct}%`}>
          <span>{text}</span><span className="num">{pct}%</span>
          <i style={{ transform: `scaleX(${progress})` }} />
        </div>
      )}
      <p className="sr-only" aria-live="polite">{ready ? "Ready to ride" : ""}</p>
    </div>
  );
}

export function Opening() {
  const started = useRuntime((s) => s.started), failed = useRide((s) => s.failed);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!started) return;
    const t = setTimeout(() => setGone(true), 900);
    return () => { clearTimeout(t); setGone(false); };
  }, [started]);
  if (gone || failed) return null;
  return (
    <section className="rd-open" data-out={started || undefined} aria-label="The ride" inert={started}>
      <PlanCanvas />
      <Link className="rd-home" href="/">BIXI Citi</Link>
      <div className="rd-open-text">
        <h1>Ride Montréal</h1>
        <p className="rd-lede">Take a BIXI down real streets, past real buildings, trees and stations, built from the city&rsquo;s open records.</p>
        <ul className="rd-keys rd-for-keys" aria-label="Controls">
          <li><span><Key>W</Key></span>Pedal</li>
          <li><span><Key>A</Key><Key>D</Key></span>Steer</li>
          <li><span><Key>S</Key></span>Brake</li>
          <li><span><Key>Space</Key></span>Hop</li>
          <li><span><Key>M</Key></span>Map</li>
          <li><span><Key>Esc</Key></span>Menu</li>
        </ul>
        <p className="rd-for-touch rd-dim">Left thumb steers. Right thumb pedals and brakes. Drag the view to look around.</p>
        <Go />
        <p className="rd-small rd-for-keys">Arrow keys and gamepads work too. Best with sound.</p>
      </div>
    </section>
  );
}
