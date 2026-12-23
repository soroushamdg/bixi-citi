/**
 * Listen without ears: renders scenes through the real audio module in headless Chromium, then
 * measures loudness, peaks and clicks and draws spectrograms. Needs ffmpeg.
 *   node scripts/ride/audio-render.mjs [scene…]      → .cache/ride/audio/{scene}.wav, .png
 */
import { build } from "esbuild";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { chromium } from "playwright";
import sharp from "sharp";

const S = { road: 1, sidewalk: 2, path: 7, plaza: 8, grass: 9, wood: 12 }, pos = {};
const E = (t, name, e = {}) => ({ t, event: [name, { ...pos, ...e }] });
export const SCENES = {
  // the 30 s ride: out of the dock, up to speed, coast, kerb and sidewalk, park path, brake, hop, skid
  ride: { seconds: 30, crowd: 6, script: [
    E(0.5, "undock", { station: 1, ebike: false }), { t: 1.6, v: 6, pedal: true }, E(6, "bell"), { t: 8, pedal: false }, { t: 11, surface: S.sidewalk, pedal: true, v: 5 },
    { t: 14, surface: S.path, v: 6 }, E(17, "hop", { power: 0.8 }), E(17.5, "land", { impact: 3, air: 0.5 }), { t: 18, surface: S.road, v: 9 }, E(21, "honk", { kind: "car" }),
    E(23, "skid", { on: true }), { t: 23, pedal: false, v: 5 }, E(24, "skid", { on: false }), { t: 25, v: 0 }, E(27.5, "dock", { station: 2, bikes: 5 }), { t: 28.6, paused: true }] },
  ebike: { seconds: 14, script: [E(0.2, "undock", { station: 1, ebike: true }), { t: 1, v: 9.5, pedal: true }, { t: 11, v: 3, pedal: false }] },
  // every tyre at 6 m/s, three seconds each; summer so nothing covers them
  tyres: { seconds: 18, settings: { season: "summer" }, script: [{ t: 0, v: 6, pedal: true, surface: S.road }, { t: 6, surface: S.sidewalk }, { t: 9, surface: S.path }, { t: 12, surface: S.grass }, { t: 15, surface: S.wood }] },
  cobble: { seconds: 10, pave: 4, walls: 5, settings: { season: "summer" }, script: [{ t: 0, v: 5, pedal: true }] },
  winter: { seconds: 14, settings: { season: "winter" }, script: [{ t: 4, v: 4, pedal: true, surface: S.path }] },
  // standing still: only the city
  day: { seconds: 20, crowd: 4, settings: { season: "summer" }, script: [{ t: 0, minute: 600, surface: S.grass }, { t: 4, play: ["squirrel", 6, 4] }, { t: 8, play: ["wings", -4, 3] }] },
  night: { seconds: 20, settings: { season: "summer" }, script: [{ t: 0, minute: 1380, v: 5 }, { t: 12, v: 1 }] },
  mountain: { seconds: 14, height: 210, road: false, walls: 60, script: [{ t: 0, surface: S.wood }] },
  river: { seconds: 20, water: true, walls: 60, script: [{ t: 0, surface: S.path }] },
  hour: { seconds: 20, settings: { time: "flow" }, script: [{ t: 0, minute: 898, v: 6 }] },
  crash: { seconds: 6, script: [{ t: 0, v: 8 }, E(4, "crash", { impact: 9, with: "wall" }), { t: 4, v: 0 }] },
  worst: { seconds: 12, crowd: 12, pave: 4, walls: 3, level: "high", script: [{ t: 0, v: 13, pedal: true, minute: 1040 }, ...[5, 6, 7, 8].flatMap((t) => [E(t, "crash", { impact: 20, with: "car" }), E(t, "bell"), E(t, "honk", { kind: "truck" }), E(t, "land", { impact: 12, air: 2 })])] },
};

const N = 4096, WIN = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
/** power spectrum of N mono samples from interleaved stereo */
function spectrum(x, at) {
  const re = new Float64Array(N), im = new Float64Array(N), P = new Float64Array(N / 2);
  for (let i = 0, j = 0; i < N; i++) { re[j] = (((x[(at + i) * 2] ?? 0) + (x[(at + i) * 2 + 1] ?? 0)) / 65536) * WIN[i]; let m = N >> 1; while (j & m) { j ^= m; m >>= 1; } j |= m; }
  for (let len = 2; len <= N; len <<= 1)
    for (let k = 0; k < len / 2; k++) {
      const c = Math.cos((-2 * Math.PI * k) / len), s = Math.sin((-2 * Math.PI * k) / len);
      for (let i = k; i < N; i += len) { const h = i + len / 2, a = re[h] * c - im[h] * s, b = re[h] * s + im[h] * c; re[h] = re[i] - a; im[h] = im[i] - b; re[i] += a; im[i] += b; }
    }
  for (let i = 0; i < N / 2; i++) P[i] = (re[i] ** 2 + im[i] ** 2) / (N * N * 0.1875); // a full-scale sine adds up to −3 dB
  return P;
}
/** 1200×400, time across, 40 Hz to 16 kHz up on a log scale (lines at 100, 1k, 10k), −110 to −30 dB; returns the energy in each octave */
async function spectrogram(x, file) {
  const W = 1200, H = 400, px = Buffer.alloc(W * H * 3), n = x.length / 2, oct = new Float64Array(10);
  for (let c = 0; c < W; c++) {
    const P = spectrum(x, Math.floor((c / W) * n) - N / 2);
    for (let i = 1; i < N / 2; i++) { const o = Math.floor(Math.log2((i * 48000) / N / 31.25)); if (o >= 0 && o < 10) oct[o] += (2 * P[i]) / W; }
    for (let r = 0; r < H; r++) {
      const f0 = 40 * 400 ** (1 - (r + 1) / H), f1 = 40 * 400 ** (1 - r / H), a = Math.max(1, Math.round((f0 * N) / 48000)), b = Math.max(a, Math.round((f1 * N) / 48000));
      let p = 0;
      for (let i = a; i <= b; i++) p = Math.max(p, P[i]);
      const v = Math.max(0, Math.min(1, (10 * Math.log10(p + 1e-14) + 110) / 80)), o = (r * W + c) * 3, line = [100, 1000, 10000].some((h) => f0 <= h && h < f1) ? 40 : 0;
      px[o] = Math.min(255, 255 * Math.min(1, v * 2) + line); px[o + 1] = Math.min(255, 255 * Math.max(0, v * 2 - 1) + line); px[o + 2] = Math.min(255, 200 * Math.sin(v * Math.PI) * (1 - v) + line);
    }
  }
  await sharp(px, { raw: { width: W, height: H, channels: 3 } }).png().toFile(file);
  return [...oct].map((e) => Math.round(10 * Math.log10(e + 1e-14)));
}

const r = await build({ entryPoints: ["scripts/ride/audio-harness.ts"], bundle: true, write: false, format: "iife", target: "es2022", define: { "import.meta.url": '"http://x/"' }, logLevel: "error" });
const srv = createServer((_, a) => { a.setHeader("content-type", "text/html"); a.end("<!doctype html>"); }).listen(0, "127.0.0.1");
await new Promise((ok) => srv.once("listening", ok));
const out = ".cache/ride/audio";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined });
let bad = 0;
for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(SCENES)) {
  const page = await browser.newPage();
  const failed = new Promise((_, no) => page.on("pageerror", (e) => no(e)));
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.log(m.text()); });
  await page.goto(`http://127.0.0.1:${srv.address().port}/`);
  await page.addScriptTag({ content: r.outputFiles[0].text });
  const { pcm, peak, ms } = await Promise.race([page.evaluate((o) => globalThis.scene(o), SCENES[name]), failed]);
  await page.close();
  const raw = Buffer.from(pcm, "base64"), f = `${out}/${name}`;
  writeFileSync(`${f}.pcm`, raw);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "s16le", "-ar", "48000", "-ac", "2", "-i", `${f}.pcm`, `${f}.wav`]);
  const x = new Int16Array(raw.buffer, raw.byteOffset, raw.length / 2);
  const oct = await spectrogram(x, `${f}.png`);
  const eb = spawnSync("ffmpeg", ["-hide_banner", "-i", `${f}.wav`, "-af", "ebur128=peak=true", "-f", "null", "-"], { encoding: "utf8" }).stderr;
  const tail = eb.slice(eb.lastIndexOf("Summary")), num = (k) => +(tail.match(new RegExp(`${k}:\\s+(-?[\\d.]+)`))?.[1] ?? NaN);
  // loudness second by second, and the largest single-sample jump
  const secs = [];
  let jump = 0, when = 0;
  for (let s = 0; s * 96000 < x.length; s++) { let e = 0; for (let i = s * 96000; i < Math.min(x.length, (s + 1) * 96000); i++) e += (x[i] / 32768) ** 2; secs.push(Math.round(10 * Math.log10(e / 96000 + 1e-12))); }
  for (let i = 2; i < x.length; i++) { const d = Math.abs(x[i] - x[i - 2]) / 32768; if (d > jump) { jump = d; when = i / 96000; } }
  if (peak >= 0.98) bad = 1;
  console.log(`${name.padEnd(9)} ${num("I")} LUFS  range ${num("LRA")}  true peak ${num("Peak")} dBFS  max step ${jump.toFixed(3)} at ${when.toFixed(2)} s  ${ms} ms\n          rms/s ${secs.join(" ")}\n          dB per octave from 31 Hz: ${oct.join(" ")}`);
}
await browser.close();
srv.close();
process.exit(bad);
