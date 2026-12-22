"use client";
/** The ride's few shared controls. */
import { useId, type ReactNode } from "react";
import type { Season } from "@/lib/ride/store";
import { clock, skyDay } from "./sky";

/** A key cap. Long names widen it. */
export const Key = ({ children }: { children: ReactNode }) => <kbd className="rd-key">{children}</kbd>;

export interface Choice<T extends string> { value: T; label: string }
/** One of a few: a radio group that also answers to the gamepad through the menu's navigation. */
export function Segmented<T extends string>({ label, value, options, onChange, id }: { label: string; value: T; options: ReadonlyArray<Choice<T>>; onChange: (v: T) => void; id?: string }) {
  const at = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div
      className="rd-seg" role="radiogroup" aria-label={label} id={id}
      onKeyDown={(e) => {
        const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        e.stopPropagation();
        const i = Math.min(options.length - 1, Math.max(0, at + d));
        onChange(options[i].value);
        (e.currentTarget.children[i] as HTMLElement).focus();
      }}
    >
      {options.map((o, i) => (
        <button key={o.value} type="button" role="radio" aria-checked={i === at} tabIndex={i === at ? 0 : -1} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}
const ON_OFF = [{ value: "on", label: "On" }, { value: "off", label: "Off" }] as const;
export const OnOff = ({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) => (
  <Segmented label={label} value={value ? "on" : "off"} options={ON_OFF} onChange={(v) => onChange(v === "on")} />
);

export function Slider({ label, value, min, max, step, text, onChange, disabled }: { label: string; value: number; min: number; max: number; step: number; text: string; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <span className="rd-slide">
      <input
        className="rd-range" type="range" aria-label={label} aria-valuetext={text} {...{ min, max, step, value, disabled }}
        style={{ "--at": `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties}
        onChange={(e) => onChange(+e.target.value)}
      />
      <output>{text}</output>
    </span>
  );
}

/** The day as a strip of its own sky, with sunrise and sunset marked. */
export function TimeSlider({ minute, season, onChange, disabled }: { minute: number; season: Season; onChange: (m: number) => void; disabled?: boolean }) {
  const day = skyDay(season), pc = (m: number) => `${(m / 1440) * 100}%`, id = useId();
  return (
    <span className="rd-slide rd-time">
      <span className="rd-sky">
        <input
          className="rd-range" type="range" min={0} max={1435} step={5} value={Math.round(minute / 5) * 5} disabled={disabled}
          aria-label="Time of day" aria-valuetext={clock(minute)} aria-describedby={id}
          style={{ "--sky": day.gradient } as React.CSSProperties} onChange={(e) => onChange(+e.target.value)}
        />
        <span className="rd-ticks" id={id}>
          <span style={{ left: pc(day.rise) }}><span className="sr-only">Sunrise </span>{clock(day.rise)}</span>
          <span style={{ left: pc(day.set) }}><span className="sr-only">Sunset </span>{clock(day.set)}</span>
        </span>
      </span>
      <output>{clock(minute)}</output>
    </span>
  );
}

const I = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
export const Icon = {
  pause: <I><path d="M9 5.5v13M15 5.5v13" /></I>,
  map: <I><path d="M9 4.5 3.5 7v12.5L9 17l6 2.5 5.5-2.5V4.5L15 7 9 4.5ZM9 4.5V17M15 7v12.5" /></I>,
  view: <I><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="2.8" /></I>,
  bell: <I><path d="M4 16.5a8 8 0 0 1 16 0ZM2.5 16.5h19M12 8.5V6M9.5 6h5" /></I>,
  hop: <I><path d="M5 19.5h14M12 15V4.5M7.5 9 12 4.5 16.5 9" /></I>,
  back: <I><path d="M14.5 5 7.5 12l7 7" /></I>,
  close: <I><path d="M6 6l12 12M18 6 6 18" /></I>,
  search: <I><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5" /></I>,
};
