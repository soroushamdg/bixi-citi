/** Look at built tiles from above: npx tsx scripts/ride/draw.ts lat,lon[,metres[,pixels]] out.png */
import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import sharp from "sharp";
import { project } from "../../lib/geo";
import { RIDE_TILE } from "../../lib/ride/geo";
import { MARK, PROP, STYLE, TREE, type RideTile } from "../../lib/ride/format";

const [where, out = ".cache/shots/tiles.png"] = process.argv.slice(2);
const [lat, lon, span = 260, px = 1500] = where.split(",").map(Number);
const [cx, cy] = project(lat, lon), k = px / span, X = (x: number) => ((x - cx + span / 2) * k).toFixed(1), Y = (y: number) => ((cy + span / 2 - y) * k).toFixed(1);
const SURFACE = ["#8d8a6a", "#4b4b50", "#b9b6ad", "#c9b48a", "#77705f", "#6d8055", "#7a5a5e", "#c2a878", "#cfc3ae", "#7fa35b", "#63636b", "#5b8fb5", "#4f7440", "#dcc78f", "#5fae6c", "#8a7a70"];
const STYLES: Record<number, string> = { [STYLE.plex]: "#a8503c", [STYLE.greystone]: "#9a9a98", [STYLE.brickRow]: "#8b3f30", [STYLE.walkup]: "#c79a5f", [STYLE.modernLow]: "#d8b7a0", [STYLE.condo]: "#e0d6c8", [STYLE.towerGlass]: "#8cc3dd", [STYLE.towerConcrete]: "#cfcabb", [STYLE.office]: "#d6a94f", [STYLE.oldMontreal]: "#77818c", [STYLE.industrial]: "#6d2a22", [STYLE.warehouse]: "#a0a8b0", [STYLE.civic]: "#b48ac0", [STYLE.church]: "#f0e14a", [STYLE.shed]: "#6e5a48" };
const TREES: Record<number, string> = { [TREE.maple]: "#e07b28", [TREE.spruce]: "#1f5a3a", [TREE.pine]: "#1f5a3a", [TREE.honeyLocust]: "#d6c23a" };
const NAME = Object.fromEntries(Object.entries(PROP).map(([a, b]) => [b, a]));
const lay: string[][] = [[], [], [], [], [], []];
const u0 = Math.floor((cx - span / 2) / RIDE_TILE), u1 = Math.floor((cx + span / 2) / RIDE_TILE), w0 = Math.floor((cy - span / 2) / RIDE_TILE), w1 = Math.floor((cy + span / 2) / RIDE_TILE);
for (let u = u0; u <= u1; u++) for (let w = w0; w <= w1; w++) {
  const f = `public/ride/tiles/${u}_${w}.json.gz`;
  if (!existsSync(f)) continue;
  const t = JSON.parse(gunzipSync(readFileSync(f)).toString()) as RideTile, ox = u * RIDE_TILE, oy = w * RIDE_TILE;
  const path = (r: number[], close = true) => { let s = ""; for (let i = 0; i < r.length; i += 2) s += `${i ? "L" : "M"}${X(ox + r[i] / 100)} ${Y(oy + r[i + 1] / 100)}`; return s + (close ? "Z" : ""); };
  for (const s of t.surf) lay[0].push(`<path fill-rule="evenodd" fill="${SURFACE[s.s]}" ${s.p > 1 ? 'opacity=".82"' : ""} d="${s.r.map((r) => path(r)).join("")}"/>`);
  for (const m of t.mark) {
    const c = m.k === MARK.centre || m.k === MARK.centreDash ? "#ffd21f" : m.k === MARK.bikeCross ? "#35c26a" : m.k === MARK.bikeEdge ? "#bfe3ff" : m.k === MARK.stop ? "#ff6a6a" : m.k === MARK.parkingT ? "#cc9cff" : "#fff";
    const dash = m.k === MARK.centreDash || m.k === MARK.lane ? `stroke-dasharray="${3 * k} ${3 * k}"` : m.k === MARK.zebra ? `stroke-dasharray="${0.5 * k} ${0.5 * k}"` : "";
    lay[1].push(`<path fill="none" stroke="${c}" stroke-width="${Math.max(0.8, (m.w / 100) * k)}" ${dash} d="${path(m.p, false)}"/>`);
  }
  for (const [x, y, h, len] of t.park) lay[1].push(`<rect x="${-1 * k}" y="${(-len / 200) * k}" width="${2 * k}" height="${(len / 100) * k}" fill="none" stroke="#e58bff" stroke-width="1" transform="translate(${X(ox + x / 100)} ${Y(oy + y / 100)}) rotate(${h})"/>`);
  for (const b of t.bld) {
    lay[2].push(`<path fill-rule="evenodd" fill="${b.lm ? "#ff00ff" : (STYLES[b.s] ?? "#888")}" opacity=".9" stroke="#2b1a15" stroke-width=".7" d="${b.r.map((r) => path(r)).join("")}"/>`);
    const r = b.r[0], n = r.length / 2, seg = (e: number, a = 0, z = 1) => { const i = e * 2, j = ((e + 1) % n) * 2, q = (s: number) => [ox + (r[i] + (r[j] - r[i]) * s) / 100, oy + (r[i + 1] + (r[j + 1] - r[i + 1]) * s) / 100]; const [p, s] = [q(a), q(z)]; return `M${X(p[0])} ${Y(p[1])}L${X(s[0])} ${Y(s[1])}`; };
    for (const [e] of b.f) lay[3].push(`<path stroke="#19e3ff" stroke-width="1.6" d="${seg(e)}"/>`);
    for (const e of b.a ?? []) lay[3].push(`<path stroke="#ffe000" stroke-width="1.4" d="${seg(e)}"/>`);
    for (const [e, at, wd, , nm] of b.sh ?? []) {
      const i = e * 2, j = ((e + 1) % n) * 2, L = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]);
      lay[3].push(`<path stroke="#ff2d95" stroke-width="3" d="${seg(e, at / L, (at + wd) / L)}"/>`);
      if (span <= 160) { const m = (at + wd / 2) / L; lay[5].push(`<text font-size="9" fill="#fff" x="${X(ox + (r[i] + (r[j] - r[i]) * m) / 100)}" y="${Y(oy + (r[i + 1] + (r[j + 1] - r[i + 1]) * m) / 100)}">${nm.replace(/&/g, "&amp;").replace(/</g, "")}</text>`); }
    }
    if (span <= 200) lay[5].push(`<text font-size="8" fill="#fff" text-anchor="middle" x="${X(ox + r.filter((_, i) => i % 2 === 0).reduce((a, c) => a + c, 0) / n / 100)}" y="${Y(oy + r.filter((_, i) => i % 2).reduce((a, c) => a + c, 0) / n / 100)}">${b.y || "?"}·${b.l}</text>`);
  }
  for (const b of t.bar) lay[4].push(`<path fill="none" stroke="${["#111", "#8a5a2a", "#999", "#1e7a2a", "#ddd", "#333"][b.k]}" stroke-width="1.4" d="${path(b.p, false)}"/>`);
  for (const [s, x, y, d] of t.tree) lay[4].push(`<circle cx="${X(ox + x / 100)}" cy="${Y(oy + y / 100)}" r="${(0.5 + d / 40) * k}" fill="${TREES[s] ?? "#4c9a3a"}" opacity=".6"/>`);
  for (const [p, x, y, h, txt] of t.prop) {
    const a = (h * Math.PI) / 180, qx = +X(ox + x / 100), qy = +Y(oy + y / 100), col = p === PROP.signal ? "#ff3030" : p === PROP.lampCobra || p === PROP.lampGlobe ? "#fff36b" : p === PROP.stopSign ? "#ff0077" : p === PROP.cone ? "#ff8a00" : p === PROP.utilityPole ? "#5a3a1a" : p === PROP.hydrant ? "#d00" : "#30e0c0";
    lay[4].push(`<path stroke="${col}" stroke-width="1.2" d="M${qx} ${qy}L${qx + Math.sin(a) * 1.4 * k} ${qy - Math.cos(a) * 1.4 * k}"/><circle cx="${qx}" cy="${qy}" r="${Math.max(1.6, 0.25 * k)}" fill="${col}"><title>${NAME[p]}</title></circle>`);
    if (txt && span <= 200) lay[5].push(`<text font-size="8" fill="#0ff" x="${qx + 4}" y="${qy}">${txt.replace(/&/g, "&amp;")}</text>`);
  }
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}"><rect width="100%" height="100%" fill="${SURFACE[0]}"/>${lay.map((l) => l.join("")).join("")}</svg>`;
sharp(Buffer.from(svg), { unlimited: true }).png().toFile(out).then(() => console.log(out));
