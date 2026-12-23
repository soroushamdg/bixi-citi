/** Tile streaming, ground queries and collisions. */
import * as THREE from "three";
import { RIDE_TILE, tileKey } from "@/lib/ride/geo";
import { SURF, type RideIndex, type RideTile, type Surf } from "@/lib/ride/format";
import { heightAt, terrainPatch, type RideTerrain } from "@/lib/ride/terrain";
import { KERB, SURF_CELL, SURF_N, type TileBuilt } from "./build";
import type { MeshData } from "./mesh";
import { CellMesh } from "./cells";
import { Grid } from "./grid";
import { Horizon, SOLID } from "./horizon";
import type { Hit, Lod, Quality, RideModule, TileState, World } from "./types";
import type { TileJob } from "./tile.worker";
import type { Season } from "@/lib/ride/store";

/** how far a tile's walls and posts may reach past its edge (m) */
const OVER = 40;
/** kerb-raised surfaces */
const RAISED = new Uint8Array(32);
for (const s of [SURF.none, SURF.sidewalk, SURF.island, SURF.plaza, SURF.grass, SURF.path, SURF.wood, SURF.sand, SURF.pitch]) RAISED[s] = 1;

export function geometryOf(d: MeshData): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(d.position, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(d.normal, 4, true));
  g.setAttribute("uv", new THREE.BufferAttribute(d.uv, 2));
  g.setAttribute("color", new THREE.BufferAttribute(d.color, 4, true));
  g.setAttribute("mat", new THREE.BufferAttribute(d.mat, 4, false));
  g.setIndex(new THREE.BufferAttribute(d.index, 1));
  g.computeBoundingSphere();
  return g;
}

interface Tile extends TileState {
  want: Lod | -1; job: number; group: THREE.Group; dist: number; rank: number; failed: number; retry: number;
  mesh: CellMesh | null; walls: Grid | null;
  /** house walls that hide what is behind them, world x0, z0, x1, z1, top */
  solid: Float32Array;
}
/** a tile that was taken down but may be wanted again soon */
interface Kept { key: string; lod: Lod; data: RideTile; built: TileBuilt; mesh: CellMesh | null; walls: Grid | null; solid: Float32Array }
export interface Body { id: number; kind: "car" | "person"; x: number; z: number; c: number; s: number; hl: number; hw: number; stamp: number }

export interface WorldCore extends World {
  update(frame: number): void;
  retune(q: Quality, season: Season): void;
  use(m: RideModule[], material: THREE.Material): void;
  /** work out what the houses hide from here; cheap when the eye has not moved */
  sight(eye: THREE.Vector3): void;
  readonly horizon: Horizon;
  /** the boxes that body() was told about lately */
  readonly bodies: ReadonlyMap<number, Body>;
  /** milliseconds of recent tile work, for the profiler */
  readonly timing: Record<string, number[]>;
  dispose(): void;
}

const NO_WALLS = new Float32Array(0), NO_HITS: Hit[] = [];
/** one number per tile: string keys would leave garbage at every step of every wheel */
const id = (u: number, w: number) => (u + 4096) * 8192 + w + 4096;
/** bytes of vertex data sent to the card in one frame while riding; a dense tile has about 12 MB */
const UPLOAD: Record<Quality["level"], number> = { low: 1e6, standard: 1.5e6, high: 2.5e6, film: 6e6 };
/** bytes of tiles kept on the card after they were taken down */
const KEEP: Record<Quality["level"], number> = { low: 24e6, standard: 48e6, high: 80e6, film: 80e6 };

export function createWorld(scene: THREE.Scene, index: RideIndex, terrain: RideTerrain, q0: Quality, season0: Season, gl: WebGL2RenderingContext): WorldCore {
  let q = q0, season = season0, mods: RideModule[] = [], material: THREE.Material | null = null;
  const tiles = new Map<string, Tile>(), byId = new Map<number, Tile>();
  const root = new THREE.Group();
  root.name = "tiles";
  scene.add(root);
  const focus = new THREE.Vector3(NaN, 0, 0);
  const timing: Record<string, number[]> = {}, note = (k: string, ms: number) => { const l = (timing[k] ??= []); l.push(ms); if (l.length > 400) l.shift(); };

  /* ---------- workers ---------- */
  const nWorkers = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2));
  const pool = Array.from({ length: nWorkers }, () => ({ w: new Worker(new URL("./tile.worker.ts", import.meta.url), { type: "module" }), busy: 0 }));
  let jobId = 0;
  const jobs = new Map<number, { t: Tile; lod: Lod }>();
  /** finished builds: one at a time travels to the card, a slice a frame, and then takes its place */
  const done: Array<{ t: Tile; job: number; lod: Lod; built: TileBuilt; mesh: CellMesh | null; went: number }> = [];
  pool.forEach((p) => {
    p.w.onerror = (e) => console.error("tile worker", e.message);
    p.w.onmessage = ({ data }: MessageEvent<{ id: number; tile: RideTile | null; built?: TileBuilt; error?: string }>) => {
      p.busy--;
      const j = jobs.get(data.id);
      jobs.delete(data.id);
      if (!j) return;
      // a worker is free: look for its next job now, not at the next round
      lastPlan = -1e9;
      if (data.error || !data.built) {
        // a dropped connection comes back: ask again, later each time
        console.warn(`tile ${j.t.key}: ${data.error}`); j.t.job = 0; j.t.failed++; j.t.retry = performance.now() + Math.min(60_000, 500 * 4 ** j.t.failed);
        return;
      }
      if (data.tile) j.t.data = data.tile;
      j.t.failed = 0;
      note(`build ${j.lod ? "far" : "near"}`, data.built.ms);
      done.push({ t: j.t, job: data.id, lod: j.lod, built: data.built, mesh: null, went: 0 });
    };
  });
  const start = (t: Tile, lod: Lod) => {
    const p = pool.reduce((a, b) => (b.busy < a.busy ? b : a));
    const id = ++jobId;
    p.busy++;
    t.job = id;
    jobs.set(id, { t, lod });
    const x0 = t.u * RIDE_TILE, y0 = t.w * RIDE_TILE;
    p.w.postMessage({
      id, url: new URL(`/ride/tiles/${t.key}.json.gz`, location.origin).href, lod, season,
      terrain: terrainPatch(terrain, x0 - 60, y0 - 60, x0 + RIDE_TILE + 60, y0 + RIDE_TILE + 60),
      data: t.data ?? undefined,
    } satisfies TileJob);
  };

  /* ---------- tiles taken down lately ---------- */
  const kept: Kept[] = [];
  let keptBytes = 0, lookAgain = true;
  const forget = () => { const k = kept.shift()!; keptBytes -= k.mesh?.bytes ?? 0; k.mesh?.dispose(); };
  const keep = (t: Tile) => {
    if (!t.built) return;
    kept.push({ key: t.key, lod: t.lod as Lod, data: t.data, built: t.built, mesh: t.mesh, walls: t.walls, solid: t.solid });
    keptBytes += t.mesh?.bytes ?? 0;
    while (kept.length > 60 || keptBytes > KEEP[q.level]) forget();
  };
  const recall = (key: string, lod: Lod): Kept | null => {
    const i = kept.findIndex((k) => k.key === key && k.lod === lod);
    if (i < 0) return null;
    const [k] = kept.splice(i, 1);
    keptBytes -= k.mesh?.bytes ?? 0;
    return k;
  };

  const drop = (t: Tile) => {
    jobs.delete(t.job);
    if (t.built) { for (const m of mods) m.offTile?.(t); keep(t); }
    t.group.clear();
    root.remove(t.group);
    tiles.delete(t.key); byId.delete(id(t.u, t.w));
    lookAgain = true;
  };
  /** take over from what stood here before */
  const swap = (t: Tile, n: Pick<Kept, "lod" | "built" | "mesh" | "walls" | "solid">) => {
    if (t.built) { for (const m of mods) m.offTile?.(t); if (t.lod !== -1) keep(t); else t.mesh?.dispose(); }
    t.group.clear();
    t.job = 0; t.built = n.built; t.lod = n.lod; t.mesh = n.mesh; t.walls = n.walls; t.solid = n.solid;
    if (t.mesh) t.group.add(t.mesh);
    if (!t.group.parent) root.add(t.group);
    for (const m of mods) m.onTile?.(t);
    lookAgain = true;
  };
  /** the parts of a build that queries need */
  const wallsOf = (t: Tile, b: TileBuilt) => new Grid(b.seg, b.cir, t.u * RIDE_TILE, -t.w * RIDE_TILE);
  const solidOf = (t: Tile, b: TileBuilt) => {
    const S = b.seg, ox = t.u * RIDE_TILE, oz = -t.w * RIDE_TILE, out: number[] = [];
    for (let i = 0; i < S.length; i += 5) {
      const x = (S[i] + S[i + 2]) / 2 + ox, z = (S[i + 1] + S[i + 3]) / 2 + oz;
      // roofs lean back from the wall and cornices vary: count on a little less than the record says
      if (S[i + 4] - heightAt(terrain, x, -z) > SOLID + 1.5) out.push(S[i] + ox, S[i + 1] + oz, S[i + 2] + ox, S[i + 3] + oz, S[i + 4] - 1.5);
    }
    return out.length ? new Float32Array(out) : NO_WALLS;
  };
  /** one step of getting finished tiles on screen; false when there is nothing more to do now */
  const advance = (budget: number): number => {
    const d = done[0];
    if (!d) return -1;
    const t = d.t;
    // the world moved on while it was being built
    if (tiles.get(t.key) !== t || t.job !== d.job) { d.mesh?.dispose(); done.shift(); return budget; }
    const t0 = performance.now(), m = d.built.mesh;
    if (m && !d.mesh) { d.mesh = new CellMesh(gl, m, material!, t.u * RIDE_TILE, -t.w * RIDE_TILE); d.mesh.name = `tile@${t.key}`; d.built.mesh = null; }
    const left = d.mesh ? d.mesh.fill(budget) : budget;
    d.went += performance.now() - t0;
    note("upload slice", performance.now() - t0);
    if (left < 0) return -1;
    done.shift();
    const t1 = performance.now();
    swap(t, { lod: d.lod, built: d.built, mesh: d.mesh, walls: wallsOf(t, d.built), solid: d.lod ? NO_WALLS : solidOf(t, d.built) });
    note("swap", performance.now() - t1);
    // the modules' share of a new tile is a frame's worth of work
    return -1;
  };

  /* ---------- streaming ---------- */
  const edgeDist = (u: number, w: number, x: number, y: number) => {
    const dx = Math.max(u * RIDE_TILE - x, 0, x - (u + 1) * RIDE_TILE), dy = Math.max(w * RIDE_TILE - y, 0, y - (w + 1) * RIDE_TILE);
    return Math.hypot(dx, dy);
  };
  let lastPlan = -1e9, px = NaN, pz = NaN, pt = 0, vx = 0, vz = 0;
  const plan = () => {
    const x = focus.x, y = -focus.z, now = performance.now(), dt = (now - pt) / 1000;
    if (!Number.isFinite(x)) return;
    // where we will be in a few seconds counts too
    if (dt > 0.05) { const jump = !(Math.hypot(x - px, focus.z - pz) < 40 * dt + 2), k = Math.min(1, dt * 2); vx = jump ? 0 : vx + ((x - px) / dt - vx) * k; vz = jump ? 0 : vz + ((focus.z - pz) / dt - vz) * k; px = x; pz = focus.z; pt = now; }
    const R = Math.ceil(q.mid / RIDE_TILE), u0 = Math.floor(x / RIDE_TILE), w0 = Math.floor(y / RIDE_TILE);
    for (let w = w0 - R; w <= w0 + R; w++)
      for (let u = u0 - R; u <= u0 + R; u++) {
        const key = tileKey(u, w);
        if (!(key in index.tiles) || tiles.has(key)) continue;
        if (edgeDist(u, w, x, y) > q.mid) continue;
        const group = new THREE.Group();
        group.position.set(u * RIDE_TILE, 0, -w * RIDE_TILE);
        group.updateMatrixWorld(true);
        group.matrixAutoUpdate = false;
        const t: Tile = { key, u, w, data: null as unknown as RideTile, built: null, lod: -1, want: -1, job: 0, group, dist: 0, rank: 0, failed: 0, retry: 0, mesh: null, walls: null, solid: NO_WALLS };
        tiles.set(key, t); byId.set(id(u, w), t);
      }
    const queue: Tile[] = [];
    for (const t of tiles.values()) {
      t.dist = edgeDist(t.u, t.w, x, y);
      if (t.dist > q.mid + 120) { drop(t); continue; }
      t.rank = Math.min(t.dist, 20 + edgeDist(t.u, t.w, x + vx * 5, y - vz * 5));
      // hysteresis: a tile keeps its detail 40 m past the line
      t.want = t.dist < q.near || (t.lod === 0 && t.dist < q.near + 40) ? 0 : 1;
      if (t.job || t.want === t.lod || now < t.retry) continue;
      const k = recall(t.key, t.want);
      if (k) { t.data = k.data; swap(t, k); } else queue.push(t);
    }
    queue.sort((a, b) => a.rank - b.rank || a.want - b.want);
    let free = pool.reduce((s, p) => s + Math.max(0, 2 - p.busy), 0);
    for (const t of queue) { if (free-- <= 0) break; start(t, t.want as Lod); }
  };

  /* ---------- queries ---------- */
  const at = (x: number, z: number) => byId.get(id(Math.floor(x / RIDE_TILE), Math.floor(-z / RIDE_TILE)));
  const surfCell = (x: number, z: number): number => {
    const t = at(x, z);
    if (!t?.built?.surf) return SURF.road;
    const i = Math.floor((x - t.u * RIDE_TILE) / SURF_CELL), j = Math.floor((-z - t.w * RIDE_TILE) / SURF_CELL);
    return t.built.surf[Math.min(SURF_N - 1, j) * SURF_N + Math.min(SURF_N - 1, i)];
  };
  const bodies = new Map<number, Body>(), horizon = new Horizon();
  let seenX = NaN, seenY = NaN, seenZ = NaN;
  const deepest = (a: Hit, b: Hit) => b.depth - a.depth;
  let stamp = 0, waiting = 0;

  const world: WorldCore = {
    index, terrain, focus, bodies,
    groundY: (x, z) => heightAt(terrain, x, -z),
    surfaceAt(x, z) {
      const s = surfCell(x, z) as Surf;
      // the kerb rises over one cell: average the four around
      const r = SURF_CELL * 0.5;
      const k = (RAISED[surfCell(x - r, z - r)] + RAISED[surfCell(x + r, z - r)] + RAISED[surfCell(x - r, z + r)] + RAISED[surfCell(x + r, z + r)]) / 4;
      return { y: heightAt(terrain, x, -z) + k * KERB, s };
    },
    collide(x, z, r, y = -1e9, skip = -1) {
      let hits = NO_HITS;
      const u0 = Math.floor(x / RIDE_TILE), w0 = Math.floor(-z / RIDE_TILE), lx = x - u0 * RIDE_TILE, ly = -z - w0 * RIDE_TILE;
      for (let w = w0 - 1; w <= w0 + 1; w++) {
        // things of a tile reach past its edge, but not far
        if ((w < w0 && ly > OVER + r) || (w > w0 && ly < RIDE_TILE - OVER - r)) continue;
        for (let u = u0 - 1; u <= u0 + 1; u++) {
          if ((u < u0 && lx > OVER + r) || (u > u0 && lx < RIDE_TILE - OVER - r)) continue;
          const t = byId.get(id(u, w));
          if (t?.walls && t.lod === 0) hits = t.walls.touch(x, z, r, y, hits);
        }
      }
      for (const o of bodies.values()) {
        if (o.id === skip) continue;
        const dx = x - o.x, dz = z - o.z, far = 12 + r;
        if (dx > far || dx < -far || dz > far || dz < -far) continue;
        // box axes: forward (s, −c), right (c, s)
        const f = dx * o.s - dz * o.c, g = dx * o.c + dz * o.s;
        const cf = Math.max(-o.hl, Math.min(o.hl, f)), cg = Math.max(-o.hw, Math.min(o.hw, g));
        const ef = f - cf, eg = g - cg, d = Math.sqrt(ef * ef + eg * eg);
        if (d >= r) continue;
        if (hits === NO_HITS) hits = [];
        if (d > 1e-4) hits.push({ depth: r - d, nx: (ef * o.s + eg * o.c) / d, nz: (-ef * o.c + eg * o.s) / d, kind: o.kind, ref: o.id });
        else { const side = g >= 0 ? 1 : -1; hits.push({ depth: o.hw - Math.abs(g) + r, nx: o.c * side, nz: o.s * side, kind: o.kind, ref: o.id }); }
      }
      return hits.length > 1 ? hits.sort(deepest) : hits;
    },
    raycast(x, z, dx, dz, max) {
      let best = max;
      const u0 = Math.floor((Math.min(x, x + dx * max) - OVER) / RIDE_TILE), u1 = Math.floor((Math.max(x, x + dx * max) + OVER) / RIDE_TILE);
      const w0 = Math.floor((Math.min(-z, -(z + dz * max)) - OVER) / RIDE_TILE), w1 = Math.floor((Math.max(-z, -(z + dz * max)) + OVER) / RIDE_TILE);
      for (let w = w0; w <= w1; w++) for (let u = u0; u <= u1; u++) { const g = byId.get(id(u, w))?.walls; if (g) best = g.ray(x, z, dx, dz, best); }
      return best;
    },
    hidden: (x, z, r, top) => horizon.hides(x - r, z - r, x + r, z + r, top),
    body(n, kind, x, z, heading, hl, hw) {
      const o = bodies.get(n);
      if (o) { o.kind = kind; o.x = x; o.z = z; o.c = Math.cos(heading); o.s = Math.sin(heading); o.hl = hl; o.hw = hw; o.stamp = stamp; }
      else bodies.set(n, { id: n, kind, x, z, c: Math.cos(heading), s: Math.sin(heading), hl, hw, stamp });
    },
    tile: (u, w) => tiles.get(tileKey(u, w)),
    tiles: () => tiles.values(),
    async ready(x, z, r = 120) {
      focus.set(x, 0, z);
      lastPlan = -1e9;
      const t0 = performance.now();
      waiting++;
      try { for (;;) {
        await new Promise((ok) => setTimeout(ok, 40));
        let ok = true;
        const R = Math.ceil(r / RIDE_TILE), u0 = Math.floor(x / RIDE_TILE), w0 = Math.floor(-z / RIDE_TILE);
        for (let w = w0 - R; w <= w0 + R; w++)
          for (let u = u0 - R; u <= u0 + R; u++) {
            const key = tileKey(u, w);
            if (!(key in index.tiles) || edgeDist(u, w, x, -z) > r) continue;
            const t = tiles.get(key);
            if (!t || (t.failed < 3 && (t.lod === -1 || (t.dist < q.near && t.lod !== 0)))) ok = false;
          }
        if (ok || performance.now() - t0 > 60_000) return;
      } } finally { waiting--; }
    },
    hoodAt(x, z) {
      const y = -z;
      for (const h of index.hoods)
        for (const r of h.r) {
          let inside = false;
          for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2)
            if (r[i + 1] > y !== r[j + 1] > y && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) inside = !inside;
          if (inside) return h.name;
        }
      return "Montréal";
    },
    get pending() { return jobs.size + done.length; },
    horizon, timing,
    sight(e) {
      const near = Math.abs(e.x - seenX) < 0.03 && Math.abs(e.y - seenY) < 0.03 && Math.abs(e.z - seenZ) < 0.03;
      if (near && !lookAgain) return;
      lookAgain = false; seenX = e.x; seenY = e.y; seenZ = e.z;
      horizon.begin(e.x, e.y, e.z);
      for (const t of tiles.values()) if (t.solid.length && edgeDist(t.u, t.w, e.x, -e.z) < 150) { const S = t.solid; for (let i = 0; i < S.length; i += 5) horizon.wall(S[i], S[i + 1], S[i + 2], S[i + 3], S[i + 4]); }
      horizon.end();
    },
    use(m, mat) { mods = m; material = mat; },
    retune(nq, ns) {
      const rebuild = ns !== season;
      q = nq; season = ns;
      if (rebuild) { while (kept.length) forget(); for (const t of tiles.values()) { t.lod = -1; jobs.delete(t.job); t.job = 0; } }
      for (const t of tiles.values()) { t.failed = 0; t.retry = 0; }
      while (keptBytes > KEEP[q.level]) forget();
      lastPlan = -1e9;
    },
    update(frame) {
      stamp = frame;
      for (const o of bodies.values()) if (o.stamp < frame - 2) bodies.delete(o.id);
      const t0 = performance.now();
      if (done.length > 1) done.sort((a, b) => b.went - a.went || a.t.rank - b.t.rank);
      // while loading there is nothing to keep smooth
      if (waiting) { while (done.length && performance.now() - t0 < 12) advance(1e9); }
      else for (let left = UPLOAD[q.level] * (done.length && done[0].t.dist < 15 ? 3 : 1); left > 0; ) left = advance(left);
      if (t0 - lastPlan > 150) { lastPlan = t0; plan(); }
    },
    dispose() {
      for (const t of [...tiles.values()]) drop(t);
      while (kept.length) forget();
      for (const d of done) d.mesh?.dispose();
      pool.forEach((p) => p.w.terminate());
      scene.remove(root);
    },
  };
  return world;
}
