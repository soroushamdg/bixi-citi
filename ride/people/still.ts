/** People who stay where they are: at the bus stop, on benches and terraces, in the bagel queue, chatting by a shop door. */
import { PROP, SURF } from "@/lib/ride/format";
import { RIDE_TILE } from "@/lib/ride/geo";
import type { Season } from "@/lib/ride/store";
import type { TileState, World } from "../core/types";
import type { BusStop } from "../traffic/tune";
import { hash } from "../traffic/parked";
import { CLIP, WEAR, type Clip } from "./body";

export type Why = "bus" | "bench" | "terrace" | "queue" | "chat";
export interface Still { x: number; y: number; z: number; heading: number; clip: Clip; wear: number; look: number; rate: number; phase: number; why: Why; /** there while the hour's figure for `why` is above this */ need: number; talks: boolean }

const bump = (h: number, at: number, wide: number) => Math.exp(-(((h - at + 36) % 24 - 12) ** 2) / (2 * wide * wide));
/** how likely each kind is, by hour and season */
export function presence(why: Why, minute: number, season: Season): number {
  const h = minute / 60, cold = season === "winter" ? 0.12 : season === "autumn" ? 0.7 : 1;
  switch (why) {
    case "bus": return h < 5 ? 0.05 : 0.25 + 0.6 * bump(h, 8, 1.3) + 0.7 * bump(h, 17, 1.8);
    case "bench": return cold * (0.06 + 0.5 * bump(h, 14.5, 3.5));
    case "terrace": return season === "winter" ? 0 : (season === "summer" ? 1 : 0.65) * Math.min(1, 0.7 * bump(h, 12.6, 1.4) + 0.85 * bump(h, 18.8, 2.4) + 0.3 * bump(h, 10, 1.5));
    case "queue": return 0.25 + 0.75 * Math.max(bump(h, 10.5, 2), bump(h, 17, 2), 0.7 * bump(h, 23, 1.6));
    case "chat": return (season === "winter" ? 0.4 : 0.9) * (0.1 + 0.5 * bump(h, 12.5, 2) + 0.75 * bump(h, 18, 3.4));
  }
}

export function stills(t: TileState, stops: readonly BusStop[], world: Pick<World, "surfaceAt">): Still[] {
  const out: Still[] = [], X = t.u * RIDE_TILE, Z = -t.w * RIDE_TILE, T = t.u * 7919 + t.w;
  let n = 0;
  const add = (x: number, z: number, heading: number, clip: Clip, why: Why, need: number, talks = false, wear = 0) => {
    const f = world.surfaceAt(x, z), r = hash(Math.round(x * 50), Math.round(z * 50), T);
    if (f.s === SURF.road && why !== "terrace") return;
    out.push({ x, y: f.y, z, heading: heading + (hash(n, T, 3) - 0.5) * 0.3, clip, wear, look: Math.floor(r * 1e6), rate: 0.11 + 0.08 * hash(n, T, 4), phase: r, why, need, talks }); n++;
  };
  const u = (k: number, i: number) => hash(k, T, i);
  t.data.prop.forEach((p, i) => {
    const x = X + p[1] / 100, z = Z - p[2] / 100, h = (p[3] * Math.PI) / 180, fx = Math.sin(h), fz = -Math.cos(h);
    if (p[0] === PROP.bench) for (const s of [-0.48, 0.44]) add(x - fz * s - fx * 0.03, z + fx * s - fz * 0.03, h, u(i, s > 0 ? 1 : 2) < 0.4 ? CLIP.drink : CLIP.sit, "bench", u(i, s > 0 ? 5 : 6), s > 0, 1 << WEAR.cup);
    else if (p[0] === PROP.table) { const need = u(i, 7); for (const s of [-1, 1]) add(x + fx * 0.6 * s, z + fz * 0.6 * s, s > 0 ? h + Math.PI : h, u(i, 10 + s) < 0.6 ? CLIP.drink : CLIP.sit, "terrace", need + (s > 0 ? 0.12 * u(i, 8) : 0), s > 0, 1 << WEAR.cup); }
  });
  stops.forEach((q, i) => {
    const fx = Math.sin(q.heading), fz = -Math.cos(q.heading), rx = -fz, rz = fx;
    for (let k = 0; k < 6; k++) { const a = -0.9 - k * 0.85 - u(i * 9 + k, 21) * 0.5, b = 0.1 + u(i * 9 + k, 22) * 1.1; add(q.x + fx * a + rx * b, q.z + fz * a + rz * b, q.heading - Math.PI / 2 + (u(i * 9 + k, 23) - 0.5) * 0.9, u(i * 9 + k, 24) < 0.45 ? CLIP.phone : u(i * 9 + k, 24) < 0.75 ? CLIP.pockets : CLIP.idle, "bus", 0.1 + k * 0.14 + u(i * 9 + k, 25) * 0.12, false, u(i * 9 + k, 24) < 0.45 ? 1 << WEAR.phone : 0); }
  });
  t.data.bld.forEach((b, i) => {
    if (!b.sh) return;
    const r = b.r[0], m = r.length / 2;
    for (const [e, at, width, trade] of b.sh) {
      if (trade !== "bagel" && !(["bar", "cafe", "restaurant", "icecream", "bakery", "theatre"].includes(trade) && u(i * 31 + e, 41) < 0.3)) continue;
      const x0 = X + r[e * 2] / 100, z0 = Z - r[e * 2 + 1] / 100, f = ((e + 1) % m) * 2, dx = X + r[f] / 100 - x0, dz = Z - r[f + 1] / 100 - z0, d = Math.hypot(dx, dz) || 1, ex = dx / d, ez = dz / d;
      const mx = x0 + ex * (at + width / 2) / 100, mz = z0 + ez * (at + width / 2) / 100;
      // the street is on the side with a pavement
      const sg = [1, -1].find((k) => world.surfaceAt(mx - ez * k * 1.1, mz + ex * k * 1.1).s === SURF.sidewalk);
      if (!sg) continue;
      const ox = -ez * sg, oz = ex * sg;
      if (trade === "bagel") {
        // from the door along the wall, looking at whoever is in front
        const dir = u(i, 42) < 0.5 ? 1 : -1, back = Math.atan2(-ex * dir, ez * dir);
        for (let k = 0; k < 9; k++) { const a = 0.4 + k * 0.78, c = u(k, 43 + i); add(mx + ox * (0.75 + 0.12 * c) + ex * dir * a, mz + oz * (0.75 + 0.12 * c) + ez * dir * a, k ? back : Math.atan2(-ox, oz), c < 0.3 ? CLIP.phone : c < 0.55 ? CLIP.talk : c < 0.8 ? CLIP.pockets : CLIP.idle, "queue", 0.08 + k * 0.1, c >= 0.3 && c < 0.55, c < 0.3 ? 1 << WEAR.phone : 0); }
      } else {
        const cx = mx + ox * 1.25, cz = mz + oz * 1.25, k = u(i, 44) < 0.4 ? 3 : 2, a0 = u(i, 45) * 6.28, need = 0.15 + u(i, 46) * 0.8;
        for (let q = 0; q < k; q++) { const a = a0 + (q / k) * Math.PI * 2, R = 0.42 + 0.06 * k; add(cx + Math.sin(a) * R, cz - Math.cos(a) * R, a + Math.PI, q === 0 ? CLIP.talk : u(i, 47 + q) < 0.5 ? CLIP.idle : u(i, 47 + q) < 0.75 ? CLIP.talk : CLIP.pockets, "chat", need, q === 0); }
      }
    }
  });
  return out;
}
