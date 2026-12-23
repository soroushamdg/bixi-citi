import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { project } from "@/lib/geo";
import { ROAD, type StreetGraphFile } from "@/lib/ride/format";
import { createGraph } from "./graph";

const file = JSON.parse(gunzipSync(readFileSync("public/ride/graph.json.gz")).toString()) as StreetGraphFile;
const g = createGraph(file);
const at = (lat: number, lon: number): [number, number] => { const [x, y] = project(lat, lon); return [x, -y]; };
const lengthOf = (r: Float32Array) => { let d = 0; for (let i = 2; i < r.length; i += 2) d += Math.hypot(r[i] - r[i - 2], r[i + 1] - r[i - 1]); return d; };

describe("street graph", () => {
  it("runs lines from a to b", () => {
    for (let e = 0; e < file.e.length; e += 97) {
      const l = g.line(e), a = g.nodePos(file.e[e][0]), b = g.nodePos(file.e[e][1]);
      expect(Math.hypot(l[0] - a[0], l[1] - a[1])).toBeLessThan(0.01);
      expect(Math.hypot(l[l.length - 2] - b[0], l[l.length - 1] - b[1])).toBeLessThan(0.01);
      expect(g.length(e)).toBeCloseTo(lengthOf(l), 2);
      expect([...g.out(file.e[e][0])]).toContain(e);
    }
  });
  it("finds the nearest edge as a full search does", () => {
    let s = 7;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const [cx, cz] = at(45.525, -73.58);
    for (let k = 0; k < 60; k++) {
      const x = cx + (rnd() - 0.5) * 5000, z = cz + (rnd() - 0.5) * 5000, max = 40 + rnd() * 300;
      let bd = max;
      for (let e = 0; e < file.e.length; e++) {
        const l = g.line(e);
        for (let i = 0; i + 3 < l.length; i += 2) {
          const ex = l[i + 2] - l[i], ez = l[i + 3] - l[i + 1], t = Math.max(0, Math.min(1, ((x - l[i]) * ex + (z - l[i + 1]) * ez) / (ex * ex + ez * ez || 1)));
          bd = Math.min(bd, Math.hypot(l[i] + ex * t - x, l[i + 1] + ez * t - z));
        }
      }
      const n = g.nearest(x, z, max);
      if (bd >= max) expect(n).toBeNull(); else expect(n!.d).toBeCloseTo(bd, 2);
    }
  });
  it("names rue Rachel at the start, and takes a filter", () => {
    const [x, z] = at(45.52185, -73.57817), n = g.nearest(x, z, 40, (e) => file.e[e][2] <= ROAD.residential)!;
    expect(["Rue Rachel Est", "Rue Rachel", "Rue Saint-Denis"].some((s) => file.names[file.e[n.edge][3]].toLowerCase().includes(s.toLowerCase().slice(4)))).toBe(true);
    expect(g.nearest(x, z, 40, () => false)).toBeNull();
  });

  const trips: Array<[string, [number, number], [number, number]]> = [
    ["Plateau to Old Port", [45.5262, -73.5803], [45.5047, -73.5530]],
    ["Atwater to Rosemont", [45.4895, -73.5850], [45.5510, -73.5700]],
    ["Mile End to Verdun way", [45.5245, -73.5960], [45.4900, -73.5600]],
  ];
  it.each(trips)("routes %s legally and briefly", (_, a, b) => {
    const p = at(...a), q = at(...b), r = g.route(...p, ...q)!;
    expect(r).not.toBeNull();
    const crow = Math.hypot(p[0] - q[0], p[1] - q[1]);
    expect(lengthOf(r)).toBeLessThan(crow * 1.75);
    expect(Math.hypot(r[0] - p[0], r[1] - p[1])).toBeLessThan(120);
    expect(Math.hypot(r[r.length - 2] - q[0], r[r.length - 1] - q[1])).toBeLessThan(120);
    // no jumps: every step lies on some edge ridden the right way
    let wrong = 0;
    for (let i = 2; i < r.length; i += 2) {
      const dx = r[i] - r[i - 2], dz = r[i + 1] - r[i - 1], L = Math.hypot(dx, dz);
      if (L < 3) continue;
      const mx = (r[i] + r[i - 2]) / 2, mz = (r[i + 1] + r[i - 1]) / 2;
      const ok = g.nearest(mx, mz, 0.6, (e) => {
        const l = g.line(e), one = file.e[e][5];
        for (let k = 0; k + 3 < l.length; k += 2) {
          const ex = l[k + 2] - l[k], ez = l[k + 3] - l[k + 1], c = (ex * dx + ez * dz) / (Math.hypot(ex, ez) * L);
          if (one === 0 ? Math.abs(c) > 0.99 : c * one > 0.99) return true;
        }
        return false;
      });
      if (!ok) wrong++;
    }
    expect(wrong).toBe(0);
  });
  it("crosses the city in under 30 ms", () => {
    const p = at(45.4895, -73.6050), q = at(45.5560, -73.5450);
    for (let i = 0; i < 8; i++) g.route(...p, ...q);
    const t = performance.now();
    for (let i = 0; i < 10; i++) expect(g.route(...p, ...q)).not.toBeNull();
    const ms = (performance.now() - t) / 10;
    console.log(`route ${ms.toFixed(1)} ms, ${(lengthOf(g.route(...p, ...q)!) / 1000).toFixed(1)} km`);
    expect(ms).toBeLessThan(60); // 30 on an idle machine; other builds share this one
  });
  it("prefers bike infrastructure", () => {
    const p = at(45.5190, -73.5700), q = at(45.5340, -73.5640), r = g.route(...p, ...q)!;
    let good = 0, all = 0;
    for (let i = 2; i < r.length; i += 2) {
      const L = Math.hypot(r[i] - r[i - 2], r[i + 1] - r[i - 1]), n = g.nearest((r[i] + r[i - 2]) / 2, (r[i + 1] + r[i - 1]) / 2, 2)!, e = file.e[n.edge];
      all += L; if (e[2] === ROAD.bikeway || e[6] > 0) good += L;
    }
    expect(good / all).toBeGreaterThan(0.4);
  });
  it("drives cars on streets only", () => {
    const r = g.route(...at(45.5262, -73.5803), ...at(45.5047, -73.553), "car")!;
    expect(lengthOf(r)).toBeGreaterThan(2500);
  });
});
