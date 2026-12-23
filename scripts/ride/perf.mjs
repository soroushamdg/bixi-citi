/**
 * What the ride costs, without a GPU: rides 60 s in fixed steps and prints milliseconds per module, draw calls, triangles by
 * mesh and pass, tile build and commit times, and heap growth.
 *
 *   node scripts/ride/perf.mjs [--seconds 60] [--every 300] [--at lat,lon,heading] [--set '{"picture":"high"}'] [--skip a,b] [--still] [--json file]
 *
 * --every N   draw one frame in N (software drawing takes seconds; milliseconds come from the frames in between)
 * --all       every mesh, not only the 40 heaviest
 * --still     only the first picture: draws and triangles where you stand
 * On a real card open /ride?perf=1 instead: the same tables land in the console after a minute, with GPU time.
 */
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";

const a = process.argv.slice(2), opt = { seconds: "60", every: "300", set: '{"picture":"standard"}', size: "480x270" }, pass = [];
while (a.length) { const k = a.shift().slice(2); if (k === "still" || k === "all") opt[k] = true; else opt[k] = a.shift(); }
for (const k of ["at", "set", "skip", "size"]) if (opt[k]) pass.push(`--${k}`, opt[k]);
// --still settles first: far tiles, leaves and the slow shadow maps all need a few frames
const steps = opt.still ? ["wait:4000", "sim:40", "eval:(async()=>{for(let i=0;i<200&&ride.stats().pending;i++){sim(3);await new Promise(o=>setTimeout(o,50))}ride.step(1/30);return ride.measure(1/15,1)})()"] : [`eval:ride.measure(${+opt.seconds},${+opt.every})`];
const p = spawn("node", ["scripts/ride/shot.mjs", ...pass, ...steps], { stdio: ["ignore", "pipe", "inherit"] });
let out = "";
p.stdout.on("data", (d) => { out += d; });
p.on("close", (code) => {
  let r = null;
  for (const l of out.split("\n")) { const m = l.match(/^[\d.]+s = (\{.*\})$/); if (m) r = JSON.parse(m[1]); else if (l) console.log(l); }
  if (!r) process.exit(code || 1);
  if (opt.json) writeFileSync(opt.json, JSON.stringify(r, null, 1));
  const M = (x) => `${(x / 1e6).toFixed(3)} M`, by = {};
  for (const d of r.draws) { const e = (by[d.pass] ??= { calls: 0, triangles: 0 }); e.calls += d.calls; e.triangles += d.tris; }
  if (!opt.still) console.table(Object.fromEntries(Object.entries(r.cpu).sort((x, y) => y[1].p95 - x[1].p95)));
  if (Object.keys(r.build).length) console.table(r.build);
  const big = opt.all ? r.draws : r.draws.slice(0, 40);
  console.table(big.map((d) => ({ ...d, tris: M(d.tris) })));
  console.table(by);
  console.log(`draws ${r.calls.median} (worst ${r.calls.max}) · triangles ${M(r.tris.median)} (worst ${M(r.tris.max)}) · heap ${r.heapMB.start} → ${r.heapMB.end} MB, peak ${r.heapMB.peak}`);
  if (!opt.still) console.log(`frame ${r.frame.median} ms median, ${r.frame.p95} p95, ${r.frame.max} worst, without drawing · nearest unfinished tile ${r.gap === null ? "none" : `${Math.round(r.gap)} m`}`);
  process.exit(code ?? 0);
});
