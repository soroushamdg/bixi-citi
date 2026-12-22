/** Tile streaming, ground queries and collisions. */
import * as THREE from "three";
import { RIDE_TILE, tileKey } from "@/lib/ride/geo";
import { SURF, type RideIndex, type RideTile, type Surf } from "@/lib/ride/format";
import { heightAt, terrainPatch, type RideTerrain } from "@/lib/ride/terrain";
import { KERB, SURF_CELL, SURF_N, type TileBuilt } from "./build";
import type { MeshData } from "./mesh";
import type { Hit, Lod, Quality, RideModule, TileState, World } from "./types";
import type { TileJob } from "./tile.worker";
import type { Season } from "@/lib/ride/store";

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

interface Tile extends TileState { want: Lod | -1; job: number; group: THREE.Group; dist: number; failed: number }
interface Body { kind: "car" | "person"; x: number; z: number; c: number; s: number; hl: number; hw: number; stamp: number }

export interface WorldCore extends World {
  update(frame: number): void;
  retune(q: Quality, season: Season): void;
  use(m: RideModule[], material: THREE.Material): void;
  dispose(): void;
}

export function createWorld(scene: THREE.Scene, index: RideIndex, terrain: RideTerrain, q0: Quality, season0: Season): WorldCore {
  let q = q0, season = season0, mods: RideModule[] = [], material: THREE.Material | null = null;
  const tiles = new Map<string, Tile>();
  const root = new THREE.Group();
  root.name = "tiles";
  scene.add(root);
  const focus = new THREE.Vector3(NaN, 0, 0);

  /* ---------- workers ---------- */
  const nWorkers = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2));
  const pool = Array.from({ length: nWorkers }, () => ({ w: new Worker(new URL("./tile.worker.ts", import.meta.url), { type: "module" }), busy: 0 }));
  let jobId = 0;
  const jobs = new Map<number, { t: Tile; lod: Lod }>();
  /** finished builds waiting for the main thread: at most a couple become meshes per frame */
  const done: Array<{ t: Tile; lod: Lod; built: TileBuilt }> = [];
  pool.forEach((p) => {
    p.w.onmessage = ({ data }: MessageEvent<{ id: number; tile: RideTile | null; built?: TileBuilt; error?: string }>) => {
      p.busy--;
      const j = jobs.get(data.id);
      jobs.delete(data.id);
      if (!j) return;
      if (data.error || !data.built) { console.warn(`tile ${j.t.key}: ${data.error}`); j.t.job = 0; j.t.failed++; return; }
      if (data.tile) j.t.data = data.tile;
      done.push({ t: j.t, lod: j.lod, built: data.built });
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

  const clearMeshes = (t: Tile) => {
    for (const c of t.group.children) (c as THREE.Mesh).geometry.dispose();
    t.group.clear();
  };
  const drop = (t: Tile) => {
    jobs.delete(t.job);
    if (t.built) for (const m of mods) m.offTile?.(t);
    clearMeshes(t);
    root.remove(t.group);
    tiles.delete(t.key);
  };
  const commit = (t: Tile, lod: Lod, built: TileBuilt) => {
    if (tiles.get(t.key) !== t) return;
    t.job = 0;
    if (t.built) for (const m of mods) m.offTile?.(t);
    clearMeshes(t);
    t.built = built;
    t.lod = lod;
    for (const [name, d] of Object.entries(built.mesh)) {
      const mesh = new THREE.Mesh(geometryOf(d), material!);
      mesh.name = `${name}@${t.key}`;
      mesh.castShadow = !name.endsWith(":ns") && lod === 0;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      t.group.add(mesh);
    }
    if (!t.group.parent) root.add(t.group);
    for (const m of mods) m.onTile?.(t);
  };

  /* ---------- streaming ---------- */
  const edgeDist = (u: number, w: number, x: number, y: number) => {
    const dx = Math.max(u * RIDE_TILE - x, 0, x - (u + 1) * RIDE_TILE), dy = Math.max(w * RIDE_TILE - y, 0, y - (w + 1) * RIDE_TILE);
    return Math.hypot(dx, dy);
  };
  let lastPlan = -1e9;
  const plan = () => {
    const x = focus.x, y = -focus.z;
    if (!Number.isFinite(x)) return;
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
        tiles.set(key, { key, u, w, data: null as unknown as RideTile, built: null, lod: -1, want: -1, job: 0, group, dist: 0, failed: 0 });
      }
    const queue: Tile[] = [];
    for (const t of tiles.values()) {
      t.dist = edgeDist(t.u, t.w, x, y);
      if (t.dist > q.mid + 120) { drop(t); continue; }
      // hysteresis: a tile keeps its detail 40 m past the line
      t.want = t.dist < q.near || (t.lod === 0 && t.dist < q.near + 40) ? 0 : 1;
      if (!t.job && t.want !== t.lod && t.failed < 3) queue.push(t);
    }
    queue.sort((a, b) => a.dist - b.dist || a.want - b.want);
    let free = pool.reduce((s, p) => s + Math.max(0, 2 - p.busy), 0);
    for (const t of queue) { if (free-- <= 0) break; start(t, t.want as Lod); }
  };

  /* ---------- queries ---------- */
  const at = (x: number, z: number) => tiles.get(tileKey(Math.floor(x / RIDE_TILE), Math.floor(-z / RIDE_TILE)));
  const surfCell = (x: number, z: number): number => {
    const t = at(x, z);
    if (!t?.built?.surf) return SURF.road;
    const i = Math.floor((x - t.u * RIDE_TILE) / SURF_CELL), j = Math.floor((-z - t.w * RIDE_TILE) / SURF_CELL);
    return t.built.surf[Math.min(SURF_N - 1, j) * SURF_N + Math.min(SURF_N - 1, i)];
  };
  const bodies = new Map<number, Body>();
  let stamp = 0;

  const world: WorldCore = {
    index, terrain, focus,
    groundY: (x, z) => heightAt(terrain, x, -z),
    surfaceAt(x, z) {
      const s = surfCell(x, z) as Surf;
      // the kerb rises over one cell: average the four around
      const r = SURF_CELL * 0.5;
      const k = (RAISED[surfCell(x - r, z - r)] + RAISED[surfCell(x + r, z - r)] + RAISED[surfCell(x - r, z + r)] + RAISED[surfCell(x + r, z + r)]) / 4;
      return { y: heightAt(terrain, x, -z) + k * KERB, s };
    },
    collide(x, z, r, y = -1e9, skip = -1) {
      const hits: Hit[] = [];
      const push = (px: number, pz: number, rr: number, kind: Hit["kind"], ref?: number) => {
        const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz);
        if (d < rr) hits.push({ depth: rr - d, nx: d > 1e-4 ? dx / d : 1, nz: d > 1e-4 ? dz / d : 0, kind, ref });
      };
      const u0 = Math.floor(x / RIDE_TILE), w0 = Math.floor(-z / RIDE_TILE);
      for (let w = w0 - 1; w <= w0 + 1; w++)
        for (let u = u0 - 1; u <= u0 + 1; u++) {
          const t = tiles.get(tileKey(u, w)), b = t?.built;
          if (!t || !b || t.lod !== 0) continue;
          const lx = x - u * RIDE_TILE, lz = z + w * RIDE_TILE;
          if (lx < -40 || lx > RIDE_TILE + 40 || lz > 40 || lz < -RIDE_TILE - 40) continue;
          const S = b.seg;
          for (let i = 0; i < S.length; i += 5) {
            const ax = S[i], az = S[i + 1], bx = S[i + 2], bz = S[i + 3];
            if (Math.min(ax, bx) - r > lx || Math.max(ax, bx) + r < lx || Math.min(az, bz) - r > lz || Math.max(az, bz) + r < lz || S[i + 4] < y) continue;
            const ex = bx - ax, ez = bz - az, k = Math.max(0, Math.min(1, ((lx - ax) * ex + (lz - az) * ez) / (ex * ex + ez * ez || 1)));
            push(ax + ex * k + u * RIDE_TILE, az + ez * k - w * RIDE_TILE, r, "wall");
          }
          const C = b.cir;
          for (let i = 0; i < C.length; i += 4) if (Math.abs(C[i] - lx) < r + C[i + 2] && Math.abs(C[i + 1] - lz) < r + C[i + 2] && C[i + 3] >= y) push(C[i] + u * RIDE_TILE, C[i + 1] - w * RIDE_TILE, r + C[i + 2], "prop");
        }
      for (const [id, o] of bodies) {
        if (id === skip) continue;
        const dx = x - o.x, dz = z - o.z;
        if (Math.abs(dx) > 12 || Math.abs(dz) > 12) continue;
        // box axes: forward (s, −c), right (c, s)
        const f = dx * o.s - dz * o.c, g = dx * o.c + dz * o.s;
        const cf = Math.max(-o.hl, Math.min(o.hl, f)), cg = Math.max(-o.hw, Math.min(o.hw, g));
        const ef = f - cf, eg = g - cg, d = Math.hypot(ef, eg);
        if (d >= r) continue;
        if (d > 1e-4) hits.push({ depth: r - d, nx: (ef * o.s + eg * o.c) / d, nz: (-ef * o.c + eg * o.s) / d, kind: o.kind, ref: id });
        else { const side = g >= 0 ? 1 : -1; hits.push({ depth: o.hw - Math.abs(g) + r, nx: o.c * side, nz: o.s * side, kind: o.kind, ref: id }); }
      }
      return hits.sort((a, b) => b.depth - a.depth);
    },
    raycast(x, z, dx, dz, max) {
      let best = max;
      const u0 = Math.floor(Math.min(x, x + dx * max) / RIDE_TILE) - 1, u1 = Math.floor(Math.max(x, x + dx * max) / RIDE_TILE) + 1;
      const w0 = Math.floor(Math.min(-z, -(z + dz * max)) / RIDE_TILE) - 1, w1 = Math.floor(Math.max(-z, -(z + dz * max)) / RIDE_TILE) + 1;
      for (let w = w0; w <= w1; w++)
        for (let u = u0; u <= u1; u++) {
          const b = tiles.get(tileKey(u, w))?.built;
          if (!b) continue;
          const ox = x - u * RIDE_TILE, oz = z + w * RIDE_TILE, S = b.seg;
          for (let i = 0; i < S.length; i += 5) {
            const ex = S[i + 2] - S[i], ez = S[i + 3] - S[i + 1], den = dx * ez - dz * ex;
            if (Math.abs(den) < 1e-9) continue;
            const t = ((S[i] - ox) * ez - (S[i + 1] - oz) * ex) / den, k = ((S[i] - ox) * dz - (S[i + 1] - oz) * dx) / den;
            if (t > 0 && t < best && k >= 0 && k <= 1) best = t;
          }
        }
      return best;
    },
    body(id, kind, x, z, heading, hl, hw) {
      const o = bodies.get(id);
      if (o) { o.kind = kind; o.x = x; o.z = z; o.c = Math.cos(heading); o.s = Math.sin(heading); o.hl = hl; o.hw = hw; o.stamp = stamp; }
      else bodies.set(id, { kind, x, z, c: Math.cos(heading), s: Math.sin(heading), hl, hw, stamp });
    },
    tile: (u, w) => tiles.get(tileKey(u, w)),
    tiles: () => tiles.values(),
    async ready(x, z, r = 120) {
      focus.set(x, 0, z);
      lastPlan = -1e9;
      const t0 = performance.now();
      for (;;) {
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
      }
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
    use(m, mat) { mods = m; material = mat; },
    retune(nq, ns) {
      const rebuild = ns !== season;
      q = nq; season = ns;
      if (rebuild) for (const t of [...tiles.values()]) { t.lod = -1; jobs.delete(t.job); t.job = 0; }
      lastPlan = -1e9;
    },
    update(frame) {
      stamp = frame;
      for (const [id, o] of bodies) if (o.stamp < frame - 2) bodies.delete(id);
      const t0 = performance.now();
      done.sort((a, b) => a.t.dist - b.t.dist);
      while (done.length && performance.now() - t0 < 4) { const d = done.shift()!; commit(d.t, d.lod, d.built); }
      if (t0 - lastPlan > 150) { lastPlan = t0; plan(); }
    },
    dispose() {
      for (const t of [...tiles.values()]) drop(t);
      pool.forEach((p) => p.w.terminate());
      scene.remove(root);
    },
  };
  return world;
}
