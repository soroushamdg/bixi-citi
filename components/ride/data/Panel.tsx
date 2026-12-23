"use client";
/**
 * BIXI's numbers beside the ride. Three sources, each named where it is used: the live feed, the averages of the season,
 * and one recorded day. What the ride makes up (streets, pace, bikes in the racks while offline) never gets a number here.
 */
import { useEffect, useMemo, useReducer, useState } from "react";
import { fmt, hhmm, pad } from "@/components/charts/common";
import { useRide } from "@/lib/ride/store";
import { fromStation, loadDay, matchNow, notable, running, type Day, type Trip } from "@/ride/bixi/day";
import { age, dayOf, shown, useFeed, type Station } from "@/ride/bixi/feed";
import { farText, minutes, mmss, plural, short } from "@/ride/bixi/words";
import type { Stations } from "@/ride/modules/stations";
import type { Trips } from "@/ride/modules/trips";
import { goTo } from "../phase";
import { moduleApi, useRuntime } from "../runtime";
import { Segmented } from "../ui";
import "./data.css";

const dayName = (d: Day, weekday = false) => new Date(`${d.date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: weekday ? "long" : undefined, day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** the panel is open for minutes at most: a slow tick keeps distances, ages and the hour right */
function useTick(ms: number) {
  const [n, tick] = useReducer((x: number) => x + 1, 0);
  useEffect(() => { const t = setInterval(tick, ms); return () => clearInterval(t); }, [ms]);
  return n;
}
function useDay() {
  const [day, set] = useState<Day | "failed" | null>(null);
  useEffect(() => { let on = true; loadDay().then((d) => on && set(d), () => on && set("failed")); return () => { on = false; }; }, []);
  return day;
}

export default function Panel() {
  useTick(1000);
  const ride = useRuntime((s) => s.ride), f = useFeed((s) => s), units = useRide((s) => s.settings.units), minute = useRide((s) => s.minute), going = useRide((s) => s.trip), day = useDay();
  const st = moduleApi<Stations>("stations"), trips = moduleApi<Trips>("trips"), pos = ride?.ctx.player.pos;
  const near = pos ? st?.near?.(pos.x, pos.z, 5) ?? [] : [];
  const [picked, pick] = useState<string | null>(null), [busy, setBusy] = useState<string | null>(null);
  const chosen = (picked && f.stations.find((s) => s.id === picked)) || near[0]?.s || null;
  const D = day && day !== "failed" ? day : null;
  // only stations of the part you can ride have docks to stand at
  const all = f.stations;
  const now = useMemo(() => { const has = ride?.ctx.get<Stations>("stations"); return D ? matchNow(D, all.filter((s) => has?.get?.(s.id))) : []; }, [D, all, ride]);
  const best = useMemo(() => (D ? notable(D, now) : []), [D, now]);
  const quarter = Math.floor(minute / 15) * 900;
  const go = async (what: string, f2: () => Promise<boolean> | undefined) => { if (busy) return; setBusy(what); try { if (await f2()) goTo("ride"); } finally { setBusy(null); } };

  return (
    <div className="bxd">
      {going && !going.done && (
        <section aria-label="Your ride">
          <h3>{going.from} → {going.to}</h3>
          <p className="rd-dim num">{farText(going.left, units)} left. You: {mmss(going.t)}. The real ride took {mmss(going.realSeconds)}.</p>
          <div className="rd-row">
            <button type="button" className="rd-quiet" onClick={() => { trips?.sitBack?.(!trips.sitting); goTo("ride"); }}>{trips?.sitting ? "Ride it yourself" : "Sit back"}</button>
            <button type="button" className="rd-quiet" onClick={() => trips?.stop?.()}>Stop this ride</button>
          </div>
        </section>
      )}

      <section aria-label="Right now">
        <h3>Right now</h3>
        {f.net ? (
          <>
            <p className="bxd-lead"><b className="num">{fmt.format(f.net.bikes)}</b> bikes stand in {fmt.format(f.net.stations)} stations across the city, {f.net.ebikes ? <b className="num bxd-e">{fmt.format(f.net.ebikes)}</b> : "none"} of them electric. <span className="num">{fmt.format(f.net.docks)}</span> docks are free.</p>
            <p className="rd-dim">{plural(f.net.empty, "station")} without a bike, {f.net.full} without a free dock.{f.moves.left + f.moves.docked > 0 && ` Since you set off, ${plural(f.moves.left, "bike")} taken and ${f.moves.docked} returned.`}</p>
            <p className="rd-small">BIXI live feed, {age(f.asOf)}</p>
          </>
        ) : f.source === "wait" ? <p className="rd-dim">Asking BIXI…</p> : (
          <p className="rd-dim">BIXI&rsquo;s live feed cannot be reached, so there are no counts. The stations stand as they were listed on {dayOf(f.listed)}; the bikes in them are for the look of it.</p>
        )}
      </section>

      {near.length > 0 && (
        <section aria-label="Stations near you">
          <h3>Near you</h3>
          <ul className="bxd-near">{near.map(({ s, d }) => <Row key={s.id} s={s} d={farText(d, units)} on={s.id === chosen?.id} onPick={() => pick(s.id)} />)}</ul>
          {near.some(({ s }) => s.bikes >= 0) && <p className="bxd-key rd-small"><i data-k="c" />classic <i data-k="e" />electric <i data-k="f" />free dock</p>}
        </section>
      )}

      {chosen && (
        <section aria-label={chosen.name}>
          <h3>{short(chosen.name)}</h3>
          {st?.docked !== chosen && <button type="button" className="rd-quiet" disabled={!!busy} onClick={() => go("station", () => st?.dockAt?.(chosen.id))}>{busy === "station" ? "On the way…" : "Go there"}</button>}
          {D ? <Profile d={D} s={chosen} hour={Math.floor(minute / 60)} /> : null}
          {D ? <From d={D} id={chosen.id} now={now} sec={quarter} units={units} busy={busy} go={(t) => go(t.id, () => trips?.start?.(t.id))} /> : null}
        </section>
      )}

      {day === "failed" ? <p className="rd-dim">The recorded rides could not be loaded. Close this panel and open it again to retry.</p> : !D ? <p className="rd-dim">Loading one day of rides…</p> : (
        <>
          <section aria-label="On the road">
            <h3>On the road at {hhmm(minute)}</h3>
            <p className="bxd-lead"><b className="num">{fmt.format(running(D, minute * 60))}</b> people were riding a BIXI at this minute on {dayName(D, true)}.</p>
            <Hours d={D} minute={minute} />
            <p className="rd-small">{fmt.format(D.start.length)} rides that day. Those near you ride past with a small sand-coloured mark above them. When, how long and between which stations is real; the streets they take are our guess, because the data does not say.</p>
          </section>
          {best.length > 0 && (
            <section aria-label="Rides to do again">
              <h3>Ride one yourself</h3>
              <p className="rd-dim">You start at the same dock and race the time it really took.</p>
              <ul className="bxd-trips">{best.map(({ trip, why }) => <Ride key={trip.id} t={trip} why={why} units={units} busy={busy} go={() => go(trip.id, () => trips?.start?.(trip.id))} />)}</ul>
            </section>
          )}
        </>
      )}

      <footer className="rd-small">
        <p>Live counts: BIXI Montréal&rsquo;s public feed (GBFS). Rides and averages: BIXI open data{D ? `, ${D.meta.firstDay.slice(0, 4)}, ${fmt.format(D.meta.trips)} rides from January to October` : ""}.</p>
        <a className="rd-quiet" href="/" target="_blank" rel="noopener">Open the full dashboard</a>
      </footer>
    </div>
  );
}

function Row({ s, d, on, onPick }: { s: Station; d: string; on: boolean; onPick: () => void }) {
  const n = shown(s), all = n ? Math.max(1, n.bikes + n.free) : 1, mine = s.mine[0] + s.mine[1];
  return (
    <li><button type="button" aria-pressed={on} onClick={onPick}>
      <span className="bxd-name">{short(s.name)}</span><span className="num rd-dim">{d}</span>
      {n ? (
        <>
          <span className="bxd-bar" aria-hidden="true"><i data-k="c" style={{ flexGrow: (n.bikes - n.ebikes) / all }} /><i data-k="e" style={{ flexGrow: n.ebikes / all }} /><i data-k="f" style={{ flexGrow: n.free / all }} /></span>
          <span className="rd-small num">{plural(n.bikes, "bike")}{n.ebikes > 0 && `, ${n.ebikes} electric`} · {n.free} free{!s.open && " · closed"}{mine !== 0 && ` · yours ${mine > 0 ? "added" : "taken"}`}</span>
        </>
      ) : <span className="rd-small num">{s.cap} docks, counts not known</span>}
    </button></li>
  );
}

function From({ d, id, now, sec, units, busy, go }: { d: Day; id: string; now: Array<Station | null>; sec: number; units: "kmh" | "mph"; busy: string | null; go: (t: Trip) => void }) {
  const list = useMemo(() => fromStation(d, id, now, sec, 4), [d, id, now, sec]);
  return list.length > 0 && <><h4>Real rides from here, around {hhmm(sec / 60)}</h4><ul className="bxd-trips">{list.map((t) => <Ride key={t.id} t={t} units={units} busy={busy} go={() => go(t)} />)}</ul></>;
}

function Ride({ t, why, units, busy, go }: { t: Trip; why?: string; units: "kmh" | "mph"; busy: string | null; go: () => void }) {
  return (
    <li><button type="button" onClick={go} disabled={!!busy}>
      <span className="bxd-name">{short(t.fromName)} → {short(t.toName)}</span>
      <span className="num rd-dim">{hhmm(t.start / 60)}</span>
      <span className="rd-small num">{busy === t.id ? "On the way…" : <>{minutes(t.dur)}, {farText(t.direct, units)} in a straight line{why && <>. {why}</>}</>}</span>
    </button></li>
  );
}

const W = 384, HOURS = Array.from({ length: 24 }, (_, h) => h);
const Axis = ({ y }: { y: number }) => <>{[0, 6, 12, 18, 24].map((h) => <text key={h} x={(h / 24) * W} y={y} textAnchor={h === 0 ? "start" : h === 24 ? "end" : "middle"}>{pad(h)}</text>)}</>;

/** rides begun in each hour of the day, and where the clock stands */
function Hours({ d, minute }: { d: Day; minute: number }) {
  const [over, set] = useState(-1), top = Math.max(...d.byHour), now = Math.floor(minute / 60) % 24, h = over < 0 ? now : over;
  return (
    <figure className="bxd-fig">
      <figcaption className="num"><b>{fmt.format(d.byHour[h])}</b> rides began between {pad(h)}:00 and {pad(h + 1)}:00</figcaption>
      <svg viewBox={`0 0 ${W} 88`} role="img" aria-label={`Rides begun by hour on ${dayName(d)}; most at ${pad(d.byHour.indexOf(top))}:00 with ${fmt.format(top)}`} onPointerLeave={() => set(-1)}>
        {HOURS.map((k) => { const v = (d.byHour[k] / top) * 68; return <g key={k} onPointerMove={() => set(k)}><rect x={k * 16} y={0} width={16} height={72} fill="transparent" /><rect x={k * 16 + 1.5} y={70 - v} width={13} height={Math.max(1, v)} rx={2} fill="var(--out)" opacity={k === h ? 1 : 0.5} /></g>; })}
        <line x1={(minute / 1440) * W} x2={(minute / 1440) * W} y1={0} y2={72} stroke="var(--led)" strokeWidth={1.5} />
        <Axis y={86} />
      </svg>
    </figure>
  );
}

/** an average day at one station: bikes taken above, returned below */
function Profile({ d, s, hour }: { d: Day; s: Station; hour: number }) {
  const [kind, setKind] = useState<"wd" | "we">("wd"), [over, set] = useState(-1);
  const i = useMemo(() => matchNow(d, [s]).findIndex((x) => x), [d, s]);
  if (i < 0) return <p className="rd-dim">No rides were recorded here from January to October.</p>;
  const cut = (a: number[]) => a.slice(i * 24, i * 24 + 24), dep = cut(kind === "wd" ? d.hist.depWd : d.hist.depWe), arr = cut(kind === "wd" ? d.hist.arrWd : d.hist.arrWe), top = Math.max(0.1, ...dep, ...arr), h = over < 0 ? hour % 24 : over;
  return (
    <>
      <div className="bxd-head"><h4>An average day here</h4><Segmented label="Days" value={kind} onChange={setKind} options={[{ value: "wd", label: "Weekday" }, { value: "we", label: "Weekend" }]} /></div>
      <figure className="bxd-fig">
        <figcaption className="num">{pad(h)}:00 to {pad(h + 1)}:00: <b data-k="out">{dep[h].toFixed(1)} taken</b>, <b data-k="in">{arr[h].toFixed(1)} returned</b></figcaption>
        <svg viewBox={`0 0 ${W} 114`} role="img" aria-label={`Average bikes taken and returned by hour at ${s.name}`} onPointerLeave={() => set(-1)}>
          {HOURS.map((k) => { const a = (dep[k] / top) * 46, b = (arr[k] / top) * 46, o = k === h ? 1 : 0.55; return (
            <g key={k} onPointerMove={() => set(k)}><rect x={k * 16} y={0} width={16} height={98} fill="transparent" />
              <rect x={k * 16 + 1.5} y={48 - a} width={13} height={Math.max(1, a)} rx={2} fill="var(--out)" opacity={o} /><rect x={k * 16 + 1.5} y={50} width={13} height={Math.max(1, b)} rx={2} fill="var(--in)" opacity={o} /></g>); })}
          <Axis y={112} />
        </svg>
      </figure>
      <p className="rd-small">{fmt.format(d.hist.trips[i])} rides began or ended here from January to October {d.meta.year}; hours averaged over the season from {dayOf(Date.parse(`${d.meta.seasonFrom}T12:00:00Z`) / 1000)}.</p>
    </>
  );
}
