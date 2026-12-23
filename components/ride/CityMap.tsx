"use client";
/** Over the city from above: a search, places to start from, and their names in the picture. */
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import type { RidePlace } from "@/lib/ride/format";
import type { MapApi, MapLabel } from "./contracts";
import { goTo } from "./phase";
import { runtime, useRuntime } from "./runtime";
import { buildSearch, startPlaces, type Hit } from "./search";
import { jumpTo } from "./start";
import { Icon, Key } from "./ui";

const mapApi = () => runtime.getState().ride?.ctx.get<Partial<MapApi>>("map");

/** Names pinned to the city. React only hears about it when the set of names changes; positions go straight to the DOM. */
function Labels({ choose }: { choose: (key: string) => void }) {
  const box = useRef<HTMLDivElement>(null), press = useRef<{ id: number; x: number; y: number } | null>(null), [set, setSet] = useState<MapLabel[]>([]);
  useEffect(() => {
    let raf = 0, ids = "";
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const list = mapApi()?.places?.() ?? [], now = list.map((l) => l.key).join();
      if (now !== ids) { ids = now; setSet(list.map((l) => ({ ...l }))); return; }
      const els = box.current!.children;
      for (let i = 0; i < els.length; i++) {
        const l = list[i], el = els[i] as HTMLElement;
        if (!l) continue;
        el.style.transform = `translate(${l.x.toFixed(1)}px,${l.y.toFixed(1)}px)`;
        if ((el.dataset.on === "true") !== l.on) el.dataset.on = String(l.on);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  // a drag may begin on a name: hand it to the map, which then keeps the pointer
  const drag = (e: React.PointerEvent) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId || Math.hypot(e.clientX - p.x, e.clientY - p.y) < 5) return;
    press.current = null;
    runtime.getState().ride?.ctx.canvas.dispatchEvent(new PointerEvent("pointerdown", { pointerId: p.id, pointerType: e.pointerType, button: 0, buttons: 1, clientX: p.x, clientY: p.y }));
  };
  // the same places are in the list, in reading order: these stay out of the tab order
  return <div ref={box} className="rd-labels" aria-hidden="true" onPointerDown={(e) => { press.current = e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null; }} onPointerUp={() => { press.current = null; }} onPointerMove={drag} onWheel={(e) => { runtime.getState().ride?.ctx.canvas.dispatchEvent(new WheelEvent("wheel", e.nativeEvent)); }}>{set.map((l) => <button key={l.key} type="button" tabIndex={-1} data-on={l.on} onClick={() => choose(l.key)}><span>{l.name}</span></button>)}</div>;
}

export default function CityMap() {
  const [q, setQ] = useState(""), late = useDeferredValue(q), [find, setFind] = useState<{ f: (q: string) => Hit[] } | null>(null), [at, setAt] = useState(0);
  const [places, setPlaces] = useState<RidePlace[]>([]), [busy, setBusy] = useState(""), touch = useRuntime((s) => s.input === "touch");
  const input = useRef<HTMLInputElement>(null), id = useId();
  useEffect(() => {
    let off = false;
    const { ride } = runtime.getState();
    void startPlaces().then((p) => { if (!off) setPlaces(p); });
    if (ride) void buildSearch(ride).then((f) => { if (!off) setFind({ f }); });
    return () => { off = true; };
  }, []);
  const hits = useMemo(() => (late.trim() && find ? find.f(late) : []), [late, find]), on = Math.min(at, hits.length - 1);

  const go = (h: { name: string; lat: number; lon: number; heading?: number; key?: string }) => {
    const map = mapApi();
    if (map?.choose) { map.choose(h.key ?? { lat: h.lat, lon: h.lon, heading: h.heading }); return; }
    setBusy(h.name);
    void jumpTo(h.lat, h.lon, h.heading).finally(() => setBusy(""));
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (hits.length) setAt((on + (e.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length); }
    else if (e.key === "Enter" && hits[on]) { e.preventDefault(); go(hits[on]); }
    else if (e.key === "Escape" && q) { e.preventDefault(); setQ(""); }
  };

  return (
    <div className="rd-map">
      <Labels choose={(key) => mapApi()?.choose?.(key)} />
      <section className="rd-map-side" aria-label="City map">
        <div className="rd-search rd-plate">
          {Icon.search}
          <input
            ref={input} type="text" role="combobox" aria-label="Search streets, places and stations" placeholder="Street, place or station" autoComplete="off" spellCheck={false} enterKeyHint="go"
            aria-expanded={hits.length > 0} aria-controls={`${id}-l`} aria-activedescendant={hits.length ? `${id}-${on}` : undefined} aria-autocomplete="list"
            value={q} onChange={(e) => { setQ(e.target.value); setAt(0); }} onKeyDown={onKeyDown}
          />
          {q && <button type="button" aria-label="Clear" onClick={() => { setQ(""); input.current?.focus(); }}>{Icon.close}</button>}
        </div>
        {late.trim() ? (
          <div className="rd-hits rd-plate">
            <ul id={`${id}-l`} role="listbox" aria-label="Results">
              {hits.map((h, i) => (
                <li key={`${h.kind}${h.name}${h.lat}`} id={`${id}-${i}`} role="option" aria-selected={i === on} onPointerMove={() => setAt(i)} onClick={() => go(h)}>
                  <span>{h.name}{h.sub && <small>{h.sub}</small>}</span><em>{h.kind}</em>
                </li>
              ))}
            </ul>
            {!hits.length && <p role="status">{find ? "Nothing by that name in this part of the city." : "Reading the street names…"}</p>}
          </div>
        ) : places.length > 0 && (
          <div className="rd-hits rd-starts rd-plate">
            <h2>Start from</h2>
            <ul>{places.map((p) => <li key={p.key}><button type="button" onClick={() => go(p)}><span>{p.name}<small>{p.blurb}</small></span></button></li>)}</ul>
          </div>
        )}
      </section>
      <p className="rd-map-hint rd-plate" role="status">{busy ? `Going to ${busy}…` : touch ? "Tap a place or any street to ride there. Drag to move, pinch to come closer." : "Pick a place, or click any street to ride there. Drag to move, scroll to come closer."}</p>
      <button type="button" className="rd-btn rd-out" onClick={() => goTo("ride")}>{touch ? <>{Icon.close}<span>Close</span></> : <><span>Back to the ride</span><Key>M</Key></>}</button>
    </div>
  );
}
