/** What is printed on a station's map panel: its name and number, and the streets really around it. */
import { ROAD, SURF, type RideTile } from "@/lib/ride/format";
import { GRID_BEARING } from "@/lib/geo";
import { RIDE_TILE } from "@/lib/ride/geo";
import type { Graph } from "../core/types";
import type { Station } from "./feed";

type G2 = CanvasRenderingContext2D;
/** metres shown across the panel */
const SPAN = 400;
const fontOf = () => { const s = getComputedStyle(document.body).getPropertyValue("--font-geist").trim(); return s ? `${s}, Arial, sans-serif` : `"Helvetica Neue", Arial, sans-serif`; };

/** words onto at most `lines` lines, smaller until they fit */
function fit(g: G2, text: string, font: string, weight: number, px: number, width: number, lines: number): { rows: string[]; px: number } {
  for (let p = px; ; p -= 2) {
    g.font = `${weight} ${p}px ${font}`;
    const rows: string[] = [];
    let row = "";
    for (const w of text.split(" ")) { const t = row ? `${row} ${w}` : w; if (g.measureText(t).width <= width || !row) row = t; else { rows.push(row); row = w; } }
    rows.push(row);
    if ((rows.length <= lines && rows.every((r) => g.measureText(r).width <= width)) || p < 18) return { rows, px: p };
  }
}

/** in steps: the city has tens of thousands of street pieces, too much for one frame */
export function* drawPanel(g: G2, W: number, H: number, st: Station | null, graph: Graph, tiles: Iterable<{ u: number; w: number; data: RideTile }>, others: readonly Station[]): Generator<void> {
  const font = fontOf(), head = 188, foot = 104;
  g.fillStyle = "#f1eee6"; g.fillRect(0, 0, W, H);
  if (st) {
    /* the map, Montréal's north up like on every map in town */
    g.save();
    g.beginPath(); g.rect(0, head, W, H - head - foot); g.clip();
    const k = W / SPAN, a = (-GRID_BEARING * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), cx = W / 2, cy = head + (H - head - foot) / 2, R = SPAN * 1.1;
    const at = (x: number, z: number): [number, number] => { const dx = (x - st.x) * k, dz = (z - st.z) * k; return [cx + dx * c - dz * s, cy + dx * s + dz * c]; };
    const ring = (t: { u: number; w: number }, r: number[]) => { for (let i = 0; i < r.length; i += 2) { const [x, y] = at(t.u * RIDE_TILE + r[i] / 100, -(t.w * RIDE_TILE + r[i + 1] / 100)); if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.closePath(); };
    const near = [...tiles].filter((t) => t.data && Math.abs((t.u + 0.5) * RIDE_TILE - st.x) < R + 100 && Math.abs((t.w + 0.5) * RIDE_TILE + st.z) < R + 100);
    for (const [kinds, colour] of [[[SURF.grass, SURF.wood, SURF.pitch], "#cfe0bd"], [[SURF.water], "#a9cde0"]] as const) {
      g.fillStyle = colour;
      for (const t of near) {
        for (const f of t.data.surf) if ((kinds as readonly number[]).includes(f.s)) { g.beginPath(); for (const r of f.r) ring(t, r); g.fill("evenodd"); }
        yield;
      }
    }
    // a few at a time: one shape made of every building took 80 ms to fill
    g.fillStyle = "#d3cbb9";
    let some = 0;
    for (const t of near) for (const b of t.data.bld) {
      if (b.h <= 400) continue;
      g.beginPath(); ring(t, b.r[0]); g.fill();
      if (++some % 40 === 0) yield;
    }
    yield;
    const f = graph.file, names = new Map<number, { l: Float32Array; len: number }>(), roads: Array<[Float32Array, number, number]> = [];
    for (let i = 0; i < f.e.length; i++) {
      const e = f.e[i];
      if (i % 2000 === 1999) yield;
      if (e[2] === ROAD.motorway || e[2] === ROAD.alley || e[2] === ROAD.service || e[2] === ROAD.steps) continue;
      const l = graph.line(i);
      if (Math.hypot(l[0] - st.x, l[1] - st.z) > R && Math.hypot(l[l.length - 2] - st.x, l[l.length - 1] - st.z) > R) continue;
      roads.push([l, e[2], e[6]]);
      if (e[3] < 0 || e[2] > ROAD.residential) continue;
      // the name goes on the longest piece near the middle
      const m = at((l[0] + l[l.length - 2]) / 2, (l[1] + l[l.length - 1]) / 2), len = Math.hypot(l[l.length - 2] - l[0], l[l.length - 1] - l[1]) - Math.hypot(m[0] - cx, m[1] - cy) / k / 3;
      if (m[0] < 60 || m[0] > W - 60 || m[1] < head + 50 || m[1] > H - foot - 50) continue;
      const h = names.get(e[3]);
      if (!h || len > h.len) names.set(e[3], { l, len });
    }
    yield;
    const stroke = (l: Float32Array) => { g.beginPath(); for (let i = 0; i < l.length; i += 2) { const [x, y] = at(l[i], l[i + 1]); if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); };
    g.lineCap = g.lineJoin = "round";
    // an edge under every street, so that they still read from across the sidewalk
    for (const edge of [5, 0]) for (const [l, cls] of roads) if (cls <= ROAD.residential) { const main = cls <= ROAD.tertiary; g.strokeStyle = edge ? "#a79d88" : main ? "#ffe7a3" : "#fffefb"; g.lineWidth = (cls <= ROAD.secondary ? 17 : main ? 14 : 10) * k + edge; stroke(l); }
    g.strokeStyle = "#1f8a4c"; g.lineWidth = 5;
    for (const [l, cls, bike] of roads) if (cls === ROAD.bikeway || bike >= 2) stroke(l);
    yield;
    g.fillStyle = "#23272e"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = `600 19px ${font}`;
    for (const [n, { l }] of names) {
      const [x0, y0] = at(l[0], l[1]), [x1, y1] = at(l[l.length - 2], l[l.length - 1]);
      let t = Math.atan2(y1 - y0, x1 - x0); if (t > Math.PI / 2) t -= Math.PI; if (t < -Math.PI / 2) t += Math.PI;
      g.save(); g.translate((x0 + x1) / 2, (y0 + y1) / 2); g.rotate(t); g.lineWidth = 4; g.strokeStyle = "#fffefb"; g.strokeText(f.names[n], 0, 0); g.fillText(f.names[n], 0, 0); g.restore();
    }
    yield;
    for (const o of others) {
      if (o === st || Math.hypot(o.x - st.x, o.z - st.z) > R) continue;
      const [x, y] = at(o.x, o.z);
      g.fillStyle = "#c8102e"; g.beginPath(); g.roundRect(x - 9, y - 9, 18, 18, 5); g.fill();
    }
    g.fillStyle = "#c8102e"; g.beginPath(); g.arc(cx, cy, 15, 0, 7); g.fill();
    g.lineWidth = 5; g.strokeStyle = "#fff"; g.stroke();
    g.font = `700 19px ${font}`; const vous = "Vous êtes ici", w = g.measureText(vous).width + 22;
    g.fillStyle = "#c8102e"; g.beginPath(); g.roundRect(cx - w / 2, cy - 54, w, 31, 7); g.fill();
    g.fillStyle = "#fff"; g.fillText(vous, cx, cy - 38);
    g.restore(); yield;
  }
  /* the board on top, the three steps below */
  g.fillStyle = "#c8102e"; g.fillRect(0, 0, W, head);
  g.fillStyle = "#fff"; g.textAlign = "left"; g.textBaseline = "alphabetic";
  const t = fit(g, st?.name ?? "Vélos en libre-service", font, 700, 45, W - 56, 2);
  t.rows.forEach((r, i) => g.fillText(r, 28, (t.rows.length > 1 ? 62 : 82) + i * t.px * 1.12));
  g.font = `500 25px ${font}`; g.globalAlpha = 0.92;
  g.fillText(st ? [st.code && `Station ${st.code}`, `${st.cap} points d’ancrage`].filter(Boolean).join("  ·  ") : "Montréal", 28, head - 24);
  g.globalAlpha = 1;
  g.fillStyle = "#22262d"; g.fillRect(0, H - foot, W, foot);
  g.textAlign = "center";
  ["Louez", "Roulez", "Retournez"].forEach((w, i) => {
    const x = (W * (i + 0.5)) / 3;
    g.fillStyle = "#fff"; g.font = `700 30px ${font}`; g.fillText(String(i + 1), x, H - foot + 44);
    g.font = `500 21px ${font}`; g.fillStyle = "#d5d9e0"; g.fillText(w, x, H - foot + 76);
  });
}
