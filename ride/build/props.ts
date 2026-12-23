/**
 * Street furniture of a tile. Common things become instance lists that the
 * props module draws for all tiles at once; rare or long ones (shelters,
 * statues, fences, wires, murals) are baked into the mesh "props".
 *
 * Instances: heading is radians, model front = heading. "plate" is a printed
 * face: variant = PLATE, extra = index in tile.prop × 2 + side.
 */
import { ownStatue } from "../finds/statues";
import { PROP, type RideProp } from "@/lib/ride/format";
import { RIDE_TILE } from "@/lib/ride/geo";
import { KERB, type Builder } from "../core/build";
import { MAT } from "../core/mesh";
import { plans } from "./ground";
import { barriers, mural, wire } from "./street/barriers";
import { HEAD, PLATE, WIRE_X, WIRE_Y, model, type ModelName } from "./street/models";
import { RAISED } from "./street/plan";
import { planting } from "./street/planting";
import { stamp, type V } from "./street/shapes";

/** posts and other things you can run into: radius, height */
const BODY: Partial<Record<number, [r: number, h: number]>> = {
  [PROP.lampCobra]: [0.16, 8], [PROP.lampGlobe]: [0.17, 4], [PROP.signal]: [0.17, 5.5], [PROP.streetSign]: [0.05, 3], [PROP.stopSign]: [0.05, 2.7], [PROP.noParking]: [0.05, 2.7],
  [PROP.hydrant]: [0.2, 0.8], [PROP.bin]: [0.45, 1], [PROP.busStop]: [0.05, 2.8], [PROP.metro]: [0.12, 3.5], [PROP.planter]: [0.45, 0.9], [PROP.utilityPole]: [0.17, 9], [PROP.mailbox]: [0.32, 1.2],
  [PROP.bollard]: [0.09, 0.9], [PROP.table]: [0.4, 0.9], [PROP.fountain]: [2.6, 2.5], [PROP.statue]: [1.2, 4.5], [PROP.cone]: [0.12, 0.7], [PROP.parkingMeter]: [0.17, 1.7], [PROP.flag]: [0.12, 9], [PROP.bikeRack]: [0.3, 0.8],
};
const SIMPLE: Partial<Record<number, ModelName>> = {
  [PROP.hydrant]: "hydrant", [PROP.bench]: "bench", [PROP.bin]: "bin", [PROP.bikeRack]: "bikeRack", [PROP.planter]: "planter", [PROP.mailbox]: "mailbox", [PROP.bollard]: "bollard",
  [PROP.table]: "table", [PROP.cone]: "cone", [PROP.barrier]: "barrier", [PROP.parkingMeter]: "parkingMeter",
};
const BAKED: Partial<Record<number, ModelName>> = { [PROP.busShelter]: "busShelter", [PROP.fountain]: "fountain", [PROP.statue]: "statue", [PROP.playground]: "playground", [PROP.picnic]: "picnic", [PROP.flag]: "flag" };
/** still worth drawing at LOD 1 */
const FAR = new Set<number>([PROP.lampCobra, PROP.lampGlobe, PROP.signal, PROP.utilityPole, PROP.fountain, PROP.statue, PROP.flag, PROP.mural, PROP.metro]);

export const props: Builder = (b) => {
  const t = b.tile, P = plans.get(b), w = b.mesh("props"), rng = b.rng((t.u * 83492791) ^ (t.w * 73856093) ^ 77);
  const ground = (x: number, y: number) => {
    if (!P) return b.h(x, y) + (RAISED[b.surfAt(x, y)] ? KERB : 0);
    const k = P.at(x, y), X = Math.max(0, Math.min(RIDE_TILE, x)), Y = Math.max(0, Math.min(RIDE_TILE, y));
    return P.D.h(X, Y) + (k < 0 || P.polys[k].up ? P.lift(x, y) : 0);
  };
  const poles: Array<{ x: number; y: number; g: number; a: number }> = [];

  t.prop.forEach((q: RideProp, i) => {
    const kind = q[0], x = q[1] / 100, y = q[2] / 100, h = (q[3] * Math.PI) / 180, z = -y;
    if (b.lod && !FAR.has(kind)) return;
    if (kind === PROP.statue && ownStatue(t.u * RIDE_TILE + x, t.w * RIDE_TILE + y)) return;
    const g = ground(x, y), sx = Math.sin(h), sy = Math.cos(h), seed = rng();
    const body = BODY[kind];
    if (body && !b.lod) b.cir(x, z, body[0], g + body[1]);
    const plate = (face: number, up: number, dir: number, out: number, side: number) => { const a = h + dir; b.inst("plate", x + Math.sin(a) * out, g + up, z - Math.cos(a) * out, a, 1, face, seed, i * 2 + side); };
    const simple = SIMPLE[kind], baked = BAKED[kind];
    if (simple) b.inst(simple, x, g, z, h, 1, 0, seed);
    if (baked) stamp(w, model(baked), x, g, z, h);
    switch (kind) {
      case PROP.lampCobra: {
        b.inst("lampCobra", x, g, z, h, 1, 0, seed);
        b.lamp(x + sx * HEAD.cobra.out, g + HEAD.cobra.up - 0.1, z - sy * HEAD.cobra.out, [1, 0.74, 0.46], 30);
        break;
      }
      case PROP.lampGlobe: b.inst("lampGlobe", x, g, z, h, 1, 0, seed); b.lamp(x, g + HEAD.globe.up, z, [0.85, 0.58, 0.32], 19); break;
      case PROP.signal: {
        // the arm hangs over the carriageway or not at all; the driver's left is the model's +x
        const ax = Math.cos(h), ay = -Math.sin(h), low = (d: number) => { const X = x + ax * d, Y = y + ay * d; return X < 0 || Y < 0 || X >= RIDE_TILE || Y >= RIDE_TILE || !RAISED[b.surfAt(X, Y)]; };
        const arm = low(4) && low(3.2) ? 1 : 0;
        b.inst("signal", x, g, z, h, 1, 0, seed, arm);
        break;
      }
      case PROP.streetSign:
        b.inst("post", x, g + 0.12, z, h, 1, 0, seed);
        // plates lie along the street they name; readable from both sides
        for (const s of [0, 1]) for (const f of [0, 1]) plate(PLATE.street, 2.68 + s * 0.35, (s ? 0 : Math.PI / 2) + f * Math.PI, 0.036, s);
        break;
      case PROP.stopSign: b.inst("post", x, g - 0.3, z, h, 1, 0, seed); plate(PLATE.stop, 2.32, 0, 0.012, 0); plate(PLATE.back, 2.32, Math.PI, -0.008, 0); break;
      case PROP.noParking: b.inst("post", x, g - 0.45, z, h, 1, 0, seed); plate(PLATE.noParking, 2.25, Math.PI / 2, 0.036, 0); plate(PLATE.noParking, 2.25, -Math.PI / 2, 0.036, 1); break;
      case PROP.busStop: b.inst("post", x, g - 0.1, z, h, 1, 0, seed); plate(PLATE.bus, 2.5, Math.PI / 2, 0.036, 0); plate(PLATE.bus, 2.5, -Math.PI / 2, 0.036, 1); break;
      case PROP.busShelter: {
        const c = (u: number, v: number) => [x + u * Math.cos(h) - v * Math.sin(h), z + u * Math.sin(h) + v * Math.cos(h)];
        const [x0, z0] = c(-1.9, 0.62), [x1, z1] = c(1.9, 0.62), [x2, z2] = c(1.9, -0.62);
        b.seg(x0, z0, x1, z1, g + 2.4); b.seg(x1, z1, x2, z2, g + 2.4);
        break;
      }
      case PROP.metro: {
        const nouveau = /square-victoria/i.test(q[4] ?? "");
        stamp(w, model(nouveau ? "metroNouveau" : "metro"), x, g, z, h);
        if (nouveau) for (const f of [0, Math.PI]) plate(PLATE.station, 2.63, f, f ? -1.17 : 1.23, 1); else for (const f of [0, Math.PI]) plate(PLATE.station, 2.82, f, 0.075, 0);
        break;
      }
      case PROP.bikeRack:
        if (b.lod) break;
        for (const s of [-1, 1]) if (rng() < 0.42) {
          const o = s * (0.13 + rng() * 0.05), a = (rng() - 0.5) * 0.4, flip = rng() < 0.5 ? Math.PI : 0;
          const X = x + Math.cos(h) * o + sx * a, Y = y - Math.sin(h) * o + sy * a;
          b.inst("bike", X, ground(X, Y), -Y, h + flip + (rng() - 0.5) * 0.12, 1, 0, rng());
        }
        break;
      case PROP.utilityPole: b.inst("utilityPole", x, g, z, h + Math.PI / 2, 1, 0, seed); poles.push({ x, y, g, a: h + Math.PI / 2 }); break;
      case PROP.mural: {
        const s = (q[4] ?? "").split("|"), W = +s[2] / 100 || 8, H = +s[3] / 100 || 6;
        mural(b, w, x, y, g, h, Math.min(40, W), Math.min(28, H), (q[1] * 13 + q[2]) | 0);
        break;
      }
    }
  });

  barriers(b, w, t.bar, ground);
  if (b.lod) return;
  if (P) planting(b, P, w);

  /* wires: to the next pole each way along the alley, and drops to the houses */
  const top = (p: (typeof poles)[0], u: number): V => [p.x + Math.cos(p.a) * u, p.g + WIRE_Y, -(p.y - Math.sin(p.a) * u)];
  w.style(MAT.rubber, [70, 70, 72]);
  poles.forEach((p, i) => {
    // lines run across the arms, along the model's front
    const fx = Math.sin(p.a), fy = Math.cos(p.a);
    let best = -1, bd = 62;
    poles.forEach((o, j) => {
      const dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy), f = (dx * fx + dy * fy) / (d || 1);
      if (j !== i && d > 8 && d < bd && f > 0.8) { bd = d; best = j; }
    });
    // the pole behind may already have strung this span from its side
    const o = poles[best];
    if (o) {
      const same = Math.cos(o.a - p.a) > 0, mutual = !same && i > best;
      if (!mutual) for (const u of WIRE_X) wire(w, top(p, u), top(o, same ? u : -u), bd * 0.018, 0.011);
      if (!mutual) wire(w, [p.x, p.g + 6.1, -p.y], [o.x, o.g + 6.1, -o.y], bd * 0.022, 0.02);
    }
    let drops = 0;
    for (const h of t.bld) {
      if (drops >= 3) break;
      const r = h.r[0];
      for (let k = 0; k < r.length; k += 2) {
        const X = r[k] / 100, Y = r[k + 1] / 100, d = Math.hypot(X - p.x, Y - p.y);
        if (d < 3 || d > 13) continue;
        wire(w, [p.x, p.g + 6.4, -p.y], [X, p.g + Math.min(6.2, h.h / 100 - 0.4), -Y], d * 0.03, 0.01, 4);
        drops++;
        break;
      }
    }
  });
};
