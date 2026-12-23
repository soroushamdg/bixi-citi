/** Numbers as people say them. */
import type { Settings } from "@/lib/ride/store";
type Units = Settings["units"];
export const clockOf = (sec: number) => `${String(Math.floor(sec / 3600) % 24).padStart(2, "0")}:${String(Math.floor(sec / 60) % 60).padStart(2, "0")}`;
export const mmss = (s: number) => { const r = Math.round(s); return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, "0")}`; };
export const minutes = (s: number) => `${Math.max(1, Math.round(s / 60))} min`;
export function far(m: number, u: Units): { value: string; unit: string } {
  if (u === "mph") return m < 160 ? { value: String(Math.round(m * 3.28084 / 10) * 10), unit: "ft" } : { value: (m / 1609.34).toFixed(1), unit: "mi" };
  return m < 950 ? { value: String(Math.round(m / 10) * 10), unit: "m" } : { value: (m / 1000).toFixed(1), unit: "km" };
}
export const farText = (m: number, u: Units) => { const f = far(m, u); return `${f.value} ${f.unit}`; };
export const pace = (mps: number, u: Units) => ({ value: (mps * (u === "mph" ? 2.23694 : 3.6)).toFixed(1), unit: u === "mph" ? "mph" : "km/h" });
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "du Mont-Royal / Clark (nord)" → what fits on one line */
export const short = (name: string) => name.replace(/\s*\(.*?\)\s*/g, " ").replace(/^(Métro|Station) /, "").trim();
