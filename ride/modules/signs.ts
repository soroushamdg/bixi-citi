/**
 * Two things the tile worker cannot finish by itself (ride/build/buildings.ts):
 *   - lettering: shop names from the tile's records, house numbers and "À LOUER" cards are painted on a canvas and copied
 *     into one atlas the world material reads (KIND.sign);
 *   - ironwork: railings, stringers, turned balusters and lattices arrive as flat panels; a shader cuts the pattern out,
 *     smoothly at any distance, for two triangles a panel. See IRON in ride/build/bld/face.ts.
 */
import * as THREE from "three";
import { KIND, MAT } from "../core/mesh";
import type { ModuleFactory, TileState } from "../core/types";
import { SIGN } from "../build/bld/sign";
import { WORDS } from "../build/signature/words";

/* ---------- ironwork ---------- */

/** coverage of the pattern at uv (metres); x: alpha, y: sideways tilt of the normal, z: how far up (for shade) */
const PATTERN = /* glsl */ `
varying highp vec2 vIU; flat varying vec2 vIK;
float ironBand(float d, float half_, float aa) { return clamp((half_ - d) / aa + 0.5, 0.0, 1.0); }
/** repeated bars; blurs to their average once they are thinner than a pixel */
float ironBars(float x, float period, float half_, float aa) {
  float d = abs(fract(x / period) - 0.5) * period;
  return mix(ironBand(d, half_, aa), min(1.0, 2.0 * half_ / period), smoothstep(0.35, 0.9, aa / period));
}
vec2 iron() {
  float u = vIU.x, v = vIU.y, H = vIK.y, k = vIK.x;
  float ax = max(fwidth(u), 1e-4), ay = max(fwidth(v), 1e-4), a = 0.0, tilt = 0.0;
  if (k < 0.5) return vec2(1.0, 0.0);
  if (k < 1.5) { // square bars between two rails
    a = max(ironBars(u, 0.118, 0.0075, ax) * step(0.09, v), max(ironBand(abs(v - 0.1), 0.014, ay), ironBand(abs(v - (H - 0.02)), 0.022, ay)));
  } else if (k < 2.5) { // the ornate kind: bars, rings under the handrail, pairs of scrolls
    a = max(ironBars(u, 0.13, 0.0075, ax) * step(0.09, v), max(ironBand(abs(v - 0.1), 0.014, ay), ironBand(abs(v - (H - 0.02)), 0.024, ay)));
    a = max(a, ironBand(abs(v - (H - 0.15)), 0.008, ay));
    float p = (fract(u / 0.13) - 0.5) * 0.13; // a bar stands at 0; rings sit between bars
    float q = 0.065 - abs(p), aa = max(ax, ay), fade = 1.0 - smoothstep(0.02, 0.06, aa);
    a = max(a, fade * ironBand(abs(length(vec2(q, v - (H - 0.092))) - 0.045), 0.006, aa));
    float P = (fract(u / 0.52) - 0.5) * 0.52, c = 0.47 * H;
    vec2 s = vec2(abs(P) - 0.062, abs(v - c) - 0.085);
    float r = length(s), t = atan(s.y, s.x);
    a = max(a, fade * step(abs(P), 0.14) * max(ironBand(abs(r - 0.062), 0.007, aa), ironBand(abs(r - 0.026 - 0.006 * t), 0.006, aa)));
  } else if (k < 3.5) { // turned wooden balusters
    float x = (fract(u / 0.155) - 0.5) * 0.155, y = clamp((v - 0.1) / (H - 0.2), 0.0, 1.0);
    float w = 0.017 + 0.021 * pow(max(0.0, sin(3.1416 * pow(y, 0.62))), 2.0) * (1.0 - 0.45 * y);
    w = mix(w, 0.036, step(abs(y - 0.5), 0.5) * (step(y, 0.07) + step(0.93, y)));
    w += 0.008 * (smoothstep(0.02, 0.0, abs(y - 0.13)) + smoothstep(0.02, 0.0, abs(y - 0.8)));
    a = mix(ironBand(abs(x), w, ax), min(1.0, 2.0 * w / 0.155), smoothstep(0.35, 0.9, ax / 0.155));
    tilt = clamp(x / w, -1.0, 1.0) * 0.8;
    float r = max(ironBand(abs(v - 0.07), 0.034, ay), ironBand(abs(v - (H - 0.035)), 0.04, ay));
    if (r > a) tilt = 0.0;
    a = max(a, r);
  } else if (k < 4.5) { // garden lattice
    a = max(ironBars(u + v, 0.12, 0.014, ax + ay), ironBars(u - v, 0.12, 0.014, ax + ay));
    a = max(a, max(ironBand(abs(v - 0.04), 0.04, ay), ironBand(abs(v - (H - 0.04)), 0.04, ay)));
  } else if (k < 5.5) { // upright boards with gaps, a flat rail on top
    a = ironBars(u, 0.128, 0.05, ax) * step(0.05, v) * step(v, H - 0.05);
    a = max(a, max(ironBand(abs(v - 0.09), 0.045, ay), ironBand(abs(v - (H - 0.03)), 0.034, ay)));
  } else if (k < 6.5) { // cut-out frieze under a porch roof
    float x = (fract(u / 0.3) - 0.5) * 0.3, aa = max(ax, ay), e = 0.2 * sqrt(max(0.0, 1.0 - pow(abs(x) / 0.15, 2.0)));
    a = ironBand(-(v - e), 0.0, aa);
    a *= 1.0 - ironBand(length(vec2(abs(x) - 0.15, v - 0.235)), 0.028, aa);
    a = max(a, ironBand(abs(v - (H - 0.02)), 0.025, ay));
  } else if (k < 7.5) { // cresting on a mansard
    float x = (fract(u / 0.2) - 0.5) * 0.2, aa = max(ax, ay);
    a = max(ironBars(u, 0.2, 0.008, ax), ironBand(abs(v - 0.03), 0.014, ay));
    a = max(a, ironBand(abs(length(vec2(abs(x) - 0.052, v - 0.15)) - 0.045), 0.008, aa));
    a = max(a, ironBand(abs(x) + abs(v - (H - 0.06)) * 0.45, 0.02, aa));
    a = max(a, ironBand(abs(v - 0.24), 0.01, ay));
  } else if (k < 8.5) { a = max(ironBars(u, 0.05, 0.004, ax), ironBars(v, 0.05, 0.004, ay)); }
  else a = max(0.3, max(ironBand(abs(v - (H - 0.02)), 0.024, ay), ironBars(u, 1.5, 0.02, ax)));
  return vec2(a, tilt);
}
`;
const VERT = (s: string) => s.replace("#include <common>", "#include <common>\nattribute vec4 mat; varying highp vec2 vIU; flat varying vec2 vIK;")
  .replace("#include <begin_vertex>", "#include <begin_vertex>\nvIU = uv; vIK = vec2(mat.w, mat.z * 0.01);");

function ironMaterials(ctx: { light: { setup<T extends THREE.Material>(m: T): T } }) {
  // blended, so a railing dissolves into the right shade of grey far away; still writes depth where it is solid
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, side: THREE.DoubleSide, transparent: true });
  m.name = "ironwork";
  m.onBeforeCompile = (s) => {
    s.vertexShader = VERT(s.vertexShader);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\n${PATTERN}`)
      .replace("#include <color_fragment>", `vec2 ir = iron();
        if (ir.x < 0.04) discard;
        diffuseColor = vec4(pow(max(vColor.rgb, vec3(0.0)), vec3(2.2)), ir.x);`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        { vec3 along = normalize(dFdx(vViewPosition) * dFdy(vIU.y) - dFdy(vViewPosition) * dFdx(vIU.y)); if (dot(along, along) > 0.5) normal = normalize(normal + along * ir.y * sign(dFdx(vIU.x) + 1e-9) * -1.0); }`);
  };
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  depth.onBeforeCompile = (s) => {
    s.vertexShader = VERT(s.vertexShader);
    // shadow texels are wider than the bars: let a dither pass the right share of light, the soft filter evens it out
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\n${PATTERN}`)
      .replace("#include <map_fragment>", "#include <map_fragment>\nif (iron().x < 0.08 + 0.9 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;");
  };
  return { m: ctx.light.setup(m), depth };
}

/* ---------- lettering ---------- */

const ROW = 48, W = 2048;
type Font = { css: (px: number) => string; caps?: boolean; title?: boolean; space?: number; size: number };
/** six hands: bold sans, book serif, script, tall poster capitals, wide display, spaced capitals */
function fonts(): Font[] {
  const v = (n: string, alt: string) => { const s = getComputedStyle(document.body).getPropertyValue(n).trim(); return s ? `${s}, ${alt}` : alt; };
  const sans = v("--font-geist", `"Helvetica Neue", Helvetica, Arial, "Liberation Sans", sans-serif`), wide = v("--font-unbounded", `"Arial Black", "Helvetica Neue", Arial, sans-serif`);
  const serif = `Georgia, "Times New Roman", "Liberation Serif", "DejaVu Serif", serif`;
  return [
    { css: (p) => `700 ${p}px ${sans}`, size: 0.66 },
    { css: (p) => `600 ${p}px ${serif}`, title: true, size: 0.68 },
    { css: (p) => `italic 700 ${p}px "Snell Roundhand", "Segoe Script", "Brush Script MT", "Apple Chancery", "URW Chancery L", ${serif}`, title: true, size: 0.74 },
    { css: (p) => `800 ${p}px "Oswald", "Arial Narrow", "Avenir Next Condensed", "Roboto Condensed", "Liberation Sans Narrow", ${sans}`, caps: true, size: 0.8 },
    { css: (p) => `600 ${p}px ${wide}`, size: 0.52 },
    { css: (p) => `700 ${p}px ${serif}`, caps: true, space: 0.14, size: 0.54 },
  ];
}
/** records shout in capitals; signwriters do not always */
const SMALL = new Set(["de", "du", "des", "la", "le", "les", "et", "au", "aux", "en", "à", "of", "the", "and", "chez", "d'", "l'"]);
export function titleCase(s: string): string {
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().split(/(\s+)/).map((w, i) => (i && SMALL.has(w) ? w : w.replace(/^((?:[dl]['’])?)(\p{L})/u, (_, a: string, c: string) => (i ? a : a.toUpperCase()) + c.toUpperCase()).replace(/-(\p{L})/gu, (_, c: string) => `-${c.toUpperCase()}`))).join("");
}
/** legal suffixes and bracketed remarks never make it onto the board */
export const boardName = (s: string) => s.replace(/\s*\(.*?\)\s*/g, " ").replace(/[\s,]+(inc|ltée|ltee|ltd|enr|s\.?e\.?n\.?c\.?)\.?$/i, "").replace(/\s+/g, " ").trim();

const css = (c: number) => `#${c.toString(16).padStart(6, "0")}`;

interface Slot { x: number; y: number; w: number }
interface Job { t: TileState; S: Float32Array; at: number; names: Map<number | string, Slot>; row: number; rows: number; x: number; y: number; canvas: OffscreenCanvas | HTMLCanvasElement; g: CanvasRenderingContext2D }

export const createSigns: ModuleFactory = (ctx) => {
  const { m: ironMat, depth: ironDepth } = ironMaterials(ctx);
  const root = new THREE.Group();
  root.name = "signs";
  ctx.scene.add(root);
  const holds = new Map<string, { group: THREE.Group; row: number; rows: number }>();
  let F: Font[] = [];

  /* the atlas: whole rows belong to a tile and come back when it leaves; the first two rows are shared */
  const H = ctx.q.level === "low" || ctx.q.mobile ? 2048 : 4096, ROWS = Math.floor(H / ROW), taken = new Uint8Array(ROWS), KEEP = 2;
  const atlas = new THREE.DataTexture(null, W, H, THREE.RGBAFormat);
  atlas.colorSpace = THREE.SRGBColorSpace; atlas.generateMipmaps = true; atlas.minFilter = THREE.LinearMipmapLinearFilter; atlas.magFilter = THREE.LinearFilter; atlas.anisotropy = 8;
  atlas.source.dataReady = false; atlas.needsUpdate = true;
  const canvasOf = (h: number) => { const c = typeof OffscreenCanvas === "undefined" ? document.createElement("canvas") : new OffscreenCanvas(W, h); c.width = W; c.height = h; return c; };
  /** canvas rows run down, texture rows up: row r of a batch lands at the matching height */
  const upload = (c: OffscreenCanvas | HTMLCanvasElement, row: number) => {
    const t = new THREE.CanvasTexture(c as HTMLCanvasElement);
    t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.generateMipmaps = false;
    ctx.renderer.copyTextureToTexture(t, atlas, null, new THREE.Vector2(0, row * ROW));
    t.dispose();
  };
  const rows = (n: number): number => {
    for (let r = KEEP; r + n <= ROWS; r++) { let k = 0; while (k < n && !taken[r + k]) k++; if (k === n) { taken.fill(1, r, r + n); return r; } r += k; }
    return -1;
  };

  const letters = (g: CanvasRenderingContext2D, text: string, f: Font, x: number, y: number, w: number, h: number, ink: string, board: string) => {
    g.fillStyle = board; g.fillRect(x, y, w, h);
    const s = f.caps ? text.toUpperCase() : f.title ? titleCase(text) : text;
    let px = Math.round(h * f.size);
    const pad = h * 0.3, room = w - pad * 2;
    g.font = f.css(px); (g as unknown as { letterSpacing: string }).letterSpacing = f.space ? `${(px * f.space).toFixed(1)}px` : "0px";
    let m = g.measureText(s).width;
    // first set the letters a little tighter, then smaller
    const tight = Math.max(0.78, Math.min(1, room / m));
    if (m * tight > room) { px = Math.max(9, px * (room / (m * tight))); g.font = f.css(px); m = g.measureText(s).width; }
    const k = Math.min(tight, room / m);
    g.save();
    g.translate(x + w / 2, y + h * 0.53); g.scale(k, 1);
    g.fillStyle = ink; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(s, 0, 0);
    g.restore();
  };

  /* shared: digits on enamel plates, digits cut in stone, the letting card */
  const digit = (d: number, stone: boolean): Slot => ({ x: d * 36 + 2 + (stone ? 400 : 0), y: 0, w: 32 }), card: Slot = { x: 820, y: 0, w: 230 };
  const shared = () => {
    const c = canvasOf(ROW * KEEP), g = c.getContext("2d") as CanvasRenderingContext2D;
    g.clearRect(0, 0, W, ROW * KEEP);
    for (const stone of [false, true]) for (let d = 0; d < 10; d++) {
      const s = digit(d, stone);
      if (!stone) { g.fillStyle = "#1a2228"; g.fillRect(s.x - 2, 0, 36, ROW * KEEP); }
      g.fillStyle = stone ? "#0c0c0d" : "#f6f4ee"; g.font = F[stone ? 1 : 0].css(74); g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(String(d), s.x + 16, ROW * KEEP * 0.53, 30);
    }
    letters(g, "À LOUER", F[0], card.x, 0, card.w, ROW * KEEP, "#faf6ee", "#ce4e1a");
    upload(c, 0);
  };

  const queue: Job[] = [];
  const blade = (S: Float32Array, i: number) => S[i + 5] / S[i + 6] < 2.2;
  /** one strip of the atlas per text and shape: shop names by building and shop, the words of hand-made fronts by index, style and colours */
  const key = (S: Float32Array, i: number) => (S[i + 7] === 3 ? `w${S[i + 9]}|${S[i + 10]}|${S[i + 11]}|${S[i + 12]}|${Math.round((S[i + 5] / S[i + 6]) * 4)}` : S[i + 8] * 128 + S[i + 9] * 2 + (blade(S, i) ? 1 : 0));
  const lettered = (S: Float32Array, i: number) => S[i + 7] === 0 || S[i + 7] === 3;
  const begin = (t: TileState) => {
    const S = t.built!.extra["signs"] as Float32Array | undefined;
    if (!S?.length) return;
    // measure the boards first: how many rows do they need?
    let x = 0, n = 1;
    const seen = new Set<number | string>();
    for (let i = 0; i < S.length; i += SIGN) {
      if (!lettered(S, i)) continue;
      const k = key(S, i);
      if (seen.has(k)) continue;
      seen.add(k);
      const w = widthOf(S[i + 5], S[i + 6]);
      if (x + w + 4 > W) { x = 0; n++; }
      x += w + 4;
    }
    if (!seen.size) n = 0;
    const row = n ? rows(n) : 0, c = canvasOf(Math.max(1, n) * ROW);
    queue.push({ t, S, at: 0, names: new Map(), row, rows: row < 0 ? 0 : n, x: 0, y: 0, canvas: c, g: c.getContext("2d") as CanvasRenderingContext2D });
  };
  const widthOf = (w: number, h: number) => Math.min(620, Math.max(48, Math.round((ROW * w) / h)));

  /** paint until the time is up; true when the tile is finished */
  const work = (j: Job, until: number): boolean => {
    const { S, g, t } = j;
    for (; j.at < S.length; j.at += SIGN) {
      if (performance.now() > until) return false;
      const i = j.at;
      if (!lettered(S, i) || j.row < 0) continue;
      const w = S[i + 5], h = S[i + 6], k = key(S, i);
      if (j.names.has(k)) continue;
      const name = S[i + 7] === 3 ? WORDS[S[i + 9]] : boardName(t.data.bld[S[i + 8]]?.sh?.[S[i + 9]]?.[4] ?? ""), pw = widthOf(w, h);
      if (j.x + pw + 4 > W) { j.x = 0; j.y++; }
      const ink = css(S[i + 11]), board = css(S[i + 12]), y = j.y * ROW;
      g.fillStyle = board; g.fillRect(j.x, y, pw + 4, ROW);
      if (name) letters(g, name, F[S[i + 10]] ?? F[0], j.x + 2, y, pw, ROW, ink, board);
      j.names.set(k, { x: j.x + 2, y: j.row * ROW + y, w: pw });
      j.x += pw + 4;
    }
    if (j.rows) upload(j.canvas, j.row);
    finish(j);
    return true;
  };

  const finish = ({ t, S, names, row, rows: n }: Job) => {
    const P: number[] = [], N: number[] = [], T: number[] = [], C: number[] = [], M: number[] = [], I: number[] = [];
    const quad = (i: number, a: number, b: number, s: Slot | null, sh: number, night: number, tint: number) => {
      const x = S[i], y = S[i + 1], z = S[i + 2], ax = S[i + 3], az = S[i + 4], h = S[i + 6], o = P.length / 3;
      for (const [q, r] of [[a, 0], [b, 0], [b, 1], [a, 1]]) {
        P.push(x + ax * q, y + h * r, z + az * q); N.push(-az * 127, 0, ax * 127, 0);
        T.push(s ? (s.x + (q === a ? 0.5 : s.w - 0.5)) / W : 0, s ? (s.y + (r ? 0.5 : sh - 0.5)) / H : 0);
        C.push(tint >> 16, (tint >> 8) & 255, tint & 255, 255); M.push(MAT.woodPaint, s ? KIND.sign : KIND.solid, 0, s ? Math.round(night * 255) : 0);
      }
      I.push(o, o + 1, o + 2, o, o + 2, o + 3);
    };
    for (let i = 0; i < S.length; i += SIGN) {
      const kind = S[i + 7], w = S[i + 5], h = S[i + 6], tint = S[i + 12];
      if (kind === 0 || kind === 3) quad(i, 0, w, names.get(key(S, i)) ?? null, ROW, S[i + 13], tint);
      else if (kind === 2) quad(i, 0, w, card, ROW * KEEP, 0, tint);
      else {
        const s = String(S[i + 9]), dw = Math.min(h * 0.36, (w / s.length) * 0.98), x0 = (w - dw * s.length) / 2, stone = S[i + 10] === 1;
        for (let d = 0; d < s.length; d++) quad(i, x0 + d * dw, x0 + (d + 1) * dw, digit(+s[d], stone), ROW * KEEP, S[i + 13], tint);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(N), 4, true));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(T), 2)); g.setAttribute("color", new THREE.BufferAttribute(new Uint8Array(C), 4, true));
    g.setAttribute("mat", new THREE.BufferAttribute(new Uint8Array(M), 4)); g.setIndex(I);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, ctx.worldMaterial), hold = holds.get(t.key);
    if (!hold) { g.dispose(); if (n) taken.fill(0, row, row + n); return; }
    m.name = `signs@${t.key}`; m.receiveShadow = true; m.matrixAutoUpdate = false;
    hold.row = row; hold.rows = n;
    hold.group.add(m); hold.group.updateMatrixWorld(true);
  };

  const drop = (k: string) => {
    const i = queue.findIndex((j) => j.t.key === k);
    if (i >= 0) { const [j] = queue.splice(i, 1); if (j.rows) taken.fill(0, j.row, j.row + j.rows); }
    const h = holds.get(k);
    if (!h) return;
    if (h.rows) taken.fill(0, h.row, h.row + h.rows);
    for (const c of h.group.children) (c as THREE.Mesh).geometry.dispose();
    root.remove(h.group);
    holds.delete(k);
  };

  const add = (t: TileState) => {
    drop(t.key);
    if (t.lod !== 0 || !t.built) return;
    const group = new THREE.Group(), X = t.built.extra;
    group.position.set(t.u * 200, 0, -t.w * 200); group.matrixAutoUpdate = false; group.updateMatrix(); group.updateMatrixWorld(true);
    root.add(group);
    holds.set(t.key, { group, row: 0, rows: 0 });
    if (X["iron.i"]) {
      const g = new THREE.BufferGeometry(), n = X["iron.n"] as Uint8Array;
      g.setAttribute("position", new THREE.BufferAttribute(X["iron.p"] as Float32Array, 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(n.buffer, n.byteOffset, n.length), 4, true));
      g.setAttribute("uv", new THREE.BufferAttribute(X["iron.t"] as Float32Array, 2)); g.setAttribute("color", new THREE.BufferAttribute(X["iron.c"] as Uint8Array, 4, true));
      g.setAttribute("mat", new THREE.BufferAttribute(X["iron.m"] as Uint8Array, 4)); g.setIndex(new THREE.BufferAttribute(X["iron.i"] as Uint32Array, 1));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, ironMat);
      m.name = `iron@${t.key}`; m.castShadow = m.receiveShadow = true; m.customDepthMaterial = ironDepth; m.matrixAutoUpdate = false;
      group.add(m); group.updateMatrixWorld(true);
    }
    if (F.length) begin(t);
  };

  return {
    name: "signs",
    async init(progress) {
      const f = fonts();
      try { await Promise.all(f.map((q) => document.fonts.load(q.css(32), "ÀÉabc"))); } catch { /* the fallback will do */ }
      F = f;
      const slot = ctx.worldMaterial.userData.signAtlas as { value: THREE.Texture } | undefined;
      if (slot) slot.value = atlas;
      ctx.renderer.initTexture(atlas);
      shared();
      // tiles that came before the fonts
      for (const t of ctx.world.tiles()) if (t.lod === 0 && t.built && holds.has(t.key)) begin(t);
      progress(1);
    },
    onTile: add,
    offTile: (t) => drop(t.key),
    update() {
      const j = queue[0];
      if (j && work(j, performance.now() + 1.5)) queue.shift();
    },
    dispose() {
      for (const k of [...holds.keys()]) drop(k);
      ctx.scene.remove(root); atlas.dispose(); ironMat.dispose(); ironDepth.dispose();
    },
  };
};
