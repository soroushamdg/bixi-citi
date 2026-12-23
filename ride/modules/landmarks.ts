/**
 * The city's famous buildings on their true footprints, modelled by formula in ride/far/lm and drawn together with a variant
 * of the world material: floodlights by night and lettering of their own. Walls and posts join the tiles' collisions.
 * Marché Jean-Talon, Schwartz's and the bagel shops stand among the houses and are drawn with them (ride/build/signature).
 */
import * as THREE from "three";
import { project } from "@/lib/geo";
import { RIDE_TILE, tileKey, tileOf } from "@/lib/ride/geo";
import { Grid } from "../core/grid";
import type { ModuleFactory, TileState } from "../core/types";
import { geometryOf } from "../core/world";
import { WHEEL } from "../far/lm/modern";
import type { LmPart } from "../far/lm/kit";
import type { LmAsk, LmReply } from "../far/lm.worker";
import { LIT, swap, worldVariant } from "../far/material";
import { EXTRA, SITES, toLocal, type Site } from "../far/places";
import type { LightCore } from "./light";

/** measured from the middle; the others stand level with their front door */
const MIDDLE = new Set(["stadium", "habitat", "pvm", "greenhouses", "wheel", "cross", "calder", "biosphere", "clock", "fiveroses", "desjardins"]);
/** pieces of wall stay shorter than what a tile may reach past its edge */
const PIECE = 25;
type Solid = TileState & { walls: Grid | null; mesh?: (THREE.Mesh & { parts: Array<{ name: string; from: number }> }) | null };

export const createLandmarks: ModuleFactory = (ctx) => {
  const { scene, world, renderer } = ctx, light = ctx.light as LightCore, gl = renderer.getContext() as WebGL2RenderingContext;
  const root = new THREE.Group(); root.name = "landmarks"; scene.add(root);

  /* ---------- lettering: eight rows; the last holds the clock ---------- */
  const board = document.createElement("canvas"); board.width = 1024; board.height = 512;
  const pen = board.getContext("2d")!, atlas = new THREE.CanvasTexture(board);
  atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 8;
  const letters = () => {
    pen.fillStyle = "#e01a12"; pen.textAlign = "center"; pen.textBaseline = "middle"; pen.font = "700 66px Arial, Helvetica, sans-serif";
    for (const [t, x, w] of [["FARINE", 192, 376], ["FIVE ROSES", 727, 584]] as const) { pen.save(); pen.translate(x, 34); pen.scale(w / pen.measureText(t).width, 1); pen.fillText(t, 0, 0); pen.restore(); }
  };
  let shown = -1;
  const clock = () => {
    const now = Math.floor(ctx.clock.minute / 5) * 5; if (now === shown) return;
    shown = now;
    pen.clearRect(0, 448, 64, 64); pen.save(); pen.translate(32, 480);
    pen.fillStyle = "#f2eedf"; pen.beginPath(); pen.arc(0, 0, 31, 0, 7); pen.fill();
    pen.strokeStyle = pen.fillStyle = "#1c1a18"; pen.lineWidth = 1.4; pen.beginPath(); pen.arc(0, 0, 29, 0, 7); pen.stroke();
    for (let i = 0; i < 12; i++) { pen.save(); pen.rotate((i * Math.PI) / 6); pen.fillRect(-1.2, -27, 2.4, i % 3 ? 5 : 8); pen.restore(); }
    for (const [a, l, w] of [[(now / 720) * Math.PI * 2, 15, 3.4], [((now % 60) / 60) * Math.PI * 2, 24, 2.2]]) { pen.save(); pen.rotate(a); pen.fillRect(-w / 2, -l, w, l + 4); pen.restore(); }
    pen.restore(); atlas.needsUpdate = true;
  };
  letters();

  const material = worldVariant(ctx, "landmarks", (s) => {
    s.uniforms.uSign = { value: atlas };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 flood;\nvarying vec4 vFlood;").replace("#include <project_vertex>", "#include <project_vertex>\nvFlood = flood;");
    let q = swap(s.fragmentShader, LIT, `${LIT}\nvarying vec4 vFlood;
      // lamps stand at the foot every few metres: pools side by side, ledges bright from below and dark on top
      float floodAt(vec3 n, int kind) { if (kind != 0 && kind != 5) return 0.0; float s = dot(vRideW.xz, normalize(vec2(-n.z, n.x) + 1e-4)); return 0.15 * clamp(0.75 - n.y, 0.12, 1.4) * (0.72 + 0.28 * cos(s * 0.9)); }`);
    // letters stand free: what is not paint is air. Tubes shine by themselves, a lit dial only as strongly as its board
    q = swap(q, "vec4 a = textureGrad(uSign, uv, dx, dy);", "vec4 a = textureGrad(uSign, uv, dx, dy); if (rnd > 128.0 && a.a < 0.5) discard;");
    q = swap(q, "totalEmissiveRadiance += em;", "totalEmissiveRadiance += em * (kind == 7 && ex > 254.0 ? 5.0 : 1.0) + alb * pow(vFlood.rgb, vec3(2.2)) * vFlood.a * rideNight.y * ao * floodAt(Nw, kind);");
    s.fragmentShader = q;
  });

  /* ---------- places ---------- */
  const up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  const place = (s: Site) => {
    const [x, y] = project(s.lat, s.lon), a = (s.axis * Math.PI) / 180, f = MIDDLE.has(s.key) ? 0 : s.L / 2 + 2;
    const pos = new THREE.Vector3(x, world.groundY(x + Math.sin(a) * f, -(y + Math.cos(a) * f)), -y);
    return { pos, m: new THREE.Matrix4().compose(pos, new THREE.Quaternion().setFromAxisAngle(up, Math.PI / 2 - a), one) };
  };
  /** walls and posts by tile, tile-local */
  const solid = new Map<string, { seg: number[]; cir: number[] }>();
  const here = (x: number, z: number) => {
    const [u, w] = tileOf(x, -z), key = tileKey(u, w); let l = solid.get(key); if (!l) solid.set(key, (l = { seg: [], cir: [] }));
    return { l, ox: u * RIDE_TILE, oz: -w * RIDE_TILE };
  };
  const v = new THREE.Vector3(), v2 = new THREE.Vector3();
  const enlist = (p: LmPart, m: THREE.Matrix4, y: number) => {
    for (let i = 0; i < p.seg.length; i += 5) {
      const a = v.set(p.seg[i], 0, p.seg[i + 1]).applyMatrix4(m), b = v2.set(p.seg[i + 2], 0, p.seg[i + 3]).applyMatrix4(m), n = Math.max(1, Math.ceil(a.distanceTo(b) / PIECE)), dx = (b.x - a.x) / n, dz = (b.z - a.z) / n;
      for (let k = 0; k < n; k++) { const x = a.x + dx * k, z = a.z + dz * k, { l, ox, oz } = here(x + dx / 2, z + dz / 2); l.seg.push(x - ox, z - oz, x + dx - ox, z + dz - oz, y + p.seg[i + 4]); }
    }
    for (let i = 0; i < p.cir.length; i += 4) { v.set(p.cir[i], 0, p.cir[i + 1]).applyMatrix4(m); const { l, ox, oz } = here(v.x, v.z); l.cir.push(v.x - ox, v.z - oz, p.cir[i + 2], y + p.cir[i + 3]); }
  };

  /* ---------- the houses that stand where a landmark does ---------- */
  const inExtra = (x: number, z: number) => { for (const s of EXTRA) { const [p, q] = toLocal(s, x, -z); if (Math.abs(p) < s.L / 2 + 1.6 && Math.abs(q) < s.W / 2 + 1.6) return true; } return false; };
  const near = EXTRA.map((s) => { const [x, y] = project(s.lat, s.lon); return { x, z: -y, r: Math.hypot(s.L, s.W) / 2 + 4 }; });
  const touches = (t: TileState) => near.some((n) => { const x0 = t.u * RIDE_TILE, z1 = -t.w * RIDE_TILE; return n.x + n.r > x0 && n.x - n.r < x0 + RIDE_TILE && n.z - n.r < z1 && n.z + n.r > z1 - RIDE_TILE; });
  const cleared = new WeakSet<object>(), walled = new WeakMap<object, Grid>();
  /** the records carry no mark for these three, so their plain blocks are in the tile's buffers: fold them to a point there */
  const clear = (t: Solid) => {
    const m = t.mesh; if (!m || cleared.has(m)) return;
    cleared.add(m);
    const at = m.geometry.getAttribute("position") as unknown as THREE.GLBufferAttribute, n = at.count, ox = t.u * RIDE_TILE, oz = -t.w * RIDE_TILE;
    gl.bindBuffer(gl.ARRAY_BUFFER, at.buffer as WebGLBuffer);
    m.parts.forEach(({ name, from }, i) => {
      if (name !== "bld" && name !== "trim") return;
      const end = m.parts[i + 1]?.from ?? n, P = new Float32Array((end - from) * 3); if (!P.length) return;
      gl.getBufferSubData(gl.ARRAY_BUFFER, from * 12, P);
      let hit = false;
      for (let k = 0; k < P.length; k += 3) if (inExtra(P[k] + ox, P[k + 2] + oz)) { P[k] = P[k + 2] = 0; P[k + 1] = -50; hit = true; }
      if (hit) gl.bufferSubData(gl.ARRAY_BUFFER, from * 12, P);
    });
  };
  const wall = (t: Solid) => {
    const b = t.built; if (!b) return;
    const more = solid.get(t.key), house = touches(t); if (!more && !house) return;
    let g = walled.get(b);
    if (!g) {
      let S = Array.from(b.seg); const ox = t.u * RIDE_TILE, oz = -t.w * RIDE_TILE;
      if (house) { const keep: number[] = []; for (let i = 0; i < S.length; i += 5) if (!inExtra((S[i] + S[i + 2]) / 2 + ox, (S[i + 1] + S[i + 3]) / 2 + oz)) keep.push(S[i], S[i + 1], S[i + 2], S[i + 3], S[i + 4]); S = keep; }
      g = new Grid(new Float32Array(more ? S.concat(more.seg) : S), new Float32Array(more ? Array.from(b.cir).concat(more.cir) : b.cir), ox, oz);
      walled.set(b, g);
    }
    t.walls = g;
  };

  /* ---------- arrival ---------- */
  let batch: THREE.BatchedMesh | null = null, rotor: THREE.Mesh | null = null, cabins: THREE.InstancedMesh | null = null, beam: THREE.Mesh | null = null, built = false;
  const dress = (p: LmPart) => { const g = geometryOf(p.mesh); g.setAttribute("flood", new THREE.BufferAttribute(p.flood, 4, true)); return g; };
  const receive = (parts: LmPart[]) => {
    const still = parts.filter((p) => p.key !== "rotor" && p.key !== "cabin");
    batch = new THREE.BatchedMesh(still.length, still.reduce((s, p) => s + p.mesh.position.length / 3, 0), still.reduce((s, p) => s + p.mesh.index.length, 0), material);
    batch.name = "landmarks"; batch.castShadow = batch.receiveShadow = true; batch.frustumCulled = false; batch.sortObjects = false;
    for (const p of still) {
      const { m, pos } = place(SITES.find((s) => s.key === p.key)!), g = dress(p);
      batch.setMatrixAt(batch.addInstance(batch.addGeometry(g)), m); g.dispose();
      enlist(p, m, pos.y);
    }
    root.add(batch);
    const turn = parts.find((p) => p.key === "rotor"), car = parts.find((p) => p.key === "cabin"), site = SITES.find((s) => s.key === "wheel");
    if (turn && car && site) {
      const hold = new THREE.Group(); place(site).m.decompose(hold.position, hold.quaternion, hold.scale); hold.position.y += WHEEL.hub; root.add(hold);
      rotor = new THREE.Mesh(dress(turn), material); cabins = new THREE.InstancedMesh(dress(car), material, WHEEL.n);
      for (const m of [rotor, cabins]) { m.castShadow = m.receiveShadow = true; m.name = "wheel"; hold.add(m); }
      cabins.boundingSphere = new THREE.Sphere(new THREE.Vector3(), WHEEL.r + 5);
    }
    const tower = SITES.find((s) => s.key === "pvm")!;
    beam = new THREE.Mesh(beams(), new THREE.ShaderMaterial({
      name: "beacon", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { rideNight: light.uniforms.rideNight as THREE.IUniform },
      vertexShader: "varying vec2 vT; varying vec3 vN, vW; void main() { vT = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
      // a cone of lit haze: densest through its middle, gone after a kilometre and a half
      fragmentShader: "varying vec2 vT; varying vec3 vN, vW; uniform vec4 rideNight; void main() { float f = abs(dot(normalize(vN), normalize(cameraPosition - vW))); gl_FragColor = vec4(vec3(0.8, 0.88, 1.0) * f * f * pow(1.0 - vT.x, 2.2) * rideNight.y * 0.05, 1.0); }",
    }));
    beam.position.copy(place(tower).pos); beam.position.y += 198; beam.renderOrder = 940; beam.frustumCulled = false; root.add(beam);
    built = true;
    for (const t of world.tiles()) wall(t as Solid);
  };
  /** four narrow cones lying flat, a quarter turn apart */
  const beams = () => {
    const P: number[] = [], N: number[] = [], T: number[] = [], I: number[] = [], n = 14, L = 1500;
    for (let b = 0; b < 4; b++) for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2, c = Math.cos((b * Math.PI) / 2), s = Math.sin((b * Math.PI) / 2), base = P.length / 3;
      for (const [d, r] of [[3, 1.4], [L, 30]]) { P.push(c * d - s * Math.cos(a) * r, Math.sin(a) * r + d * 0.03, s * d + c * Math.cos(a) * r); N.push(-s * Math.cos(a), Math.sin(a), c * Math.cos(a)); T.push(d / L, 0); }
      if (i < n) I.push(base, base + 1, base + 3, base, base + 3, base + 2);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I);
    return g;
  };

  let worker: Worker | null = null;
  const m4 = new THREE.Matrix4();
  return {
    name: "landmarks",
    init: () => new Promise<void>((ok) => {
      worker = new Worker(new URL("../far/lm.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = ({ data }: MessageEvent<LmReply>) => { receive(data.parts); worker!.terminate(); worker = null; ok(); };
      worker.onerror = (e) => { console.error("landmarks worker", e.message); ok(); };
      worker.postMessage({ keys: [...SITES.map((s) => s.key), "rotor", "cabin"] } satisfies LmAsk);
    }),
    onTile(t) { if (touches(t)) clear(t as Solid); if (built) wall(t as Solid); },
    update() {
      if (!rotor || !cabins || !beam) return;
      clock();
      // once round in twelve minutes, cabins upright
      const a = (ctx.clock.t / 720) * Math.PI * 2;
      rotor.rotation.x = -a;
      for (let i = 0; i < WHEEL.n; i++) { const b = a + (i / WHEEL.n) * Math.PI * 2; cabins.setMatrixAt(i, m4.makeTranslation(0, Math.sin(b) * WHEEL.r, Math.cos(b) * WHEEL.r)); }
      cabins.instanceMatrix.needsUpdate = true;
      beam.rotation.y = -ctx.clock.t * 0.21;
      beam.visible = (light.uniforms.rideNight.value as THREE.Vector4).y > 0.3;
    },
    dispose() {
      worker?.terminate(); scene.remove(root); batch?.dispose(); cabins?.dispose(); atlas.dispose(); material.dispose();
      for (const m of [rotor, cabins, beam]) m?.geometry.dispose();
      (beam?.material as THREE.Material | undefined)?.dispose();
    },
  };
};
