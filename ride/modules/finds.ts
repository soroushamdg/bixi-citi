/**
 * Small discoveries: watches the ride five times a second, hands each find out when it is earned, and
 * leaves a few things lying around for people who look (ride/finds/props.ts). Near one that is still to
 * be found the place itself gives a hint: a glint and one quiet chime. Never a marker.
 */
import * as THREE from "three";
import type { ModuleFactory, RideModule, TileState } from "../core/types";
import { geometryOf } from "../core/world";
import { MeshWriter } from "../core/mesh";
import { stamp } from "../build/street/shapes";
import { FINDS } from "../finds/list";
import { createJudge, moment } from "../finds/judge";
import { PROPS, propModel, type PropTime } from "../finds/props";
import { project } from "@/lib/geo";
import { PROP, SURF } from "@/lib/ride/format";
import { RIDE_TILE } from "@/lib/ride/geo";
import { rideUI } from "@/lib/ride/store";
import type { RideAudio } from "./audio";
import type { CrittersModule } from "./critters";
import type { PropsModule } from "./props";

const EVERY = 0.2;
/** the HUD shows a find for six seconds; the next one waits its turn */
const APART = 6.8;
/** how far outside its circle an open find starts to glint, and how far away it may chime again */
const WARM = 32, COLD = 120;
const TRICKS: Record<string, "wheelie" | "track-stand" | "no-hands"> = { Wheelie: "wheelie", "Track stand": "track-stand", "No hands": "no-hands" };

export const createFinds: ModuleFactory = (ctx): RideModule => {
  const { player, bus, world, clock } = ctx, m = moment(), eyes = new THREE.Vector3(), dir = new THREE.Vector3();
  const judge = createJudge(FINDS, (x, z) => world.groundY(x, z));

  /* ---------- what is found ---------- */
  const queue: number[] = [];
  let quiet = 0, known: Record<string, number> | null = null, count = 0;
  const open = (i: number) => !rideUI.getState().finds[FINDS[i].key] && !queue.includes(i);
  const got = (i: number) => { queue.push(i); };
  const tally = () => {
    const { finds } = rideUI.getState();
    if (finds !== known) { known = finds; count = 0; for (const f of FINDS) if (finds[f.key]) count++; }
    return count;
  };
  const hand = () => {
    const f = FINDS[queue.shift()!];
    quiet = APART;
    rideUI.setState((s) => ({ finds: { ...s.finds, [f.key]: Date.now() } }));
    bus.emit("find", { key: f.key, title: f.title, line: f.line });
  };

  /* ---------- métro entrances and cones, by tile ---------- */
  const metros = new Map<string, number[]>(), cones = new Map<string, number[]>();
  const nearest = (from: Map<string, number[]>, x: number, z: number) => {
    let d = Infinity;
    for (const a of from.values()) for (let i = 0; i < a.length; i += 2) d = Math.min(d, Math.hypot(a[i] - x, a[i + 1] - z));
    return d;
  };
  /** stopped with a red light in front, close enough to be waiting for it */
  const atRed = () => {
    const list = ctx.get<PropsModule>("props")?.signals.list;
    if (!list) return false;
    const { x, z } = player.pos, s = Math.sin(player.heading), c = -Math.cos(player.heading);
    for (const l of list.values()) {
      const dx = l.x - x, dz = l.z - z, on = dx * s + dz * c;
      if (l.state.main === "red" && on > 0 && on < 32 && Math.abs(dx * c - dz * s) < 14 && Math.cos(l.heading - player.heading) < -0.75) return true;
    }
    return false;
  };

  /* ---------- the ride's own events ---------- */
  const riding = () => rideUI.getState().phase === "ride";
  const off = [
    bus.on("bell", ({ pos }) => {
      if (!riding() || Math.hypot(pos.x - player.pos.x, pos.z - player.pos.z) > 3) return; // somebody else's bell
      judge.event("bell", pos.x, pos.z, m, open, got);
      const s = ctx.get<CrittersModule>("critters")?.nearest("squirrel");
      if (s && s.d < 14) judge.any("squirrel", open, got);
      if (nearest(cones, pos.x, pos.z) < 5) judge.any("cone", open, got);
    }),
    bus.on("hop", () => { if (riding()) judge.any("hop", open, got); }),
    bus.on("land", (e) => { if (riding() && e.air > 0.8) judge.any("air", open, got); }),
    bus.on("trick", (e) => {
      if (!riding()) return;
      judge.event("trick", player.pos.x, player.pos.z, m, open, got);
      const id = TRICKS[e.name]; if (id) judge.any(id, open, got);
    }),
    bus.on("dock", () => { if (rideUI.getState().phase === "loading") return; judge.event("dock", player.pos.x, player.pos.z, m, open, got); judge.any("first-dock", open, got); }),
    bus.on("teleport", () => { judge.moved(); since = Infinity; }),
  ];

  /* ---------- things in the street ---------- */
  const group = new THREE.Group(); group.name = "finds"; ctx.scene.add(group);
  const sunday = new Intl.DateTimeFormat("en-CA", { weekday: "long", timeZone: "America/Montreal" }).format(new Date()) === "Sunday";
  const time: PropTime = { season: ctx.season(), minute: 0, sunday };
  const at = PROPS.map((p) => { const [x, y] = project(p.at[0], p.at[1]); return { p, x, z: -y, key: `${Math.floor(x / RIDE_TILE)}_${Math.floor(y / RIDE_TILE)}`, on: false }; });
  const built = new Set<string>();
  const movers: Array<{ mesh: THREE.Mesh; i: number; y: number }> = [];
  let baked: THREE.Mesh | null = null, since = Infinity;
  const clear = () => { for (const o of [baked, ...movers.map((v) => v.mesh)]) if (o) { group.remove(o); o.geometry.dispose(); } baked = null; movers.length = 0; };
  const add = (g: THREE.BufferGeometry, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(g, ctx.worldMaterial);
    mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
    return mesh;
  };
  const reach = () => (ctx.q.level === "low" ? 80 : ctx.q.level === "standard" ? 110 : 140);
  /** decides once a second what stands near the rider; rebuilds only when that changed */
  const settle = () => {
    time.season = ctx.season(); time.minute = clock.minute;
    const { x, z } = player.pos, R = reach();
    let changed = dirty;
    for (const a of at) {
      const on = built.has(a.key) && Math.hypot(a.x - x, a.z - z) < (a.p.far ?? R) + (a.on ? 15 : 0) && (!a.p.when || a.p.when(time));
      if (on !== a.on) { a.on = on; changed = true; }
    }
    if (!changed) return;
    dirty = false; clear();
    const w = new MeshWriter(), ox = Math.round(x), oz = Math.round(z);
    at.forEach((a, i) => {
      if (!a.on) return;
      const h = (a.p.heading * Math.PI) / 180, ground = a.p.up === undefined ? world.surfaceAt(a.x, a.z).y : world.groundY(a.x, a.z) + a.p.up;
      if (!a.p.move) { stamp(w, propModel(a.p), a.x - ox, ground, a.z - oz, h); return; }
      const water = a.p.move === "swing" ? undefined : waterAt(a.key, a.x, a.z), y = water ?? ground;
      const mesh = add(geometryOf(propModel(a.p)), a.x, y, a.z);
      mesh.rotation.y = -h; movers.push({ mesh, i, y });
    });
    if (w.n) { baked = add(geometryOf(w.finish()), ox, 0, oz); baked.updateMatrix(); baked.matrixAutoUpdate = false; } else w.release();
  };
  /** the water as it was built: its level is not always the survey's */
  const waterAt = (key: string, x: number, z: number): number | undefined => {
    const [u, v] = key.split("_").map(Number), w = world.tile(u, v)?.built?.extra?.water;
    if (!w) return undefined;
    const lx = x - u * RIDE_TILE, lz = z + v * RIDE_TILE;
    for (let i = 0; i < w.length; i += 9) {
      let left = 0, right = 0;
      for (let k = 0; k < 3; k++) { const a = i + k * 3, b = i + ((k + 1) % 3) * 3; if ((w[b] - w[a]) * (lz - w[a + 2]) - (w[b + 2] - w[a + 2]) * (lx - w[a]) < 0) left++; else right++; }
      if (!left || !right) return w[i + 1];
    }
    return undefined;
  };
  const stir = () => {
    const t = clock.t;
    for (const v of movers) {
      const { p, x, z } = at[v.i], h = (p.heading * Math.PI) / 180, o = v.mesh;
      if (p.move === "swing") { o.rotation.set(Math.sin(t * 1.7) * 0.09, -h, Math.sin(t * 1.3 + 1) * 0.06); continue; }
      // up and down the bank and around again; the sailboat only drifts in a small circle
      const a = t * (p.move === "swim" ? 0.055 : 0.09), rx = p.move === "swim" ? 1.6 : 4, rz = p.move === "swim" ? 9 : 4, c = Math.cos(h), s = Math.sin(h);
      const u = Math.cos(a) * rx, w = Math.sin(a) * rz, du = -Math.sin(a) * rx, dw = Math.cos(a) * rz;
      o.position.set(x + u * c + w * s, v.y + Math.sin(t * 1.9) * 0.012, z + u * s - w * c);
      o.rotation.set(Math.sin(t * 1.4) * 0.03, -Math.atan2(du * c + dw * s, -(du * s - dw * c)), Math.sin(t * 1.1) * (p.move === "bob" ? 0.09 : 0.02));
    }
  };
  let dirty = true;

  /* ---------- warmer ---------- */
  const spark = (() => {
    // a soft four-pointed star, computed rather than loaded
    const n = 64, d = new Uint8Array(n * n * 4);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = Math.abs((i + 0.5) / n - 0.5) * 2, y = Math.abs((j + 0.5) / n - 0.5) * 2, r = Math.hypot(x, y);
      const v = Math.max(0, 1 - r) ** 2 * (0.35 * Math.exp(-r * r * 9) + Math.exp(-x * 26 - y * 3.5) + Math.exp(-y * 26 - x * 3.5) + Math.exp(-r * r * 160));
      const k = (j * n + i) * 4; d[k] = 255; d[k + 1] = 232; d[k + 2] = 186; d[k + 3] = Math.min(255, v * 255);
    }
    const tex = new THREE.DataTexture(d, n, n); tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false }));
    s.visible = false; s.name = "glint"; ctx.scene.add(s);
    return s;
  })();
  let warm = -1, chimed = -1;
  /** glints only on something that stands there; a find that is a view or a place just sounds */
  let shiny = false;
  /** on top of the find's own thing if one is close, otherwise (for the sound) at eye height over the spot */
  const sit = (i: number) => {
    let d = 18, of: (typeof at)[number] | null = null;
    for (const a of at) { if (!a.on || a.p.move) continue; const q = Math.hypot(a.x - judge.x[i], a.z - judge.z[i]); if (q < d) { d = q; of = a; } }
    shiny = !!of;
    if (!of) { spark.position.set(judge.x[i], world.surfaceAt(judge.x[i], judge.z[i]).y + 1.3, judge.z[i]); return; }
    const V = propModel(of.p).position, h = (of.p.heading * Math.PI) / 180, c = Math.cos(h), s = Math.sin(h);
    let k = 0;
    for (let q = 3; q < V.length; q += 3) if (V[q + 1] > V[k + 1]) k = q;
    const y = of.p.up === undefined ? world.surfaceAt(of.x, of.z).y : world.groundY(of.x, of.z) + of.p.up;
    spark.position.set(of.x + V[k] * c - V[k + 2] * s, y + V[k + 1] + 0.012, of.z + V[k] * s + V[k + 2] * c);
  };
  const cue = () => {
    const i = judge.warm(m, WARM, open);
    if (chimed >= 0 && Math.hypot(m.x - judge.x[chimed], m.z - judge.z[chimed]) > COLD) chimed = -1;
    if (i === warm) return;
    warm = i;
    if (i < 0) return;
    sit(i);
    if (i !== chimed && chimed < 0) { chimed = i; ctx.get<RideAudio>("audio")?.play("beep.ok", spark.position, 0.35); }
  };

  /* ---------- five times a second ---------- */
  let wait = 0, slow = 0;
  const read = (dt: number) => {
    const s = rideUI.getState(), p = player.pos, still = Math.abs(player.speed) < 0.5, crit = ctx.get<CrittersModule>("critters");
    ctx.camera.getWorldPosition(eyes); ctx.camera.getWorldDirection(dir);
    m.dt = dt; m.x = p.x; m.z = p.z; m.speed = player.speed; m.heading = player.heading; m.airborne = player.airborne;
    m.ex = eyes.x; m.ey = eyes.y; m.ez = eyes.z; m.dx = dir.x; m.dy = dir.y; m.dz = dir.z;
    m.minute = clock.minute; m.night = ctx.light.night.value; m.snow = ctx.light.snow.value; m.season = ctx.season();
    m.surface = player.surface === SURF.greenAlley ? "greenAlley" : player.surface === SURF.alley ? "alley" : "other";
    m.cat = still ? crit?.nearest("cat")?.d ?? Infinity : Infinity;
    m.raccoon = m.night > 0.4 ? crit?.nearest("raccoon")?.d ?? Infinity : Infinity;
    m.metro = still ? nearest(metros, p.x, p.z) : Infinity;
    m.redLight = still && atRed();
    m.hoods = s.hoods.length; m.docks = s.docks.length; m.metres = s.metres; m.finds = tally();
    judge.read(m, open, got);
    cue();
  };

  return {
    name: "finds",
    onTile(t: TileState) {
      if (!t.built) return;
      const m2: number[] = [], c2: number[] = [];
      for (const [k, x, y] of t.data.prop) if (k === PROP.metro || k === PROP.cone) (k === PROP.metro ? m2 : c2).push(t.u * RIDE_TILE + x / 100, -(t.w * RIDE_TILE + y / 100));
      if (m2.length) metros.set(t.key, m2);
      if (c2.length) cones.set(t.key, c2);
      built.add(`${t.u}_${t.w}`);
      since = Infinity;
    },
    offTile(t: TileState) { metros.delete(t.key); cones.delete(t.key); built.delete(`${t.u}_${t.w}`); since = Infinity; },
    update() {
      const { dt, t } = clock;
      if ((since += clock.realDt) > 1) { since = 0; settle(); }
      if (!dt) return;
      if (movers.length) stir();
      if ((wait += dt) >= EVERY) { slow = wait; wait = 0; if (riding()) read(slow); }
      if ((quiet -= dt) <= 0 && queue.length && riding()) hand();
      // light catching an edge: a tenth of a second or two, every five seconds or so
      const beat = t / 5.3 + 0.31 * Math.sin(t * 0.11), f = (beat - Math.floor(beat)) * 5.3, near = shiny && warm >= 0 && open(warm);
      const flash = near ? Math.max(0, 1 - Math.abs(f - 0.16) / 0.16) + 0.45 * Math.max(0, 1 - Math.abs(f - 0.5) / 0.1) : 0;
      spark.visible = flash > 0.01;
      if (spark.visible) {
        const far = spark.position.distanceTo(ctx.camera.position);
        // a point of light: hardly larger than the pixel it needs to be seen
        spark.material.opacity = flash * 0.9; spark.material.rotation = beat * 0.7; spark.scale.setScalar((0.05 + 0.008 * Math.min(far, 25)) * (0.6 + 0.4 * flash));
      }
    },
    retune() { dirty = true; since = Infinity; },
    dispose() { for (const f of off) f(); clear(); ctx.scene.remove(group, spark); spark.material.map?.dispose(); spark.material.dispose(); },
  };
};
