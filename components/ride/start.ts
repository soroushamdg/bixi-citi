"use client";
/** Starts and stops the game. One at a time: a second start waits until the first has let go of the graphics card. */
import { project, toLat, toLon } from "@/lib/geo";
import type { StationInfo } from "@/lib/gbfs";
import { RIDE_BOUNDS } from "@/lib/ride/geo";
import { persistRide, rideUI } from "@/lib/ride/store";
import type { GameOptions, RideHandle, StartAt } from "@/ride/core/game";
import { resetRuntime, runtime } from "./runtime";
import type { MapModule } from "@/ride/modules/map";
import type { TripsApi } from "./contracts";

type Create = (canvas: HTMLCanvasElement, opts?: GameOptions) => Promise<RideHandle>;
async function loadGame(): Promise<Create> {
  if (process.env.NODE_ENV !== "production") {
    // to check the interface without the 3D, put a stand-in here before the page loads
    const make = (globalThis as { __rideStandIn?: (parts: object) => Create }).__rideStandIn;
    if (make) return make({ rideUI, runtime, ...(await import("@/ride/modules/hud")) });
  }
  return (await import("@/ride/core/game")).createRide;
}

const inside = (lat: number, lon: number) => {
  const [x, y] = project(lat, lon), m = 60;
  return x > RIDE_BOUNDS.x0 + m && x < RIDE_BOUNDS.x1 - m && y > RIDE_BOUNDS.y0 + m && y < RIDE_BOUNDS.y1 - m;
};

/** ?at=lat,lon[,heading] or ?station=ID */
async function startPlace(q: URLSearchParams): Promise<{ at?: StartAt; snap?: boolean; note?: string }> {
  const at = q.get("at")?.split(",").map(Number), id = q.get("station");
  let place: StartAt | undefined, snap = false;
  if (at && at.length >= 2 && at.every(Number.isFinite)) place = { lat: at[0], lon: at[1], heading: at[2] };
  else if (id) {
    const s = await fetch("/api/gbfs/stations").then((r) => (r.ok ? (r.json() as Promise<StationInfo>) : null)).catch(() => null), i = s?.ids.indexOf(id) ?? -1;
    if (!s || i < 0) return { note: "That station could not be found. You start on the Plateau instead." };
    place = { lat: s.lat[i], lon: s.lon[i] };
    snap = true;
  }
  if (!place) return {};
  if (!inside(place.lat, place.lon)) return { note: "That place is outside the part of the city you can ride. You start on the Plateau instead." };
  return { at: place, snap: snap || place.heading === undefined };
}

/** a street to stand on near a point, looking along it */
export function onStreet(ride: RideHandle, lat: number, lon: number): StartAt {
  const [x, y] = project(lat, lon), g = ride.ctx.graph;
  const hit = g.nearest(x, -y, 80, (i) => g.file.e[i][2] <= 7), l = hit && g.line(hit.edge);
  if (!hit || !l || l.length < 4) return { lat, lon, heading: 0 };
  let run = 0, i = 2;
  for (; i < l.length - 2; i += 2) { const d = Math.hypot(l[i] - l[i - 2], l[i + 1] - l[i - 1]); if (run + d >= hit.at) break; run += d; }
  const dx = l[i] - l[i - 2], dz = l[i + 1] - l[i - 1], L = Math.hypot(dx, dz) || 1, t = Math.min(1, Math.max(0, (hit.at - run) / L));
  // ride on the right, with one-way traffic
  const back = g.file.e[hit.edge][4] === -1 ? -1 : 1, ux = (dx / L) * back, uz = (dz / L) * back, w = Math.min(3, g.file.e[hit.edge][8] / 40);
  const px = l[i - 2] + dx * t - uz * w, pz = l[i - 1] + dz * t + ux * w;
  return { lat: toLat(-pz), lon: toLon(px), heading: ((Math.atan2(ux, -uz) * 180) / Math.PI + 360) % 360 };
}

let queue: Promise<unknown> = Promise.resolve();

/** Boots the ride into `box`; the returned function stops it, whatever stage it is at. */
export function bootRide(box: HTMLElement): () => void {
  let off = false, stop = () => {};
  const run = async () => {
    // React's double mount in development stops the first start before it costs anything
    if (off) return;
    const reset = () => {
      resetRuntime();
      rideUI.setState({ phase: "loading", page: "none", progress: 0, loadText: "Opening the city", failed: null, prompt: null, hint: null, toast: null, say: null, trip: null, speed: 0 });
    };
    stop = reset;
    const canvas = document.createElement("canvas");
    canvas.className = "rd-canvas";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "The ride: Montréal in 3D, seen from a BIXI");
    const probe = document.createElement("canvas").getContext("webgl2");
    if (!probe) { rideUI.setState({ failed: "webgl2" }); return; }
    // browsers keep only a few contexts alive: give this one back at once
    probe.getExtension("WEBGL_lose_context")?.loseContext();
    const unsave = persistRide();
    let ride: RideHandle | undefined;
    /** a message for the ride: held until the first screen is left, or its time runs out behind it */
    const tell = (text: string) => {
      const show = () => rideUI.setState({ toast: { text, at: performance.now() + 1500 } });
      if (runtime.getState().started) { show(); return; }
      const un = runtime.subscribe((r) => { if (r.started || off) { un(); if (!off) show(); } });
    };
    const lost = (e: Event) => { e.preventDefault(); if (!off) rideUI.setState({ failed: "lost" }); };
    canvas.addEventListener("webglcontextlost", lost);
    box.append(canvas);
    stop = () => {
      canvas.removeEventListener("webglcontextlost", lost);
      ride?.dispose();
      // also when the start failed half way and there is no ride to ask
      canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
      unsave();
      canvas.remove();
      reset();
    };
    try {
      const q = new URLSearchParams(location.search), place = await startPlace(q);
      if (off) return;
      const create = await loadGame();
      if (off) return;
      ride = await create(canvas, { at: place.at });
      if (off) return;
      // the game stands still, already drawing, until the person presses Start
      rideUI.setState({ phase: "loading", progress: 1 });
      if (place.at && place.snap) { const p = onStreet(ride, place.at.lat, place.at.lon); await ride.go(p.lat, p.lon, p.heading); }
      if (off) return;
      // behind the first screen the camera waits over the city; Start brings it down to the saddle
      if (!q.get("trip") && !q.get("perf")) ride.ctx.get<Partial<MapModule>>("map")?.intro?.();
      runtime.setState({ ride });
      if (place.note) tell(place.note);
      const trip = q.get("trip");
      if (trip && (await ride.ctx.get<Partial<TripsApi>>("trips")?.start?.(trip)) === false && !off) tell("That trip could not be found.");
    } catch (e) {
      console.error("ride", e);
      if (!off) rideUI.setState({ failed: e instanceof Error ? e.message : String(e) });
    }
  };
  const mine = (queue = queue.then(() => new Promise((ok) => setTimeout(ok))).then(run));
  return () => {
    off = true;
    // a start in progress finishes its current step, then everything it made is released
    queue = mine.then(() => stop());
  };
}

/** go somewhere without the map module: a plain jump */
export async function jumpTo(lat: number, lon: number, heading?: number) {
  const { ride } = runtime.getState();
  if (!ride) return;
  if (!inside(lat, lon)) { rideUI.setState({ toast: { text: "That is outside the part of the city you can ride.", at: performance.now() } }); return; }
  const p = heading === undefined ? onStreet(ride, lat, lon) : { lat, lon, heading };
  await ride.go(p.lat, p.lon, p.heading);
  rideUI.setState({ phase: "ride" });
}
export { inside as inRideArea };
