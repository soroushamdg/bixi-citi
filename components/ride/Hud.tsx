"use client";
/** While riding: where you are, how fast, and what you can do. */
import { useEffect, useRef, useState } from "react";
import { useRide } from "@/lib/ride/store";
import type { HudApi } from "./contracts";
import { runtime, useRuntime } from "./runtime";
import { goTo, pressKey } from "./phase";
import { clock } from "./sky";
import { Icon, Key } from "./ui";

function Minimap() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const hud = runtime.getState().ride?.ctx.get<Partial<HudApi>>("hud");
    return hud?.attach?.(ref.current!);
  }, []);
  return <canvas ref={ref} className="rd-minimap" role="img" aria-label="Map of the streets around you" />;
}

/** Shows a value for a while, then lets it leave. `at` is when it was set (performance.now). */
function useFor<T extends { at: number }>(v: T | null, ms: number): T | null {
  const [gone, setGone] = useState(0);
  const at = v?.at ?? 0;
  useEffect(() => {
    if (!at) return;
    const t = setTimeout(() => setGone(at), Math.max(0, at + ms - performance.now()));
    return () => clearTimeout(t);
  }, [at, ms]);
  return v && gone !== v.at ? v : null;
}

function Where() {
  const street = useRide((s) => s.street), cross = useRide((s) => s.cross), hood = useRide((s) => s.hood);
  if (!street && !hood) return null;
  const line = street === "Ruelle" ? (cross ? `behind ${cross}` : "") : cross ? `at ${cross}` : "";
  return (
    <div className="rd-where">
      <strong>{street || hood}</strong>
      {line && <span>{line}</span>}
      {street && hood && <span className="rd-hood">{hood}</span>}
    </div>
  );
}

function Speed() {
  const mph = useRide((s) => s.settings.units === "mph"), v = useRide((s) => Math.round(Math.abs(s.speed) * (s.settings.units === "mph" ? 2.23694 : 3.6)));
  return <p className="rd-speed" aria-hidden="true"><b className="num">{v}</b> {mph ? "mph" : "km/h"}</p>;
}

const mins = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const dist = (m: number, mph: boolean) => (mph ? `${(m / 1609.34).toFixed(1)} mi` : m < 950 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
function Trip() {
  const t = useRide((s) => s.trip), mph = useRide((s) => s.settings.units === "mph");
  if (!t) return null;
  const done = t.metres > 0 ? Math.min(1, Math.max(0, 1 - t.left / t.metres)) : 0;
  return (
    <section className="rd-trip rd-plate" aria-label="Trip">
      <p className="rd-trip-to"><span>{t.from}</span><strong>{t.to}</strong></p>
      <i className="rd-bar" style={{ "--p": done } as React.CSSProperties} />
      <p className="rd-trip-n num"><span>{t.done ? "Arrived" : `${dist(t.left, mph)} left`}</span><span>{mins(t.t)}</span></p>
      {t.realSeconds > 0 && <p className="rd-trip-n rd-dim num"><span>The real ride took</span><span>{mins(t.realSeconds)}</span></p>}
    </section>
  );
}

function Prompt() {
  const p = useRide((s) => s.prompt), touch = useRuntime((s) => s.input === "touch");
  if (!p) return null;
  const inner = <>{!touch && <Key>{p.key}</Key>}<span>{p.text}{p.sub && <small>{p.sub}</small>}</span></>;
  // on a touch screen the prompt is the button
  return touch
    ? <button type="button" className="rd-prompt rd-plate" onClick={() => pressKey(`Key${p.key.toUpperCase()}`, p.key.toLowerCase())}>{inner}</button>
    : <p className="rd-prompt rd-plate" role="status">{inner}</p>;
}

function Notes() {
  const hint = useRide((s) => s.hint), toast = useFor(useRide((s) => s.toast), 4500), news = useFor(useRuntime((s) => s.news), 6000);
  return (
    <div className="rd-notes" aria-live="polite">
      {hint && <p className="rd-hint rd-plate">{hint.key?.split(" ").map((k) => <Key key={k}>{k}</Key>)}<span>{hint.text}</span></p>}
      {news && (
        <p className="rd-news rd-plate" data-kind={news.kind} key={news.at}>
          {news.kind === "find" && <span className="rd-kind">Found</span>}
          <strong>{news.title}</strong>{news.line && <span>{news.line}</span>}
        </p>
      )}
      {toast && <p className="rd-toast rd-plate" key={toast.at}>{toast.text}</p>}
    </div>
  );
}

function Say() {
  const say = useFor(useRide((s) => s.say), 4200);
  return say && <p className="rd-say rd-plate" key={say.at}>{say.text}</p>;
}

function Corner() {
  const at = useRide((s) => clock(s.settings.time === "fixed" ? s.settings.minute : Math.floor(s.minute))), touch = useRuntime((s) => s.input === "touch");
  return (
    <div className="rd-corner">
      <time className="num">{at}</time>
      {touch && <button type="button" className="rd-btn" aria-label="City map" onClick={() => goTo("map")}>{Icon.map}</button>}
      <button type="button" className="rd-btn" onClick={() => goTo("paused")} aria-label="Pause">{Icon.pause}{!touch && <span>Pause</span>}</button>
    </div>
  );
}

export function Hud() {
  const on = useRide((s) => s.settings.hud);
  return (
    <div className="rd-hud" data-off={!on || undefined}>
      {on && <div className="rd-place"><Minimap /><Where /></div>}
      {on && <Speed />}
      <Trip />
      <Prompt />
      <Notes />
      <Say />
      <Corner />
    </div>
  );
}
