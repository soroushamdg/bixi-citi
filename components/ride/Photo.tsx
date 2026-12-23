"use client";
/** Photo: frame it, set the light, keep it. */
import { useEffect, useRef, useState } from "react";
import { rideUI, useRide } from "@/lib/ride/store";
import type { PhotoApi } from "./contracts";
import { goTo } from "./phase";
import { runtime, useRuntime } from "./runtime";
import { Key, Slider, TimeSlider } from "./ui";

/** focus runs on a curve: 0…1 is 0.6 m … 200 m, and the last step is the middle of the picture */
const NEAR = 0.6, FAR = 200, metres = (t: number) => NEAR * (FAR / NEAR) ** t, along = (m: number) => Math.log(m / NEAR) / Math.log(FAR / NEAR);
const far = (m: number) => (m < 10 ? `${m.toFixed(1)} m` : `${Math.round(m)} m`);

async function take(): Promise<Blob> {
  const ride = runtime.getState().ride!, api = ride.ctx.get<Partial<PhotoApi>>("photo");
  if (api?.shutter) return api.shutter();
  // without the module: this frame, redrawn and read back at once because the drawing buffer is not kept
  ride.ctx.light.render();
  return new Promise((ok, no) => ride.ctx.canvas.toBlob((b) => (b ? ok(b) : no(new Error("empty picture"))), "image/png"));
}

export default function Photo() {
  const api = runtime.getState().ride?.ctx.get<Partial<PhotoApi>>("photo"), lens = !!api?.set;
  const [focal, setFocal] = useState(api?.focal ?? 35), [focus, setFocus] = useState<number | null>(api?.focus ?? null);
  const [bare, setBare] = useState(false), [state, setState] = useState<"" | "busy" | "saved" | "failed">(""), [flash, setFlash] = useState(0);
  const s = useRide((u) => u.settings), live = useRide((u) => u.minute), street = useRide((u) => u.street), touch = useRuntime((u) => u.input === "touch");
  const busy = useRef(false);

  const shoot = async () => {
    if (busy.current) return;
    busy.current = true;
    setState("busy");
    try {
      const blob = await take(), url = URL.createObjectURL(blob), a = document.createElement("a");
      const place = street.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      a.href = url;
      a.download = `montreal-${place ? `${place}-` : ""}${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setFlash((n) => n + 1);
      setState("saved");
    } catch (e) { console.error("photo", e); setState("failed"); }
    busy.current = false;
  };
  const shot = useRef(shoot);
  useEffect(() => { shot.current = shoot; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === "Enter" && !(e.target as HTMLElement).matches("button")) { e.preventDefault(); void shot.current(); }
      else if (e.code === "KeyH") setBare((b) => !b);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (state !== "saved" && state !== "failed") return;
    const t = setTimeout(() => setState(""), 3200);
    return () => clearTimeout(t);
  }, [state, flash]);
  // on a touch screen a tap brings the controls back
  useEffect(() => {
    if (!bare) return;
    const show = (e: PointerEvent) => { if (e.pointerType === "touch") setBare(false); };
    const t = setTimeout(() => addEventListener("pointerdown", show), 300);
    return () => { clearTimeout(t); removeEventListener("pointerdown", show); };
  }, [bare]);

  const setLens = (f: number) => { setFocal(f); api?.set?.({ focal: f }); };
  const setNear = (m: number | null) => { setFocus(m); api?.set?.({ focus: m }); };
  return (
    <div className="rd-photo" data-bare={bare || undefined}>
      {flash > 0 && <i key={flash} className="rd-flash" aria-hidden="true" />}
      {!bare && (
        <section className="rd-photo-bar rd-plate" aria-label="Photo">
          <div className="rd-photo-set">
            {lens && <label><span>Lens</span><Slider label="Focal length" min={14} max={135} step={1} value={focal} text={`${Math.round(focal)} mm`} onChange={setLens} /></label>}
            {lens && <label><span>Focus</span><Slider label="Focus distance" min={0} max={1.02} step={0.02} value={focus === null ? 1.02 : along(focus)} text={focus === null ? "Centre" : far(focus)} onChange={(t) => setNear(t > 1 ? null : metres(t))} /></label>}
            <label><span>Time</span><TimeSlider minute={s.time === "fixed" ? s.minute : live} season={s.season} onChange={(m) => rideUI.setState((u) => ({ minute: m, settings: { ...u.settings, minute: m, time: "fixed" } }))} /></label>
          </div>
          <button type="button" className="rd-shutter" onClick={shoot} aria-disabled={state === "busy"} aria-label="Take the photo and save it"><i /></button>
          <div className="rd-photo-act">
            <p role="status">{state === "saved" ? "Saved to your downloads" : state === "failed" ? "The photo could not be saved" : state === "busy" ? "Developing…" : touch ? "Drag to look, pinch to move" : "Drag to look, scroll to move"}</p>
            <button type="button" className="rd-act" onClick={shoot}>Save PNG{!touch && <Key>Enter</Key>}</button>
            <button type="button" className="rd-act" onClick={() => setBare(true)}>Hide controls{!touch && <Key>H</Key>}</button>
            <button type="button" className="rd-act" onClick={() => goTo("ride")}>Ride on{!touch && <Key>P</Key>}</button>
          </div>
        </section>
      )}
    </div>
  );
}
