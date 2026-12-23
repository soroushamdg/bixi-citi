/**
 * Everything beyond the streamed tiles, at true scale out to the horizon: blocks of buildings, land, water, bridges, lights.
 * Data from ride/far/bake.mts, unpacked in ride/far/far.worker.ts after the first frame.
 *
 * A mask with one value per tile says how much of the distance still shows there: it goes only once the tile is drawn, and is
 * back before the tile is dropped, so there is never a hole. Near blocks (fine) hand over to far ones (coarse) at a radius that
 * grows only as fast as the fine ones arrive.
 */
import * as THREE from "three";
import { RIDE_TILE, RIDE_TILES } from "@/lib/ride/geo";
import { MAT } from "../core/mesh";
import { geometryOf } from "../core/world";
import type { ModuleFactory, RideModule, TileState } from "../core/types";
import type { LightCore } from "./light";
import type { FarAsk, FarChunk, FarReply } from "../far/far.worker";
import { TREE } from "@/lib/ride/format";
import { dress } from "../trees/forest";
import { CHUNK, HIGH, NU, NW, type FarTrees } from "../far/format";
import { DITHER, FRONT_PARS, HAZE_PARS, HIGH_PARS, LAND_FRAG, LAND_PARS, ROOF_PARS, SKY_PARS, SQUEEZE, treeFrag, TREE_VERT, WATER_PARS } from "../far/shader";
import { after, LIT, swap, worldVariant } from "../far/material";
import { PARS, type Shader } from "../shaders/common";

export interface FarApi {
  /** resolves when the city stands to the horizon */
  whole: Promise<void>;
  /** how thick the air is against the ride's own, 1 = same (the map thins it) */
  haze: number;
  /** 1 while the city is seen from above */
  above: number;
}
const R_FINE = { low: 1200, standard: 1700, high: 2300, film: 3200 }, STEPS = { low: 0, standard: 9, high: 12, film: 13 }, BAND = 180;
/** from above there is no street to draw, so the near blocks may reach farther */
const R_MAP = { low: 2200, standard: 4000, high: 5000, film: 8000 };
/** places in the world material (shaders/world.ts) where the distance adds its own */
const GOODS = "/** goods on boards;", LAYER = "int layer = int(wMat.x + 0.5);";
const AIR = "gl_FragColor.rgb = rideAir(max(gl_FragColor.rgb, vec3(0.0)), vRideW);";

export const createFar: ModuleFactory = (ctx) => {
  const { scene, world, camera, renderer } = ctx, light = ctx.light as LightCore;
  const root = new THREE.Group(); root.name = "far"; scene.add(root);
  const tex = (d: Uint8Array | null, w: number, h: number) => { const t = new THREE.DataTexture(d, w, h, THREE.RedFormat); t.needsUpdate = true; t.unpackAlignment = 1; return t; };
  const blank = tex(new Uint8Array(1), 1, 1), empty = tex(new Uint8Array([200]), 1, 1);
  const shown = new Uint8Array(NU * NW).fill(255), value = new Float32Array(NU * NW).fill(1), want = new Float32Array(NU * NW).fill(1), mask = tex(shown, NU, NW);
  const U = {
    farMask: { value: mask }, farHigh: { value: blank as THREE.Texture }, farSteps: { value: 0 }, farNear: { value: empty as THREE.Texture }, farWide: { value: empty as THREE.Texture },
    farSeason: { value: new THREE.Vector4() }, farRing: { value: new THREE.Vector2(0, 1) },
  };
  /** the sky's own table and sun, for what water mirrors */
  const skyU = () => ((scene.getObjectByName("sky") as THREE.Mesh | undefined)?.material as THREE.ShaderMaterial | undefined)?.uniforms ?? {};
  /** the streets' shadow maps end before this begins: without them the card reads four textures less, and it has only sixteen */
  const ALONE = "float farAlone(highp vec3 w, vec3 n) { return 1.0; }";
  const pars = `${DITHER}${HIGH_PARS}${ALONE}`;
  const SHADE = "if (rideNL > 0.0) rideShade = rideSunShadow(";
  const more = (f: (s: Shader) => void) => (s: Shader) => { Object.assign(s.uniforms, U, skyU()); f(s); };

  /* ---------- buildings ---------- */
  // flat roofs, on the streets' own houses too, so that near and far agree; the far ones put a row's lots in place of `lot`
  after(ctx.worldMaterial as THREE.MeshStandardMaterial, "roofs", (s) => {
    s.fragmentShader = swap(swap(s.fragmentShader, GOODS, `${ROOF_PARS}\n${GOODS}`), LAYER, `${LAYER}\n    if (layer == ${MAT.roofTar} && flatG && kind == 0 && rnd > 0.5) { float lot = rnd; alb = farRoof(tex, lot, uv, px, ro); }`);
  });
  const wallMat = (fine: boolean) => worldVariant(ctx, fine ? "far-fine" : "far-coarse", more((s) => {
      s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nattribute vec2 tile;\nuniform sampler2D farMask;\nflat varying vec3 vFar;`);
      const end = s.vertexShader.lastIndexOf("}");
      s.vertexShader = `${s.vertexShader.slice(0, end)}
        vFar = vec3(1.0, tile.y * 0.1, 0.0);
        float id = tile.x < -0.5 ? -1.0 - tile.x : tile.x; vFar.z = float(tile.x < -0.5);
        if (id > 0.5) { int i = int(id) - 1; vFar.x = texelFetch(farMask, ivec2(i % ${NU}, i / ${NU}), 0).r; }
        ${SQUEEZE}
        if (vFar.x < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);\n}`;
      s.fragmentShader = swap(s.fragmentShader, LIT, `${LIT}\nflat varying vec3 vFar;\nuniform vec2 farRing;\nuniform vec4 farSeason;\n${pars}\n${SKY_PARS}\n${HAZE_PARS}`);
      s.fragmentShader = swap(s.fragmentShader, GOODS, `${FRONT_PARS}\n${GOODS}`);
      s.fragmentShader = swap(s.fragmentShader, "vec3 tint = wCol.rgb;", `vec3 tint = wCol.rgb; if (kind == 5 && vFar.z < 0.5) tint = farFront(tint, floor(uv.x / (wF.x * 3.0)) * 1.7 + rnd * 3.3);`);
      s.fragmentShader = swap(s.fragmentShader, "float lot = rnd;", "vec2 plot = floor(uv / vec2(7.7, 15.0) + 0.001); float lot = vFar.z > 0.5 ? rnd : rnd + plot.x * 1.31 + plot.y * 5.7;");
      s.fragmentShader = swap(s.fragmentShader, "diffuseColor.rgb = alb;", `{
        float over = vRideW.y - vFar.y; vec2 out2 = Nw.y > 0.6 ? vec2(0.0) : vec2(Nw.x, -Nw.z) * 6.0;
        ao *= farSteps < 1.0 ? mix(0.6, 1.0, clamp(over * 0.1, 0.0, 1.0)) : farSkyOpen(vec2(vRideW.x, -vRideW.z) + out2, over);
      }
      if (Nw.y < 0.6) alb = max(vec3(0.0), mix(vec3(dot(alb, vec3(0.3, 0.6, 0.1))), alb, 1.0 + 0.22 * farSeason.w));
      em *= mix(1.0, 0.45 + 1.45 * rideNight.x, farSeason.w);
      diffuseColor.rgb = alb;`);
      s.fragmentShader = swap(s.fragmentShader, AIR, `${AIR} gl_FragColor.rgb = farHaze(gl_FragColor.rgb, vRideW);`);
      s.fragmentShader = swap(s.fragmentShader, "#include <map_fragment>", `#include <map_fragment>\n{
        float dt = farDither(), ring = smoothstep(farRing.x - ${BAND}.0, farRing.x, distance(vRideW, cameraPosition) + 1e-3);
        if (vFar.x <= dt || ${fine ? "ring > dt" : "ring <= dt"}) discard;
      }`);
      s.fragmentShader = swap(s.fragmentShader, SHADE, `if (rideNL > 0.0) rideShade = farSun(vRideW + rideN * 5.0, vRideW.y - vFar.y) * farAlone(`);
  }), { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
  let fineMat: THREE.Material | null = null, coarse: THREE.BatchedMesh | null = null;
  const spots: Array<{ id: number; x: number; y: number; on: boolean }> = [];
  interface Fine { u: number; w: number; mesh: THREE.Mesh | null; asked: boolean }
  const fines: Fine[] = [];
  const farGeometry = (c: FarChunk) => { const g = geometryOf(c.mesh); g.setAttribute("tile", new THREE.BufferAttribute(c.tile, 2)); return g; };
  const addCoarse = (chunks: FarChunk[]) => {
    const nv = chunks.reduce((s, c) => s + c.mesh.position.length / 3, 0), ni = chunks.reduce((s, c) => s + c.mesh.index.length, 0), m4 = new THREE.Matrix4();
    const b = new THREE.BatchedMesh(chunks.length, nv, ni, wallMat(false));
    b.name = "far-coarse"; b.renderOrder = 2; // near before far, land last: what is covered is never shaded
    b.sortObjects = false; b.frustumCulled = false; b.receiveShadow = true;
    for (const c of chunks) {
      const g = farGeometry(c), id = b.addInstance(b.addGeometry(g));
      b.setMatrixAt(id, m4); g.dispose();
      spots.push({ id, x: (c.u + 0.5) * CHUNK, y: (c.w + 0.5) * CHUNK, on: true });
    }
    coarse = b; root.add(b);
  };

  /* ---------- land and water ---------- */
  const landMat = () => {
    const m = light.setup(new THREE.MeshStandardMaterial({ name: "far-land", roughness: 1, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 }));
    return after(m, "far-land", more((s) => {
      const end = s.vertexShader.lastIndexOf("}");
      s.vertexShader = `${s.vertexShader.slice(0, end)}${SQUEEZE}\n}`;
      let q = swap(s.fragmentShader, LIT, `${LIT}\n${pars}\n${SKY_PARS}\n${HAZE_PARS}\n${WATER_PARS}\n${LAND_PARS}`);
      q = swap(q, AIR, `${AIR} gl_FragColor.rgb = farHaze(gl_FragColor.rgb, vRideW);`);
      q = swap(q, "#include <normal_fragment_maps>", LAND_FRAG);
      q = swap(q, SHADE, "if (rideNL > 0.0) rideShade = farOpen * farAlone(");
      s.fragmentShader = swap(q, "#include <opaque_fragment>", "if (farWet > 0.01) outgoingLight = mix(outgoingLight, farWater(vRideW, step(8.0, vRideW.y), farOpen), farWet);\n#include <opaque_fragment>");
    }));
  };
  /** open water inside the tiles: the street module's triangles, one sheet a tile */
  let pondMat: THREE.Material | null = null;
  const ponds = new Map<string, THREE.Mesh>();
  const pond = () => (pondMat ??= after(light.setup(new THREE.MeshBasicMaterial({ name: "near-water" })), "near-water", more((s) => {
    const q = swap(s.fragmentShader, LIT, `${LIT}\n${pars}\n${SKY_PARS}\n${WATER_PARS}`);
    s.fragmentShader = swap(q, "#include <opaque_fragment>", "outgoingLight = farWater(vRideW, step(8.0, vRideW.y), farSun(vRideW, 0.0));\n#include <opaque_fragment>");
  })));

  /* ---------- lights by night ---------- */
  const points = (name: string, attrs: string, body: string) => {
    const m = new THREE.ShaderMaterial({
      name, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { rideNight: light.uniforms.rideNight, rideFogB: light.uniforms.rideFogB, farPx: { value: 1 } } as Record<string, THREE.IUniform>,
      vertexShader: /* glsl */ `${attrs}
        uniform vec4 rideNight, rideFogB; uniform float farPx; varying vec3 vC;
        void main() {
          vec3 w, c; float size, near = 0.0; ${body}
          vec4 p = viewMatrix * vec4(w, 1.0); float d = length(p.xyz), k = (w.y - cameraPosition.y) * rideFogB.w;
          float a = exp(-max(cameraPosition.y - 20.0, -50.0) * rideFogB.w) * (abs(k) > 0.001 ? (1.0 - exp(-k)) / k : 1.0);
          gl_Position = projectionMatrix * p; ${SQUEEZE}
          float s = size * farPx / d; // pixels across; below two it dims instead
          gl_PointSize = clamp(s, 2.0, 14.0);
          vC = c * exp(-rideFogB.rgb * d * a) * min(1.0, s * s / 4.0 + 0.045) * rideNight.y * smoothstep(near, near + 120.0, d);
          if (rideNight.y < 0.01 || d < near) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `varying vec3 vC; void main() { vec2 q = gl_PointCoord - 0.5; float r = dot(q, q) * 4.0; if (r > 1.0) discard; gl_FragColor = vec4(vC * (1.0 - r) * (1.0 - r), 1.0); }`,
    });
    lamps.push(m);
    return m;
  };
  const lamps: THREE.ShaderMaterial[] = [];
  const cloud = (geo: THREE.BufferGeometry, m: THREE.Material) => { const p = new THREE.Points(geo, m); p.frustumCulled = false; p.renderOrder = 950; p.visible = false; root.add(p); return p; };
  let wood: THREE.Points | null = null, street: THREE.Points | null = null, deck: THREE.Points | null = null;

  /** crowns, one point each (height in ¼ m, the rest in ½ m); a tree wears the same colours here as in the street */
  let trees: FarTrees | null = null;
  const paint = () => {
    if (!trees || !wood) return;
    const { n, seed, r, kind } = trees, at = wood.geometry.attributes.colour as THREE.BufferAttribute, colour = at.array as Uint8Array, c = new Uint32Array(4), season = ctx.season();
    for (let i = 0; i < n; i++) {
      dress(kind[i], seed[i] / 65535, season, c, 0);
      const bare = season === "winter" && kind[i] !== TREE.spruce && kind[i] !== TREE.pine, a = bare ? c[2] : c[0], b = bare ? c[2] : c[1];
      for (let k = 0; k < 3; k++) colour[i * 4 + k] = ((a >>> (k * 8)) & 255) * 0.66 + ((b >>> (k * 8)) & 255) * 0.34;
      colour[i * 4 + 3] = r[i];
    }
    at.needsUpdate = true;
  };

  /* ---------- arrival ---------- */
  let worker: Worker | null = null, done: () => void = () => {}, frames = 0, maps = false, gone = false;
  const whole = new Promise<void>((ok) => { done = ok; });
  const receive = ({ data: d }: MessageEvent<FarReply>) => {
    if (gone) return;
    if (d.kind === "coarse") { for (const [u, w] of d.fine) fines.push({ u, w, mesh: null, asked: false }); fineMat = wallMat(true); addCoarse(d.chunks); }
    else if (d.kind === "fine") {
      const f = fines.find((q) => q.u === d.chunk.u && q.w === d.chunk.w);
      if (!f) return;
      f.asked = false;
      f.mesh = new THREE.Mesh(farGeometry(d.chunk), fineMat!);
      f.mesh.name = `far-fine@${f.u},${f.w}`; f.mesh.renderOrder = 1; f.mesh.receiveShadow = true; f.mesh.matrixAutoUpdate = false; root.add(f.mesh);
    } else if (d.kind === "land") {
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(d.position, 3)); g.setAttribute("normal", new THREE.BufferAttribute(d.normal, 3)); g.setIndex(new THREE.BufferAttribute(d.index, 1));
      const m = new THREE.Mesh(g, landMat()); m.name = "far-land"; m.renderOrder = 3; m.frustumCulled = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.visible = maps; root.add(m);
    } else if (d.kind === "high") {
      const n = Math.round(HIGH.w / HIGH.m), t = tex(d.data, n, n); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true;
      U.farHigh.value = t; retune();
    } else if (d.kind === "lamps") {
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(d.position, 3));
      street = cloud(g, points("far-lamps", "", "w = vec3(position.x, position.z, -position.y) * 0.5; float h = fract(sin(position.x * 12.9 + position.y * 78.2) * 43758.5); c = mix(vec3(1.0, 0.52, 0.2), vec3(1.0, 0.8, 0.56), step(0.55, h)) * 1.5; size = 1.5; near = 170.0;"));
    } else if (d.kind === "trees") {
      const { n, x, y, z } = trees = d.trees, p = new Int16Array(n * 3), g = new THREE.BufferGeometry();
      for (let i = 0; i < n; i++) { p[i * 3] = x[i]; p[i * 3 + 1] = y[i]; p[i * 3 + 2] = z[i]; }
      g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("colour", new THREE.BufferAttribute(new Uint8Array(n * 4), 4, true));
      const m = new THREE.ShaderMaterial({ name: "far-trees", vertexShader: TREE_VERT, fragmentShader: treeFrag(PARS), uniforms: { ...light.uniforms, ...U, ...skyU(), farPx: { value: 1 } } as Record<string, THREE.IUniform> });
      lamps.push(m);
      wood = new THREE.Points(g, m); wood.name = "far-trees"; wood.frustumCulled = false; root.add(wood);
      paint();
    } else if (d.kind === "bridges") {
      const m = new THREE.Mesh(geometryOf(d.mesh), ctx.worldMaterial); m.name = "bridges"; m.receiveShadow = true; m.frustumCulled = false; m.matrixAutoUpdate = false; root.add(m);
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(d.lights.length / 4 * 3), 3)); g.setAttribute("aL", new THREE.BufferAttribute(d.lights, 4));
      // Jacques-Cartier: a slow wave of colour from end to end; red beacons breathe
      deck = cloud(g, points("bridge-lights", "attribute vec4 aL;", `w = aL.xyz; size = 1.4; c = vec3(1.0, 0.72, 0.42) * 1.2;
        if (aL.w > 2.5) { c = vec3(1.0, 0.06, 0.03) * (0.6 + 2.0 * smoothstep(-0.2, 0.9, sin(rideNight.w * 2.2 + w.x))); size = 2.2; }
        else if (aL.w > 1.5) { c = vec3(0.62, 0.74, 1.0) * 0.8; size = 1.0; }
        else if (aL.w > 0.5) { float f = fract((w.x - w.z) * 0.0016 - rideNight.w * 0.035); vec3 q = 0.5 + 0.5 * cos(6.2832 * (f + vec3(0.0, 0.33, 0.67))); c = mix(vec3(0.25, 0.4, 1.0), q, 0.75) * (1.5 + 0.7 * sin(rideNight.w * 1.7 + w.y * 0.12)); size = 2.0; }`));
      done();
    }
  };
  const picture = async (url: string, to: { value: THREE.Texture }) => {
    const r = await fetch(url); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    const t = new THREE.Texture(await createImageBitmap(await r.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" }));
    t.flipY = false; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true;
    to.value = t; renderer.initTexture(t);
  };
  const start = () => {
    worker = new Worker(new URL("../far/far.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = receive;
    worker.onerror = (e) => console.error("far worker", e.message);
    worker.postMessage({ base: location.origin } satisfies FarAsk);
    Promise.all([picture("/ride/far/near.webp", U.farNear), picture("/ride/far/wide.webp", U.farWide)]).then(() => { maps = true; const l = root.getObjectByName("far-land"); if (l) l.visible = true; }, (e) => console.error("far maps", e));
  };

  /* ---------- who shows ---------- */
  const at = (u: number, w: number) => (w - RIDE_TILES.w0) * NU + (u - RIDE_TILES.u0);
  const absent = new Uint8Array(NU * NW);
  let settled = false;
  const hide = (dt: number) => {
    const { x, z } = world.focus, y = -z, edge = ctx.q.mid + 50;
    absent.fill(1); want.fill(1);
    for (const t of world.tiles()) {
      if (!t.built) continue;
      const dx = Math.max(t.u * RIDE_TILE - x, 0, x - (t.u + 1) * RIDE_TILE), dy = Math.max(t.w * RIDE_TILE - y, 0, y - (t.w + 1) * RIDE_TILE), i = at(t.u, t.w);
      if (i < 0 || i >= want.length) continue;
      absent[i] = 0; if (dx * dx + dy * dy < edge * edge) want[i] = 0;
    }
    let moved = false;
    for (let i = 0; i < want.length; i++) {
      const v = value[i], g = want[i]; if (v === g) continue;
      value[i] = absent[i] ? 1 : g > v ? Math.min(g, v + dt * 2.2) : Math.max(g, v - dt * 2.2);
      shown[i] = Math.round(value[i] * 255); moved = true;
    }
    if (moved || !settled) { mask.needsUpdate = true; settled = true; }
  };
  const rings = (dt: number) => {
    const lv = ctx.q.level, R = R_FINE[lv] + (R_MAP[lv] - R_FINE[lv]) * self.above, p = camera.position;
    let limit = R, next: Fine | null = null, nd = Infinity;
    for (const f of fines) {
      const dx = Math.max(f.u * CHUNK - p.x, 0, p.x - (f.u + 1) * CHUNK), dy = Math.max(f.w * CHUNK + p.z, 0, -p.z - (f.w + 1) * CHUNK), up = Math.max(0, p.y - 260), d = Math.hypot(dx, dy, up);
      // footprints overhang their chunk by a block or so
      if (!f.mesh) { if (d - 120 < limit) limit = Math.max(0, d - 120); if (d < R + 500 && !f.asked && d < nd) { nd = d; next = f; } }
      else { f.mesh.visible = d < U.farRing.value.x + 120; if (d > R + 1500) { root.remove(f.mesh); f.mesh.geometry.dispose(); f.mesh = null; } }
    }
    if (next && !fines.some((f) => f.asked)) { next.asked = true; worker!.postMessage({ u: next.u, w: next.w } satisfies FarAsk); }
    const r = U.farRing.value; r.x += limit < r.x ? limit - r.x : Math.min(limit - r.x, dt * 1500);
    // far blocks wholly inside the ring are all discarded: do not send them
    if (coarse) for (const s of spots) { const d = Math.hypot(s.x - p.x, s.y + p.z, p.y) + CHUNK * 0.8, on = d > r.x - BAND; if (on !== s.on) { s.on = on; coarse.setVisibleAt(s.id, on); } }
  };
  let dressed = "";
  const retune = () => {
    const s = ctx.season();
    if (s !== dressed) { dressed = s; paint(); }
    U.farSeason.value.set(+(s === "summer"), +(s === "autumn"), +(s === "winter"), self.above);
    U.farSteps.value = U.farHigh.value === blank ? 0 : STEPS[ctx.q.level];
  };
  /** over the roofs there are no walls to send light back: less from the sky, a stronger sun, a longer exposure, so sun and shade part */
  const amb = light.uniforms.rideSH.value as THREE.Vector3[], had = amb.map(() => new THREE.Vector3()), gave = amb.map(() => new THREE.Vector3(NaN)), sunHad = new THREE.Color(), sunGave = new THREE.Color(NaN), open = { had: 1, gave: NaN };
  const grade = () => {
    const day = 1 - (light.uniforms.rideNight.value as THREE.Vector4).x, up = self.above * day, less = 1 - 0.46 * up, more = 1 + 0.18 * up, sun = (scene.getObjectByName("sun0") as THREE.DirectionalLight).color;
    amb.forEach((v, i) => { if (!v.equals(gave[i])) had[i].copy(v); v.copy(had[i]).multiplyScalar(less); gave[i].copy(v); });
    if (!sun.equals(sunGave)) sunHad.copy(sun);
    sunGave.copy(sun.copy(sunHad).multiplyScalar(1 + 0.6 * up));
    if (light.exposure !== open.gave) open.had = light.exposure;
    light.exposure = open.gave = open.had * more;
  };
  const shift = new THREE.Vector4();
  const mine = new THREE.Vector4(-1, 0, 0, 0);
  const self: RideModule & FarApi = {
    name: "far", whole, haze: 1, above: 0,
    onTile(t: TileState) {
      self.offTile!(t);
      const w = t.built?.extra.water as Float32Array | undefined;
      if (!w?.length) return;
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(w, 3));
      const m = new THREE.Mesh(g, pond()); m.name = `water@${t.key}`; m.position.set(t.u * RIDE_TILE, 0, -t.w * RIDE_TILE); m.updateMatrix(); m.matrixAutoUpdate = false; root.add(m); ponds.set(t.key, m);
    },
    offTile(t: TileState) { const m = ponds.get(t.key); if (m) { root.remove(m); m.geometry.dispose(); ponds.delete(t.key); } },
    late() {
      if (++frames === 2) { retune(); start(); }
      const dt = Math.min(0.1, ctx.clock.realDt);
      U.farSeason.value.w = self.above;
      hide(dt); rings(dt);
      const night = (light.uniforms.rideNight.value as THREE.Vector4).y > 0.01, h = renderer.getDrawingBufferSize(size).y * light.scale;
      for (const m of lamps) m.uniforms.farPx.value = h / (2 * Math.tan((camera.fov * Math.PI) / 360));
      if (street) street.visible = night; if (deck) deck.visible = night;
      // light.ts writes the air only when the hour moves: scale what it wrote, once
      const f = light.uniforms.rideFogB.value as THREE.Vector4;
      if (!f.equals(mine)) shift.copy(f);
      f.set(shift.x * self.haze, shift.y * self.haze, shift.z * self.haze, shift.w); mine.copy(f);
      grade();
    },
    retune,
    dispose() {
      gone = true; worker?.terminate(); scene.remove(root);
      root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh || (o as THREE.Points).isPoints) { m.geometry.dispose(); if (m.material !== ctx.worldMaterial) (m.material as THREE.Material).dispose(); } });
      coarse?.dispose(); fineMat?.dispose(); pondMat?.dispose();
      for (const t of [mask, blank, empty, U.farHigh.value, U.farNear.value, U.farWide.value]) t.dispose();
    },
  };
  const size = new THREE.Vector2();
  return self;
};
