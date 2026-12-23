/**
 * Street furniture on the main thread: one InstancedMesh per model for all
 * tiles together, and one more for everything printed or lit from inside
 * (street names, ARRÊT, parking signs, signal lenses), which share an atlas.
 *
 * Other modules: ctx.get<PropsModule>("props")!.signals
 *   list                    every traffic light standing now, by id
 *   phase(node, heading, t) what the light for traffic riding along `heading` at a graph node shows at time t
 *   setState(id, state)     take a light over; until then it follows phase() by itself
 */
import * as THREE from "three";
import { INST } from "../core/build";
import type { PassFrustum } from "../core/cells";
import { geometryOf } from "../core/world";
import type { ModuleFactory, RideModule, TileState } from "../core/types";
import { LENS, PLATE, model, type ModelName } from "../build/street/models";
import { axisOf, phaseAt, type SignalState } from "../build/street/signals";
import { RIDE_TILE } from "@/lib/ride/geo";
import { Atlas, CELL, type CellName } from "../build/street/atlas";

export type { SignalState } from "../build/street/signals";
export interface SignalInfo { id: number; x: number; z: number; /** the way its lenses face; traffic it governs rides the other way */ heading: number; /** nearest graph node with lights, −1 if none */ node: number; state: SignalState }
export interface Signals {
  list: ReadonlyMap<number, SignalInfo>;
  phase(node: number, heading: number, t: number): SignalState;
  setState(id: number, state: SignalState): void;
}
export interface PropsModule extends RideModule { signals: Signals }

/** instance list → model, how far it is drawn (m, at High), and the simple model used from `swap` on */
interface Kind { from: string; hi: ModelName; reach: number; swap?: number; lo?: ModelName; flag?: number }
const KINDS: Kind[] = [
  { from: "lampCobra", hi: "lampCobra", reach: 750, swap: 70, lo: "lampCobraFar" }, { from: "lampGlobe", hi: "lampGlobe", reach: 450, swap: 45, lo: "lampGlobeFar" },
  { from: "signal", hi: "signal", reach: 420, swap: 70, lo: "signalFar" }, { from: "signal", hi: "signalArm", reach: 300, flag: 1 },
  { from: "post", hi: "post", reach: 130 }, { from: "utilityPole", hi: "utilityPole", reach: 320, swap: 45, lo: "utilityPoleFar" },
  { from: "hydrant", hi: "hydrant", reach: 90 }, { from: "bench", hi: "bench", reach: 90 }, { from: "bin", hi: "bin", reach: 80 }, { from: "bikeRack", hi: "bikeRack", reach: 75 }, { from: "bike", hi: "bike", reach: 85 },
  { from: "planter", hi: "planter", reach: 95 }, { from: "mailbox", hi: "mailbox", reach: 100 }, { from: "bollard", hi: "bollard", reach: 80 }, { from: "table", hi: "table", reach: 80 },
  { from: "cone", hi: "cone", reach: 110 }, { from: "barrier", hi: "barrier", reach: 120 }, { from: "parkingMeter", hi: "parkingMeter", reach: 90 },
];
/** width and height of each printed face, metres */
const FACE: Record<number, readonly [number, number]> = {
  [PLATE.stop]: [0.76, 0.76], [PLATE.back]: [0.76, 0.76], [PLATE.noParking]: [0.3, 0.45], [PLATE.bus]: [0.46, 0.78], [PLATE.street]: [1.16, 0.326], [PLATE.station]: [2.1, 0.42],
};
const BIKES = ["#1d1f22", "#8b1e24", "#1f3f66", "#d8d6cf", "#2f5d46", "#c9772b", "#6d7378", "#77a8b8"].map((c) => new THREE.Color(c));
const LENSES = 5;

export const createProps: ModuleFactory = (ctx): PropsModule => {
  const root = new THREE.Group();
  root.name = "props"; root.matrixAutoUpdate = false;
  ctx.scene.add(root);

  /* ---------- instanced models ---------- */
  /** instances nearest first, so that a shadow map can take the few it reaches */
  class Batch extends THREE.InstancedMesh {
    all = 0; dist = new Float32Array(0); tall = 2;
    intersectsFrustum(f: THREE.Frustum): boolean {
      const pass = (f as PassFrustum).pass;
      if (!pass) return this.all > 0;
      // a tall thing outside the map can still throw its shadow into it; 6: how far the camera moves between two gathers
      const far = pass.reach + 6 + Math.min(60, (this.tall * Math.hypot(pass.fall.x, pass.fall.z)) / Math.max(0.05, -pass.fall.y));
      let a = 0, b = this.all;
      while (a < b) { const m = (a + b) >> 1; if (this.dist[m] < far) a = m + 1; else b = m; }
      this.count = a;
      return a > 0;
    }
    onAfterShadow = () => { this.count = this.all; };
  }
  /** what a gather collects before it is sorted; shared by all pools */
  let bag = new Float32Array(256 * 19), order = new Float64Array(256);
  class Pool {
    mesh: Batch; n = 0;
    constructor(name: ModelName, private shadow: boolean, private tinted = false) {
      this.mesh = this.make(geometryOf(model(name)), 64);
      this.mesh.name = `prop:${name}`;
      this.mesh.geometry.computeBoundingBox();
      this.mesh.tall = this.mesh.geometry.boundingBox!.max.y;
    }
    private make(g: THREE.BufferGeometry, cap: number) {
      const m = new Batch(g, ctx.worldMaterial, cap);
      m.castShadow = this.shadow; m.receiveShadow = true; m.matrixAutoUpdate = false; m.count = 0; m.visible = false; m.dist = new Float32Array(cap);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (this.tinted) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
      root.add(m);
      return m;
    }
    add(e: ArrayLike<number>, d: number, c?: THREE.Color) {
      const o = this.n * 19;
      if (o === bag.length) { const b = new Float32Array(o * 2), k = new Float64Array(this.n * 2); b.set(bag); k.set(order); bag = b; order = k; }
      bag.set(e, o);
      if (c) c.toArray(bag, o + 16);
      // whole centimetres, then the place in the bag
      order[this.n] = Math.round(d * 100) * 65536 + this.n;
      this.n++;
    }
    done() {
      const n = this.n, cap = this.mesh.instanceMatrix.count;
      if (n > cap) {
        const old = this.mesh;
        this.mesh = this.make(old.geometry, Math.max(n, cap * 2));
        this.mesh.name = old.name; this.mesh.tall = old.tall;
        root.remove(old); old.dispose();
      }
      const m = this.mesh, M = m.instanceMatrix.array as Float32Array, C = m.instanceColor?.array as Float32Array | undefined;
      order.subarray(0, n).sort();
      for (let i = 0; i < n; i++) {
        const k = order[i] % 65536, o = k * 19;
        for (let j = 0; j < 16; j++) M[i * 16 + j] = bag[o + j];
        if (C) for (let j = 0; j < 3; j++) C[i * 3 + j] = bag[o + 16 + j];
        m.dist[i] = (order[i] - k) / 6553600;
      }
      m.count = m.all = n; m.visible = n > 0;
      m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n * 16); m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
  const pools = KINDS.map((k) => ({ k, hi: new Pool(k.hi, true, k.hi === "bike"), lo: k.lo ? new Pool(k.lo, true) : null }));

  /* ---------- printed faces and lenses ---------- */
  const atlas = new Atlas(ctx.renderer, ctx.q.level === "low" ? 1024 : 2048);
  const plate = new THREE.PlaneGeometry(1, 1);
  // PlaneGeometry looks to +z; models look to −z
  plate.rotateY(Math.PI);
  let cap = 512, nPlates = 0, nLens = 0;
  const lensGlow = { value: 1 };
  const plateMat = new THREE.MeshStandardMaterial({ name: "plates", map: atlas.texture, alphaTest: 0.5, roughness: 0.45 });
  plateMat.onBeforeCompile = (s) => {
    s.uniforms.uLens = lensGlow;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 aRect;\nattribute float aGlow;\nvarying float vGlow;")
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvMapUv = aRect.xy + vec2(uv.x, 1.0 - uv.y) * aRect.zw;\nvGlow = aGlow;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vGlow;\nuniform float uLens;")
      // a lens shines its own colour; printed faces give a little back at night, like the reflective sheeting they are
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * (vGlow > 0.5 ? uLens : 0.02);\nif (vGlow > 0.5) diffuseColor.rgb = vec3(0.02);");
  };
  plateMat.customProgramCacheKey = () => "ride-plates";
  ctx.light.setup(plateMat);
  const makePlates = (n: number) => {
    const g = plate.clone(), m = new THREE.InstancedMesh(g, plateMat, n);
    g.setAttribute("aRect", new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aGlow", new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.name = "prop:plates"; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.count = 0;
    root.add(m);
    return m;
  };
  let plates = makePlates(cap);
  const E = new Float32Array(16);
  /** matrix of a thing standing at x, y, z with its front to `h` */
  const place = (x: number, y: number, z: number, h: number, sx: number, sy = sx, sz = sx) => {
    const c = Math.cos(h), s = Math.sin(h);
    E[0] = c * sx; E[1] = 0; E[2] = s * sx; E[3] = 0; E[4] = 0; E[5] = sy; E[6] = 0; E[7] = 0; E[8] = -s * sz; E[9] = 0; E[10] = c * sz; E[11] = 0; E[12] = x; E[13] = y; E[14] = z; E[15] = 1;
    return E;
  };
  const setPlate = (i: number, r: readonly number[], glow: number) => {
    (plates.instanceMatrix.array as Float32Array).set(E, i * 16);
    (plates.geometry.attributes.aRect.array as Float32Array).set(r, i * 4);
    (plates.geometry.attributes.aGlow.array as Float32Array)[i] = glow;
  };
  const growPlates = (n: number) => {
    if (n <= cap) return;
    while (cap < n) cap *= 2;
    root.remove(plates); plates.geometry.dispose(); plates.dispose();
    plates = makePlates(cap);
  };

  /* ---------- traffic lights ---------- */
  interface Light extends SignalInfo { y: number; arm: boolean; own: boolean; key: string; at: number }
  const lights = new Map<number, Light>();
  const refs = new Map<number, number>();
  const refOf = (node: number) => {
    let r = refs.get(node);
    if (r === undefined) {
      r = (32 * Math.PI) / 180; // the city's grid, for a junction the graph does not know
      const e = node >= 0 ? ctx.graph.out(node)[0] : undefined;
      if (e !== undefined) {
        const l = ctx.graph.line(e), n = l.length, [x, z] = ctx.graph.nodePos(node), a = Math.hypot(l[0] - x, l[1] - z) < Math.hypot(l[n - 2] - x, l[n - 1] - z);
        if (n >= 4) r = a ? Math.atan2(l[2] - l[0], -(l[3] - l[1])) : Math.atan2(l[n - 4] - l[n - 2], -(l[n - 3] - l[n - 1]));
      }
      refs.set(node, r);
    }
    return r;
  };
  const sig = ctx.graph.file.sig;
  const nodeAt = (x: number, z: number) => {
    let best = -1, bd = 45;
    for (const s of sig) { const dx = ctx.graph.file.n[s * 2] / 10 - x, dz = -ctx.graph.file.n[s * 2 + 1] / 10 - z; if (Math.abs(dx) < bd && Math.abs(dz) < bd) { const d = Math.hypot(dx, dz); if (d < bd) { bd = d; best = s; } } }
    return best;
  };
  const signals: Signals = {
    list: lights,
    phase: (node, heading, t) => phaseAt(node, axisOf(heading, refOf(node)), t),
    setState(id, state) { const l = lights.get(id); if (l) { l.own = true; l.state = state; } },
  };

  /* ---------- gather what is near ---------- */
  const tiles = new Map<string, TileState>();
  let dirty = true, lx = NaN, lz = NaN;
  const reachK = () => (ctx.q.level === "low" ? 0.55 : ctx.q.level === "standard" ? 0.8 : ctx.q.level === "film" ? 1.4 : 1);
  const near: Light[] = [];
  const show = new Set<string>();
  const gather = () => {
    const cx = ctx.camera.position.x, cz = ctx.camera.position.z, q = reachK();
    lx = cx; lz = cz; dirty = false;
    for (const p of pools) for (const far of [false, true]) {
      const pool = far ? p.lo : p.hi, S = p.lo ? p.k.swap! * Math.max(0.7, q) : Infinity, R0 = far ? S : 0, R1 = far ? p.k.reach * q : Math.min(S, p.k.reach * q);
      if (!pool) continue;
      pool.n = 0;
      for (const t of tiles.values()) {
        const ox = t.u * RIDE_TILE, oz = -t.w * RIDE_TILE, L = t.built!.inst[p.k.from];
        if (!L) continue;
        for (let i = 0; i < L.length; i += INST) {
          if (p.k.flag && !L[i + 7]) continue;
          const x = L[i] + ox, z = L[i + 2] + oz, d = Math.sqrt((x - cx) ** 2 + (z - cz) ** 2);
          if (d > R1 || d <= R0) continue;
          place(x, L[i + 1], z, L[i + 3], L[i + 4]);
          pool.add(E, d, p.k.hi === "bike" ? BIKES[Math.floor(L[i + 6] * BIKES.length) % BIKES.length] : undefined);
        }
      }
      pool.done();
    }

    // printed faces
    near.length = 0;
    for (const l of lights.values()) if (Math.hypot(l.x - cx, l.z - cz) < 300 * q) near.push(l);
    let total = near.length * LENSES;
    for (const t of tiles.values()) total += (t.built!.inst.plate?.length ?? 0) / INST;
    growPlates(total);
    nPlates = 0; show.clear();
    for (const t of tiles.values()) {
      const L = t.built!.inst.plate, ox = t.u * RIDE_TILE, oz = -t.w * RIDE_TILE;
      if (!L) continue;
      for (let i = 0; i < L.length; i += INST) {
        const x = L[i] + ox, z = L[i + 2] + oz, d = Math.hypot(x - cx, z - cz), face = L[i + 5];
        if (d > (face === PLATE.street ? 75 : 125) * q) continue;
        // drop faces turned away: they cannot be seen until the next gather
        if ((cx - x) * Math.sin(L[i + 3]) - (cz - z) * Math.cos(L[i + 3]) < -7) continue;
        const text = t.data.prop[L[i + 7] >> 1]?.[4] ?? "";
        let r: readonly number[];
        if (face === PLATE.street) { const name = text.split("|")[L[i + 7] & 1]; if (!name) continue; show.add(name); r = atlas.text(name, "street", show); }
        else if (face === PLATE.station) { const k = L[i + 7] & 1 ? "MÉTROPOLITAIN" : text; if (!k) continue; show.add(k); r = atlas.text(k, L[i + 7] & 1 ? "nouveau" : "station", show); }
        else r = CELL[(["stop", "back", "noParking", "bus"] as const)[face]];
        const [w, h] = FACE[face], k = face === PLATE.station && !(L[i + 7] & 1) ? 0.42 : 1;
        place(x, L[i + 1], z, L[i + 3], w * k, h * k, 1);
        setPlate(nPlates++, r, 0);
      }
    }
    near.forEach((l, i) => { l.at = nPlates + i * LENSES; l.key = ""; });
    nLens = near.length * LENSES;
    plates.count = nPlates + nLens; plates.visible = plates.count > 0;
    relight(true);
  };

  /* lenses: pole head, two on the arm, people's lights left and right */
  const HIDE: readonly number[] = [0, 0, 0, 0];
  const lens = (i: number, l: Light, p: readonly [number, number, number] | null, cell: CellName | null, size: number, turn = 0) => {
    if (!p || !cell) { place(l.x, l.y, l.z, 0, 0); setPlate(i, HIDE, 1); return; }
    const c = Math.cos(l.heading), s = Math.sin(l.heading);
    place(l.x + p[0] * c - p[2] * s, l.y + p[1], l.z + p[0] * s + p[2] * c, l.heading + turn, size, size, 1);
    setPlate(i, CELL[cell], 1);
  };
  const ROW = { red: 0, yellow: 1, green: 2, arrow: 2 } as const, ARM = { red: 0, yellow: 2, green: 3, arrow: 3 } as const;
  const relight = (all: boolean) => {
    const t = ctx.clock.t, blink = Math.floor(t * 2) % 2;
    let changed = all;
    for (const l of near) {
      if (!l.own) l.state = signals.phase(l.node, l.heading, t);
      const { main, ped } = l.state, key = main + ped + (ped === "clear" ? blink : "");
      if (key === l.key && !all) continue;
      l.key = key; changed = true;
      const round: CellName = main === "arrow" ? "arrow" : main;
      lens(l.at, l, LENS.pole[ROW[main]], round, 0.235);
      const arm = l.arm ? LENS.arm : null, shape: CellName = main === "red" ? "redSquare" : main === "yellow" ? "yellowDiamond" : round;
      lens(l.at + 1, l, arm && arm[ARM[main]], shape, main === "red" ? 0.25 : 0.27);
      lens(l.at + 2, l, arm && main === "red" ? arm[1] : null, shape, 0.25);
      const man: CellName | null = ped === "walk" ? "walk" : ped === "stop" || blink ? "hand" : null;
      lens(l.at + 3, l, LENS.ped[0], man, 0.3, -Math.PI / 2);
      lens(l.at + 4, l, LENS.ped[1], man, 0.3, Math.PI / 2);
    }
    if (!changed) return;
    plates.instanceMatrix.needsUpdate = true;
    plates.geometry.attributes.aRect.needsUpdate = true;
    plates.geometry.attributes.aGlow.needsUpdate = true;
  };

  return {
    name: "props", signals,
    async init(progress) { await atlas.ready(); progress(1); },
    onTile(t) {
      tiles.set(t.key, t); dirty = true;
      const L = t.built?.inst.signal;
      if (!L) return;
      for (let i = 0; i < L.length; i += INST) {
        const id = ((t.u + 512) * 1024 + t.w + 512) * 64 + i / INST, x = L[i] + t.u * RIDE_TILE, z = L[i + 2] - t.w * RIDE_TILE, heading = L[i + 3], node = nodeAt(x, z);
        lights.set(id, { id, x, y: L[i + 1], z, heading, node, arm: !!L[i + 7], own: false, key: "", at: 0, state: signals.phase(node, heading, ctx.clock.t) });
      }
    },
    offTile(t) {
      tiles.delete(t.key); dirty = true;
      const n = (t.built?.inst.signal?.length ?? 0) / INST;
      for (let i = 0; i < n; i++) lights.delete(((t.u + 512) * 1024 + t.w + 512) * 64 + i);
    },
    late() {
      const p = ctx.camera.position;
      if (dirty || !(Math.hypot(p.x - lx, p.z - lz) < 5)) gather();
      else relight(false);
      lensGlow.value = 1.5 - 0.75 * ctx.light.night.value;
    },
    retune() { dirty = true; },
    dispose() {
      ctx.scene.remove(root);
      for (const p of pools) for (const q of [p.hi, p.lo]) if (q) { q.mesh.geometry.dispose(); q.mesh.dispose(); }
      plates.geometry.dispose(); plates.dispose(); plate.dispose(); plateMat.dispose(); atlas.dispose();
    },
  };
};
