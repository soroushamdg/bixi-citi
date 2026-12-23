/**
 * Light, sky and picture. One sun (or moon) with cascaded shadows, sky light worked out from a real
 * atmosphere, street lamps painted into a top-down field that every material reads, and the way from
 * scene light to screen.
 *
 * For other modules
 *   ctx.light.setup(material)     before first use, once per material (clones need their own call). Any three.js built-in lit
 *                                 material; MeshBasicMaterial gets air and nothing else. Set onBeforeCompile first.
 *   material.defines.RIDE_LEAF    e.g. "0.8": sun shines through (leaves, awnings, flags).
 *   in your GLSL after lights     rideShade = 1 in the sun, 0 in shadow; before lights set rideAO (0…1) and rideSnowK (0 = snow never lies here).
 *   ctx.light.flash(...)          every frame while it shines. rgb 1 = as bright as a street lamp straight below; range ≤ 30 m.
 *                                 The player's own bike lamp is drawn here as a cone: do not flash it.
 *   emissive colours              0.25 = a lit window at night, 1 = a lamp globe, 4 = a headlight; exposure rises about 5× from day to night.
 *   object.userData.shadowTo      on a direct child of the scene: index of the farthest shadow map it is drawn into. 0 = only the sharp one
 *                                 around the rider (people, animals, small things), 1 = the street, 3 = all. Left out: all but the farthest.
 *   canopies and leaves           need customDepthMaterial only if they move in the vertex shader; alphaTest maps are handled.
 */
import * as THREE from "three";
import { montrealMs, sunPos } from "@/lib/sun";
import { rideUI, type Season } from "@/lib/ride/store";
import { look, type PassFrustum, type ShadowPass } from "../core/cells";
import type { Lighting, Quality, RideCtx } from "../core/types";
import type { WorldCore } from "../core/world";
import { ambientSH, bounce, LUT_H, LUT_W, skyAt, skyTable, nightSky, sunColour } from "../shaders/atmosphere";
import { injectLight } from "../shaders/common";
import { AO_FRAG, BLUR_FRAG, DOF_FRAG, DOWN_FRAG, FINAL_FRAG, FS_VERT, MOVERS, TAA_FRAG, UP_FRAG } from "../shaders/post";
import { NOISE_FRAG, SKY_FRAG, SKY_VERT } from "../shaders/sky";

export interface LightCore extends Lighting {
  init(progress: (p: number) => void): Promise<void>;
  resize(w: number, h: number): void;
  retune(): void;
  update(): void;
  render(): void;
  dispose(): void;
  /** share of the drawing buffer's edge the scene is rendered at (0.5…1), steered by frame time */
  scale: number;
  /** what the card needed for a frame, milliseconds; 0 when it cannot say */
  readonly gpuMs: number;
  /** uniforms shared by every lit material, for hand-written shaders that want the same light */
  uniforms: Record<string, { value: unknown }>;
}

const DATE: Record<Season, string> = { summer: "2026-07-10", autumn: "2026-10-24", winter: "2027-01-20" };
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
type V3 = [number, number, number];

/** pixels a part of a tile must cover to be drawn */
const LEAST: Record<Quality["level"], number> = { low: 1.5, standard: 1, high: 0.8, film: 0.5 };

/** what never needs more than the maps around the rider; others say so themselves with userData.shadowTo */
const SHADOW_TO: Record<string, number> = { player: 0, critters: 0, leaves: 0, stations: 1, people: 1 };

/* lamp field: one half follows the camera closely and is redrawn every frame, the other reaches far */
const FIELD = 512, NEAR_M = 128, FAR_M = 1000, MAX_LAMPS = 6000, MAX_FLASH = 40;

export function createLight(ctx: Omit<RideCtx, "light" | "worldMaterial">): LightCore {
  const { renderer, scene, camera } = ctx, gl = renderer.getContext() as WebGL2RenderingContext;
  const half = !!gl.getExtension("EXT_color_buffer_float") || !!gl.getExtension("EXT_color_buffer_half_float");
  const reversed = renderer.capabilities.reversedDepthBuffer;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  /* ---------- state every material reads ---------- */
  const sh = new Float32Array(27), shV = Array.from({ length: 9 }, () => new THREE.Vector3());
  const sunDir = new THREE.Vector3(0.4, 0.5, 0.7).normalize(), sunTrue = sunDir.clone(), moonDir = new THREE.Vector3(0, 1, 0);
  const night = { value: 0 }, snow = { value: 0 }, wind = { value: new THREE.Vector3(1, 0, 0.3) }, time = { value: 0 };
  const lut = new Float32Array(LUT_W * 2 * LUT_H * 4), lutH = new Uint16Array(lut.length);
  const lutTex = new THREE.DataTexture(lutH, LUT_W * 2, LUT_H, THREE.RGBAFormat, THREE.HalfFloatType);
  lutTex.minFilter = lutTex.magFilter = THREE.LinearFilter;
  const field = new THREE.WebGLRenderTarget(FIELD * 2, FIELD, { count: 2, type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false });
  const noise = new THREE.WebGLRenderTarget(512, 512, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 });
  const U = {
    rideSH: { value: shV }, rideSunDir: { value: sunDir }, rideNight: { value: new THREE.Vector4() },
    rideFogSun: { value: new THREE.Vector3() }, rideFogSide: { value: new THREE.Vector3() }, rideFogAnti: { value: new THREE.Vector3() }, rideFogB: { value: new THREE.Vector4() },
    rideFieldNear: { value: new THREE.Vector4(0, 0, 1 / NEAR_M, 0) }, rideFieldFar: { value: new THREE.Vector4(0, 0, 1 / FAR_M, 0) },
    rideLampA: { value: field.textures[0] }, rideLampB: { value: field.textures[1] }, rideNoise: { value: noise.texture },
    rideBeamP: { value: new THREE.Vector4() }, rideBeamD: { value: new THREE.Vector4() }, rideShadowTexel: { value: new THREE.Vector4(1, 1, 1, 1) }, rideLow: { value: 0 }, rideMip: { value: 1 }, rideDith: { value: new THREE.Vector2() },
  };

  /* ---------- sun and its shadow maps ---------- */
  const back = 700;
  const suns = Array.from({ length: 4 }, (_, i) => {
    const l = new THREE.DirectionalLight(0xffffff, 1);
    l.name = `sun${i}`;
    l.castShadow = true;
    l.shadow.autoUpdate = false;
    l.shadow.needsUpdate = true;
    l.shadow.camera.near = 1; l.shadow.camera.far = back + 900;
    if (i) l.color.setRGB(0, 0, 0);
    scene.add(l, l.target);
    return l;
  });
  /* what goes into which map: tiles choose for themselves (core/cells.ts), the rest by userData.shadowTo */
  const passes: ShadowPass[] = suns.map((l) => ((l.shadow.getFrustum() as PassFrustum).pass = { least: 0, reach: 0, view: null, fall: new THREE.Vector3(0, -1, 0), floor: 0 }));
  const away: THREE.Object3D[] = [];
  const everyone = () => { for (const o of away) o.visible = true; away.length = 0; };
  function casters(i: number) {
    everyone();
    const n = radii.length;
    for (const o of scene.children) {
      if (!o.visible || o.name === "tiles" || i <= ((o.userData.shadowTo as number | undefined) ?? SHADOW_TO[o.name] ?? n - 2)) continue;
      o.visible = false; away.push(o);
    }
  }
  // three asks for the frustum right before it walks the casters of a map
  suns.forEach((l, i) => { const f = l.shadow.getFrustum(); l.shadow.getFrustum = () => { casters(i); return f; }; });
  /** the picture and a little around it: shadows nobody can see are not drawn */
  const wide = new THREE.PerspectiveCamera(), wideF = new THREE.Frustum(), wideM = new THREE.Matrix4(), seenDir = suns.map(() => new THREE.Vector3());
  const widen = (more: number) => {
    const t = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom, v = Math.min(1.4, Math.atan(t) + more), h = Math.min(1.45, Math.atan(t * camera.aspect) + more);
    wide.fov = (v * 360) / Math.PI; wide.aspect = Math.tan(h) / Math.tan(v); wide.near = 0.05; wide.far = 5000; wide.updateProjectionMatrix();
    wideM.copy(camera.matrixWorld).invert().premultiply(wide.projectionMatrix);
    wideF.setFromProjectionMatrix(wideM);
  };
  /** half-widths of the maps in use, near to far; the last one is for buildings */
  let radii: number[] = [];
  const last = suns.map(() => ({ x: NaN, z: NaN, dir: new THREE.Vector3(), t: -1e9 }));
  const setShadows = (q: Quality) => {
    U.rideLow.value = q.level === "low" ? 1 : 0;
    radii = q.level === "low" || q.level === "standard" ? q.level === "low" ? [13, q.shadowRange, 300] : [17, q.shadowRange, 430] : [15, 45, q.shadowRange * 1.15, 480];
    suns.forEach((l, i) => {
      const on = i < radii.length, r = radii[i] ?? 1, c = l.shadow.camera, size = i === radii.length - 1 ? Math.min(2048, q.shadow) : q.shadow;
      l.visible = on;
      if (!on) { l.shadow.map?.depthTexture?.dispose(); l.shadow.map?.dispose(); l.shadow.map = null; return; }
      if (l.shadow.mapSize.x !== size || !l.shadow.map) {
        l.shadow.map?.depthTexture?.dispose(); l.shadow.map?.dispose();
        l.shadow.mapSize.set(size, size);
        // three would add a 4-byte colour buffer nobody reads; one byte is the least WebGL allows
        const m = new THREE.WebGLRenderTarget(size, size, { format: THREE.RedFormat, generateMipmaps: false });
        const d = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
        d.compareFunction = reversed ? THREE.GreaterEqualCompare : THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter;
        m.depthTexture = d; l.shadow.map = m;
      }
      (c as unknown as { _reversedDepth: boolean })._reversedDepth = reversed;
      c.left = c.bottom = -r; c.right = c.top = r; c.updateProjectionMatrix();
      U.rideShadowTexel.value.setComponent(i, (2 * r) / size);
      last[i].x = NaN;
    });
  };
  const m4 = new THREE.Matrix4(), ex = new THREE.Vector3(), ey = new THREE.Vector3(), c3 = new THREE.Vector3(), fwd = new THREE.Vector3(), zero = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  let tick = 0;
  const gaze = new THREE.Vector3(), FAR_PLANE = 4;
  const placeShadows = () => {
    camera.getWorldDirection(fwd); fwd.y *= 0.3; fwd.normalize();
    m4.lookAt(sunDir, zero, UP); m4.extractBasis(ex, ey, c3);
    camera.getWorldDirection(gaze);
    const n = radii.length, now = ctx.clock.real, high = camera.position.y - ctx.world.groundY(camera.position.x, camera.position.z);
    let far = false;
    for (let i = n - 1; i >= 0; i--) {
      const l = suns[i], r = radii[i], L = last[i], size = l.shadow.mapSize.x, tx = (2 * r) / size;
      c3.copy(camera.position).addScaledVector(fwd, i === n - 1 ? r * 0.25 : r * 0.62);
      if (high > r) c3.y = camera.position.y - high; // map flights: keep the ground covered
      const moved = Math.hypot(c3.x - L.x, c3.z - L.z), turned = L.dir.dot(sunDir) < 0.9999995;
      // near map every frame, middle ones in turn, the far one when it has something new to show
      const due = !(moved < 1e9) || (i === 0 ? true : i < n - 1
        ? (!far && tick % 2 === i % 2) || moved > r * 0.12 || seenDir[i].dot(gaze) < 0.9945
        : moved > 30 || (turned && now - L.t > 1) || (dirty && now - L.t > 0.5));
      if (!due) continue;
      // the far map is a frame's worth of work: the middle ones wait for the next frame
      if (i === n - 1) far = true;
      const P = passes[i];
      P.least = tx * 1.5; P.reach = r * 2.1; P.fall.copy(sunDir).negate();
      if (i < n - 1) {
        // seen until its next turn, so allow for some looking around
        widen(i ? 0.16 : 0.03);
        const V = (P.view ??= Array.from({ length: 5 }, () => new THREE.Plane()));
        let k = 0;
        for (let j = 0; j < 6; j++) if (j !== FAR_PLANE) V[k++].copy(wideF.planes[j]);
        P.floor = 1e9;
        for (let j = 0; j < 9; j++) P.floor = Math.min(P.floor, ctx.world.groundY(c3.x + ((j % 3) - 1) * r, c3.z + (Math.floor(j / 3) - 1) * r) - 1);
        seenDir[i].copy(gaze);
      }
      const a = Math.round(c3.dot(ex) / tx) * tx - c3.dot(ex), b = Math.round(c3.dot(ey) / tx) * tx - c3.dot(ey);
      L.x = c3.x; L.z = c3.z; L.dir.copy(sunDir); L.t = now;
      if (i === n - 1) dirty = false;
      l.target.position.copy(c3).addScaledVector(ex, a).addScaledVector(ey, b);
      l.position.copy(l.target.position).addScaledVector(sunDir, back);
      l.updateMatrixWorld(); l.target.updateMatrixWorld();
      l.shadow.needsUpdate = true;
    }
    tick++;
  };

  /* ---------- sky ---------- */
  const tri = new THREE.BufferGeometry();
  tri.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const skyU = {
    rideSky: { value: lutTex }, rideNoise: U.rideNoise, rideSunDir: U.rideSunDir, rideNight: U.rideNight, uSunTrue: { value: sunTrue }, uMoonDir: { value: moonDir },
    uSun: { value: new THREE.Vector3() }, uGround: { value: new THREE.Vector3() }, uWall: { value: new THREE.Vector3() }, uCloud: { value: 0.5 }, uMoon: { value: 0 },
  };
  const skyMat = (env: boolean) => new THREE.ShaderMaterial({ name: env ? "sky-env" : "sky", vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms: skyU, defines: env ? { ENV: "" } : {}, depthWrite: false, depthFunc: THREE.LessEqualDepth });
  const sky = new THREE.Mesh(tri, skyMat(false)), envScene = new THREE.Scene(), envSky = new THREE.Mesh(tri, skyMat(true));
  (envSky.material as THREE.ShaderMaterial).side = THREE.DoubleSide;
  sky.name = "sky"; sky.frustumCulled = envSky.frustumCulled = false;
  sky.renderOrder = 900; // after everything opaque: only empty pixels pay for it
  scene.add(sky); envScene.add(envSky);
  scene.background = null;
  const pmrem = new THREE.PMREMGenerator(renderer);
  let env: THREE.WebGLRenderTarget | null = null;

  /* ---------- lamp field ---------- */
  // lamps are uploaded only when tiles or the place change and both halves draw the same buffer; what moves has a small one of its own
  const quads = (max: number) => {
    const g = new THREE.InstancedBufferGeometry(), a = () => new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const pos = a(), col = a(); g.setAttribute("aPos", pos); g.setAttribute("aCol", col); g.instanceCount = 0;
    return { g, P: pos.array as Float32Array, C: col.array as Float32Array, send(n: number) { g.instanceCount = n; for (const q of [pos, col]) { q.clearUpdateRanges(); q.addUpdateRange(0, n * 4); q.needsUpdate = true; } } };
  };
  const still = quads(MAX_LAMPS), moving = quads(MAX_FLASH);
  const lampMat = new THREE.ShaderMaterial({
    name: "lamp-field", glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    uniforms: { uInv: { value: 1 }, uOff: { value: new THREE.Vector2() } },
    // aPos: x, z from the far field's centre, lamp height absolute, height over ground (negative: a moving light)
    vertexShader: /* glsl */ `in vec4 aPos, aCol; uniform float uInv; uniform vec2 uOff; out vec2 vO; flat out vec4 vP, vC;
      void main() { vO = position.xy * aCol.w; vP = aPos; vC = aCol; gl_Position = vec4((aPos.xy + uOff + vO) * uInv * 2.0, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `precision highp float; in vec2 vO; flat in vec4 vP, vC; layout(location = 0) out vec4 A; layout(location = 1) out vec4 B;
      void main() {
        float d = length(vO) / vC.w; if (d >= 1.0) discard;
        float w = 1.0 - d * d; w *= w;
        bool mov = vP.w < 0.0;
        float h2 = mov ? max(vP.w * vP.w, vC.w * vC.w * 0.05) : vP.w * vP.w, o2 = dot(vO, vO);
        // lenses throw light outwards so that pools meet: weaker than the square of the distance
        float q = (h2 + 1.0) / (o2 + h2 + 1.0);
        vec3 c = vC.rgb * (0.58 * w * (mov ? q * 0.7 : sqrt(q)));
        float l = dot(c, vec3(0.3, 0.6, 0.1)) + 1e-6;
        A = vec4(c, l); B = vec4(-vO * l, vP.z * l, (mov ? min(h2, 3.0) : h2) * l);
      }`,
  });
  const lampMesh = new THREE.Mesh(still.g, lampMat), flashMesh = new THREE.Mesh(moving.g, lampMat); lampMesh.frustumCulled = flashMesh.frustumCulled = false;
  const lampScene = new THREE.Scene(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
  lampScene.add(lampMesh, flashMesh);
  let farX = NaN, farZ = NaN, lampStamp = -1, dirty = true;
  const flashes = new Float32Array(MAX_FLASH * 8);
  const clearC = new THREE.Color();
  let nFlash = 0, flashFrame = -1;
  const paint = (x: number, w: number, inv: number, ox: number, oz: number) => {
    lampMat.uniforms.uInv.value = inv; (lampMat.uniforms.uOff.value as THREE.Vector2).set(ox, oz);
    field.viewport.set(x, 0, w, FIELD); field.scissor.set(x, 0, w, FIELD); field.scissorTest = true;
    renderer.setRenderTarget(field);
    // sums start from nothing in all four channels; the canvas clears to opaque
    const a = renderer.getClearAlpha(); renderer.getClearColor(clearC); renderer.setClearColor(0, 0); renderer.clear(true, false, false); renderer.setClearColor(clearC, a);
    lampMesh.visible = still.g.instanceCount > 0; flashMesh.visible = x === 0 && moving.g.instanceCount > 0;
    if (lampMesh.visible || flashMesh.visible) renderer.render(lampScene, flat);
  };
  const lampField = () => {
    const cx = camera.position.x, cz = camera.position.z;
    let stamp = 0;
    for (const t of ctx.world.tiles()) if (t.built) stamp = (stamp * 31 + t.u * 7 + t.w * 131 + t.built.lamp.length) | 0;
    if (stamp !== tileStamp) { tileStamp = stamp; dirty = true; }
    const on = half && U.rideNight.value.y > 0.001, oldAuto = renderer.autoClear;
    U.rideFieldFar.value.w = on ? 1 : 0;
    if (!on) return;
    renderer.autoClear = false;
    if (stamp !== lampStamp || Math.hypot(cx - farX, cz - farZ) > 24 || Number.isNaN(farX)) {
      lampStamp = stamp; farX = cx; farZ = cz;
      const { P, C } = still; let n = 0;
      for (const t of ctx.world.tiles()) {
        const L = t.built?.lamp;
        if (!L) continue;
        for (let i = 0; i + 7 < L.length && n < MAX_LAMPS; i += 8) {
          const x = L[i] + t.u * 200, z = L[i + 2] - t.w * 200, R = L[i + 6] || 16;
          if (Math.abs(x - farX) > FAR_M / 2 + R || Math.abs(z - farZ) > FAR_M / 2 + R) continue;
          const h = Math.max(1, L[i + 1] - ctx.world.groundY(x, z));
          P[n * 4] = x - farX; P[n * 4 + 1] = z - farZ; P[n * 4 + 2] = L[i + 1]; P[n * 4 + 3] = h;
          C[n * 4] = L[i + 3]; C[n * 4 + 1] = L[i + 4]; C[n * 4 + 2] = L[i + 5]; C[n * 4 + 3] = R;
          n++;
        }
      }
      U.rideFieldFar.value.set(farX, farZ, 1 / FAR_M, 1);
      still.send(n);
      paint(FIELD, FIELD, 1 / FAR_M, 0, 0);
    }
    const tx = NEAR_M / FIELD, nx = Math.round(cx / tx) * tx, nz = Math.round(cz / tx) * tx;
    if (ctx.clock.frame > flashFrame + 1) nFlash = 0;
    const { P, C } = moving;
    for (let n = 0; n < nFlash; n++) {
      const o = n * 8;
      P[n * 4] = flashes[o] - farX; P[n * 4 + 1] = flashes[o + 2] - farZ; P[n * 4 + 2] = flashes[o + 1]; P[n * 4 + 3] = -Math.max(0.3, flashes[o + 1] - ctx.world.groundY(flashes[o], flashes[o + 2]));
      C[n * 4] = flashes[o + 3]; C[n * 4 + 1] = flashes[o + 4]; C[n * 4 + 2] = flashes[o + 5]; C[n * 4 + 3] = flashes[o + 6];
    }
    U.rideFieldNear.value.set(nx, nz, 1 / NEAR_M, 1);
    if (nFlash) moving.send(nFlash); else moving.g.instanceCount = 0;
    paint(0, FIELD, 1 / NEAR_M, farX - nx, farZ - nz);
    renderer.autoClear = oldAuto;
    renderer.setRenderTarget(null);
  };
  let tileStamp = 0;

  /* ---------- picture ---------- */
  const fsScene = new THREE.Scene(), fsMesh = new THREE.Mesh(tri); fsMesh.frustumCulled = false; fsScene.add(fsMesh);
  const pass = (name: string, frag: string, uniforms: Record<string, { value: unknown }>, defines: Record<string, string | number> = {}) =>
    new THREE.ShaderMaterial({ name, vertexShader: FS_VERT, fragmentShader: frag, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false });
  const draw = (m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) => { fsMesh.material = m; renderer.setRenderTarget(to); renderer.render(fsScene, flat); };
  const uScale = { value: new THREE.Vector2(1, 1) }, uProj = { value: new THREE.Vector4() }, tDepth = { value: null as THREE.Texture | null }, px = () => ({ value: new THREE.Vector2() });
  const down = pass("bloom-down", DOWN_FRAG, { tSrc: { value: null }, uPx: px(), uScale: { value: new THREE.Vector2(1, 1) }, uFirst: { value: 0 }, uExposure: { value: 1 } });
  const up = pass("bloom-up", UP_FRAG, { tSrc: { value: null }, uPx: px(), uGain: { value: 1 } });
  up.blending = THREE.CustomBlending; up.blendSrc = up.blendDst = THREE.OneFactor; up.transparent = true;
  const blur = pass("ao-blur", BLUR_FRAG, { tAO: { value: null }, uDir: px() });
  const dof = pass("dof", DOF_FRAG, { tSrc: { value: null }, uPx: px(), uFocus: { value: 5 }, uAperture: { value: 40 }, uSrc: { value: new THREE.Vector2(1, 1) }, tDepth, uScale, uProj });
  const mkAO = (d: number, s: number) => pass("ao", AO_FRAG, { tDepth, uScale, uProj, uPx: px(), rideDith: U.rideDith }, { DIRS: d, STEPS: s, RADIUS: "1.7" });
  const mkFinal = (fxaa: boolean) => pass("final", FINAL_FRAG, {
    tSrc: { value: null }, tBloom: { value: null }, tAO: { value: null }, uScale: { value: new THREE.Vector2(1, 1) }, uPx: px(), uExposure: { value: 1 }, uBloom: { value: 0 }, uAO: { value: 0 }, uNight: night, uTime: { value: 0 }, uSharp: { value: 0.08 }, uLook: { value: new THREE.Vector2(1.36, 1.2) },
  }, fxaa ? { FXAA: "" } : {});
  let aoMat = mkAO(2, 5), final = mkFinal(false);
  const mats = () => ({ value: Array.from({ length: MOVERS + 1 }, () => new THREE.Matrix4()) });
  const taa = pass("taa", TAA_FRAG, {
    tSrc: { value: null }, tHist: { value: null }, tAO: { value: null }, tDepth, uProj, uSize: { value: new THREE.Vector4() }, uJit: px(), uExposure: { value: 1 }, uAO: { value: 0 }, uFresh: { value: 1 },
    uBack: { value: new THREE.Matrix4() }, uN: { value: 0 }, uBox: mats(), uWas: mats(),
  });
  /** the picture so far and the one being made */
  let past: THREE.WebGLRenderTarget | null = null, next: THREE.WebGLRenderTarget | null = null, fresh = true, frames = 0;
  let main: THREE.WebGLRenderTarget | null = null, dofRT: THREE.WebGLRenderTarget | null = null, aoA: THREE.WebGLRenderTarget | null = null, aoB: THREE.WebGLRenderTarget | null = null, chain: THREE.WebGLRenderTarget[] = [];
  let W = 2, H = 2;
  const drop = () => { main?.depthTexture?.dispose(); for (const r of [main, dofRT, aoA, aoB, past, next, ...chain]) r?.dispose(); main = dofRT = aoA = aoB = past = next = null; fresh = true; chain = []; };
  const build = () => {
    drop();
    const q = ctx.q, s = renderer.getDrawingBufferSize(new THREE.Vector2()), small = q.level === "low" || q.level === "standard";
    W = Math.max(2, s.x); H = Math.max(2, s.y);
    // 11-bit floats halve the traffic on shared memory; the sky dithers its own bands
    const hdr = !half ? { type: THREE.UnsignedByteType } : small && gl.getExtension("EXT_color_buffer_float") ? { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat as THREE.PixelFormat } : { type: THREE.HalfFloatType };
    main = new THREE.WebGLRenderTarget(W, H, { ...hdr, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const keeps = half && q.taa, shade = half && (q.ao || q.level === "film"), readDepth = keeps || shade;
    // reversed depth is worth it only in floats, and three makes a float buffer only for a texture
    if (reversed || readDepth) main.depthTexture = new THREE.DepthTexture(W, H, reversed ? THREE.FloatType : THREE.UnsignedIntType);
    main.resolveDepthBuffer = readDepth;
    if (keeps) { const o = { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false }; past = new THREE.WebGLRenderTarget(W, H, o); next = new THREE.WebGLRenderTarget(W, H, o); }
    if (shade) {
      const o = { type: THREE.HalfFloatType, format: THREE.RGFormat as THREE.PixelFormat, depthBuffer: false, generateMipmaps: false }, k = q.level === "film" ? 1 : 2;
      aoA = new THREE.WebGLRenderTarget(Math.ceil(W / k), Math.ceil(H / k), o); aoB = new THREE.WebGLRenderTarget(Math.ceil(W / k), Math.ceil(H / k), o);
    }
    tDepth.value = readDepth ? main.depthTexture : null;
    if (half && q.bloom) for (let i = 0, w = W >> 1, h = H >> 1; i < 6 && h > 6; i++, w >>= 1, h >>= 1) chain.push(new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false }));
    aoMat.dispose(); final.dispose();
    aoMat = q.level === "film" ? mkAO(3, 8) : mkAO(2, 5); final = mkFinal(!keeps); final.uniforms.uSharp.value = keeps ? 0.16 : 0.08;
  };

  /* ---------- what moved since the last frame ---------- */
  const halton = (i: number, b: number) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r; };
  const jit = Array.from({ length: 16 }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5]);
  const seenPV = new THREE.Matrix4(), nowPV = new THREE.Matrix4(), turn = new THREE.Matrix4(), box = new THREE.Matrix4(), plain = new THREE.Matrix4();
  interface Pose { m: THREE.Matrix4; was: THREE.Matrix4; frame: number; d: number; moved: boolean }
  const poses = new Map<number, Pose>(), near: Array<{ p: Pose; hw: number; hh: number; hl: number }> = [];
  const YXZ = new THREE.Euler(0, 0, 0, "YXZ");
  const pose = (id: number, x: number, y: number, z: number, heading: number, lean: number, pitch: number): Pose => {
    let p = poses.get(id); const known = p?.frame === frames - 1;
    if (!p) poses.set(id, (p = { m: new THREE.Matrix4(), was: new THREE.Matrix4(), frame: 0, d: 0, moved: false }));
    if (known) p.was.copy(p.m);
    p.m.makeRotationFromEuler(YXZ.set(pitch, -heading, -lean)).setPosition(x, y, z);
    if (!known) p.was.copy(p.m);
    p.frame = frames; p.d = (x - camera.position.x) ** 2 + (z - camera.position.z) ** 2;
    p.moved = p.m.elements.some((e, i) => Math.abs(e - p.was.elements[i]) > 1e-4);
    return p;
  };
  const motion = () => {
    const u = taa.uniforms, p = ctx.player, V = camera.matrixWorld;
    near.length = 0;
    for (const o of (ctx.world as WorldCore).bodies.values()) {
      const s = pose(o.id, o.x, ctx.world.groundY(o.x, o.z), o.z, Math.atan2(o.s, o.c), 0, 0), car = o.kind === "car";
      if (s.moved) near.push({ p: s, hw: o.hw + (car ? 0.15 : 0.08), hh: car ? 1.75 : 1.05, hl: o.hl + (car ? 0.1 : 0.22) });
    }
    near.sort((a, b) => a.p.d - b.p.d); near.length = Math.min(near.length, MOVERS);
    near.unshift({ p: pose(-1, p.pos.x, p.pos.y, p.pos.z, p.heading, p.lean, p.pitch + p.wheelie), hw: 0.6, hh: 1.1, hl: 1.25 });
    if (poses.size > 200) for (const [id, s] of poses) if (s.frame < frames - 60) poses.delete(id);
    u.uN.value = near.length;
    near.forEach(({ p, hw, hh, hl }, i) => {
      // into the unit box: a hand above the ground, which stays where it is
      const B = (u.uBox.value as THREE.Matrix4[])[i], back = turn.copy(p.m).invert().multiply(V);
      B.copy(box.makeScale(1 / hw, 1 / hh, 1 / hl).setPosition(0, -1 - 0.04 / hh, 0)).multiply(back);
      (u.uWas.value as THREE.Matrix4[])[i].copy(seenPV).multiply(p.was).multiply(back);
    });
    (u.uBack.value as THREE.Matrix4).copy(seenPV).multiply(V);
  };

  /* ---------- dynamic resolution ---------- */
  const soft = /swiftshader|llvmpipe|software/i.test(String(gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info")?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)));
  const TQ = gl.getExtension("EXT_disjoint_timer_query_webgl2") as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  const queries: WebGLQuery[] = [], free: WebGLQuery[] = [];
  let gpuMs = 0, every = 0, timing: WebGLQuery | null = null, lateT = 0, spoilt = 0;
  const steer = () => {
    if (ctx.q.level === "film") { self.scale = 1; return; }
    if (soft) return;
    if (TQ) {
      while (queries.length && gl.getQueryParameter(queries[0], gl.QUERY_RESULT_AVAILABLE)) {
        const q = queries.shift()!;
        // a jump of the card's clock spoils every question still open; one long stall is no reason to blur
        if (gl.getParameter(TQ.GPU_DISJOINT_EXT)) spoilt = queries.length + 1;
        if (spoilt) spoilt--; else gpuMs += (Math.min((gl.getQueryParameter(q, gl.QUERY_RESULT) as number) / 1e6, 100) - gpuMs) * 0.1;
        free.push(q);
      }
    } else {
      // without a GPU clock: only a frame rate that stays low counts
      lateT = ctx.clock.realDt > 0.0215 ? Math.min(1, lateT + ctx.clock.realDt) : Math.max(0, lateT - ctx.clock.realDt * 0.7);
      gpuMs = lateT > 0.7 ? 16 : lateT < 0.05 ? 10.4 : 12.5;
    }
    // the card works on several frames at once and its clock counts the waiting too, so a frame never costs more than the time
    // from one to the next. On a fast screen that alone tells; on a 60 Hz one the clock says how much is left
    every += (Math.min(ctx.clock.realDt * 1000, 60) - every) * 0.06;
    const cost = TQ ? Math.min(gpuMs, every) : gpuMs;
    // hold between the two lines, so it settles instead of breathing
    // far over the line it takes bigger steps
    if (cost > 13.5) self.scale = Math.max(0.5, self.scale - 0.0035 * Math.min(6, (cost / 13.5) ** 3)); else if (cost > 0 && cost < 11) self.scale = Math.min(1, self.scale + 0.0012);
  };

  /* ---------- hour ---------- */
  const g = { ground: [0, 0, 0] as V3, wall: [0, 0, 0] as V3, sky: [0, 0, 0] as V3 }, tmp: V3 = [0, 0, 0];
  let lutKey = NaN, envKey = "", base = 0, baseSeason = "";
  const hour = () => {
    const season = ctx.season(), clock = ctx.clock;
    if (baseSeason !== season) { baseSeason = season; base = montrealMs(DATE[season], 0); lutKey = NaN; envKey = ""; }
    // steps of 20 s: finer would make far shadows crawl
    const { alt, az } = sunPos(base + Math.round(clock.minute * 3) * 20000);
    sunTrue.set(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt));
    // the moon stands roughly opposite, never lower than 28° so that streets catch some of it
    const mAlt = Math.max(0.5, Math.min(1, -alt * 1.1)), mAz = az + Math.PI - 0.7;
    moonDir.set(Math.sin(mAz) * Math.cos(mAlt), Math.sin(mAlt), -Math.cos(mAz) * Math.cos(mAlt));
    const nt = smooth(0.05, -0.12, alt);
    night.value = nt; snow.value = season === "winter" ? 1 : 0; time.value = clock.t;
    // street lamps come on while the sky still has light: that half hour is the best of the day
    U.rideNight.value.set(nt, smooth(0.09, 0.035, alt), snow.value, clock.t);
    const cloud = season === "winter" ? 0.5 : 0.46, key = Math.round(alt * 500) + snow.value * 1e5 + (season === "summer" ? 1e6 : 0);
    if (key !== lutKey) {
      lutKey = key;
      skyTable(alt, lut);
      for (let i = 0; i < lut.length; i++) lutH[i] = THREE.DataUtils.toHalfFloat(Math.min(60000, lut[i]));
      lutTex.needsUpdate = true;
      const sun = sunColour(alt), b = bounce(lut, sun, alt, snow.value);
      Object.assign(g, b);
      ambientSH(lut, alt, az, b, nt, cloud, sun, sh);
      // a little more sky than nature gives: a screen cannot show what the eye adapts to
      // and less blue, as a camera balanced for shade would have it
      shV.forEach((v, i) => { const y = 0.3 * sh[i * 3] + 0.59 * sh[i * 3 + 1] + 0.11 * sh[i * 3 + 2]; v.set(sh[i * 3], sh[i * 3 + 1], sh[i * 3 + 2]).lerp(c3.setScalar(y), 0.4 * (1 - smooth(0.12, -0.02, alt))).multiplyScalar(1.6); });
      const moon = smooth(-0.07, -0.2, alt), day = alt > -0.075;
      const c = suns[0].color;
      if (day) { c.setRGB(sun[0], sun[1], sun[2]); sunDir.copy(sunTrue); if (sunDir.y < 0.02) { sunDir.y = 0.02; sunDir.normalize(); } } else { c.setRGB(0.055 * moon, 0.075 * moon, 0.125 * moon); sunDir.copy(moonDir); }
      skyU.uSun.value.set(sun[0], sun[1], sun[2]);
      // clouds stay lit for a while after the street has lost the sun
      if (alt < 0.03 && alt > -0.09) { const k = smooth(-0.09, 0.0, alt); skyU.uSun.value.max(c3.set(2.2 * k, 0.75 * k, 0.32 * k)); }
      skyU.uGround.value.set(...b.ground); skyU.uWall.value.set(...b.wall); skyU.uCloud.value = cloud; skyU.uMoon.value = moon;
      const fog = (v: THREE.Vector3, a: number) => { skyAt(lut, 0.06, a, alt, tmp); nightSky(0.05, nt, tmp); v.set(tmp[0], tmp[1], tmp[2]).multiplyScalar(0.82); };
      fog(U.rideFogSun.value, 0.35); fog(U.rideFogSide.value, 1.6); fog(U.rideFogAnti.value, 2.9);
      const h = season === "winter" ? 1.25 : 1;
      U.rideFogB.value.set(9.5e-5 * h, 1.2e-4 * h, 1.75e-4 * h, 1 / 700);
      const lum = (x: V3) => 0.2126 * x[0] + 0.7152 * x[1] + 0.0722 * x[2];
      const L = 0.051 * (lum(sun) * Math.max(0, Math.sin(alt)) * 0.45 + lum(b.sky) * 0.8 + 0.2 * nt + 0.004) * (1 + 0.8 * snow.value);
      // the eye opens furthest between sunset and full night, before lamps and windows take over
      self.exposure = Math.min(6.6 + 3.4 * smooth(0.05, -0.02, alt) * (1 - 0.7 * smooth(-0.06, -0.15, alt)), 1.8 * (0.114 / L) ** 0.72);
    }
    const ek = `${Math.round(alt * 60)}|${Math.round(nt * 8)}|${season}|${ctx.q.level}`;
    if (ek !== envKey) {
      envKey = ek;
      const old = env;
      env = pmrem.fromScene(envScene, 0, 0.1, 100, { size: ctx.q.level === "low" ? 128 : 256 });
      scene.environment = env.texture;
      old?.dispose();
    }
  };

  const proto = THREE.Material.prototype.onBeforeCompile;
  const done = new WeakSet<THREE.Material>();
  const self: LightCore = {
    sunDir, night, snow, wind, time, exposure: 1, scale: soft ? 1 : 0.8, uniforms: U,
    get gpuMs() { return gpuMs; },
    setup(m, opts = {}) {
      if (done.has(m)) return m;
      done.add(m);
      const own = m.onBeforeCompile === proto ? null : m.onBeforeCompile, key = m.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey ? null : m.customProgramCacheKey;
      const flags: Record<string, string> = {};
      if (opts.snow === false) flags.RIDE_NO_SNOW = "";
      if (opts.lamps === false) flags.RIDE_NO_LAMPS = "";
      m.defines = { ...m.defines, ...flags };
      m.onBeforeCompile = function (s, r) { own?.call(this, s, r); Object.assign(s.uniforms, U); injectLight(s); };
      m.customProgramCacheKey = function () { return `ride|${key ? key.call(this) : own ? own.toString() : ""}`; };
      m.needsUpdate = true;
      return m;
    },
    flash(x, y, z, r, gg, b, range) {
      if (ctx.clock.frame !== flashFrame) { flashFrame = ctx.clock.frame; nFlash = 0; }
      if (U.rideNight.value.y <= 0.001) return;
      const dx = x - camera.position.x, dz = z - camera.position.z, d = dx * dx + dz * dz;
      if (d > (NEAR_M * 0.55) ** 2) return;
      let i = nFlash;
      if (nFlash < MAX_FLASH) nFlash++;
      else {
        // full: replace the farthest if this one is nearer
        i = 0;
        for (let k = 1; k < MAX_FLASH; k++) if (flashes[k * 8 + 7] > flashes[i * 8 + 7]) i = k;
        if (flashes[i * 8 + 7] <= d) return;
      }
      const o = i * 8;
      flashes[o] = x; flashes[o + 1] = y; flashes[o + 2] = z; flashes[o + 3] = r; flashes[o + 4] = gg; flashes[o + 5] = b; flashes[o + 6] = Math.min(30, range); flashes[o + 7] = d;
    },
    async init(progress) {
      const m = pass("noise", NOISE_FRAG, {});
      draw(m, noise); renderer.setRenderTarget(null); m.dispose();
      progress(0.5);
      hour();
      progress(1);
    },
    resize() { build(); },
    retune() { setShadows(ctx.q); build(); envKey = ""; },
    update() {
      hour();
      const p = ctx.player, on = U.rideNight.value.y, s = Math.sin(p.heading), c = Math.cos(p.heading);
      U.rideBeamP.value.set(p.pos.x + s * 0.75, p.pos.y + 0.8 + Math.sin(p.wheelie) * 0.6, p.pos.z - c * 0.75, 26);
      const el = -0.13 + p.wheelie * 0.9, a = p.heading + p.steer * 0.8;
      U.rideBeamD.value.set(Math.sin(a) * Math.cos(el), Math.sin(el), -Math.cos(a) * Math.cos(el), on * 7);
      lampField();
      placeShadows();
      steer();
    },
    render() {
      if (!main) build();
      const rt = main!, q = ctx.q, k = self.scale, w = Math.max(2, Math.round(W * k)), h = Math.max(2, Math.round(H * k));
      uScale.value.set(w / W, h / H);
      rt.viewport.set(0, 0, w, h); rt.scissor.set(0, 0, w, h); rt.scissorTest = k < 1;
      if (TQ && !soft && queries.length < 4) { timing = free.pop() ?? gl.createQuery(); if (timing) gl.beginQuery(TQ.TIME_ELAPSED_EXT, timing); }
      renderer.setRenderTarget(rt);
      look.x = camera.position.x; look.y = camera.position.y; look.z = camera.position.z;
      look.px = (h * 0.5 * camera.zoom) / Math.tan((camera.fov * Math.PI) / 360); look.least = LEAST[q.level];
      const world = ctx.world as WorldCore;
      world.sight(camera.position); look.horizon = world.horizon;
      const smoothed = !!(past && next), P = camera.projectionMatrix;
      const J = taa.uniforms.uJit.value as THREE.Vector2, [jx, jy] = smoothed ? jit[frames % (k < 0.8 ? 16 : 8)] : [0, 0];
      frames++;
      J.set(jx, jy); U.rideMip.value = smoothed ? k * 0.8 : 1; U.rideDith.value.set(1, 1).multiplyScalar(smoothed ? (frames % 32) * 5.588238 : 0);
      plain.copy(P); nowPV.copy(P).multiply(camera.matrixWorldInverse);
      P.elements[8] -= (2 * jx) / w; P.elements[9] -= (2 * jy) / h;
      renderer.render(scene, camera);
      P.copy(plain);
      everyone();
      const tan = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom;
      uProj.value.set(camera.near, camera.far, tan * camera.aspect, tan);
      const F = final.uniforms;
      let src: THREE.Texture = rt.texture;
      if (aoA && aoB) {
        (aoMat.uniforms.uPx.value as THREE.Vector2).set(1 / aoA.width, 1 / aoA.height);
        draw(aoMat, aoA);
        const d = blur.uniforms.uDir.value as THREE.Vector2;
        blur.uniforms.tAO.value = aoA.texture; d.set(1 / aoA.width, 0); draw(blur, aoB);
        blur.uniforms.tAO.value = aoB.texture; d.set(0, 1 / aoA.height); draw(blur, aoA);
        F.tAO.value = aoA.texture;
      }
      const used = F.uScale.value as THREE.Vector2; used.copy(uScale.value);
      if (past && next) {
        const T = taa.uniforms;
        motion();
        T.tSrc.value = rt.texture; T.tHist.value = past.texture; T.tAO.value = aoA?.texture ?? null; T.uAO.value = aoA ? 0.95 : 0;
        (T.uSize.value as THREE.Vector4).set(w, h, W, H); T.uExposure.value = self.exposure; T.uFresh.value = fresh ? 1 : 0;
        draw(taa, next); [past, next] = [next, past];
        fresh = false; seenPV.copy(nowPV); src = past.texture; used.set(1, 1);
      }
      if (tDepth.value && rideUI.getState().phase === "photo") {
        dofRT ??= new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false });
        const part = smoothed ? 1 : k;
        dofRT.viewport.set(0, 0, Math.round(W * part), Math.round(H * part));
        dof.uniforms.tSrc.value = src; (dof.uniforms.uPx.value as THREE.Vector2).set(1 / (W * part), 1 / (H * part)); (dof.uniforms.uSrc.value as THREE.Vector2).copy(used);
        dof.uniforms.uFocus.value = Math.max(0.8, c3.copy(ctx.player.pos).setY(ctx.player.pos.y + 1).distanceTo(camera.position));
        // pixels of blur for one dioptre: like a 50 mm lens at f/2, whatever the picture's size
        dof.uniforms.uAperture.value = H * part * 0.075;
        draw(dof, dofRT); src = dofRT.texture;
      }
      F.tSrc.value = src; (F.uPx.value as THREE.Vector2).set(1 / W, 1 / H);
      if (chain.length) {
        const D = down.uniforms, D2 = D.uPx.value as THREE.Vector2, S = D.uScale.value as THREE.Vector2;
        D.uExposure.value = self.exposure;
        chain.forEach((t, i) => {
          const from = i ? chain[i - 1] : null;
          D.tSrc.value = from ? from.texture : src; D.uFirst.value = i ? 0 : 1; S.set(i ? 1 : used.x, i ? 1 : used.y);
          D2.set(1 / (from?.width ?? W), 1 / (from?.height ?? H)); draw(down, t);
        });
        const auto = renderer.autoClear; renderer.autoClear = false;
        for (let i = chain.length - 1; i > 0; i--) { up.uniforms.tSrc.value = chain[i].texture; (up.uniforms.uPx.value as THREE.Vector2).set(1 / chain[i].width, 1 / chain[i].height); up.uniforms.uGain.value = 0.85; draw(up, chain[i - 1]); }
        renderer.autoClear = auto;
        F.tBloom.value = chain[0].texture;
      }
      F.uBloom.value = chain.length ? 0.05 + 0.1 * night.value : 0; F.uAO.value = aoA && !smoothed ? 0.95 : 0;
      F.uExposure.value = self.exposure; F.uTime.value = ctx.clock.frame % 16;
      draw(final, null);
      if (timing) { gl.endQuery(TQ!.TIME_ELAPSED_EXT); queries.push(timing); timing = null; }
    },
    dispose() {
      drop(); field.dispose(); noise.dispose(); lutTex.dispose(); env?.dispose(); pmrem.dispose(); tri.dispose(); still.g.dispose(); moving.g.dispose();
      for (const m of [lampMat, taa, down, up, blur, dof, aoMat, final, sky.material as THREE.Material, envSky.material as THREE.Material]) m.dispose();
      for (const l of suns) { l.shadow.map?.depthTexture?.dispose(); l.shadow.dispose(); scene.remove(l, l.target); }
      queries.concat(free).forEach((x) => gl.deleteQuery(x));
      scene.remove(sky); scene.environment = null;
    },
  };
  setShadows(ctx.q);
  return self;
}
