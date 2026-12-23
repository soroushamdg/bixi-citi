/** Where the rider is, in words, a few times a second; the minimap; and the hints that teach the controls once. */
import type { HudApi, StationsApi, TripsApi } from "@/components/ride/contracts";
import { runtime, setInput, TAUGHT_KEY, type InputMode } from "@/components/ride/runtime";
import { BIKE, ROAD, type StreetGraphFile } from "@/lib/ride/format";
import { loadPlan, type Plan } from "@/lib/ride/plan";
import { rideUI, type RideUI } from "@/lib/ride/store";
import type { ModuleFactory, RideCtx, RideEvents } from "../core/types";

/* ---------- streets by place ---------- */

const CELL = 250;
type Kind = "main" | "street" | "lane" | "bike";
const COLOUR: Record<Kind, string> = { lane: "rgba(214,220,232,.26)", street: "rgba(214,220,232,.62)", main: "rgba(233,236,243,.92)", bike: "#7cc79c" };
const WIDTH: Record<Kind, number> = { lane: 2.4, street: 6, main: 9.5, bike: 3.2 };
const KINDS = ["lane", "street", "main", "bike"] as const;
const kindOf = (cls: number): Kind => (cls <= ROAD.tertiary ? "main" : cls === ROAD.residential || cls === ROAD.pedestrian ? "street" : cls === ROAD.bikeway ? "bike" : "lane");

/** the graph as drawable paths, one per kind and 250 m cell, in three.js x, z metres */
function mapCells(file: StreetGraphFile) {
  const cells = new Map<string, Partial<Record<Kind, Path2D>>>();
  const path = (x: number, z: number, k: Kind) => {
    const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    let c = cells.get(key);
    if (!c) cells.set(key, (c = {}));
    return (c[k] ??= new Path2D());
  };
  for (const e of file.e) {
    const kind = kindOf(e[2]), kinds: Kind[] = kind !== "bike" && e[6] >= BIKE.lane ? [kind, "bike"] : [kind];
    let ax = file.n[e[0] * 2] / 10, az = -file.n[e[0] * 2 + 1] / 10;
    const to = (x: number, z: number) => {
      // each piece belongs to the cell of its middle; the drawing looks one cell further than it shows
      for (const k of kinds) { const p = path((ax + x) / 2, (az + z) / 2, k); p.moveTo(ax, az); p.lineTo(x, z); }
      ax = x; az = z;
    };
    for (let i = 10; i < e.length; i += 2) to(e[i] / 10, -e[i + 1] / 10);
    to(file.n[e[1] * 2] / 10, -file.n[e[1] * 2 + 1] / 10);
  }
  return cells;
}

interface Area { path: Path2D; x0: number; z0: number; x1: number; z1: number }
const areas = (items: Float32Array[][]): Area[] => items.map((rings) => {
  const a: Area = { path: new Path2D(), x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
  for (const r of rings) {
    for (let i = 0; i < r.length; i += 2) {
      const x = r[i], z = -r[i + 1];
      if (i) a.path.lineTo(x, z); else a.path.moveTo(x, z);
      a.x0 = Math.min(a.x0, x); a.x1 = Math.max(a.x1, x); a.z0 = Math.min(a.z0, z); a.z1 = Math.max(a.z1, z);
    }
    a.path.closePath();
  }
  return a;
});

/* ---------- where am I ---------- */

const ALLEY = "Ruelle";
function whereabouts(ctx: RideCtx) {
  const { file } = ctx.graph;
  // edges at each node, whichever way traffic runs
  const at = new Map<number, number[]>();
  file.e.forEach((e, i) => { for (const n of [e[0], e[1]]) { const a = at.get(n); if (a) a.push(i); else at.set(n, [i]); } });
  const nameOf = (i: number) => (file.e[i][3] >= 0 ? file.names[file.e[i][3]] : "");
  const isStreet = (i: number) => file.e[i][3] >= 0 && file.e[i][2] !== ROAD.alley && file.e[i][2] !== ROAD.service && file.e[i][2] !== ROAD.steps;

  /** the next street that crosses this one, walking from an edge's end */
  const nextCross = (edge: number, forward: boolean) => {
    const name = file.e[edge][3];
    let node = file.e[edge][forward ? 1 : 0], from = edge;
    for (let hop = 0; hop < 12; hop++) {
      let on = -1;
      for (const i of at.get(node) ?? []) {
        if (i === from) continue;
        if (isStreet(i) && file.e[i][3] !== name) return nameOf(i);
        if (file.e[i][3] === name) on = i;
      }
      if (on < 0) return "";
      node = file.e[on][0] === node ? file.e[on][1] : file.e[on][0];
      from = on;
    }
    return "";
  };
  /** does the rider face the edge's b end? */
  const facesB = (edge: number, along: number) => {
    const l = ctx.graph.line(edge);
    let run = 0, i = 2;
    for (; i < l.length - 2; i += 2) { run += Math.hypot(l[i] - l[i - 2], l[i + 1] - l[i - 1]); if (run >= along) break; }
    if (l.length < 4) return true;
    return (l[i] - l[i - 2]) * Math.sin(ctx.player.heading) - (l[i + 1] - l[i - 1]) * Math.cos(ctx.player.heading) >= 0;
  };

  let held = "", rival = 0;
  return (): { street: string; cross: string } => {
    const { x, z } = ctx.player.pos, near = ctx.graph.nearest(x, z, 70, isStreet), any = ctx.graph.nearest(x, z, 12);
    if (any && file.e[any.edge][2] === ROAD.alley && any.d < 5 && (!near || near.d > any.d + 6)) {
      held = ALLEY;
      return { street: ALLEY, cross: near ? nameOf(near.edge) : "" };
    }
    if (!near) { held = ""; return { street: "", cross: "" }; }
    let edge = near.edge;
    // while crossing an intersection, stay with the street being ridden
    if (held && held !== ALLEY && nameOf(edge) !== held && ++rival < 4) {
      const same = ctx.graph.nearest(x, z, 25, (i) => nameOf(i) === held);
      if (same) edge = same.edge; else rival = 0;
    } else rival = 0;
    held = nameOf(edge);
    const f = facesB(edge, near.edge === edge ? near.at : 0);
    return { street: held, cross: nextCross(edge, f) || nextCross(edge, !f) };
  };
}

/* ---------- lessons ---------- */

type Move = "pedal" | "steer" | "brake" | "sprint" | "hop" | "bell" | "look" | "map" | "view" | "skid" | "wheelie" | "photo";
interface Lesson { move: Move; key?: string; keys: string; pad?: string; touch?: string; when?: (c: RideCtx) => boolean }
const moving = (v: number) => (c: RideCtx) => c.player.speed > v;
/** in the order they are worth knowing */
const LESSONS: Lesson[] = [
  { move: "pedal", key: "W", keys: "Hold to pedal", pad: "Hold the right trigger to pedal", touch: "Hold the pedal on the right to ride" },
  { move: "steer", key: "A D", keys: "Steer", pad: "Steer with the left stick", touch: "Slide your left thumb to steer", when: moving(2) },
  { move: "brake", key: "S", keys: "Brake", pad: "Brake with the left trigger", touch: "The smaller button brakes", when: moving(4) },
  { move: "look", keys: "Drag to look around", pad: "Look around with the right stick", touch: "Drag the view to look around", when: moving(1) },
  { move: "sprint", key: "Shift", keys: "Hold to stand up and sprint", pad: "Hold the right bumper to sprint", touch: "Push up past the pedal to sprint", when: moving(4) },
  { move: "bell", key: "B", keys: "Ring the bell", touch: "The bell clears the way" },
  { move: "hop", key: "Space", keys: "Hop over a kerb", when: moving(3) },
  { move: "map", key: "M", keys: "See the city from above and pick a place" },
  { move: "view", key: "V", keys: "Change the view" },
  { move: "skid", key: "C", keys: "Skid", when: moving(5) },
  { move: "photo", key: "P", keys: "Take a photo" },
  { move: "wheelie", key: "X", keys: "Lift the front wheel", when: moving(3) },
];
const BY_KEY: Record<string, Move> = {
  KeyW: "pedal", ArrowUp: "pedal", KeyA: "steer", KeyD: "steer", ArrowLeft: "steer", ArrowRight: "steer", KeyS: "brake", ArrowDown: "brake",
  ShiftLeft: "sprint", ShiftRight: "sprint", Space: "hop", KeyC: "skid", KeyX: "wheelie", KeyB: "bell", KeyV: "view", KeyM: "map", KeyP: "photo",
};

function lessons(ctx: RideCtx) {
  let known: Set<string>, shown: Lesson | null = null, shownFor = 0, rest = 1.2;
  try { known = new Set(JSON.parse(localStorage.getItem(TAUGHT_KEY) ?? "[]") as string[]); } catch { known = new Set(); }
  const learn = (m: Move) => {
    if (known.has(m)) return;
    known.add(m);
    try { localStorage.setItem(TAUGHT_KEY, JSON.stringify([...known])); } catch { /* private mode: taught again next time */ }
    if (shown?.move === m) { shownFor = Math.max(shownFor, 8.4); }
  };
  const say = (l: Lesson, mode: InputMode): RideUI["hint"] => {
    if (mode === "keys") return { key: l.key, text: l.keys };
    const text = mode === "pad" ? l.pad : l.touch;
    return text ? { text } : null;
  };
  return {
    learn,
    tick(dt: number) {
      const mode = runtime.getState().input;
      // held at a dock, or carried along on a real ride, the controls do nothing: no lessons there
      if (!ctx.player.riding || ctx.get<{ sitting?: boolean }>("trips")?.sitting) { if (shown) { shown = null; rest = 1; rideUI.setState({ hint: null }); } return; }
      if (shown) {
        shownFor += dt;
        // a lesson leaves shortly after it is used, or gives up; giving up counts as told, except pedalling
        if (shownFor > 9.2) { if (shown.move !== "pedal") learn(shown.move); shown = null; rest = 5; rideUI.setState({ hint: null }); }
        else if (shown.move === "pedal" && !known.has("pedal")) shownFor = 0;
        return;
      }
      if ((rest -= dt) > 0 || rideUI.getState().prompt) return;
      const next = LESSONS.find((l) => !known.has(l.move) && say(l, mode) && (!l.when || l.when(ctx)));
      if (!next) { rest = 1; return; }
      shown = next; shownFor = 0;
      rideUI.setState({ hint: say(next, mode) });
    },
  };
}

/* ---------- the module ---------- */

const TAU = Math.PI * 2;

export const createHud: ModuleFactory = (ctx) => {
  let where: (() => { street: string; cross: string }) | undefined, cells: ReturnType<typeof mapCells> | undefined;
  let water: Area[] = [], green: Area[] = [];
  let teach: ReturnType<typeof lessons> | undefined;
  let slow = 0, quick = 0, scale = 0.5;
  const undo: Array<() => void> = [];
  const on = <K extends keyof RideEvents>(k: K, f: (e: RideEvents[K]) => void) => undo.push(ctx.bus.on(k, f));
  const views = new Map<HTMLCanvasElement, { g: CanvasRenderingContext2D; font: string }>();

  const words = () => {
    if (!where) return;
    const s = rideUI.getState(), p = ctx.player, w = where(), hood = ctx.world.hoodAt(p.pos.x, p.pos.z);
    const next: Partial<RideUI> = {}, speed = Math.round(Math.abs(p.speed) * 20) / 20;
    if (speed !== s.speed) next.speed = speed;
    if (Math.abs(p.heading - s.heading) > 0.01) next.heading = p.heading;
    if (w.street !== s.street || w.cross !== s.cross || hood !== s.hood) {
      Object.assign(next, w, { hood });
      ctx.bus.emit("street", { name: w.street, cross: w.cross, hood });
      if (hood && !s.hoods.includes(hood)) next.hoods = [...s.hoods, hood];
    }
    if (Object.keys(next).length) rideUI.setState(next);
  };

  const draw = (cv: HTMLCanvasElement, { g, font }: { g: CanvasRenderingContext2D; font: string }) => {
    const dpr = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const { x, z } = ctx.player.pos, a = -ctx.player.heading, cx = w / 2, cy = h * 0.62, c = Math.cos(a), s = Math.sin(a);
    /** metres to CSS pixels */
    const px = (wx: number, wz: number): [number, number] => [cx + ((wx - x) * c - (wz - z) * s) * scale, cy + ((wx - x) * s + (wz - z) * c) * scale];
    const world = () => g.setTransform(dpr * scale * c, dpr * scale * s, -dpr * scale * s, dpr * scale * c, dpr * (cx - (x * c - z * s) * scale), dpr * (cy - (x * s + z * c) * scale));
    const reach = Math.hypot(w / 2, cy) / scale;

    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = "#1b1f27";
    g.fillRect(0, 0, cv.width, cv.height);
    world();
    for (const [list, colour] of [[green, "#25372d"], [water, "#24445a"]] as const) {
      g.fillStyle = colour;
      for (const r of list) if (r.x0 < x + reach && r.x1 > x - reach && r.z0 < z + reach && r.z1 > z - reach) g.fill(r.path, "evenodd");
    }
    g.lineCap = "round";
    if (cells) {
      const u0 = Math.floor((x - reach) / CELL) - 1, u1 = Math.floor((x + reach) / CELL) + 1, v0 = Math.floor((z - reach) / CELL) - 1, v1 = Math.floor((z + reach) / CELL) + 1;
      for (const k of KINDS) {
        g.strokeStyle = COLOUR[k]; g.lineWidth = WIDTH[k];
        for (let u = u0; u <= u1; u++) for (let v = v0; v <= v1; v++) { const p = cells.get(`${u},${v}`)?.[k]; if (p) g.stroke(p); }
      }
    }
    const route = ctx.get<Partial<TripsApi>>("trips")?.route?.();
    if (route && route.length > 3) {
      g.strokeStyle = "#f3dcb0"; g.lineWidth = 3.5 / scale; g.lineJoin = "round";
      g.beginPath();
      for (let i = 0; i < route.length; i += 2) g[i ? "lineTo" : "moveTo"](route[i], route[i + 1]);
      g.stroke();
    }

    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.textAlign = "center"; g.textBaseline = "middle";
    for (const st of ctx.get<Partial<StationsApi>>("stations")?.list?.() ?? []) {
      if (Math.abs(st.x - x) > reach || Math.abs(st.z - z) > reach) continue;
      const [sx, sy] = px(st.x, st.z);
      if (sx < -8 || sy < -8 || sx > w + 8 || sy > h + 8) continue;
      const none = st.bikes === 0, t = st.bikes < 0 ? "" : String(st.bikes), bw = Math.max(16, 8 + t.length * 6.4);
      g.beginPath(); g.roundRect(sx - bw / 2, sy - 8, bw, 16, 5);
      g.fillStyle = none ? "#1b1f27" : "#e9ebf1"; g.fill();
      g.lineWidth = 1.2; g.strokeStyle = none ? "#a6aebd" : "#1b1f27"; g.stroke();
      g.fillStyle = none ? "#c3c9d5" : "#14171d"; g.font = `600 10.5px ${font}`;
      g.fillText(t, sx, sy + 0.5);
    }
    if (route && route.length > 3) {
      // the destination, held at the edge while it is out of sight
      const [dx, dy] = px(route[route.length - 2], route[route.length - 1]), ex = Math.min(w - 12, Math.max(12, dx)), ey = Math.min(h - 12, Math.max(12, dy));
      g.fillStyle = "#1b1f27"; g.beginPath(); g.arc(ex, ey, 7.5, 0, TAU); g.fill();
      g.fillStyle = "#f3dcb0"; g.beginPath(); g.arc(ex, ey, 5, 0, TAU); g.fill();
    }
    // north, on the edge of the map
    const nx = s, ny = -c, k = Math.min((nx > 0 ? w - cx - 13 : cx - 13) / Math.max(1e-3, Math.abs(nx)), (ny > 0 ? h - cy - 13 : cy - 13) / Math.max(1e-3, Math.abs(ny)));
    g.fillStyle = "rgba(20,23,29,.86)"; g.beginPath(); g.arc(cx + nx * k, cy + ny * k, 8.5, 0, TAU); g.fill();
    g.fillStyle = "#e9ebf1"; g.font = `600 10.5px ${font}`; g.fillText("N", cx + nx * k, cy + ny * k + 0.5);
    // the rider
    g.translate(cx, cy);
    g.beginPath(); g.moveTo(0, -10); g.lineTo(7.5, 8.5); g.lineTo(0, 4.6); g.lineTo(-7.5, 8.5); g.closePath();
    g.lineWidth = 3.5; g.lineJoin = "round"; g.strokeStyle = "#14171d"; g.stroke();
    g.fillStyle = "#fff"; g.fill();
  };

  const onKey = (e: KeyboardEvent) => {
    // touch buttons press keys too: those are not a keyboard
    if (e.isTrusted) setInput("keys");
    const m = BY_KEY[e.code];
    if (m && rideUI.getState().phase === "ride") teach?.learn(m);
  };
  const onPointer = (e: PointerEvent) => { if (e.pointerType === "touch") setInput("touch"); };
  const onMove = (e: PointerEvent) => { if (e.buttons && e.target === ctx.canvas) teach?.learn("look"); };
  const pad = () => {
    for (const p of navigator.getGamepads?.() ?? []) {
      if (!p?.connected) continue;
      const used = p.buttons.some((b) => b.pressed) || p.axes.some((v) => Math.abs(v) > 0.4);
      if (!used) continue;
      setInput("pad");
      if (p.buttons[7]?.value > 0.2) teach?.learn("pedal");
      if (p.buttons[6]?.value > 0.2) teach?.learn("brake");
      if (Math.abs(p.axes[0] ?? 0) > 0.4) teach?.learn("steer");
      if (Math.abs(p.axes[2] ?? 0) > 0.4) teach?.learn("look");
    }
  };

  const hud = {
    name: "hud",
    async init() {
      cells = mapCells(ctx.graph.file);
      where = whereabouts(ctx);
      teach = lessons(ctx);
      const plan: Plan | null = await loadPlan().catch(() => null);
      if (plan) { water = areas(plan.water); green = areas(plan.green); }
      const now = () => performance.now();
      on("say", (e) => rideUI.setState({ say: { text: e.text, at: now() } }));
      on("toast", (e) => rideUI.setState({ toast: { text: e.text, at: now() } }));
      on("find", (e) => runtime.setState({ news: { kind: "find", title: e.title, line: e.line, at: now() } }));
      on("trick", (e) => runtime.setState({ news: { kind: "trick", title: e.name, line: e.score > 0 ? `${Math.round(e.score)} points` : "", at: now() } }));
      on("bell", () => teach?.learn("bell"));
      on("hop", () => teach?.learn("hop"));
      addEventListener("keydown", onKey);
      addEventListener("pointerdown", onPointer, { passive: true });
      addEventListener("pointermove", onMove, { passive: true });
      undo.push(() => { removeEventListener("keydown", onKey); removeEventListener("pointerdown", onPointer); removeEventListener("pointermove", onMove); });
    },
    late() {
      const dt = ctx.clock.realDt, { phase } = rideUI.getState();
      if (phase !== "ride") return;
      if ((slow += dt) >= 0.2) { slow = 0; words(); pad(); }
      if ((quick += dt) >= 0.05) {
        // a little more road ahead when going fast
        scale += ((0.5 - Math.min(0.15, Math.abs(ctx.player.speed) * 0.016)) - scale) * Math.min(1, quick * 0.8);
        quick = 0;
        for (const [cv, v] of views) draw(cv, v);
      }
      teach?.tick(ctx.clock.dt);
    },
    dispose() { undo.forEach((f) => f()); views.clear(); },
    attach(cv: HTMLCanvasElement) {
      const g = cv.getContext("2d", { alpha: false });
      if (g) { const v = { g, font: getComputedStyle(cv).fontFamily }; views.set(cv, v); draw(cv, v); }
      return () => { views.delete(cv); };
    },
  } satisfies ReturnType<ModuleFactory> & HudApi;
  return hud;
};
