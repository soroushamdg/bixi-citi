"use client";
import { useRide } from "@/lib/ride/store";
import { FINDS } from "@/ride/finds/list";
import { runtime } from "../runtime";

const day = new Intl.DateTimeFormat("en-CA", { day: "numeric", month: "long", year: "numeric" });
const n = (v: number, one: string, many: string) => `${v} ${v === 1 ? one : many}`;

/** What is hidden in the city, by neighbourhood: hints until found. */
export default function Finds() {
  const finds = useRide((s) => s.finds), hoods = useRide((s) => s.hoods), docks = useRide((s) => s.docks), metres = useRide((s) => s.metres), here = useRide((s) => s.hood);
  const groups = new Map<string, typeof FINDS>();
  for (const f of FINDS) groups.set(f.hood, [...(groups.get(f.hood) ?? []), f]);
  // the neighbourhood you are in comes first
  const list = [...groups].sort(([a], [b]) => Number(b === here) - Number(a === here) || a.localeCompare(b, "fr"));
  const total = runtime.getState().ride?.ctx.world.index.hoods.length ?? 0;
  return (
    <>
      <p className="rd-dim num">
        {(metres / 1000).toFixed(1)} km ridden, {total ? `${hoods.length} of ${n(total, "neighbourhood", "neighbourhoods")}` : n(hoods.length, "neighbourhood", "neighbourhoods")} visited, {n(docks.length, "station", "stations")} used.
      </p>
      {!list.length && <p className="rd-dim">There is nothing to find yet.</p>}
      {list.map(([hood, items]) => {
        const got = items.filter((f) => finds[f.key]);
        return (
          <section key={hood} className="rd-finds">
            <h3>{hood}<small className="num">{got.length} of {items.length}</small></h3>
            <ul>
              {[...got, ...items.filter((f) => !finds[f.key])].map((f) => finds[f.key] ? (
                <li key={f.key} data-found><strong>{f.title}</strong><span>{f.line}</span><time dateTime={new Date(finds[f.key]).toISOString()}>{day.format(finds[f.key])}</time></li>
              ) : (
                <li key={f.key}><span className="sr-only">Not found yet: </span>{f.hint}</li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
