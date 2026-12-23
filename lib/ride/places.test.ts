import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { project } from "../geo";
import type { StreetGraphFile } from "./format";
import { PLACES } from "./places";

const file = "public/ride/graph.json.gz";
describe.skipIf(!existsSync(file))("start places", () => {
  const g = (existsSync(file) ? JSON.parse(gunzipSync(readFileSync(file)).toString()) : { n: [], e: [] }) as StreetGraphFile;
  it.each(PLACES.map((p) => [p.key, p] as const))("%s is on the network and faces a legal way", (_, p) => {
    const [x, y] = project(p.lat, p.lon), h = (p.heading * Math.PI) / 180, near: Array<{ d: number; along: number; one: number }> = [];
    for (const e of g.e) {
      const pts = [g.n[e[0] * 2], g.n[e[0] * 2 + 1], ...(e.slice(10) as number[]), g.n[e[1] * 2], g.n[e[1] * 2 + 1]].map((v) => v / 10);
      for (let i = 0; i + 3 < pts.length; i += 2) {
        const dx = pts[i + 2] - pts[i], dy = pts[i + 3] - pts[i + 1], L = Math.hypot(dx, dy) || 1, t = Math.max(0, Math.min(1, ((x - pts[i]) * dx + (y - pts[i + 1]) * dy) / L / L));
        const d = Math.hypot(x - pts[i] - t * dx, y - pts[i + 1] - t * dy);
        if (d < 4) near.push({ d, along: (dx * Math.sin(h) + dy * Math.cos(h)) / L, one: e[5] });
      }
    }
    expect(near.some((q) => Math.abs(q.along) > 0.85 && (q.one === 0 || q.one * q.along > 0))).toBe(true);
  });
});
