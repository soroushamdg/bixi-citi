/**
 * The world material: one MeshStandardMaterial for everything MeshWriter bakes. Layers come from
 * public/ride/tex (scripts/ride/textures.mjs); KINDs are explained in ride/core/mesh.ts.
 * `userData.signAtlas.value` takes the runtime sign atlas.
 */
import * as THREE from "three";
import { TRADES, type Trade } from "@/lib/ride/format";
import type { RideCtx } from "../core/types";
import { WORLD_F0, WORLD_FRAG, WORLD_PARS, WORLD_VERT, WORLD_VERT_PARS } from "../shaders/world";
import type { Shader } from "../shaders/common";

interface LayerFile { name: string; m: number; hi: boolean; i: number; rgb: [number, number, number] }

/** per layer: snow that stays, tone variation, stains, second copy, roughness scale */
const LOOK: Record<string, [snow: number, vary: number, stain: number, twin: 0 | 1, rough?: number]> = {
  brickRed: [0.8, 0.34, 0.16, 0], brickBrown: [0.8, 0.34, 0.16, 0], brickBuff: [0.8, 0.28, 0.22, 0], brickPainted: [0.8, 0.12, 0.2, 0],
  greystone: [0.9, 0.24, 0.42, 0], limestone: [0.9, 0.22, 0.38, 0], concrete: [0.9, 0.24, 0.4, 0], stucco: [0.8, 0.12, 0.28, 0],
  asphalt: [0.16, 0.3, 0, 1], asphaltWorn: [0.18, 0.34, 0, 0], sidewalk: [0.58, 0.24, 0.2, 0], paver: [0.55, 0.22, 0, 0], cobble: [0.34, 0.2, 0, 0],
  gravel: [0.95, 0.24, 0, 1], grass: [1.1, 0.42, 0, 1], soil: [1.05, 0.34, 0, 1], roofTar: [1.1, 0.34, 0, 1], slate: [0.85, 0.24, 0, 0], metalSheet: [0.9, 0.14, 0.25, 0],
  metalPaint: [0.3, 0.05, 0, 0], wood: [0.9, 0.3, 0.2, 0], woodPaint: [0.8, 0.1, 0.12, 0], copper: [0.8, 0.26, 0.2, 0], granite: [0.6, 0.16, 0.12, 0], leaves: [1.1, 0.32, 0, 1],
  forest: [1.1, 0.36, 0, 1], sand: [1, 0.22, 0, 1], rubber: [0.12, 0.1, 0, 0], plain: [0.7, 0.03, 0, 0], tiles: [0.6, 0.06, 0.1, 0], panel: [0.7, 0.08, 0.14, 0], rock: [0.95, 0.34, 0.3, 1],
};

/** how a shop is fitted out: 0 shelves, 1 tables and pendants, 2 clothes and dummies, 3 counters, 4 papered over */
const FIT: Partial<Record<Trade, [number, number, number, number, number, number]>> = {
  // r, g, b of the goods, fitting, opens, closes (hours)
  cafe: [0.45, 0.28, 0.16, 1, 7, 19], restaurant: [0.5, 0.2, 0.13, 1, 11, 23], bar: [0.4, 0.16, 0.1, 1, 15, 27], bakery: [0.62, 0.4, 0.2, 0, 7, 18.5], bagel: [0.66, 0.46, 0.24, 0, 0, 24],
  grocery: [0.4, 0.5, 0.2, 0, 8, 21], depanneur: [0.7, 0.35, 0.2, 0, 7, 23], pharmacy: [0.45, 0.6, 0.65, 0, 8, 22], clothes: [0.4, 0.36, 0.4, 2, 10, 18.5], shoes: [0.32, 0.22, 0.16, 0, 10, 18.5],
  books: [0.45, 0.28, 0.2, 0, 10, 20], records: [0.3, 0.26, 0.34, 0, 11, 20], hair: [0.55, 0.45, 0.5, 3, 9, 19], florist: [0.3, 0.55, 0.25, 0, 9, 18.5], hardware: [0.5, 0.36, 0.18, 0, 8, 18.5],
  bike: [0.25, 0.4, 0.5, 0, 10, 18.5], bank: [0.35, 0.45, 0.55, 3, 9, 17], clinic: [0.6, 0.68, 0.7, 3, 8, 18.5], gallery: [0.7, 0.7, 0.68, 3, 11, 18.5], antiques: [0.42, 0.27, 0.15, 0, 11, 18],
  laundry: [0.6, 0.66, 0.72, 3, 7, 22], optician: [0.6, 0.62, 0.66, 0, 9, 18.5], toys: [0.65, 0.4, 0.25, 0, 10, 18.5], gym: [0.3, 0.32, 0.36, 3, 6, 23], office: [0.5, 0.52, 0.55, 3, 8, 18.5],
  hotel: [0.5, 0.36, 0.22, 1, 0, 24], theatre: [0.45, 0.1, 0.1, 3, 17, 24], fastfood: [0.6, 0.25, 0.12, 1, 10, 27], icecream: [0.7, 0.55, 0.55, 1, 11, 22], butcher: [0.55, 0.2, 0.17, 0, 9, 18.5],
  cheese: [0.68, 0.55, 0.28, 0, 9, 18.5], fish: [0.45, 0.55, 0.6, 0, 9, 18.5], tattoo: [0.2, 0.2, 0.22, 3, 12, 20], electronics: [0.3, 0.36, 0.46, 0, 10, 20], furniture: [0.45, 0.33, 0.22, 0, 10, 18.5],
  vacant: [0.4, 0.38, 0.34, 4, 0, 0], other: [0.45, 0.4, 0.36, 0, 9, 18.5],
};
/** share of homes with a light on, by hour */
const HOMES = [0.3, 0.16, 0.08, 0.05, 0.05, 0.1, 0.24, 0.32, 0.2, 0.1, 0.07, 0.06, 0.06, 0.06, 0.06, 0.08, 0.16, 0.38, 0.55, 0.64, 0.68, 0.68, 0.6, 0.46, 0.3];
const OFFICES = [0.1, 0.07, 0.05, 0.05, 0.05, 0.08, 0.2, 0.45, 0.65, 0.7, 0.7, 0.7, 0.7, 0.7, 0.7, 0.7, 0.68, 0.6, 0.46, 0.36, 0.28, 0.22, 0.17, 0.13, 0.1];
const at = (t: number[], h: number) => { const i = Math.floor(h), f = h - i; return t[i] * (1 - f) + t[Math.min(24, i + 1)] * f; };

/** fill one level of a texture array straight from decoded images, then let the GPU make the rest */
async function loadArray(renderer: THREE.WebGLRenderer, urls: Array<string | [number, number, number]>, size: number, srgb: boolean, aniso: number, tick: () => void) {
  const gl = renderer.getContext() as WebGL2RenderingContext, t = new THREE.DataArrayTexture(null, size, size, urls.length);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso;
  t.needsUpdate = true;
  t.source.dataReady = false; // three only allocates it; the pictures are sent below
  renderer.initTexture(t);
  const tex = (renderer.properties.get(t) as { __webglTexture: WebGLTexture }).__webglTexture;
  const bind = () => {
    renderer.state.activeTexture(gl.TEXTURE0); renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    // through three, which remembers these and would skip setting them back for its own textures
    const s = renderer.state;
    s.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); s.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); s.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    s.pixelStorei(gl.UNPACK_ALIGNMENT, 4); s.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); s.pixelStorei(gl.UNPACK_IMAGE_HEIGHT, 0);
  };
  await Promise.all(urls.map(async (u, z) => {
    let img: ImageBitmap | null = null;
    if (typeof u === "string") try {
      const r = await fetch(u);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      img = await createImageBitmap(await r.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    } catch (e) { console.warn(`texture ${u}: ${e}`); }
    bind();
    if (img && img.width === size) gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, z, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, img);
    else {
      // a missing or unreadable file (no AVIF): the layer's flat colour still makes a city
      const c = typeof u === "string" ? [128, 128, 215] : u, d = new Uint8Array(size * size * 4);
      for (let i = 0; i < d.length; i += 4) { d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; }
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, z, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, d);
    }
    img?.close();
    tick();
  }));
  bind();
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  renderer.state.unbindTexture();
  return t;
}

export async function createWorldMaterial(ctx: Omit<RideCtx, "worldMaterial">, progress: (p: number) => void): Promise<THREE.Material> {
  const { renderer } = ctx, low = ctx.q.level === "low", dir = `/ride/tex/${low ? "lo" : "hi"}`;
  const list = await fetch("/ride/tex/index.json");
  if (!list.ok) throw new Error(`textures: HTTP ${list.status}`);
  const layers = await list.json() as LayerFile[];
  let n = 0;
  const tick = () => progress(++n / (layers.length * 2)), aniso = Math.min(low ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
  const set = (hi: boolean) => layers.filter((l) => l.hi === hi).sort((a, b) => a.i - b.i).map((l) => `${dir}/${l.name}_c.avif`);
  const [hi, lo, nrm] = await Promise.all([
    loadArray(renderer, set(true), low ? 512 : 1024, true, aniso, tick),
    loadArray(renderer, set(false), low ? 256 : 512, true, aniso, tick),
    loadArray(renderer, layers.map((l) => `${dir}/${l.name}_n.avif`), low ? 256 : 512, false, Math.min(4, aniso), tick),
  ]);
  const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 0]), 1, 1); blank.needsUpdate = true;
  const signAtlas = { value: blank as THREE.Texture };
  const trades = Array.from({ length: 40 }, () => new THREE.Vector4());
  const lit = new THREE.Vector4(), day = new THREE.Vector3();
  const U = {
    uHi: { value: hi }, uLo: { value: lo }, uNrm: { value: nrm }, uSign: signAtlas, uTrade: { value: trades }, uLit: { value: lit }, uDay: { value: day },
    uLayer: { value: layers.map((l) => new THREE.Vector4(1 / l.m, l.i + (l.hi ? 64 : 0), LOOK[l.name][0], LOOK[l.name][1])) },
    uLayer2: { value: layers.map((l) => new THREE.Vector4(LOOK[l.name][4] ?? 1, LOOK[l.name][2], LOOK[l.name][3], 0)) },
  };
  const m = new THREE.MeshStandardMaterial({ name: "world", roughness: 0.9 });
  // walls are single sheets in places: let both sides hold the sun back
  m.shadowSide = THREE.DoubleSide;
  m.userData.signAtlas = signAtlas;
  const key = () => "ride-world";
  m.customProgramCacheKey = key;
  m.onBeforeCompile = (s: Shader) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${WORLD_VERT_PARS}`).replace("#include <project_vertex>", `#include <project_vertex>\n${WORLD_VERT}`);
    s.fragmentShader = s.fragmentShader.replace("#include <clipping_planes_pars_fragment>", `#include <clipping_planes_pars_fragment>\n${WORLD_PARS}`)
      .replace("#include <normal_fragment_maps>", WORLD_FRAG)
      .replace("#include <lights_physical_fragment>", `#include <lights_physical_fragment>\n${WORLD_F0}`);
  };
  ctx.light.setup(m);
  let stamp = "";
  m.onBeforeRender = () => {
    const h = ctx.clock.minute / 60, season = ctx.season(), k = `${Math.round(ctx.clock.minute)}${season}`;
    const sh = (ctx.light as unknown as { uniforms: { rideSH: { value: THREE.Vector3[] } } }).uniforms.rideSH.value;
    // light falling on an upright pane from the sky, a third more for what the sun adds in most rooms
    day.copy(sh[0]).multiplyScalar(1.35);
    if (k === stamp) return;
    stamp = k;
    lit.set(at(HOMES, h), at(OFFICES, h), season === "autumn" ? 1 : 0, season === "summer" ? 1 : 0);
    TRADES.forEach((t, i) => {
      const f = FIT[t] ?? FIT.other!, open = (h >= f[4] && h < f[5]) || h + 24 < f[5];
      trades[i].set(f[0], f[1], f[2], f[3] + (open ? 0.5 : 0));
    });
  };
  m.addEventListener("dispose", () => { hi.dispose(); lo.dispose(); nrm.dispose(); blank.dispose(); });
  return m;
}
