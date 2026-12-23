/**
 * Leaves on the ground and in the air, one draw call: drifts and single leaves where the tile worker put
 * them, and leaves on their way down from the crowns nearby. The bike's wake lifts and swirls the loose ones.
 * In winter a second draw fills the air around the camera with snow.
 */
import * as THREE from "three";
import type { RideCtx, TileState } from "../core/types";
import { INST } from "../core/build";
import { RIDE_TILE } from "@/lib/ride/geo";
import { TREE } from "@/lib/ride/format";
import { dress, type Forest } from "./forest";
import { LEAF_LAYER } from "./layers";

const F = 8, WAKE = 16, CELL = 20, CN = RIDE_TILE / CELL;
interface Pile { x0: number; z0: number; f: Float32Array; u: Uint32Array; /** first item of every cell, drifts then loose */ drift: Uint32Array; loose: Uint32Array }

const VERT = /* glsl */ `
uniform vec4 uWake[${WAKE}]; uniform vec4 uWakeV[${WAKE}]; uniform float uTime; uniform vec3 uEye; uniform vec3 uWind; uniform vec2 uFar;
attribute vec4 iPos; attribute vec4 iForm; attribute uvec2 iCol;
varying vec3 vUvL; varying vec3 vColA; varying vec3 vColB; varying float vRnd;
vec3 srgb(uint c) { return pow(vec3(c & 255u, (c >> 8) & 255u, (c >> 16) & 255u) / 255.0, vec3(2.2)); }
vec3 lPos, lNor;
mat3 turn(vec3 a, float t) { float c = cos(t), s = sin(t), k = 1.0 - c; return mat3(c + a.x * a.x * k, a.x * a.y * k + a.z * s, a.x * a.z * k - a.y * s, a.x * a.y * k - a.z * s, c + a.y * a.y * k, a.y * a.z * k + a.x * s, a.x * a.z * k + a.y * s, a.y * a.z * k - a.x * s, c + a.z * a.z * k); }
void leafVertex() {
  float size = iForm.x, var = iForm.y, seed = iForm.z, kind = mod(var, 32.0); vRnd = seed;
  bool drift = var > 31.5 && var < 63.5, air = var > 63.5;
  float curl = drift ? 0.03 : (0.1 + 0.25 * fract(seed * 17.0));
  vec3 q = vec3(position.x, (abs(position.x) * 0.5 + position.z * position.z) * curl * 2.0, position.z);
  vec3 n = normalize(vec3(-sign(position.x) * curl, 1.0, -position.z * 2.0 * curl)), at = iPos.xyz;
  mat3 m = turn(vec3(0.0, 1.0, 0.0), -(air ? seed * 91.0 : iPos.w));
  if (air) {
    // down from somewhere in the crown, rocking, then a moment on the ground
    float top = iForm.w, life = top / 0.95 + 3.0, t = uTime + seed * 977.0, turnNo = floor(t / life), s = (t - turnNo * life) * 0.95, h = fract(sin(seed * 437.0 + turnNo * 7.7) * 9731.0), a = h * 6.283;
    float y = max(0.0, top * (0.55 + 0.45 * fract(h * 91.0)) - s), fly = smoothstep(0.0, 0.25, y);
    at += vec3(cos(a), 0.0, sin(a)) * iPos.w * sqrt(fract(h * 57.0));
    at.xz += (uWind.xz * 0.5 * min(s, top) * 0.45 + vec2(sin(s * 2.3 + a), cos(s * 1.9 + a * 2.0)) * 0.35 * min(1.0, y));
    at.y += y + 0.02 + 0.12 * sin(s * 4.6 + a) * fly;
    m = turn(normalize(vec3(cos(a), 0.35, sin(a))), fly * (s * (2.0 + 2.5 * h) + a)) * m;
    size *= smoothstep(life * 0.95, life * 0.95 - 1.2, s) * smoothstep(0.0, 0.4, s);
  } else if (!drift) {
    // the strongest gust of the wake that still acts on this leaf
    float best = 0.0; vec3 push = vec3(0.0); float up = 0.0, spin = 0.0;
    for (int i = 0; i < ${WAKE}; i++) {
      vec4 w = uWake[i]; float age = uTime - w.z; vec2 d = at.xz - w.xy; float r = length(d), k = w.w * smoothstep(0.75 + 0.6 * w.w, 0.1, r) * (0.55 + 0.45 * fract(seed * 33.0));
      if (age < 0.0 || k <= best) continue;
      best = k;
      float rise = 1.0 - exp(-age * 7.0), a = age * (3.0 + 4.0 * seed) + seed * 6.283, keep = uWakeV[i].z;
      up = k * 1.15 * rise * max(0.0, 1.0 - age / (1.2 + 1.6 * seed));
      vec2 o = d / max(r, 0.05);
      push = vec3((o + vec2(-o.y, o.x) * sin(a) * 0.8) * 0.65 + uWakeV[i].xy * 0.16, 0.0).xzy * k * rise * keep;
      spin = up;
    }
    at += push; at.y += up + 0.1 * up * sin(uTime * 9.0 + seed * 40.0);
    m = turn(normalize(vec3(sin(seed * 50.0), 0.3, cos(seed * 50.0))), spin * (9.0 + 8.0 * seed)) * m;
  }
  float far = distance(at.xz, uEye.xz);
  size *= drift ? 1.0 - smoothstep(uFar.y * 0.85, uFar.y, far) : 1.0 - smoothstep(uFar.x * 0.8, uFar.x, far);
  // a leaf never gets thinner than the picture can show
  if (!drift) size *= 1.0 + 0.02 * far;
  lPos = at + m * q * size; lNor = normalize(m * n);
  vec2 uv = position.xz * vec2(1.0, -1.0) + 0.5;
  vUvL = drift ? vec3(uv, ${LEAF_LAYER.drift}.0) : vec3((vec2(mod(kind, 4.0), 3.0 - floor(kind / 4.0)) + clamp(uv, 0.03, 0.97)) / 4.0, ${LEAF_LAYER.single}.0);
  vColA = srgb(iCol.x); vColB = srgb(iCol.y);
}`;

export interface Litter { onTile(t: TileState): void; offTile(t: TileState): void; update(): void; late(): void; retune(): void; dispose(): void; counts: { leaves: number; flakes: number } }

export function createLitter(ctx: RideCtx, forest: Forest): Litter {
  const group = new THREE.Group(); group.name = "leaves"; group.matrixAutoUpdate = false; ctx.scene.add(group);
  const CAP = Math.round(7000 * Math.max(1, ctx.q.foliage)), f = new Float32Array(CAP * F), u = new Uint32Array(CAP * 2);
  const at = new THREE.InstancedInterleavedBuffer(f, F, 1), cols = new THREE.InstancedBufferAttribute(u, 2);
  at.setUsage(THREE.DynamicDrawUsage); cols.setUsage(THREE.DynamicDrawUsage); cols.gpuType = THREE.IntType;
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0.5, 0.5, 0, 0.5, -0.5, 0, 0, 0.5, 0, 0, -0.5, 0, -0.5, 0.5, 0, -0.5]), 3));
  geo.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4]);
  geo.setAttribute("iPos", new THREE.InterleavedBufferAttribute(at, 4, 0)); geo.setAttribute("iForm", new THREE.InterleavedBufferAttribute(at, 4, 4)); geo.setAttribute("iCol", cols);
  geo.instanceCount = 0;
  const eye = { value: new THREE.Vector3() }, wake = { value: Array.from({ length: WAKE }, () => new THREE.Vector4(0, 0, -99, 0)) }, wakeV = { value: Array.from({ length: WAKE }, () => new THREE.Vector4()) }, reach = { value: new THREE.Vector2(26, 60) }, tex = { value: null as THREE.Texture | null };
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.75, side: THREE.DoubleSide, alphaTest: 0.45, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uWake: wake, uWakeV: wakeV, uTime: ctx.light.time, uEye: eye, uWind: ctx.light.wind, uFar: reach, uLeaves: tex });
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${VERT}`).replace("#include <beginnormal_vertex>", "leafVertex();\nvec3 objectNormal = lNor;").replace("#include <begin_vertex>", "vec3 transformed = lPos;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform mediump sampler2DArray uLeaves; varying vec3 vUvL; varying vec3 vColA; varying vec3 vColB; varying float vRnd;")
      .replace("#include <map_fragment>", /* glsl */ `
        vec3 t = texture(uLeaves, vUvL, -0.5).rgb;
        diffuseColor.a = t.b;
        float k = clamp(t.g * 1.5 - 0.35 + (vRnd - 0.5) * 0.5, 0.0, 1.0);
        diffuseColor.rgb = mix(vColB, vColA, k) * min(1.5, t.r / 0.6);
        // some have gone brown and dry
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.085, 0.035) * t.r / 0.6, 0.34 + 0.5 * step(0.62, fract(t.g * 7.7 + vRnd * 3.0)));
        float gy = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)); diffuseColor.rgb = mix(vec3(gy), diffuseColor.rgb, 0.8);`);
  };
  mat.customProgramCacheKey = () => "tree-litter";
  ctx.light.setup(mat);
  const mesh = new THREE.Mesh(geo, mat); mesh.name = "leaves"; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; group.add(mesh);

  /* ---------- snow in the air ---------- */
  const FL = 5000, rnd = new Float32Array(FL * 4), R = ctx.rng(4711), BOX = [26, 13, 26];
  for (let i = 0; i < rnd.length; i++) rnd[i] = R();
  const sg = new THREE.InstancedBufferGeometry(), drift = { value: new THREE.Vector3() }, camR = { value: new THREE.Vector3() }, camU = { value: new THREE.Vector3() };
  sg.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); sg.setIndex([0, 1, 2, 0, 2, 3]);
  sg.setAttribute("iRnd", new THREE.InstancedBufferAttribute(rnd, 4)); sg.instanceCount = 0;
  const sm = new THREE.MeshStandardMaterial({ color: 0xf2f5fa, roughness: 1, side: THREE.DoubleSide, transparent: true, depthWrite: false });
  sm.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uDrift: drift, uEye: eye, uTime: ctx.light.time, uR: camR, uU: camU });
    s.vertexShader = s.vertexShader.replace("#include <common>", /* glsl */ `#include <common>
      attribute vec4 iRnd; uniform vec3 uDrift; uniform vec3 uEye; uniform float uTime; uniform vec3 uR; uniform vec3 uU; varying vec2 vQ; varying float vSoft;
      vec3 flake() {
        vec3 B = vec3(${BOX.map((v) => v.toFixed(1)).join(", ")}), p = iRnd.xyz * B + uDrift * (0.8 + 0.4 * iRnd.w);
        p += vec3(sin(uTime * 1.1 + iRnd.w * 40.0), 0.0, cos(uTime * 0.9 + iRnd.x * 40.0)) * 0.25;
        p = mod(p - uEye, B) - B * 0.5; vQ = position.xy;
        float d = length(p), s = (0.0065 + 0.009 * iRnd.w * iRnd.w + 0.0011 * d) * smoothstep(B.x * 0.5, B.x * 0.4, d);
        // out of focus right in front of the eye: larger, and fainter by as much
        float blur = 0.012 * smoothstep(1.6, 0.4, d); vSoft = 0.85 * (s * s) / ((s + blur) * (s + blur)) * smoothstep(0.3, 0.8, d); s += blur;
        return uEye + p + (uR * position.x + uU * position.y) * s;
      }`).replace("#include <begin_vertex>", "vec3 transformed = flake();").replace("#include <beginnormal_vertex>", "vec3 objectNormal = vec3(0.0, 1.0, 0.0);");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vQ; varying float vSoft;").replace("#include <map_fragment>", "float fq = 1.0 - dot(vQ, vQ); if (fq <= 0.0) discard; diffuseColor.a = vSoft * fq * (2.0 - fq);")
      .replace("#include <normal_fragment_begin>", "vec3 normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz); vec3 nonPerturbedNormal = normal; float faceDirection = 1.0;");
  };
  sm.customProgramCacheKey = () => "tree-snowflake";
  ctx.light.setup(sm, { snow: false });
  const snow = new THREE.Mesh(sg, sm); snow.name = "snowflakes"; snow.frustumCulled = false; snow.matrixAutoUpdate = false; group.add(snow);

  /* ---------- tiles ---------- */
  const piles = new Map<string, Pile>(), pair = new Uint32Array(4);
  let n = 0, stale = true, atX = 1e9, atZ = 1e9;
  const self: Litter = {
    counts: { leaves: 0, flakes: 0 },
    onTile(t) {
      const S = t.built!.inst.leaf;
      piles.delete(t.key);
      stale = true;
      if (!S) return;
      const m = S.length / INST, ox = t.u * RIDE_TILE, oz = -t.w * RIDE_TILE, K = CN * CN;
      const cell = (i: number) => (S[i * INST + 5] > 31.5 ? 0 : K) + Math.min(CN - 1, Math.max(0, Math.floor(S[i * INST] / CELL))) + CN * Math.min(CN - 1, Math.max(0, Math.floor(-S[i * INST + 2] / CELL)));
      const start = new Uint32Array(K * 2 + 1);
      for (let i = 0; i < m; i++) start[cell(i) + 1]++;
      for (let i = 0; i < K * 2; i++) start[i + 1] += start[i];
      const fill = start.slice(), P: Pile = { x0: ox, z0: oz, f: new Float32Array(m * F), u: new Uint32Array(m * 2), drift: start.subarray(0, K + 1), loose: start.subarray(K) };
      for (let i = 0; i < m; i++) {
        const a = i * INST, k = fill[cell(i)]++, o = k * F;
        P.f[o] = S[a] + ox; P.f[o + 1] = S[a + 1]; P.f[o + 2] = S[a + 2] + oz; P.f[o + 3] = S[a + 3]; P.f[o + 4] = S[a + 4]; P.f[o + 5] = S[a + 5]; P.f[o + 6] = S[a + 6]; P.f[o + 7] = 0;
        dress(S[a + 5] % 32, S[a + 7], "autumn", pair, 0);
        P.u[k * 2] = pair[0]; P.u[k * 2 + 1] = pair[1];
      }
      piles.set(t.key, P);
    },
    offTile(t) { if (piles.delete(t.key)) stale = true; },
    update() {
      // remember where the wheels stirred the air
      const p = ctx.player, h = head, w = wake.value[h];
      if (ctx.clock.dt > 0 && Math.abs(p.speed) > 1 && !p.airborne && Math.hypot(p.pos.x - w.x - group.position.x, p.pos.z - w.y - group.position.z) > Math.max(0.6, Math.abs(p.speed) * 0.16)) {
        head = (head + 1) % WAKE;
        wake.value[head].set(p.pos.x - group.position.x, p.pos.z - group.position.z, ctx.light.time.value, Math.min(1, Math.abs(p.speed) / 8));
        const s = Math.sin(p.heading) * p.speed, c = -Math.cos(p.heading) * p.speed;
        wakeV.value[head].set(s, c, 1, 0);
      }
      // the oldest gusts let go gently
      for (let i = 0; i < WAKE; i++) { const age = (head - i + WAKE) % WAKE; wakeV.value[i].z = age > WAKE - 5 ? (WAKE - 1 - age) / 4 : 1; }
      drift.value.addScaledVector(ctx.light.wind.value, ctx.clock.dt * 0.9); drift.value.y -= ctx.clock.dt * 1.15;
    },
    late() {
      const c = ctx.camera.position, q = ctx.q.foliage, autumn = ctx.season() === "autumn", winter = ctx.season() === "winter";
      tex.value = forest.leaves;
      const ax = Math.round(c.x / 400) * 400, az = Math.round(c.z / 400) * 400;
      if (ax !== group.position.x || az !== group.position.z) {
        for (const w of wake.value) { w.x += group.position.x - ax; w.y += group.position.z - az; }
        group.position.set(ax, 0, az); group.updateMatrix(); group.updateMatrixWorld(true); stale = true;
      }
      eye.value.set(c.x - ax, c.y, c.z - az);
      const near = 14 + 16 * Math.min(1.3, q), far = 30 + 40 * Math.min(1.3, q);
      reach.value.set(near, far);
      if (stale || (c.x - atX) ** 2 + (c.z - atZ) ** 2 > 16) {
        stale = false; atX = c.x; atZ = c.z; n = 0;
        if (autumn && tex.value) {
          // leaves in the air come first so that a full buffer never drops them
          const each = Math.round(9 * q);
          airTree = (x, y, z, _t, height, kind, seed) => {
            if (kind === TREE.spruce || kind === TREE.pine) return;
            dress(kind, seed, "autumn", pair, 0);
            for (let i = 0; i < each && n < CAP; i++, n++) {
              const o = n * F;
              f[o] = x - ax; f[o + 1] = y; f[o + 2] = z - az; f[o + 3] = height * 0.32; f[o + 4] = 0.085 + 0.05 * ((seed * 7 + i * 0.37) % 1); f[o + 5] = 64 + kind; f[o + 6] = (seed * 13.7 + i * 0.6180339) % 1; f[o + 7] = height * 0.85;
              u[n * 2] = pair[0]; u[n * 2 + 1] = pair[1];
            }
          };
          forest.each(c.x, c.z, 26, airTree);
          for (const P of piles.values()) { copy(P, P.loose, near, c, ax, az, Math.min(1, 0.35 + 0.65 * q)); copy(P, P.drift, far, c, ax, az, Math.min(1, 0.4 + 0.6 * q)); }
          at.clearUpdateRanges(); at.addUpdateRange(0, n * F); at.needsUpdate = true; cols.clearUpdateRanges(); cols.addUpdateRange(0, n * 2); cols.needsUpdate = true;
        }
        geo.instanceCount = n;
      }
      mesh.visible = n > 0 && autumn;
      snow.visible = winter; sg.instanceCount = winter ? Math.min(FL, Math.round(3200 * q)) : 0;
      if (winter) { const e = ctx.camera.matrixWorld.elements; camR.value.set(e[0], e[1], e[2]); camU.value.set(e[4], e[5], e[6]); }
      self.counts.leaves = n; self.counts.flakes = sg.instanceCount;
    },
    retune() { stale = true; },
    dispose() { ctx.scene.remove(group); geo.dispose(); mat.dispose(); sg.dispose(); sm.dispose(); },
  };
  let head = 0, airTree: Parameters<Forest["each"]>[3] = () => {};
  /** whole cells within reach, a share of each */
  const copy = (P: Pile, start: Uint32Array, r: number, c: THREE.Vector3, ax: number, az: number, share: number) => {
    if (c.x < P.x0 - r || c.x > P.x0 + RIDE_TILE + r || c.z > P.z0 + r || c.z < P.z0 - RIDE_TILE - r) return;
    for (let j = 0; j < CN; j++) for (let i = 0; i < CN; i++) {
      const dx = Math.max(P.x0 + i * CELL - c.x, 0, c.x - P.x0 - (i + 1) * CELL), dz = Math.max(P.z0 - (j + 1) * CELL - c.z, 0, c.z - P.z0 + j * CELL);
      if (dx * dx + dz * dz > r * r) continue;
      const a = start[j * CN + i], b = Math.min(a + Math.ceil((start[j * CN + i + 1] - a) * share), a + CAP - n);
      for (let k = a * F, o = n * F; k < b * F; k += F, o += F) { f[o] = P.f[k] - ax; f[o + 1] = P.f[k + 1]; f[o + 2] = P.f[k + 2] - az; f[o + 3] = P.f[k + 3]; f[o + 4] = P.f[k + 4]; f[o + 5] = P.f[k + 5]; f[o + 6] = P.f[k + 6]; f[o + 7] = P.f[k + 7]; }
      for (let k = a * 2, o = n * 2; k < b * 2; k++, o++) u[o] = P.u[k];
      n += b - a;
    }
  };
  return self;
}
