/** The drawn plan of Montréal: a tiny vector map for the first screen and the minimap. Built by scripts/ride/plan.ts. */

/** World metres (x east, y north). `inner` holds every street; around it only the main ones. */
export const PLAN = {
  x0: -9500, y0: -9500, x1: 11500, y1: 11000, step: 4,
  inner: { x0: -4300, y0: -4100, x1: 5300, y1: 6000 },
} as const;
export const PLAN_LAYERS = ["water", "green", "major", "minor", "bike"] as const;
export type PlanLayer = (typeof PLAN_LAYERS)[number];
/** Per layer, items of rings (areas) or of one line each; flat x, y in world metres */
export type Plan = Record<PlanLayer, Float32Array[][]>;

export function decodePlan(buf: ArrayBuffer): Plan {
  const b = new Uint8Array(buf);
  let at = 0;
  const varint = () => { let v = 0, s = 0, c; do { c = b[at++]; v |= (c & 127) << s; s += 7; } while (c > 127); return v; };
  const zig = () => { const v = varint(); return v & 1 ? -(v + 1) / 2 : v / 2; };
  const out = {} as Plan;
  for (const k of PLAN_LAYERS) {
    let x = 0, y = 0;
    out[k] = Array.from({ length: varint() }, () => Array.from({ length: varint() }, () => {
      const r = new Float32Array(varint() * 2);
      for (let i = 0; i < r.length; i += 2) { r[i] = PLAN.x0 + (x += zig()) * PLAN.step; r[i + 1] = PLAN.y0 + (y += zig()) * PLAN.step; }
      return r;
    }));
  }
  return out;
}

let once: Promise<Plan> | undefined;
export const loadPlan = () => (once ??= (async () => {
  const r = await fetch("/ride/ui/plan.bin.gz");
  if (!r.ok) throw new Error(`plan: HTTP ${r.status}`);
  const buf = await r.arrayBuffer(), h = new Uint8Array(buf, 0, 2);
  // some servers unpack .gz on the way, some do not
  return decodePlan(h[0] === 0x1f && h[1] === 0x8b ? await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : buf);
})().catch((e) => { once = undefined; throw e; }));
