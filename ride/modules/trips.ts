/**
 * Real BIXI rides. Everyone who was on the road at this minute of the recorded day, near you, rides by; and you can take
 * any of those rides yourself, against the person who made it. Real: stations, minute, duration. Ours: streets and pace.
 *
 * Other modules: ctx.get<Trips>("trips")
 */
import * as THREE from "three";
import type { TripsApi } from "@/components/ride/contracts";
import { runtime } from "@/components/ride/runtime";
import { rideUI } from "@/lib/ride/store";
import type { Hit, ModuleFactory, RideModule } from "../core/types";
import { find, loadDay, matchNow, running, steady, type Day, type Trip } from "../bixi/day";
import { feed } from "../bixi/feed";
import { Guide } from "../bixi/guide";
import { overlayOn } from "../bixi/overlay";
import { lanePath, timed, type Timed } from "../bixi/path";
import { clockOf, farText, minutes, mmss, short } from "../bixi/words";
import { CyclistCrowd } from "../models/rider";
import { BIXI_RED } from "../models/bixi";
import { leanFor, type TrackPoint } from "../player/autopilot";
import type { Autopilot, PlayerApi } from "./player";
import type { Stations } from "./stations";

export interface Trips extends RideModule, TripsApi {
  start(id: string): Promise<boolean>;
  /** give up the ride you are on */
  stop(): void;
  /** let the bike ride the rest by itself, or take it back */
  sitBack(on: boolean): void;
  readonly sitting: boolean;
  /** the ride you are on */
  readonly current: Trip | null;
}

interface Ghost { i: number; run: Timed; t: number; m: number; crank: number; side: number; look: { top: THREE.Color; legs: THREE.Color; skin: THREE.Color }; x: number; y: number; z: number; d: number; text: [string, string]; rival: boolean }
interface Race {
  trip: Trip; run: Timed; path: Float32Array; s: Float32Array; at: number; seg: number;
  /** ids of the stations standing there today, "" when put away */
  a: string; b: string;
  /** metres behind the present line, and metres really ridden */
  pre: number; rode: number;
  t: number; going: boolean; done: boolean; off: number; final: boolean; ox: number; oz: number;
}
const REACH = 420, SEEN = 230, GEM = 90;
const TOPS = [0x2f4858, 0x8c3b2e, 0x3f6b4f, 0xc9a227, 0x5b4b8a, 0xb9b4a7, 0x24292f, 0xa85c32, 0x4f7ca3, 0x7d2f3a], LEGS = [0x23303f, 0x2b2b2e, 0x5a5448, 0x3c4a5e], SKIN = [0xe8b998, 0xc98f68, 0x8d5a3b, 0x5c3a26, 0xf0cbb0];

export const createTrips: ModuleFactory = (ctx): Trips => {
  const { world, player, clock, graph, bus } = ctx, rand = ctx.rng(260826), me = () => ctx.get<PlayerApi>("player"), docks = () => ctx.get<Stations>("stations");
  const root = new THREE.Group(), ui = overlayOn(ctx.canvas), guide = new Guide(ctx);
  root.name = "trips"; root.add(guide.mesh);
  ctx.scene.add(root);
  const tops = TOPS.map((c) => new THREE.Color(c)), legs = LEGS.map((c) => new THREE.Color(c)), skins = SKIN.map((c) => new THREE.Color(c)), any = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];

  /* ---------- the mark above a real rider ---------- */
  const gemM = new THREE.MeshBasicMaterial({ name: "real-ride", color: 0xf3dcb0 }), gems = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.06).scale(1, 1.6, 1), gemM, 64), M = new THREE.Matrix4();
  gems.name = "real-ride"; gems.count = 0; gems.frustumCulled = false; gems.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  root.add(gems);

  let day: Day | null = null, crowd: CyclistCrowd | null = null, ghosts: Ghost[] = [], gone = false;
  const most = () => Math.max(4, Math.min(48, Math.round((24 * ctx.q.crowd) / 0.7)));

  /* ---------- who is on the road ---------- */
  let shownMinute = NaN, since = 0, nextLook = 0;
  /** second of the day; a held hour still lets its rides go on */
  const second = () => {
    const s = ctx.settings();
    if (s.time !== "fixed") return clock.minute * 60;
    if (s.minute !== shownMinute) { shownMinute = s.minute; since = clock.t; }
    return Math.min(86399, s.minute * 60 + clock.t - since);
  };
  const cands: Array<{ i: number; d: number }> = [], refused = new Map<number, number>();
  const lookAround = () => {
    if (!day) return;
    const D = day, sec = second(), { x, z } = player.pos;
    cands.length = 0;
    running(D, sec, (i) => {
      const a = D.from[i], b = D.to[i];
      if (!D.here[a] || !D.here[b] || a === b || (refused.get(i) ?? 0) > clock.t || !steady(D, i) || ghosts.some((g) => g.i === i)) return;
      const k = (sec - D.start[i]) / D.dur[i], d = Math.hypot(D.x[a] + (D.x[b] - D.x[a]) * k - x, D.z[a] + (D.z[b] - D.z[a]) * k - z);
      if (d < REACH * 1.3) cands.push({ i, d });
    });
    cands.sort((p, q) => p.d - q.d);
  };
  /** a line between two places; the search takes a few ms, so never more than one a frame */
  const line = (x0: number, z0: number, x1: number, z1: number) => { const r = graph.route(x0, z0, x1, z1, "bike"); return r && lanePath(graph, r, { x: x0, z: z0 }, { x: x1, z: z1 }); };
  const recruit = () => {
    const c = cands.shift();
    if (!c || !day) return;
    const D = day, a = D.from[c.i], b = D.to[c.i], p = line(D.x[a], D.z[a], D.x[b], D.z[b]), run = p && timed(p, D.dur[c.i]), t = second() - D.start[c.i];
    if (!run) { refused.set(c.i, Infinity); return; }
    run.track.at(run.metres(t), P);
    if (Math.hypot(P.x - player.pos.x, P.z - player.pos.z) > REACH) { refused.set(c.i, clock.t + 25); return; }
    ghosts.push(ghost(c.i, run, t, false));
  };
  const ghost = (i: number, run: Timed, t: number, rival: boolean): Ghost => {
    const D = day!;
    return { i, run, t, m: run.metres(t), crank: rand() * 6, side: 0, look: { top: any(tops), legs: any(legs), skin: any(skins) }, x: 0, y: 0, z: 0, d: 0, rival, text: [clockOf(D.start[i]), `· ${short(D.hist.name[D.from[i]])} → ${short(D.hist.name[D.to[i]])} · ${minutes(D.dur[i])}`] };
  };

  /* ---------- the ride you take ---------- */
  let race: Race | null = null, auto: Autopilot | null = null, wantAuto = false, uiAt = 0, watch = 0, clearAt = 0, card: (() => void) | null = null, starting = 0;
  const metresOf = (p: Float32Array) => { const s = new Float32Array(p.length / 2); for (let i = 1; i < s.length; i++) s[i] = s[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]); return s; };
  const setPath = (r: Race, p: Float32Array) => { r.pre += r.at; r.path = p; r.s = metresOf(p); r.at = 0; r.seg = 1; r.off = 0; guide.hide(); };
  /** where the rider is on the line: looks a little back and a good way ahead, so that a crossing of itself does not confuse */
  const follow = (r: Race): number => {
    const { x, z } = player.pos, p = r.path;
    let bd = Infinity, bi = r.seg, ba = r.at;
    for (let i = Math.max(1, r.seg - 6); i < r.s.length && r.s[i - 1] < r.at + 120; i++) {
      const a = i * 2 - 2, ex = p[a + 2] - p[a], ez = p[a + 3] - p[a + 1], t = Math.max(0, Math.min(1, ((x - p[a]) * ex + (z - p[a + 1]) * ez) / (ex * ex + ez * ez || 1))), m = r.s[i - 1] + t * (r.s[i] - r.s[i - 1]);
      const d = Math.hypot(p[a] + ex * t - x, p[a + 1] + ez * t - z) + Math.max(0, m - r.at - 20) * 0.1;
      if (d < bd) { bd = d; bi = i; ba = m; }
    }
    if (bd < 40) { r.seg = bi; r.at = ba; }
    return bd;
  };
  const show = () => { const r = race; if (r) rideUI.setState({ trip: { from: short(r.trip.fromName), to: short(r.trip.toName), metres: Math.round(r.pre + r.s[r.s.length - 1]), left: Math.max(0, Math.round(r.s[r.s.length - 1] - r.at)), realSeconds: r.trip.dur, t: Math.round(r.t), done: r.done } }); };
  const drop = () => { auto?.stop(); auto = null; wantAuto = false; race = null; guide.hide(); docks()?.expect(null); ghosts = ghosts.filter((g) => !g.rival); };

  const start = async (id: string): Promise<boolean> => {
    const turn = ++starting;
    try { day ??= await loadDay(); } catch { return false; }
    const D = day, tr = find(D, id), st = docks(), p = me();
    if (!tr || !st || !p || gone) return false;
    // found, but not to be ridden: say why instead of "not found"
    const no = (text: string) => { rideUI.setState({ toast: { text, at: performance.now() + 1500 } }); return true; };
    if (!D.here[tr.from] || !D.here[tr.to]) return no("That ride leaves the part of the city you can ride.");
    if (tr.from === tr.to) return no("That ride came back to where it began; the data does not say where it went.");
    drop(); card = null; clearAt = 0; rideUI.setState({ trip: null });
    ui.card(null);
    ui.curtain(`${short(tr.fromName)} → ${short(tr.toName)}`, `Really ridden at ${clockOf(tr.start)} on ${dateOf(D)}, in ${mmss(tr.dur)}`);
    try {
      const now = matchNow(D, feed.getState().stations.filter((s) => st.get(s.id))), a = now[tr.from], b = now[tr.to];
      if (!(a && (await st.dockAt(a.id)))) {
        // that station is put away for the winter: begin in the street beside it
        const hit = line(D.x[tr.from], D.z[tr.from], D.x[tr.to], D.z[tr.to]);
        if (!hit || hit.length < 8) return no("No way to ride there was found.");
        player.teleport(hit[2], hit[3], Math.atan2(hit[4] - hit[2], hit[3] - hit[5]));
        await world.ready(hit[2], hit[3]);
      }
      if (gone || turn !== starting) return false;
      const end = b ? { x: b.x, z: b.z } : { x: D.x[tr.to], z: D.z[tr.to] }, x0 = player.pos.x, z0 = player.pos.z, path = line(x0, z0, end.x, end.z);
      if (!path || path.length < 4) return no("No way to ride there was found.");
      // somebody who stopped on the way still gets a steady pace here: the time is what counts
      const run = timed(path, tr.dur);
      if (!run) return no("That ride stopped on the way for longer than anyone would race against.");
      race = { trip: tr, run, path, s: metresOf(path), at: 0, seg: 1, a: a ? a.id : "", b: b ? b.id : "", pre: 0, rode: 0, t: 0, going: false, done: false, off: 0, final: false, ox: x0, oz: z0 };
      ghosts.push(ghost(tr.i, run, 0, true));
      run.track.at(Math.min(14, run.track.length / 2), P);
      st.expect(race.b || null, P.heading);
      show();
      if (rideUI.getState().phase !== "loading") rideUI.setState({ phase: "ride" });
      return true;
    } finally { if (turn === starting) ui.curtain(null); }
  };

  const finish = (docked: boolean) => {
    const r = race;
    if (!r || r.done) return;
    r.done = true; r.at = r.s[r.s.length - 1];
    auto?.stop(); auto = null; wantAuto = false;
    guide.hide(); show(); docks()?.expect(null);
    const mine = r.t, real = r.trip.dur, top = Math.max(mine, real), gap = Math.abs(mine - real), u = ctx.settings().units;
    // the dock writes its own card first; this one takes its place
    card = () => ui.card({
      title: gap < 3 ? "Neck and neck" : `${mmss(gap)} ${mine < real ? "ahead of" : "behind"} the real ride`,
      sub: `${short(r.trip.fromName)} → ${short(r.trip.toName)}, ${farText(r.rode, u)}${docked || !r.b ? "" : " · dock the bike to finish properly"}`,
      bars: [{ name: "You", value: mmss(mine), k: mine / top, colour: "#e4002b" }, { name: `${clockOf(r.trip.start)}, ${dateOf(day!)}`, value: mmss(real), k: real / top, colour: "#f3dcb0" }],
      foot: "The streets are our guess: the data holds only stations and times.",
    }, 16_000);
    clearAt = clock.real + 16;
  };

  /* ---------- sitting back ---------- */
  const NONE: Hit[] = [];
  const sitBack = (on: boolean) => {
    const r = race, p = me(), st = docks();
    wantAuto = false;
    if (!on) { auto?.stop(); auto = null; return; }
    if (!r || r.done || !p || auto?.active) return;
    if (st?.docked) { wantAuto = true; st.leave(); return; }
    if (p.locked) { wantAuto = true; return; }
    const from = [player.pos.x, player.pos.z];
    for (let i = r.seg; i < r.s.length; i++) if (r.s[i] > r.at + 6 || i === r.s.length - 1) from.push(r.path[i * 2], r.path[i * 2 + 1]);
    auto = p.autopilot(from, 6.1, { onEnd: (why) => { auto = null; if (why === "arrived" && race === r) { if (r.b) st?.arrive(r.b); if (!r.done && !r.b) finish(false); } } });
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.code !== "KeyF" || e.repeat || e.metaKey || e.ctrlKey || e.altKey || !race || race.done || rideUI.getState().phase !== "ride") return;
    sitBack(!(auto?.active || wantAuto));
  };

  const P: TrackPoint = { x: 0, z: 0, heading: 0, curve: 0 }, V = new THREE.Vector3();
  let near: Ghost | null = null;
  const race1 = (r: Race, dt: number) => {
    const st = docks(), { x, z } = player.pos;
    if (!r.going) {
      if (!st?.docked && Math.hypot(x - r.ox, z - r.oz) > 1.2) { r.going = true; if (runtime.getState().input === "keys") rideUI.setState({ toast: { text: "Follow the chevrons. F lets the bike ride by itself.", at: performance.now() } }); }
      else return;
    }
    if (!r.done) { r.t += dt; r.rode += Math.abs(player.speed) * dt; }
    if (wantAuto && !me()?.locked) sitBack(true);
    if (r.done) return;
    if ((watch -= dt) <= 0) {
      watch = 0.2;
      const d = follow(r), left = r.s[r.s.length - 1] - r.at;
      // the row of docks is only known once its streets are there
      if (!r.final && r.b && left < 170) {
        const to = st?.approach(r.b);
        if (to) { r.final = true; const p = line(x, z, to.x, to.z); if (p && p.length >= 4) { setPath(r, p); if (auto?.active) { auto.stop(); auto = null; wantAuto = true; } } }
      }
      r.off = d > 45 ? r.off + 0.2 : 0;
      if (r.off > 2.5) { const n = r.path.length, p = line(x, z, r.path[n - 2], r.path[n - 1]); if (p && p.length >= 4) setPath(r, p); r.off = 0; }
      if (!r.b && left < 14) finish(false);
      if (auto?.active) {
        // somebody in the way: wait, as anyone would
        const s = Math.sin(player.heading), c = -Math.cos(player.heading), v = Math.max(3.2, player.speed * 0.9);
        const hits = [2.6, v + 1.4].flatMap((m) => world.collide(x + s * m, z + c * m, 0.7)), busy = hits.length ? hits : NONE;
        auto.paused = busy.some((h) => h.kind === "car" || h.kind === "person");
      }
    }
    guide.update(r.path, r.s, r.at);
  };

  const offs: Array<() => void> = [];
  return {
    name: "trips",
    start, stop() { starting++; drop(); card = null; ui.card(null); rideUI.setState({ trip: null }); }, sitBack,
    get sitting() { return !!auto?.active || wantAuto; },
    get current() { return race?.trip ?? null; },
    route() { if (!race || race.done) return null; const i = Math.max(0, race.seg - 1) * 2; return race.path.subarray(i); },
    async init(progress) {
      crowd = await CyclistCrowd.create(49, ctx.light);
      crowd.group.name = "real-riders";
      if (gone) return;
      root.add(crowd.group);
      // the first search prepares the bike network, which takes a moment
      graph.route(player.pos.x, player.pos.z, player.pos.x + 200, player.pos.z, "bike");
      progress(1);
      addEventListener("keydown", onKey);
      offs.push(() => removeEventListener("keydown", onKey), bus.on("dock", (e) => { if (race?.going && !race.done && String(e.station) === race.b) finish(true); }));
      offs.push(bus.on("teleport", () => { if (race?.going && !race.done) { drop(); rideUI.setState({ trip: null }); } ghosts = ghosts.filter((g) => g.rival); refused.clear(); nextLook = 0; }));
      // the day arrives after the first picture; nobody waits for it
      loadDay().then((d) => { if (!gone) day = d; }, () => { /* no trip data: an ordinary city */ });
    },
    update() {
      const dt = clock.dt, r = race;
      if (r) race1(r, dt);
      if (card) { const f = card; card = null; f(); }
      if (clearAt && clock.real > clearAt) { clearAt = 0; drop(); rideUI.setState({ trip: null }); }
      if (r && clock.real > uiAt) { uiAt = clock.real + 0.2; show(); }
      if (!day) return;
      const on = ctx.settings().ghosts;
      if (!on && ghosts.some((g) => !g.rival)) ghosts = ghosts.filter((g) => g.rival);
      if (on && dt > 0) {
        if (clock.t > nextLook) { nextLook = clock.t + 1.7; lookAround(); }
        else if (cands.length && ghosts.length < most()) recruit();
      }
      const s = Math.sin(player.heading), c = -Math.cos(player.heading);
      for (let i = ghosts.length - 1; i >= 0; i--) {
        const g = ghosts[i];
        if (g.rival) g.t = race ? race.t : g.t; else g.t += dt;
        const was = g.m;
        g.m = g.run.metres(g.t);
        g.run.track.at(g.m, P);
        g.d = Math.hypot(P.x - player.pos.x, P.z - player.pos.z);
        if (g.t >= g.run.seconds || (!g.rival && g.d > REACH + 60)) {
          if (g.rival && race && !race.done) rideUI.setState({ toast: { text: `The real rider has just docked at ${short(race.trip.toName)}.`, at: performance.now() } });
          refused.set(g.i, clock.t + 20); ghosts.splice(i, 1); continue;
        }
        // goes round you rather than through you
        const rx = P.x - player.pos.x, rz = P.z - player.pos.z, lat = rx * c * -1 + rz * s, along = rx * s + rz * c, close = Math.abs(along) < 7 && Math.abs(lat) < 1.6;
        const side = Math.cos(P.heading), sz = Math.sin(P.heading), want = close ? (rx * side + rz * sz >= 0 ? 1.5 : -1.5) : 0;
        g.side += (want - g.side) * Math.min(1, dt * 1.8);
        g.x = P.x + side * g.side; g.z = P.z + sz * g.side;
        const y = world.surfaceAt(g.x, g.z).y;
        g.y = g.y && Math.abs(y - g.y) < 1 ? g.y + (y - g.y) * Math.min(1, dt * 14) : y;
        const v = dt > 0 ? (g.m - was) / dt : 0;
        // downhill and before corners the feet rest
        if (v > 0.6) g.crank += ((g.m - was) / 0.35) * 0.42;
      }
    },
    late() {
      if (!crowd) return;
      const night = ctx.light.night.value, cam = ctx.camera, W = ctx.canvas.clientWidth, H = ctx.canvas.clientHeight;
      crowd.begin(night);
      gemM.color.setRGB(0.85, 0.5, 0.2).multiplyScalar(0.8 - 0.5 * night);
      let n = 0, best = 0.16;
      near = null;
      for (const g of ghosts) {
        const d = Math.hypot(g.x - cam.position.x, g.z - cam.position.z);
        if (d > SEEN || (g.rival && race && !race.going)) continue;
        g.run.track.at(g.m, P);
        const v = Math.max(1, g.run.track.limit(g.m)), e = 0.6, slope = Math.atan2(world.groundY(g.x + Math.sin(P.heading) * e, g.z - Math.cos(P.heading) * e) - world.groundY(g.x - Math.sin(P.heading) * e, g.z + Math.cos(P.heading) * e), 2 * e);
        if (world.hidden(g.x, g.z, 1, g.y + 2.4)) continue;
        crowd.add(g.x, g.y, g.z, P.heading, leanFor(Math.min(v, 6), P.curve), g.crank, BIXI_RED, d, g.look, slope);
        if (d < GEM || g.rival) {
          const k = g.rival ? 1.5 + d / 60 : Math.min(1, (GEM - d) / 20) * (1 + d / 60), a = clock.t * 1.4 + g.i, q = Math.cos(a) * k, w = Math.sin(a) * k;
          M.set(q, 0, w, g.x, 0, k, 0, g.y + 2.16 + 0.04 * Math.sin(clock.t * 2.2 + g.i), -w, 0, q, g.z, 0, 0, 0, 1);
          gems.setMatrixAt(n++, M);
        }
        // read the one you look at
        if (d < 32 && d > 1.5) {
          V.set(g.x, g.y + 1.2, g.z).project(cam);
          const o = Math.hypot(V.x * (W / H), V.y * 0.6);
          if (V.z < 1 && o < best) { best = o; near = g; }
        }
      }
      crowd.end();
      gems.count = n; gems.visible = n > 0; gems.instanceMatrix.needsUpdate = true;
      const g = near as Ghost | null;
      if (g && rideUI.getState().phase === "ride" && ctx.settings().hud) {
        V.set(g.x, g.y + 2.4, g.z).project(cam);
        ui.label(g.rival ? "The real ride" : g.text[0], g.text[1], ((V.x + 1) / 2) * W, ((1 - V.y) / 2) * H);
      } else ui.unlabel();
    },
    dispose() {
      gone = true; offs.forEach((f) => f()); drop(); ui.dispose(); guide.dispose();
      ctx.scene.remove(root); gems.geometry.dispose(); gemM.dispose(); gems.dispose();
      crowd?.group.traverse((o) => { const m = o as THREE.InstancedMesh; if (m.isInstancedMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.dispose(); } });
    },
  };
};
/** "26 August 2026" */
const dateOf = (d: Day) => new Date(`${d.date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
