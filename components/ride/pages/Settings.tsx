"use client";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { rideUI, setSetting, useRide, type Settings as S } from "@/lib/ride/store";
import { runtime, TAUGHT_KEY } from "../runtime";
import { partOfDay, SEASON_NAME } from "../sky";
import { OnOff, Segmented, Slider, TimeSlider, type Choice } from "../ui";

const Row = ({ name, children, note }: { name: string; children: ReactNode; note?: ReactNode }) => (
  <div className="rd-set"><span className="rd-set-name" aria-hidden="true">{name}</span><div>{children}{note && <p className="rd-note">{note}</p>}</div></div>
);
const TIME: Choice<S["time"]>[] = [{ value: "fixed", label: "Stays" }, { value: "flow", label: "Moves on" }, { value: "live", label: "Montréal now" }];
const SEASON: Choice<S["season"]>[] = [{ value: "summer", label: "Summer" }, { value: "autumn", label: "Autumn" }, { value: "winter", label: "Winter" }];
const VIEW: Choice<S["view"]>[] = [{ value: "handlebars", label: "Handlebars" }, { value: "behind", label: "From behind" }];
const PICTURE: Choice<S["picture"]>[] = [{ value: "auto", label: "Auto" }, { value: "low", label: "Low" }, { value: "standard", label: "Standard" }, { value: "high", label: "High" }, { value: "film", label: "Film" }];
const UNITS: Choice<S["units"]>[] = [{ value: "kmh", label: "km/h" }, { value: "mph", label: "mph" }];

const onFs = (f: () => void) => { document.addEventListener("fullscreenchange", f); return () => document.removeEventListener("fullscreenchange", f); };
/** Esc opens the menu in full screen too, where the browser lets a page keep that key */
async function setFullscreen(on: boolean) {
  try {
    if (!on) { await document.exitFullscreen(); return; }
    await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    await (navigator as { keyboard?: { lock?: (k: string[]) => Promise<void> } }).keyboard?.lock?.(["Escape"]);
  } catch { /* refused: stays as it is */ }
}

/** "ANGLE (Apple, ANGLE Metal Renderer: Apple M2, …)" says too much */
const card = (gpu: string) => gpu.replace(/^ANGLE \([^,]+, (?:ANGLE )?(?:Metal Renderer: )?/, "").replace(/( Direct3D.*|, .*|\)$|\(0x.*)/g, "").replace(/\((TM|R)\)/gi, "").trim() || "an unnamed graphics card";
function RunsOn() {
  const fps = useRide((s) => s.fps), gpu = useRide((s) => s.gpu), size = useRide((s) => s.size), picture = useRide((s) => s.settings.picture);
  const [level, setLevel] = useState("");
  useEffect(() => { const t = setTimeout(() => setLevel(runtime.getState().ride?.ctx.q.level ?? ""), 120); return () => clearTimeout(t); }, [picture]);
  return <p className="rd-runs num">{[card(gpu), level && `${level[0].toUpperCase()}${level.slice(1)} picture`, size && `${size} pixels`, fps > 0 && `${fps} frames a second`].filter(Boolean).join(" · ")}</p>;
}

function Reset() {
  const [ask, setAsk] = useState(false), n = useRide((s) => Object.keys(s.finds).length), km = useRide((s) => s.metres / 1000);
  const erase = () => {
    rideUI.setState({ finds: {}, hoods: [], docks: [], tricks: {}, metres: 0 });
    try { localStorage.removeItem(TAUGHT_KEY); } catch { /* private mode */ }
    setAsk(false);
  };
  if (!ask) return <button type="button" className="rd-quiet" onClick={() => setAsk(true)}>Reset progress</button>;
  return (
    <div className="rd-ask" role="group" aria-label="Reset progress?">
      <p>Erase {n === 1 ? "1 find" : `${n} finds`} and {km.toFixed(1)} km of riding? This can’t be undone. Settings stay.</p>
      <div className="rd-row">
        <button type="button" className="rd-danger" onClick={erase}>Erase progress</button>
        <button type="button" className="rd-quiet" autoFocus onClick={() => setAsk(false)}>Keep it</button>
      </div>
    </div>
  );
}

export function Settings() {
  const s = useRide((u) => u.settings), live = useRide((u) => Math.floor(u.minute));
  const minute = s.time === "fixed" ? s.minute : live;
  const full = useSyncExternalStore(onFs, () => !!document.fullscreenElement, () => false), can = useSyncExternalStore(onFs, () => document.fullscreenEnabled, () => false);
  return (
    <>
      <h3>Light and weather</h3>
      <Row name="Time of day" note={partOfDay(s.season, minute)}>
        <TimeSlider minute={minute} season={s.season} onChange={(m) => rideUI.setState((u) => ({ minute: m, settings: { ...u.settings, minute: m, time: u.settings.time === "live" ? "fixed" : u.settings.time } }))} />
      </Row>
      <Row name="Clock" note={s.time === "flow" ? "A whole day passes in 48 minutes." : s.time === "live" ? "The same hour as on the real streets." : undefined}>
        <Segmented label="Clock" value={s.time} options={TIME} onChange={(v) => rideUI.setState((u) => ({ settings: { ...u.settings, time: v, minute: Math.round(minute) } }))} />
      </Row>
      <Row name="Season" note={SEASON_NAME[s.season]}><Segmented label="Season" value={s.season} options={SEASON} onChange={(v) => setSetting("season", v)} /></Row>

      <h3>Riding</h3>
      <Row name="View"><Segmented label="View" value={s.view} options={VIEW} onChange={(v) => setSetting("view", v)} /></Row>
      <Row name="Speed in"><Segmented label="Speed in" value={s.units} options={UNITS} onChange={(v) => setSetting("units", v)} /></Row>
      <Row name="Street and map"><OnOff label="Street and map" value={s.hud} onChange={(v) => setSetting("hud", v)} /></Row>
      <Row name="Real BIXI rides" note="Riders from the open trip data pass you at the hour they rode."><OnOff label="Real BIXI rides" value={s.ghosts} onChange={(v) => setSetting("ghosts", v)} /></Row>

      <h3>Sound</h3>
      <Row name="Sound"><OnOff label="Sound" value={s.sound} onChange={(v) => setSetting("sound", v)} /></Row>
      <Row name="Volume"><Slider label="Volume" min={0} max={1} step={0.05} value={s.volume} text={`${Math.round(s.volume * 100)}%`} disabled={!s.sound} onChange={(v) => setSetting("volume", v)} /></Row>

      <h3>Picture</h3>
      <Row name="Quality" note="Auto picks what suits your graphics card. Lower runs smoother. Film is for strong cards."><Segmented label="Quality" value={s.picture} options={PICTURE} onChange={(v) => setSetting("picture", v)} /></Row>
      {can && <Row name="Full screen"><OnOff label="Full screen" value={full} onChange={setFullscreen} /></Row>}
      <Row name="Runs on"><RunsOn /></Row>

      <h3>Progress</h3>
      <Row name="Saved here" note="Finds, distance and settings are kept in this browser only."><Reset /></Row>
    </>
  );
}
