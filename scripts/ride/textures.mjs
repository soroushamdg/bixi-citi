/**
 * Builds the world material's texture layers (ride/modules/materials.ts) from CC0 Poly Haven scans.
 *
 *   NODE_USE_ENV_PROXY=1 node scripts/ride/textures.mjs
 *
 * Every layer is evened out (big stains removed, so tiles do not show), graded to a colour measured from
 * Montréal photographs, and resized. Two files per layer: albedo (sRGB, occlusion baked in a little) and
 * a map of normal x, normal y (OpenGL, y up) and roughness. AVIF 4:4:4 decodes off the main thread.
 * Writes public/ride/tex/{index.json,lo,hi} and docs/ride/credits/light.json.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const SRC = ".cache/ride/light/src", API = ".cache/ride/light/api", OUT = "public/ride/tex";
const UA = { headers: { "user-agent": "ride-texture-builder/1.0" } };
for (const d of [SRC, API]) mkdirSync(d, { recursive: true });

/**
 * MAT order. src: Poly Haven id. m: metres one tile covers (ground sizes divide 200). rgb: mean colour.
 * hi: 1024 px (seen from close by) or 512. flat: how much of the slow variation to remove. con: contrast. sat: saturation kept.
 * n: normal strength. r: mean roughness. bake: extra step below.
 */
const L = [
  ["brickRed", { src: "red_brick", m: 1.5, rgb: [136, 80, 65], hi: 1, flat: 0.75, con: 1.15, sat: 0.85, r: 0.86 }],
  ["brickBrown", { src: "factory_brick", m: 1.5, rgb: [112, 76, 60], hi: 1, flat: 0.75, con: 1, sat: 1, r: 0.88 }],
  ["brickBuff", { src: "yellow_brick", m: 2, rgb: [172, 143, 104], hi: 1, flat: 0.7, con: 0.8, sat: 0.8, r: 0.88 }],
  ["brickPainted", { src: "brick_wall_13", m: 2, rgb: [226, 224, 219], flat: 0.9, con: 1, sat: 0.2, r: 0.62 }],
  ["greystone", { src: "sandstone_blocks_05", m: 3, rgb: [143, 141, 135], hi: 1, flat: 0.5, con: 0.95, sat: 0.22, r: 0.9 }],
  ["limestone", { src: "sandstone_blocks_08", m: 3, rgb: [170, 164, 151], hi: 1, flat: 0.5, con: 1.5, sat: 0.4, r: 0.84 }],
  ["concrete", { src: "brushed_concrete_2", m: 2.5, rgb: [150, 146, 138], flat: 0.8, con: 0.9, sat: 0.5, r: 0.88 }],
  ["stucco", { src: "white_plaster_02", m: 2, rgb: [226, 223, 216], flat: 0.8, con: 0.5, sat: 0.4, r: 0.92 }],
  ["asphalt", { src: "asphalt_04", m: 4, rgb: [96, 95, 94], hi: 1, flat: 0.85, con: 1.35, sat: 0.4, r: 0.9 }],
  ["asphaltWorn", { src: "asphalt_02", m: 4, rgb: [106, 104, 101], hi: 1, flat: 0.8, con: 1, sat: 0.35, r: 0.92 }],
  ["sidewalk", { src: "brushed_concrete_03", m: 3, rgb: [165, 160, 151], hi: 1, flat: 0.8, con: 1, sat: 0.5, r: 0.9, bake: "slabs" }],
  ["paver", { src: "brick_pavement_02", m: 2, rgb: [124, 113, 105], hi: 1, flat: 0.8, con: 1, sat: 0.9, r: 0.88 }],
  ["cobble", { src: "cobblestone_floor_08", m: 2, rgb: [112, 110, 108], hi: 1, flat: 0.8, con: 0.85, sat: 0.45, r: 0.78 }],
  ["gravel", { src: "gravel_floor", m: 2, rgb: [152, 143, 128], flat: 0.8, con: 0.9, sat: 0.35, r: 0.95 }],
  ["grass", { src: "leafy_grass", m: 2, rgb: [88, 98, 46], hi: 1, flat: 0.8, con: 1.2, sat: 1, r: 0.95 }],
  ["soil", { src: "dirt", m: 2, rgb: [84, 66, 50], flat: 0.8, con: 1, sat: 0.9, r: 0.96 }],
  ["roofTar", { src: "tarred_gravel", m: 2.5, rgb: [108, 106, 103], flat: 0.7, con: 1.1, sat: 0.4, r: 0.94 }],
  ["slate", { src: "roof_slates_03", m: 3, rgb: [82, 86, 92], flat: 0.85, con: 1.1, sat: 0.8, r: 0.66 }],
  ["metalSheet", { src: "box_profile_metal_sheet", m: 2, rgb: [164, 167, 169], flat: 0.85, con: 0.8, sat: 0.05, r: 0.42 }],
  ["metalPaint", { src: "green_metal_rust", m: 1, rgb: [232, 232, 231], flat: 0.95, con: 0.35, sat: 0.1, r: 0.5, n: 0.5 }],
  ["wood", { src: "weathered_planks", m: 2, rgb: [128, 103, 80], flat: 0.8, con: 1, sat: 0.8, r: 0.85 }],
  ["woodPaint", { src: "white_planks_clean", m: 2, rgb: [230, 228, 223], flat: 0.9, con: 0.9, sat: 0.2, r: 0.6 }],
  ["copper", { src: "metal_plate_02", m: 2, rgb: [112, 156, 138], flat: 0.8, con: 0.7, sat: 0.25, r: 0.72, n: 0.6, bake: "seams" }],
  ["granite", { src: "granular_concrete", m: 2, rgb: [140, 136, 132], flat: 0.9, con: 1.9, sat: 0.5, r: 0.74, n: 0.6 }],
  ["leaves", { src: "leaves_forest_ground", m: 1.25, rgb: [147, 88, 34], hi: 1, flat: 0.8, con: 0.95, sat: 1.35, r: 0.82 }],
  ["forest", { src: "forest_leaves_04", m: 2, rgb: [112, 80, 50], flat: 0.8, con: 1, sat: 1, r: 0.95 }],
  ["sand", { src: "playground_sand", m: 2, rgb: [184, 164, 128], flat: 0.8, con: 0.9, sat: 0.8, r: 0.97 }],
  ["rubber", { src: "rubber_tiles", m: 2, rgb: [58, 58, 60], flat: 0.8, con: 1, sat: 0.5, r: 0.85 }],
  ["plain", { m: 1, rgb: [240, 240, 240], r: 0.72 }],
  ["tiles", { src: "long_white_tiles", m: 1.25, rgb: [226, 223, 215], flat: 0.9, con: 0.9, sat: 0.5, r: 0.3 }],
  ["panel", { src: "plastered_wall_04", m: 2.4, rgb: [222, 222, 220], flat: 0.9, con: 0.8, sat: 0.2, r: 0.55, n: 0.4, bake: "panels" }],
  ["rock", { src: "rock_face", m: 2.5, rgb: [110, 106, 101], flat: 0.7, con: 0.95, sat: 0.35, r: 0.92 }],
];

const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const srgb = (l) => 255 * ((l = Math.max(0, Math.min(1, l))) <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055);
const LIN = Float32Array.from({ length: 256 }, (_, i) => lin(i));

async function files(id) {
  const f = `${API}/ph_${id}.json`;
  if (!existsSync(f)) writeFileSync(f, JSON.stringify(await (await fetch(`https://api.polyhaven.com/files/${id}`, UA)).json()));
  return JSON.parse(readFileSync(f, "utf8"));
}
async function map(id, key) {
  const j = await files(id), f = `${SRC}/${id}_${key}.jpg`;
  if (!j[key]) return null;
  if (!existsSync(f)) {
    const r = await fetch(j[key]["1k"].jpg.url, UA);
    if (!r.ok) throw new Error(`${id} ${key}: HTTP ${r.status}`);
    writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  }
  return f;
}
const raw = async (f, S) => (await sharp(f).resize(S, S, { fit: "fill", kernel: "lanczos3" }).removeAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true })).data;

/** wrap-around box blur, three passes ≈ gaussian; one channel */
function blur(a, S, R) {
  let s = a, t = new Float32Array(a.length);
  for (let p = 0; p < 3; p++) {
    for (const vert of [false, true]) {
      const at = vert ? (i, j) => ((i + S) % S) * S + j : (i, j) => j * S + ((i + S) % S);
      for (let j = 0; j < S; j++) {
        let sum = 0;
        for (let i = -R; i <= R; i++) sum += s[at(i, j)];
        for (let i = 0; i < S; i++) { t[at(i, j)] = sum / (2 * R + 1); sum += s[at(i + R + 1, j)] - s[at(i - R, j)]; }
      }
      s = t; t = new Float32Array(a.length);
    }
  }
  return s;
}
const hash = (a, b) => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); };

/** extra shapes, as (x, y in 0…1, y down) → { h: height for the normal, k: tint } */
const BAKE = {
  // 1.5 m slabs with tooled joints and a slightly different pour each
  slabs: (x, y) => {
    const u = x * 2, v = y * 2, e = Math.min(u % 1, 1 - (u % 1), v % 1, 1 - (v % 1)) * 1.5;
    return { h: -Math.max(0, 1 - e / 0.011) * 0.006, k: (0.955 + 0.09 * hash(Math.floor(u) + 3, Math.floor(v) + 7)) * (e < 0.009 ? 0.55 : 1 + 0.04 * Math.max(0, 1 - Math.abs(e - 0.035) / 0.03)) };
  },
  // standing seams every 0.5 m, streaks between
  seams: (x) => {
    const u = (x * 4) % 1, d = Math.min(u, 1 - u) * 0.5;
    return { h: Math.max(0, 1 - d / 0.014) * 0.022, k: d < 0.02 ? 0.88 : 0.96 + 0.08 * hash(Math.floor(x * 60), 1) };
  },
  // composite panels 1.2 × 0.6 m
  panels: (x, y) => {
    const v = y * 4, u = x * 2, e = Math.min(Math.min(u % 1, 1 - (u % 1)) * 1.2, Math.min(v % 1, 1 - (v % 1)) * 0.6);
    return { h: -Math.max(0, 1 - e / 0.008) * 0.01, k: (e < 0.006 ? 0.35 : 1) * (0.975 + 0.05 * hash(Math.floor(u), Math.floor(v))) };
  },
};

async function layer(name, o) {
  const S = 1024, N = S * S;
  const alb = Buffer.alloc(N * 3), nr = Buffer.alloc(N * 3), target = o.rgb.map(lin);
  if (!o.src) {
    for (let i = 0; i < N; i++) { for (let c = 0; c < 3; c++) alb[i * 3 + c] = o.rgb[c]; nr[i * 3] = nr[i * 3 + 1] = 128; nr[i * 3 + 2] = o.r * 255; }
    return { alb, nr, S };
  }
  const d = await raw(await map(o.src, "Diffuse"), S), n = await raw(await map(o.src, "nor_gl"), S);
  const ao = (await map(o.src, "AO")) && (await raw(await map(o.src, "AO"), S)), ro = await raw(await map(o.src, "Rough"), S);
  const ch = [0, 1, 2].map((c) => Float32Array.from({ length: N }, (_, i) => LIN[d[i * 3 + c]]));
  const mean = ch.map((a) => a.reduce((s, v) => s + v, 0) / N), low = ch.map((a) => blur(a, S, 90));
  let rm = 0;
  for (let i = 0; i < N; i++) rm += ro[i * 3];
  rm /= N * 255;
  const bake = o.bake && BAKE[o.bake], H = bake && Float32Array.from({ length: N }, (_, i) => bake(((i % S) + 0.5) / S, (((i / S) | 0) + 0.5) / S).h);
  const out = [0, 1, 2].map(() => new Float32Array(N)), sum = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    // ratio to the local mean, so grading keeps the photograph's own detail
    const q = ch.map((a, c) => a[i] / (mean[c] + (low[c][i] - mean[c]) * o.flat) );
    const y = Math.max(0.02, 0.3 * q[0] + 0.6 * q[1] + 0.1 * q[2]);
    const k = y ** o.con * (ao ? 1 - 0.45 * (1 - ao[i * 3] / 255) : 1) * (bake ? bake(((i % S) + 0.5) / S, (((i / S) | 0) + 0.5) / S).k : 1);
    for (let c = 0; c < 3; c++) { const v = target[c] * k * (1 + (q[c] / y - 1) * o.sat); out[c][i] = Math.max(0, v); sum[c] += out[c][i]; }
    const nx = (n[i * 3] / 127.5 - 1) * (o.n ?? 1), ny = (n[i * 3 + 1] / 127.5 - 1) * (o.n ?? 1);
    let gx = 0, gy = 0;
    if (H) {
      const x = i % S, yy = (i / S) | 0, px = (o.m / S) * 2;
      gx = -(H[yy * S + ((x + 1) % S)] - H[yy * S + ((x + S - 1) % S)]) / px; gy = (H[((yy + 1) % S) * S + x] - H[((yy + S - 1) % S) * S + x]) / px;
    }
    const X = Math.max(-0.95, Math.min(0.95, nx + gx * 0.7)), Y = Math.max(-0.95, Math.min(0.95, ny + gy * 0.7));
    nr[i * 3] = 127.5 + X * 127.5; nr[i * 3 + 1] = 127.5 + Y * 127.5;
    nr[i * 3 + 2] = Math.max(20, Math.min(255, (o.r + (ro[i * 3] / 255 - rm) * 0.8) * 255));
  }
  for (let c = 0; c < 3; c++) { const g = target[c] / (sum[c] / N); for (let i = 0; i < N; i++) alb[i * 3 + c] = Math.round(srgb(out[c][i] * g)); }
  return { alb, nr, S };
}

for (const d of ["hi", "lo"]) mkdirSync(`${OUT}/${d}`, { recursive: true });
const index = [], credits = [], total = { hi: 0, lo: 0 };
const names = existsSync(`${API}/ph.json`) ? JSON.parse(readFileSync(`${API}/ph.json`, "utf8")) : await (await fetch("https://api.polyhaven.com/assets?t=textures", UA)).json();
let hi = 0, lo = 0;
for (const [name, o] of L) {
  const { alb, nr, S } = await layer(name, o), im = (b) => sharp(b, { raw: { width: S, height: S, channels: 3 } });
  const put = async (set, file, b, size, quality) => {
    const f = `${OUT}/${set}/${file}.avif`;
    // resizing a normal map in 8 bits is fine: the shader renormalises
    await im(b).resize(size, size, { kernel: "lanczos3" }).avif({ quality, chromaSubsampling: "4:4:4", effort: 4 }).toFile(f);
    total[set] += statSync(f).size;
  };
  await put("hi", `${name}_c`, alb, o.hi ? 1024 : 512, o.hi ? 68 : 66);
  await put("hi", `${name}_n`, nr, 512, 70);
  await put("lo", `${name}_c`, alb, o.hi ? 512 : 256, 58);
  await put("lo", `${name}_n`, nr, 256, 60);
  index.push({ name, m: o.m, hi: !!o.hi, i: o.hi ? hi++ : lo++, rgb: o.rgb });
  if (o.src) credits.push({
    what: `Texture: ${name}`, title: names[o.src].name, author: Object.keys(names[o.src].authors).join(", "), source: "Poly Haven",
    url: `https://polyhaven.com/a/${o.src}`, licence: "CC0 1.0", used: `public/ride/tex/*/${name}_*.avif, evened out and re-graded`,
  });
  console.log(name, (statSync(`${OUT}/hi/${name}_c.avif`).size / 1024) | 0, "+", (statSync(`${OUT}/hi/${name}_n.avif`).size / 1024) | 0, "KB");
}
writeFileSync(`${OUT}/index.json`, JSON.stringify(index));
mkdirSync("docs/ride/credits", { recursive: true });
writeFileSync("docs/ride/credits/light.json", JSON.stringify(credits, null, 1) + "\n");
console.log(`hi ${(total.hi / 1e6).toFixed(1)} MB, lo ${(total.lo / 1e6).toFixed(1)} MB; ${hi} layers at 1024, ${lo} at 512`);
