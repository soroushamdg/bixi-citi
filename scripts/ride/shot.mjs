/**
 * Look at the ride without a GPU or a dev server: bundles the game with esbuild, opens it in
 * headless Chromium (software WebGL2), steps it frame by frame, saves pictures.
 *
 *   node scripts/ride/shot.mjs [--size 1280x720] [--at lat,lon,heading] [--set '{"minute":1260,"season":"winter"}']
 *                              [--skip traffic,people] [--out dir] [--entry file.ts] steps…
 * steps: step:N[,dt]  sim:N[,dt]  look:lat,lon,up,heading[,pitch[,fov]]  go:lat,lon,heading  shot:name  roll:name[,n]
 *        eval:js (prints the result)  down:Key  up:Key  press:Key  set:{json settings}  wait:ms
 * Pictures land in .cache/shots/ride/ (jpg). `stats` prints draw calls and triangles of the last frame.
 */
import { build } from "esbuild";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { chromium } from "playwright";

const args = process.argv.slice(2), opt = { size: "1280x720", out: ".cache/shots/ride", entry: "scripts/ride/harness/entry.ts" }, steps = [];
while (args.length) { const a = args.shift(); if (a.startsWith("--")) opt[a.slice(2)] = args.shift(); else steps.push(a); }
const root = process.cwd(), T0 = Date.now(), log = (s) => console.log(`${((Date.now() - T0) / 1000).toFixed(1)}s ${s}`);

/* several people test at once on few cores: at most two browsers run, the rest queue */
const slotDir = "/tmp/ride-slots";
mkdirSync(slotDir, { recursive: true });
let slot = "";
for (let told = false; !slot; ) {
  for (const n of [0, 1]) {
    const f = `${slotDir}/${n}`;
    try { writeFileSync(f, String(process.pid), { flag: "wx" }); slot = f; break; } catch {
      let alive = false;
      try { process.kill(+readFileSync(f, "utf8"), 0); alive = true; } catch { /* its owner is gone */ }
      if (!alive) rmSync(f, { force: true });
    }
  }
  if (!slot) { if (!told) { told = true; log("waiting for a free browser slot"); } await new Promise((ok) => setTimeout(ok, 700)); }
}
process.on("exit", () => rmSync(slot, { force: true }));

/* bundle: new Worker(new URL("./x.worker.ts", import.meta.url)) becomes its own file */
const files = new Map();
async function bundle(entry, name) {
  const workers = [];
  const r = await build({
    entryPoints: [entry], bundle: true, write: false, format: "esm", target: "es2022", sourcemap: "inline", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"development"' }, logLevel: "error", outfile: `/${name}`, loader: { ".css": "local-css" },
    plugins: [{
      name: "workers",
      setup(b) {
        b.onLoad({ filter: /[/\\](ride|components|lib)[/\\].*\.tsx?$/ }, (a) => {
          if (a.path.includes("node_modules")) return;
          const src = readFileSync(a.path, "utf8");
          return {
            loader: a.path.endsWith("x") ? "tsx" : "ts",
            contents: src.replace(/new URL\(\s*["'](\.[^"']*worker\.ts)["']\s*,\s*import\.meta\.url\s*\)/g, (_, p) => {
              const f = resolve(dirname(a.path), p), out = basename(f).replace(/\.ts$/, ".js");
              workers.push([f, out]);
              return `new URL("/__b/${out}", location.origin)`;
            }),
          };
        });
      },
    }],
  });
  for (const f of r.outputFiles) files.set(`/__b/${basename(f.path)}`, f.contents);
  for (const [f, out] of workers) if (!files.has(`/__b/${out}`)) await bundle(f, out);
}
await bundle(resolve(root, opt.entry), "entry.js");
log("bundled");

const MIME = { ".js": "text/javascript", ".json": "application/json", ".html": "text/html", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".m4a": "audio/mp4", ".css": "text/css", ".woff2": "font/woff2" };
const srv = createServer((q, r) => {
  const p = decodeURIComponent(new URL(q.url, "http://x").pathname);
  if (p === "/") { r.setHeader("content-type", "text/html"); return r.end('<!doctype html><style>html,body{margin:0;height:100%;background:#000}canvas{width:100vw;height:100vh;display:block}</style><canvas></canvas><div id="ui"></div><script type="module" src="/__b/entry.js"></script>'); }
  if (p === "/favicon.ico") { r.statusCode = 204; return r.end(); }
  const f = join(root, "public", p);
  const body = files.get(p) ?? (f.startsWith(join(root, "public")) && existsSync(f) && statSync(f).isFile() ? readFileSync(f) : null);
  if (!body) { r.statusCode = 404; return r.end(); }
  r.setHeader("content-type", MIME[extname(p)] ?? "application/octet-stream");
  r.end(body);
});
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const [W, H] = opt.size.split("x").map(Number);
mkdirSync(opt.out, { recursive: true });
const browser = await chromium.launch({ executablePath: existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.setDefaultTimeout(240_000);
  const seen = new Set();
  const say = (t) => { if (!seen.has(t) && seen.size < 60) { seen.add(t); log(t); } };
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") say(`[${m.type()}] ${m.text().slice(0, 900)}`); });
  page.on("pageerror", (e) => { code = 1; say(`[pageerror] ${e.stack?.slice(0, 900) ?? e.message}`); });
  page.on("response", (r) => { if (r.status() >= 400) say(`[${r.status()}] ${r.url()}`); });
  await page.goto(`http://127.0.0.1:${srv.address().port}/`);
  await page.waitForFunction(() => globalThis.boot);
  const at = opt.at?.split(",").map(Number);
  await page.evaluate((o) => globalThis.boot(o), { settings: opt.set ? JSON.parse(opt.set) : {}, at: at && { lat: at[0], lon: at[1], heading: at[2] ?? 0 }, skip: opt.skip?.split(",") });
  log("loaded");
  for (const s of steps.length ? steps : ["step:2", "shot:start", "stats"]) {
    const i = s.indexOf(":"), k = i < 0 ? s : s.slice(0, i), v = i < 0 ? "" : s.slice(i + 1), n = v.split(",").map(Number);
    if (k === "step" || k === "sim" || k === "look") await page.evaluate(([f, a]) => globalThis[f](...a), [k, n]);
    else if (k === "go") await page.evaluate((a) => globalThis.ride.go(...a), n);
    else if (k === "set") await page.evaluate((o) => globalThis.ui.setState((u) => ({ settings: { ...u.settings, ...o } })), JSON.parse(v));
    else if (k === "eval") log(`= ${JSON.stringify(await page.evaluate(v))}`);
    else if (k === "stats") log(JSON.stringify(await page.evaluate(() => globalThis.ride.stats())));
    else if (k === "down") await page.keyboard.down(v);
    else if (k === "up") await page.keyboard.up(v);
    else if (k === "press") await page.keyboard.press(v);
    else if (k === "wait") await page.waitForTimeout(+v);
    else if (k === "shot" || k === "roll") {
      // redraw and read back in one task: the drawing buffer is not preserved
      const [name, n = 12] = v.split(","), url = await page.evaluate((moving) => {
        // roll: as it looks on the way, n frames of a sixtieth and no waiting for detail
        if (moving) globalThis.step(moving, 1 / 60);
        // a still picture gathers its edges over several frames
        else for (let i = 0; i < (globalThis.ctx.q.taa ? 10 : 1); i++) globalThis.ctx.light.render();
        return globalThis.ctx.canvas.toDataURL("image/jpeg", 0.9);
      }, k === "roll" ? +n : 0);
      writeFileSync(`${opt.out}/${name}.jpg`, Buffer.from(url.split(",")[1], "base64"));
      log(`${opt.out}/${name}.jpg`);
    } else throw new Error(`unknown step ${s}`);
  }
} catch (e) { code = 1; log(String(e.stack ?? e).slice(0, 1500)); }
await browser.close();
srv.close();
process.exit(code);
