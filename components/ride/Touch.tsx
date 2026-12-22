"use client";
/** Thumbs: steer on the left, pedal and brake on the right. The middle of the screen stays free for looking around. */
import { useEffect, useRef } from "react";
import { input } from "@/ride/player/input";
import { pressKey } from "./phase";
import { Icon } from "./ui";

/** The player reads this object every frame; more than full pedal means standing up. */
const send = (next: Partial<Pick<typeof input, "steer" | "pedal" | "brake">>) => { Object.assign(input, next); };

export function Touch() {
  const knob = useRef<HTMLElement>(null);
  // whatever was held when the screen changes is let go
  useEffect(() => () => send({ steer: 0, pedal: 0, brake: 0 }), []);
  const grab = (e: React.PointerEvent) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); };
  const steer = (e: React.PointerEvent<HTMLElement>) => {
    if (e.type === "pointerdown") grab(e);
    else if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const r = e.currentTarget.getBoundingClientRect(), v = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2.5));
    knob.current!.style.setProperty("--x", String(v));
    // gentle near the middle
    send({ steer: Math.sign(v) * Math.abs(v) ** 1.4 });
  };
  const straight = () => { knob.current!.style.setProperty("--x", "0"); send({ steer: 0 }); };
  const hold = (what: "pedal" | "brake") => ({
    onPointerDown: (e: React.PointerEvent) => { grab(e); (e.currentTarget as HTMLElement).dataset.down = "true"; send({ [what]: 1 }); },
    // pushing up past the pedal stands the rider up
    onPointerMove: (e: React.PointerEvent) => { const el = e.currentTarget as HTMLElement; if (what === "pedal" && el.dataset.down) { const up = e.clientY < el.getBoundingClientRect().top - 12; el.dataset.down = up ? "up" : "true"; send({ pedal: up ? 1.01 : 1 }); } },
    ...Object.fromEntries(["onPointerUp", "onPointerCancel", "onLostPointerCapture"].map((k) => [k, (e: React.PointerEvent) => { delete (e.currentTarget as HTMLElement).dataset.down; send({ [what]: 0 }); }])),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  return (
    <div className="rd-touch">
      <div className="rd-steer" onPointerDown={steer} onPointerMove={steer} onPointerUp={straight} onPointerCancel={straight} onContextMenu={(e) => e.preventDefault()} role="img" aria-label="Steering: slide left or right"><i ref={knob} /></div>
      <div className="rd-taps">
        <button type="button" aria-label="Bell" onClick={() => pressKey("KeyB", "b")}>{Icon.bell}</button>
        <button type="button" aria-label="Hop" onClick={() => pressKey("Space", " ", 140)}>{Icon.hop}</button>
        <button type="button" aria-label="Change the view" onClick={() => pressKey("KeyV", "v")}>{Icon.view}</button>
      </div>
      <button type="button" className="rd-brake" {...hold("brake")}>Brake</button>
      <button type="button" className="rd-pedal" {...hold("pedal")}>Pedal</button>
    </div>
  );
}
