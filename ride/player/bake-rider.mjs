/**
 * Bakes the rider from MakeHuman's CC0 body and clothes into public/ride/model.
 *
 *   node ride/player/bake-rider.mjs
 *
 * Sources in .cache/ride/bike: npm/ara3d-data (the official MakeHuman assets, repacked: "MHP1" files) and
 * tgt/*.target (body shapes, from the MakeHuman repository). See docs/ride/credits/bike.json.
 * Output: rider.bin.gz (u32 length, JSON header, arrays) and a few small textures.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import sharp from "sharp";

const SRC = ".cache/ride/bike", A = `${SRC}/npm/ara3d-data/package/assets`, OUT = "public/ride/model";
const TYPES = { Uint32Array, Uint16Array, Uint8Array, Float32Array, Int16Array };
function pack(f) {
  const b = gunzipSync(readFileSync(`${A}/${f}.pack`)), n = b.readUInt32LE(4), h = JSON.parse(b.subarray(8, 8 + n).toString());
  const base = (8 + n + 3) & ~3, r = { meta: h.meta };
  for (const a of h.arrays) { const T = TYPES[a.type], o = b.byteOffset + base + a.offset; r[a.name] = new T(b.buffer.slice(o, o + a.length * T.BYTES_PER_ELEMENT)); }
  return r;
}

/* ---------- body shape ---------- */
const base = pack("base"), P = Float32Array.from(base.positions);
const morph = (name, w) => {
  for (const l of readFileSync(`${SRC}/tgt/${name}.target`, "utf8").split("\n")) {
    if (!l || l[0] === "#") continue;
    const [i, x, y, z] = l.trim().split(/\s+/).map(Number);
    P[i * 3] += x * w; P[i * 3 + 1] += y * w; P[i * 3 + 2] += z * w;
  }
};
morph("caucasian-male-young", 0.7);
morph("african-male-young", 0.3);
morph("universal-male-young-averagemuscle-averageweight", 1);
morph("male-young-averagemuscle-averageweight-idealproportions", 0.5);
/** MakeHuman works in decimetres and faces +z; the ride faces −z, in metres. Applied when writing. */
let lo = 1e9, hi = -1e9;
for (let i = 0; i < 13380; i++) { lo = Math.min(lo, P[i * 3 + 1]); hi = Math.max(hi, P[i * 3 + 1]); }
const HEIGHT = 1.77, K = HEIGHT / (hi - lo);
const out3 = (x, y, z) => [-x * K, (y - lo) * K, -z * K];

/* ---------- skeleton: 163 bones down to the ones a rider uses ---------- */
const SIDE = ["L", "R"], keep = ["root", "spine05", "spine04", "spine03", "spine02", "spine01", "neck01", "head"];
for (const s of SIDE) {
  keep.push(...["clavicle", "upperarm01", "lowerarm01", "lowerarm02", "wrist", "upperleg01", "lowerleg01", "foot", "toe1-1"].map((b) => `${b}.${s}`));
  for (let f = 1; f <= 5; f++) for (let k = 1; k <= 3; k++) keep.push(`finger${f}-${k}.${s}`);
}
const src = new Map(base.meta.bones.map((b, i) => [b.name, { ...b, i }]));
const into = (n) => {
  const s = n.slice(-1);
  if (/^toe/.test(n)) return `toe1-1.${s}`;
  if (/^pelvis/.test(n)) return "root";
  for (let b = src.get(n); b; b = src.get(b.parent)) if (keep.includes(b.name)) return b.name;
  return "root";
};
const joint = (j) => {
  const v = base.meta.joints[j], c = [0, 0, 0];
  for (const i of v) for (let k = 0; k < 3; k++) c[k] += P[i * 3 + k] / v.length;
  return out3(...c);
};
const order = [];
const visit = (n) => { order.push(n); for (const k of keep) if (k !== n && src.get(k).parent && into(src.get(k).parent) === n && into(k) === k) visit(k); };
visit("root");
const bones = order.map((n) => ({ name: n, parent: n === "root" ? -1 : order.indexOf(into(src.get(n).parent)), head: joint(src.get(n).head).map((v) => +v.toFixed(5)), tail: joint(src.get(n).tail).map((v) => +v.toFixed(5)) }));
const remap = base.meta.bones.map((b) => order.indexOf(into(b.name)));
const weightOf = (list) => {
  // list of [base vertex, factor] → four strongest bones
  const m = new Map();
  for (const [v, f] of list) for (let k = base.wOff[v]; k < base.wOff[v + 1]; k++) { const b = remap[base.wBone[k]]; m.set(b, (m.get(b) ?? 0) + base.wVal[k] * f); }
  const top = [...m].sort((a, b) => b[1] - a[1]).slice(0, 4).filter((x) => x[1] > 0.004), s = top.reduce((a, x) => a + x[1], 0) || 1;
  return top.map(([b, w]) => [b, w / s]);
};

/* ---------- meshes ---------- */
/** positions by control vertex; faces as [v, uv] corners */
function mesh(ctrl, weights, faces, uvs) {
  const id = new Map(), pos = [], uv = [], skin = [], idx = [], orig = [];
  const N = new Float64Array(ctrl.length);
  const put = (v, t) => {
    const k = v * 100000 + t;
    let i = id.get(k);
    if (i === undefined) { i = orig.length; id.set(k, i); orig.push(v); pos.push(ctrl[v * 3], ctrl[v * 3 + 1], ctrl[v * 3 + 2]); uv.push(uvs[t * 2], uvs[t * 2 + 1]); skin.push(weights[v]); }
    return i;
  };
  for (const f of faces) for (let k = 2; k < f.length; k++) {
    const t = [f[0], f[k - 1], f[k]];
    idx.push(...t.map(([v, u]) => put(v, u)));
    const [a, b, c] = t.map(([v]) => [ctrl[v * 3], ctrl[v * 3 + 1], ctrl[v * 3 + 2]]);
    const u = b.map((x, i) => x - a[i]), w = c.map((x, i) => x - a[i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    for (const [v] of t) for (let i = 0; i < 3; i++) N[v * 3 + i] += n[i];
  }
  const nor = orig.flatMap((v) => { const l = Math.hypot(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]) || 1; return [N[v * 3] / l, N[v * 3 + 1] / l, N[v * 3 + 2] / l]; });
  return { pos, nor, uv, skin, idx, orig };
}
/** split every triangle in four and round it with Phong tessellation: sleeves are seen from 40 cm */
function finer(m) {
  const r = { pos: m.pos.slice(), nor: m.nor.slice(), uv: m.uv.slice(), skin: m.skin.slice(), orig: m.orig.slice(), idx: [] }, mid = new Map();
  const half = (a, b) => {
    const k = a < b ? a * 65536 + b : b * 65536 + a;
    if (mid.has(k)) return mid.get(k);
    const i = r.orig.length, P3 = (q) => [0, 1, 2].map((c) => m.pos[q * 3 + c]), N3 = (q) => [0, 1, 2].map((c) => m.nor[q * 3 + c]);
    const pa = P3(a), pb = P3(b), na = N3(a), nb = N3(b), c = pa.map((v, j) => (v + pb[j]) / 2);
    const off = (n, q) => n.reduce((t, v, j) => t + v * (c[j] - q[j]), 0), oa = off(na, pa), ob = off(nb, pb);
    r.pos.push(...c.map((v, j) => v - 0.6 * (na[j] * oa + nb[j] * ob) / 2));
    const n = na.map((v, j) => v + nb[j]), l = Math.hypot(...n) || 1;
    r.nor.push(...n.map((v) => v / l)); r.uv.push((m.uv[a * 2] + m.uv[b * 2]) / 2, (m.uv[a * 2 + 1] + m.uv[b * 2 + 1]) / 2); r.orig.push(-1);
    const w = new Map(); for (const q of [a, b]) for (const [bn, v] of m.skin[q]) w.set(bn, (w.get(bn) ?? 0) + v / 2);
    const top = [...w].sort((x, y) => y[1] - x[1]).slice(0, 4), s = top.reduce((t, x) => t + x[1], 0);
    r.skin.push(top.map(([bn, v]) => [bn, v / s])); mid.set(k, i);
    return i;
  };
  for (let i = 0; i < m.idx.length; i += 3) { const [a, b, c] = m.idx.slice(i, i + 3), d = half(a, b), e = half(b, c), f = half(c, a); r.idx.push(a, d, f, d, b, e, f, e, c, d, e, f); }
  return r;
}
const conv = (Q) => { const r = new Float32Array(Q.length); for (let i = 0; i < Q.length; i += 3) r.set(out3(Q[i], Q[i + 1], Q[i + 2]), i); return r; };
const bodyCtrl = conv(P), bodyW = Array.from({ length: base.meta.vertexCount }, (_, v) => weightOf([[v, 1]]));
const bodyFaces = Array.from({ length: base.meta.faceCount }, (_, f) => [0, 1, 2, 3].map((k) => [base.faceVerts[f * 4 + k], base.faceUVs[f * 4 + k]]));

function proxy(file) {
  const o = pack(`proxies/${file}`), n = o.meta.vertexCount, ctrl = new Float32Array(n * 3), w = [];
  const s = o.meta.scale.map((r, ax) => (r ? Math.abs(P[r[0] * 3 + ax] - P[r[1] * 3 + ax]) / r[2] : 1));
  for (let i = 0; i < n; i++) {
    const c = [0, 0, 0];
    for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) c[a] += P[o.refs[i * 3 + k] * 3 + a] * o.weights[i * 3 + k];
    ctrl.set(out3(...c.map((v, a) => v + o.offsets[i * 3 + a] * s[a])), i * 3);
    w.push(weightOf([0, 1, 2].map((k) => [o.refs[i * 3 + k], Math.max(0, o.weights[i * 3 + k])])));
  }
  const faces = [];
  for (let f = 0, at = 0; f < o.faceSizes.length; at += o.faceSizes[f++]) faces.push(Array.from({ length: o.faceSizes[f] }, (_, k) => [o.faceVerts[at + k], o.faceUVs[at + k]]));
  return { ctrl, w, faces, uvs: o.uvs, hidden: new Set(o.deleteVerts ?? []) };
}
const build = (p, filter) => mesh(p.ctrl, p.w, filter ? p.faces.filter(filter) : p.faces, p.uvs);

const boneName = (v) => bones[bodyW[v][0][0]].name;
const y = (v) => bodyCtrl[v * 3 + 1];
const wristY = bones.find((b) => b.name === "wrist.L").head[1];
const isHand = (v) => /^(wrist|finger)/.test(boneName(v));
const isFore = (v) => /^lowerarm/.test(boneName(v));
const isHead = (v) => /^(head|neck|spine01|spine02|clavicle)/.test(boneName(v)) && y(v) > HEIGHT * 0.77;
const all = (f, t) => f.every(([v]) => t(v));
const long = proxy("outfit_male_casualsuit02"), tee = proxy("outfit_male_casualsuit04");
/** the suits are one mesh of loose pieces: whatever never comes below the knee is the shirt */
const isShirt = (p) => {
  const up = Array.from({ length: p.w.length }, (_, i) => i), find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (const f of p.faces) for (const [v] of f) up[find(v)] = find(f[0][0]);
  const lowest = new Map();
  up.forEach((_, i) => { const r = find(i); lowest.set(r, Math.min(lowest.get(r) ?? 9, p.ctrl[i * 3 + 1])); });
  return (f) => lowest.get(find(f[0][0])) > 0.5;
};
const body = { ctrl: bodyCtrl, w: bodyW, faces: bodyFaces, uvs: base.uvs };
const shoes = proxy("shoes_shoes02"), hair = proxy("hair_short04"), eyes = proxy("eyes_low-poly"), low = proxy("body_proxy741"), mid = proxy("body_male1591");
const topOf = isShirt(long), teeOf = isShirt(tee);
const parts = {
  head: build(body, (f) => all(f, isHead) && f.some(([v]) => !long.hidden.has(v))),
  hands: build(body, (f) => all(f, (v) => isHand(v) || (isFore(v) && Math.abs(bodyCtrl[v * 3 + 1] - wristY) < 0.05))),
  arms: build(body, (f) => f.some(([v]) => isFore(v) || /^upperarm/.test(boneName(v))) && f.some(([v]) => !tee.hidden.has(v)) && !all(f, isHand)),
  top: finer(build(long, topOf)),
  tee: build(tee, teeOf),
  jeans: build(long, (f) => !topOf(f)),
  shoes: build(shoes), hair: build(hair), eyes: build(eyes), low: build(low), mid: build(mid),
};

/* ---------- write ---------- */
mkdirSync(OUT, { recursive: true });
const head = { height: HEIGHT, bones, parts: {} }, chunks = [];
let at = 0;
const put = (T, a) => { const b = Buffer.from(new T(a).buffer), pad = (4 - (b.length % 4)) % 4; const r = [at, a.length]; chunks.push(b, Buffer.alloc(pad)); at += b.length + pad; return r; };
for (const [name, m] of Object.entries(parts)) {
  const si = [], sw = [];
  for (const s of m.skin) {
    const q = [0, 1, 2, 3].map((k) => Math.round((s[k]?.[1] ?? 0) * 255));
    q[0] += 255 - q.reduce((a, b) => a + b, 0);
    for (let k = 0; k < 4; k++) { si.push(s[k]?.[0] ?? 0); sw.push(q[k]); }
  }
  // positions to 0.05 mm, well inside 16 bits for a person
  head.parts[name] = {
    pos: put(Int16Array, m.pos.map((v) => Math.round(v * 16000))), nor: put(Int8Array, m.nor.map((v) => Math.round(v * 127))),
    uv: put(Uint16Array, m.uv.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 65535))), si: put(Uint8Array, si), sw: put(Uint8Array, sw), idx: put(Uint16Array, m.idx),
  };
  console.log(name, m.orig.length, "verts", m.idx.length / 3, "tris");
}
const h = Buffer.from(JSON.stringify(head)), hp = Buffer.concat([h, Buffer.alloc((4 - (h.length % 4)) % 4, 32)]), len = Buffer.alloc(4);
len.writeUInt32LE(hp.length);
const gz = gzipSync(Buffer.concat([len, hp, ...chunks]), { level: 9 });
writeFileSync(`${OUT}/rider.bin.gz`, gz);
console.log("rider.bin.gz", gz.length, "bones", bones.length);

/* ---------- textures ---------- */
const T = `${A}/textures`;
await sharp(`${T}/outfit_male_casualsuit02.jpg`).resize(1024).webp({ quality: 82 }).toFile(`${OUT}/jeans.webp`);
await sharp(`${T}/outfit_male_casualsuit02_normal.jpg`).resize(1024).webp({ quality: 88 }).toFile(`${OUT}/cloth_n.webp`);
await sharp(`${T}/skin_young_caucasian_male_bare.jpg`).resize(1024).webp({ quality: 84 }).toFile(`${OUT}/skin.webp`);
await sharp(`${T}/outfit_shoes02.jpg`).resize(512).webp({ quality: 80 }).toFile(`${OUT}/shoes.webp`);
await sharp(`${T}/hair_short04.png`).resize(512).webp({ quality: 84 }).toFile(`${OUT}/hair.webp`);
