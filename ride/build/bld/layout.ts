/**
 * Where doors, windows, balconies and stairs go on a frontage. Pure numbers, no geometry, so it can be tested.
 * l runs left → right along the front, d out from it, both in metres.
 */

/** Cut a long frontage into house-wide units of about `target`, none narrower than `min`. */
export function splitUnits(L: number, target: number, min = target * 0.62): number[] {
  const n = Math.max(1, Math.min(Math.round(L / target), Math.floor(L / min) || 1));
  return Array.from({ length: n }, () => L / n);
}

export interface Slot { t: "door" | "win"; l0: number; l1: number }

/** n equal bays centred between margins; each opening at most `share` of its bay */
export function bays(l0: number, l1: number, pitch: number, w: number, share = 0.72): Slot[] {
  const L = l1 - l0;
  if (L < 0.7) return [];
  const n = Math.max(1, Math.round(L / pitch)), p = L / n, ww = Math.min(w, p * share);
  return Array.from({ length: n }, (_, i) => ({ t: "win" as const, l0: l0 + p * (i + 0.5) - ww / 2, l1: l0 + p * (i + 0.5) + ww / 2 }));
}

/* ---------- outside stairs ---------- */

export const STAIR_W = 0.95;
const TURN_R = 0.85, GAP = 0.12;

/** A flight seen from above, from the balcony's edge (s = 0) down to the ground (s = run). */
export interface Flight {
  kind: "along" | "quarter" | "hook" | "out";
  steps: number; rise: number; tread: number;
  /** straight and curved pieces: start point, direction (tl, td), length; r ≠ 0 turns: + towards +d·… see `at` */
  pieces: Array<{ l: number; d: number; tl: number; td: number; len: number; r: number }>;
}
/** point and direction s metres down a flight */
export function flightAt(f: Flight, s: number): [l: number, d: number, tl: number, td: number] {
  for (let i = 0; i < f.pieces.length; i++) {
    const p = f.pieces[i];
    if (s > p.len && i < f.pieces.length - 1) { s -= p.len; continue; }
    if (!p.r) return [p.l + p.tl * s, p.d + p.td * s, p.tl, p.td];
    // turn: centre sits r to the left (r > 0) of the direction, in the (l, d) plane
    const cl = p.l - p.td * p.r, cd = p.d + p.tl * p.r, a = s / p.r, c = Math.cos(a), n = Math.sin(a);
    const rl = p.l - cl, rd = p.d - cd;
    return [cl + rl * c - rd * n, cd + rl * n + rd * c, p.tl * c - p.td * n, p.tl * n + p.td * c];
  }
  return [0, 0, 1, 0];
}

/**
 * Fit a flight that comes down `drop` metres from a balcony spanning b0…b1 and `depth` deep, inside 0…w along
 * the house and `room` metres of front yard. Goes down towards +l. Null when nothing fits: then the stairs are indoors.
 */
export function fitFlight(o: { b1: number; depth: number; w: number; room: number; drop: number; prefer: number }): Flight | null {
  const steps = Math.round(o.drop / 0.19), rise = o.drop / steps, half = STAIR_W / 2, mid = Math.min(o.depth - half, o.depth / 2 + 0.1);
  const make = (kind: Flight["kind"], tread: number, pieces: Flight["pieces"]): Flight => ({ kind, steps, rise, tread, pieces });
  for (const tread of [0.25, 0.235, 0.22, 0.205]) {
    const run = steps * tread, along = o.w - GAP - o.b1, arc = (Math.PI / 2) * TURN_R, opts: Flight[] = [];
    // straight along the façade
    if (run <= along && o.room >= o.depth + 0.15) opts.push(make("along", tread, [{ l: o.b1, d: mid, tl: 1, td: 0, len: run, r: 0 }]));
    // along the façade, then a quarter turn to the street: the classic
    {
      const s1 = Math.min(along - TURN_R - half, run - arc), s2 = run - arc - s1;
      if (s1 >= 0.3 && mid + TURN_R + s2 <= o.room - 0.1)
        opts.push(make("quarter", tread, [
          { l: o.b1, d: mid, tl: 1, td: 0, len: s1, r: 0 },
          { l: o.b1 + s1, d: mid, tl: 1, td: 0, len: arc, r: TURN_R },
          { l: o.b1 + s1 + TURN_R, d: mid + TURN_R, tl: 0, td: 1, len: s2, r: 0 },
        ]));
    }
    // out from the balcony's front, then along
    {
      const l = o.b1 - half - 0.05, s1 = 0.25, s2 = run - arc - s1;
      if (o.depth + s1 + TURN_R + half <= o.room - 0.1 && l + TURN_R + s2 <= o.w - GAP && s2 >= 0)
        opts.push(make("hook", tread, [
          { l, d: o.depth, tl: 0, td: 1, len: s1, r: 0 },
          { l, d: o.depth + s1, tl: 0, td: 1, len: arc, r: -TURN_R },
          { l: l + TURN_R, d: o.depth + s1 + TURN_R, tl: 1, td: 0, len: s2, r: 0 },
        ]));
    }
    if (o.depth + run <= o.room - 0.1) opts.push(make("out", tread, [{ l: o.b1 - half - 0.05, d: o.depth, tl: 0, td: 1, len: run, r: 0 }]));
    if (opts.length) return opts[Math.floor(o.prefer * opts.length) % opts.length];
  }
  return null;
}

/* ---------- a plex front ---------- */

export interface Balcony { floor: number; l0: number; l1: number; depth: number }
export interface PlexUnit { w: number; floors: Slot[][]; balconies: Balcony[]; flight: Flight | null }

/**
 * One duplex or triplex front of width w. Doors stand at the left; mirror the result for its twin.
 * floorY: height of each floor above the front yard; room: free depth before the sidewalk.
 */
export function plexUnit(o: { w: number; floorY: number[]; room: number; prefer: number; wide: boolean }): PlexUnit {
  const { w, floorY } = o, n = floorY.length, M = Math.min(0.5, w * 0.08), D = 0.9;
  const floors: Slot[][] = [], balconies: Balcony[] = [];
  const depth = Math.min(1.35, o.room - 0.15);
  const row = (count: number, at = M) => Array.from({ length: count }, (_, i): Slot => ({ t: "door", l0: at + i * (D + 0.16), l1: at + i * (D + 0.16) + D }));
  const rest = (doors: Slot[], pitch: number, ww: number) => bays(doors.length ? doors[doors.length - 1].l1 + 0.25 : M * 0.7, w - M * 0.7, pitch, ww);
  const wwin = o.wide ? 1.95 : 1.05, pitch = o.wide ? 2.9 : 1.85;

  let flight: Flight | null = null;
  if (n > 1 && depth >= 1.05 && w >= 4.6) {
    // the balcony holds the upper doors; the stairs leave from its end
    const upper = n > 2 && w > 6 ? 2 : 1, b0 = Math.max(0.12, M - 0.3);
    for (const reach of [M + upper * (D + 0.16) + 0.75, M + upper * (D + 0.16) + 0.15]) {
      const b1 = Math.min(w - 0.2, reach);
      flight = fitFlight({ b1, depth, w, room: o.room, drop: floorY[1], prefer: o.prefer });
      if (flight) { balconies.push({ floor: 1, l0: b0, l1: b1, depth }); break; }
    }
  }
  for (let f = 0; f < n; f++) {
    let doors: Slot[];
    if (f === 0) doors = row(flight || n === 1 ? 1 : Math.max(1, Math.min(n, 3, Math.floor((w - 1.6) / (D + 0.16)))));
    else if (f === 1 && flight) doors = row(n > 2 && w > 6 ? 2 : 1);
    else doors = depth >= 0.8 && w >= 4 ? row(1) : [];
    floors.push([...doors, ...rest(doors, pitch, wwin)]);
    if (f > 0 && doors.length && !(f === 1 && flight)) balconies.push({ floor: f, l0: Math.max(0.12, M - 0.3), l1: Math.min(w - 0.2, flight ? balconies[0].l1 : w * 0.62), depth: flight ? depth : Math.min(depth, 1.1) });
  }
  return { w, floors, balconies, flight };
}

/** the same unit seen in a mirror, for twin houses */
export function mirrorUnit(u: PlexUnit): PlexUnit {
  const f = <T extends { l0: number; l1: number }>(s: T): T => ({ ...s, l0: u.w - s.l1, l1: u.w - s.l0 });
  return {
    w: u.w, floors: u.floors.map((r) => r.map(f).reverse()), balconies: u.balconies.map(f),
    flight: u.flight && { ...u.flight, pieces: u.flight.pieces.map((p) => ({ ...p, l: u.w - p.l, tl: -p.tl, r: -p.r })) },
  };
}

/** floors that make sense for a height: records sometimes disagree with the measured roof */
export function storeysFor(h: number, l: number, plinth: number, parapet: number, lo = 2.6, hi = 4.8, typical = 3.2): { n: number; fh: number } {
  const free = Math.max(2.4, h - plinth - parapet);
  let n = Math.max(1, l);
  if (free / n < lo || free / n > hi) n = Math.max(1, Math.round(free / typical));
  return { n, fh: free / n };
}
