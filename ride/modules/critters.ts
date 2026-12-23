/**
 * The animals of the street: grey squirrels that freeze and then dash up a trunk, pigeons and sparrows
 * that burst into flight, gulls over the water, cats by the front steps, a raccoon at night in the alley.
 * The tile worker says where they may be ("crit" instances); this module wakes them near the rider.
 *
 *   ctx.get<CrittersModule>("critters")?.nearest("squirrel")  → { kind, pos, d, alarmed } or null
 *
 * The answer is one object per kind that is overwritten by the next call.
 */
import * as THREE from "three";
import type { ModuleFactory, RideModule, TileState } from "../core/types";
import { INST } from "../core/build";
import { RIDE_TILE } from "@/lib/ride/geo";
import { MODELS, POSE } from "../trees/animals";
import { CRIT, CRIT_NAMES, type CritterKind } from "../trees/kinds";
import type { TreesModule } from "./trees";

export interface CritterNear { kind: CritterKind; pos: THREE.Vector3; /** metres from the rider */ d: number; /** fleeing or flying */ alarmed: boolean }
export interface CrittersModule extends RideModule {
  nearest(kind: CritterKind): CritterNear | null;
  /** frighten everything within r metres */
  startle(x: number, z: number, r: number): void;
}

const CAP: Record<CritterKind, number> = { squirrel: 14, pigeon: 72, sparrow: 48, gull: 18, cat: 6, raccoon: 4 };
/** home, alert, run to the tree or away, up the trunk, sit aloft, in the air, coming back */
const REST = 0, ALERT = 1, RUN = 2, CLIMB = 3, ALOFT = 4, FLY = 5, LAND = 6;
interface Spot { key: string; kind: number; x: number; y: number; z: number; h: number; seed: number; n: number; awake: boolean; quiet: number; tx: number; tz: number; tr: number; scare: boolean }
interface Animal {
  on: boolean; spot: Spot | null; i: number; state: number; t: number;
  x: number; y: number; z: number; gy: number; vx: number; vy: number; vz: number; h: number; pitch: number; phase: number; motion: number; fly: number; look: number; dip: number; seed: number; scale: number;
  gx: number; gz: number; wait: number; probe: number; ang: number; /** how long it has been frightened without moving */ hold: number;
}
const WAKE = 62, SLEEP = 80;
const turn = (a: number, b: number, k: number) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * k; };

export const createCritters: ModuleFactory = (ctx) => {
  const group = new THREE.Group(); group.name = "critters"; group.matrixAutoUpdate = false; ctx.scene.add(group);
  const spots = new Map<string, Spot[]>(), eyes = { value: 0 }, L = ctx.light;
  const inject = (s: { vertexShader: string; uniforms: Record<string, unknown> }) => {
    s.uniforms.uTime = L.time;
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nuniform float uTime;\n${POSE}`).replace("#include <begin_vertex>", "#ifndef POSED\npose();\n#endif\nvec3 transformed = cPos;");
  };
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    inject(s); s.uniforms.uEyes = eyes;
    s.vertexShader = s.vertexShader.replace("#include <beginnormal_vertex>", "#define POSED\npose();\nvec3 objectNormal = cNor;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vCol; varying float vEye; uniform float uEyes;")
      .replace("#include <color_fragment>", "diffuseColor.rgb = pow(max(vCol, vec3(0.0)), vec3(2.2));")
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += vEye * uEyes * vec3(0.5, 0.62, 0.3);");
  };
  mat.customProgramCacheKey = () => "critter";
  L.setup(mat, { snow: false });
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  depth.onBeforeCompile = inject; depth.customProgramCacheKey = () => "critter-depth";

  const herds = CRIT_NAMES.map((name) => {
    const cap = CAP[name], buf = new Float32Array(cap * 12), g = MODELS[name](), at = new THREE.InstancedInterleavedBuffer(buf, 12, 1);
    at.setUsage(THREE.DynamicDrawUsage);
    for (let k = 0; k < 3; k++) g.setAttribute(["iA", "iB", "iC"][k], new THREE.InterleavedBufferAttribute(at, 4, k * 4));
    const mesh = new THREE.Mesh(g, mat); mesh.name = `critters:${name}`; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.customDepthMaterial = depth; mesh.matrixAutoUpdate = false; mesh.visible = false; group.add(mesh);
    const list: Animal[] = Array.from({ length: cap }, () => ({ on: false, spot: null, i: 0, state: 0, t: 0, x: 0, y: 0, z: 0, gy: 0, vx: 0, vy: 0, vz: 0, h: 0, pitch: 0, phase: 0, motion: 0, fly: 0, look: 0, dip: 0, seed: 0, scale: 1, gx: 0, gz: 0, wait: 0, probe: 0, ang: 0, hold: 0 }));
    return { name, buf, at, mesh, list, near: { kind: name, pos: new THREE.Vector3(), d: 0, alarmed: false } as CritterNear };
  });
  const bird = (k: number) => k === CRIT.pigeon || k === CRIT.sparrow || k === CRIT.gull;
  const share = () => Math.min(1, 0.35 + 0.65 * ctx.q.crowd);

  /* ---------- waking and sleeping ---------- */
  let best = 1e9, bx = 0, bz = 0, br = 0;
  const seekTree = (x: number, _y: number, z: number, trunk: number) => { const d = (x - seekX) ** 2 + (z - seekZ) ** 2; if (trunk > 0.09 && d < best) { best = d; bx = x; bz = z; br = trunk; } };
  let seekX = 0, seekZ = 0;
  const wake = (s: Spot) => {
    const herd = herds[s.kind], many = bird(s.kind) ? Math.max(2, Math.round(s.n * share())) : 1;
    let placed = 0;
    if (s.kind === CRIT.squirrel && !s.tr) {
      best = 400; seekX = s.x; seekZ = s.z; br = 0;
      ctx.get<TreesModule>("trees")?.each(s.x, s.z, 18, seekTree);
      if (!br) return;
      s.tx = bx; s.tz = bz; s.tr = br;
    }
    for (const a of herd.list) {
      if (a.on || placed >= many) continue;
      const u = (s.seed * 91.7 + placed * 0.618) % 1, v = (s.seed * 37.3 + placed * 0.414) % 1, high = s.y > ctx.world.groundY(s.x, s.z) + 3;
      a.on = true; a.spot = s; a.i = placed; a.state = s.kind === CRIT.gull ? FLY : REST; a.t = u * 3; a.seed = u; a.scale = 0.9 + v * 0.2; a.pitch = a.motion = a.look = a.dip = 0; a.fly = s.kind === CRIT.gull ? 1 : 0; a.phase = u * 6; a.wait = v * 4; a.ang = u * 6.283; a.probe = a.hold = 0;
      if (s.kind === CRIT.squirrel) { a.x = s.tx + Math.cos(u * 6.283) * (s.tr + 1 + v * 1.6); a.z = s.tz + Math.sin(u * 6.283) * (s.tr + 1 + v * 1.6); }
      else if (bird(s.kind)) { const r = high ? 0 : 0.3 + Math.sqrt(v) * 1.9; a.x = s.x + (high ? Math.cos(s.h) * (placed - many / 2) * 0.17 : Math.cos(u * 6.283) * r); a.z = s.z + (high ? Math.sin(s.h) * (placed - many / 2) * 0.17 : Math.sin(u * 6.283) * r); }
      else { a.x = s.x; a.z = s.z; }
      a.y = a.gy = high || s.kind === CRIT.gull ? s.y : ctx.world.surfaceAt(a.x, a.z).y; a.h = s.kind === CRIT.cat ? s.h : u * 6.283; a.gx = a.x; a.gz = a.z;
      if (s.kind === CRIT.cat) { a.pitch = 0.42; a.fly = -Math.floor((s.seed * 7.7 % 1) * 4); }
      placed++;
    }
    s.awake = placed > 0;
  };
  const sleep = (s: Spot) => { for (const a of herds[s.kind].list) if (a.spot === s) { a.on = false; a.spot = null; } s.awake = false; s.scare = false; };

  /* ---------- behaviour ---------- */
  const steer = (a: Animal, x: number, z: number, speed: number, dt: number) => {
    const dx = x - a.x, dz = z - a.z, d = Math.hypot(dx, dz);
    if (d < 0.04) { a.motion += (0 - a.motion) * Math.min(1, dt * 10); return true; }
    const k = Math.min(1, (speed * dt) / d);
    a.x += dx * k; a.z += dz * k; a.h = turn(a.h, Math.atan2(dx, -dz), Math.min(1, dt * 12));
    a.motion += (Math.min(1, 0.35 + speed / 4) - a.motion) * Math.min(1, dt * 12);
    return d < 0.08;
  };
  const settle = (a: Animal, dt: number) => {
    a.probe -= dt;
    if (a.probe < 0) { a.probe = 0.2; a.gy = ctx.world.surfaceAt(a.x, a.z).y; }
    a.y += (a.gy - a.y) * Math.min(1, dt * 14);
  };
  const scared = (a: Animal, d: number, calm: number, bold: number) => d < calm + Math.abs(ctx.player.speed) * bold || a.spot!.scare;

  const squirrel = (a: Animal, dt: number, d: number) => {
    const s = a.spot!;
    a.phase += dt * (a.state === RUN || a.state === CLIMB ? 26 : 14) * (a.motion > 0.05 ? 1 : 0);
    if (a.state === REST) {
      settle(a, dt);
      if ((a.wait -= dt) < 0) { a.wait = 1.5 + ((a.seed * 77 + a.t) % 1) * 4; const q = (a.seed * 13 + a.t * 0.37) % 1; a.gx = s.tx + Math.cos(q * 6.283) * (s.tr + 0.7 + q * 2); a.gz = s.tz + Math.sin(q * 6.283) * (s.tr + 0.7 + q * 2); }
      const here = steer(a, a.gx, a.gz, 1.3, dt);
      // sits up to eat
      a.pitch += ((here ? 0.75 : 0) - a.pitch) * Math.min(1, dt * 7); a.dip = here ? -0.5 + 0.12 * Math.sin(a.t * 14) : 0; a.look = here ? 0.5 * Math.sin(a.t * 0.9) : 0;
      if (scared(a, d, 7, 0.75)) { a.state = ALERT; a.t = 0; s.scare = false; }
    } else if (a.state === ALERT) {
      // not a hair moves
      a.motion = 0; a.dip = -0.4; settle(a, dt);
      if (a.t > 0.35 + a.seed * 0.5 && (d < 9 || a.t > 1.4)) { a.state = d < 11 ? RUN : REST; a.t = 0; }
    } else if (a.state === RUN) {
      a.pitch *= 1 - Math.min(1, dt * 14); a.dip = 0; a.look = 0; settle(a, dt);
      const dx = s.tx - a.x, dz = s.tz - a.z, l = Math.hypot(dx, dz) || 1;
      if (steer(a, s.tx - (dx / l) * (s.tr + 0.04), s.tz - (dz / l) * (s.tr + 0.04), 4.6, dt) || l < s.tr + 0.1) { a.state = CLIMB; a.t = 0; a.ang = Math.atan2(a.z - s.tz, a.x - s.tx); a.gy = a.y; a.wait = 3 + a.seed * 2.2; }
    } else if (a.state === CLIMB || a.state === ALOFT) {
      // round the trunk to the side the rider cannot see, and up
      const away = Math.atan2(s.tz - ctx.player.pos.z, s.tx - ctx.player.pos.x), up = a.state === CLIMB;
      a.ang = turn(a.ang, away, Math.min(1, dt * (up ? 1.6 : 0.5)));
      if (up) { a.y += dt * 3.1; a.motion = 1; if (a.y > a.gy + a.wait) { a.state = ALOFT; a.t = 0; } } else a.motion *= 1 - Math.min(1, dt * 8);
      const r = s.tr * 0.95 + 0.035; a.x = s.tx + Math.cos(a.ang) * r; a.z = s.tz + Math.sin(a.ang) * r;
      a.h = Math.atan2(s.tx - a.x, -(s.tz - a.z)); a.pitch += (1.5 - a.pitch) * Math.min(1, dt * 12); a.look = up ? 0 : Math.sin(a.t * 1.3) * 0.7;
      if (!up && a.t > 7 && d > 20) { a.y -= dt * 1.6; a.motion = 0.6; if (a.y < a.gy + 0.05) { a.state = REST; a.t = 0; a.pitch = 0; a.wait = 0; a.y = a.gy; } }
    }
  };
  const flock = (a: Animal, dt: number, d: number, k: number) => {
    const s = a.spot!, small = k === CRIT.sparrow, gull = k === CRIT.gull, p = ctx.player.pos, high = s.y > a.gy + 3 || gull;
    if (a.state === REST) {
      a.fly = 0;
      if (!high) {
        settle(a, dt);
        if ((a.wait -= dt) < 0) { a.wait = 0.8 + ((a.seed * 51 + a.t) % 1) * 3; const q = (a.seed * 17 + a.t * 0.71) % 1, w = (a.seed * 7 + a.t * 1.3) % 1; a.gx = s.x + Math.cos(q * 6.283) * w * 2.4; a.gz = s.z + Math.sin(q * 6.283) * w * 2.4; }
        const here = steer(a, a.gx, a.gz, small ? 0.8 : 0.45, dt);
        a.phase += dt * 9 * (a.motion > 0.05 ? 1 : 0);
        const peck = Math.sin(a.t * 2.3 + a.seed * 20);
        a.dip = here ? (peck > 0.2 ? 0.9 + 0.5 * Math.sin(a.t * 17) : 0) : 0.18 * Math.sin(a.phase * 2); a.look = here && peck <= 0.2 ? 0.8 * Math.sign(Math.sin(a.t * 0.8 + a.seed * 9)) : 0;
      } else { a.look = 0.9 * Math.sin(a.t * 0.7 + a.seed * 9); a.dip = 0; a.motion = 0; a.h = turn(a.h, s.h + (a.seed > 0.5 ? 0 : Math.PI), dt * 2); }
      if (scared(a, d, high ? 3.5 : small ? 5 : 3.6, high ? 0.2 : 0.45)) {
        // the whole flock goes, not quite at once
        if (!s.scare) { s.scare = true; s.quiet = 0; }
        if ((a.hold += dt) > a.seed * 0.28) {
          a.hold = 0;
          const dx = a.x - p.x, dz = a.z - p.z, l = Math.hypot(dx, dz) || 1, j = (a.seed - 0.5) * 1.6;
          a.state = FLY; a.t = 0; a.vx = ((dx / l) * 3 + (dz / l) * j * 3) + ctx.player.vel.x * 0.25; a.vz = ((dz / l) * 3 - (dx / l) * j * 3) + ctx.player.vel.z * 0.25; a.vy = 3.4 + a.seed * 1.6; a.ang = Math.atan2(a.vz, a.vx);
        }
      }
    } else if (a.state === FLY) {
      a.fly = 1; a.dip = a.look = 0;
      const out = Math.min(1, a.t / 1.2), R = gull ? 11 + a.seed * 14 : 7 + a.seed * 6, top = s.y + (gull ? a.seed * 5 : high ? 2 + a.seed * 3 : small ? 5.5 + a.seed * 3 : 9 + a.seed * 4), w = (gull ? 6 : small ? 7.5 : 9) / R;
      a.ang += dt * w * (a.i % 7 === 3 && !gull ? -1 : 1);
      const tx = s.x + Math.cos(a.ang) * R, tz = s.z + Math.sin(a.ang) * R, g = gull ? 1.4 : 2.2 * out;
      const ax = (tx - a.x) * g, az = (tz - a.z) * g, sp = gull ? 7 : small ? 8 : 10;
      a.vx += (ax - a.vx) * Math.min(1, dt * 2.2 * out + 0.0); a.vz += (az - a.vz) * Math.min(1, dt * 2.2 * out);
      const v = Math.hypot(a.vx, a.vz); if (v > sp) { a.vx *= sp / v; a.vz *= sp / v; }
      a.vy += (Math.max(-2, Math.min(4, (top - a.y) * 1.2)) - a.vy) * Math.min(1, dt * 1.8);
      if (s.quiet > 5 + a.seed * 3 && !gull && d > 14) { a.state = LAND; a.t = 0; a.gx = high ? s.x + Math.cos(s.h) * (a.i - s.n / 2) * 0.17 : s.x + Math.cos(a.seed * 6.283) * 1.6; a.gz = high ? s.z + Math.sin(s.h) * (a.i - s.n / 2) * 0.17 : s.z + Math.sin(a.seed * 6.283) * 1.6; a.gy = high ? s.y : ctx.world.surfaceAt(a.gx, a.gz).y; }
      a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt;
      a.h = turn(a.h, Math.atan2(a.vx, -a.vz), Math.min(1, dt * 7)); a.pitch += (Math.max(-0.5, Math.min(0.8, a.vy * 0.12)) - a.pitch) * Math.min(1, dt * 5);
      // gulls and pigeons glide between beats
      const glide = gull ? Math.sin(a.t * 0.5 + a.seed * 20) > -0.3 : !small && a.t > 2.5 && Math.sin(a.t * 1.7 + a.seed * 9) > 0.6;
      a.motion += ((glide ? 0.08 : gull ? 0.6 : 1) - a.motion) * Math.min(1, dt * 5); a.phase += dt * (gull ? 13 : small ? 62 : 40);
    } else {
      const dx = a.gx - a.x, dy = a.gy - a.y, dz = a.gz - a.z, l = Math.hypot(dx, dy, dz), sp = Math.min(6, 0.6 + l * 1.4), k2 = Math.min(1, (sp * dt) / (l || 1));
      a.x += dx * k2; a.y += dy * k2; a.z += dz * k2; a.motion = 1; a.phase += dt * (small ? 60 : 44); a.pitch += ((l < 3 ? 0.7 : 0) - a.pitch) * Math.min(1, dt * 4);
      if (l > 0.4) a.h = turn(a.h, Math.atan2(dx, -dz), Math.min(1, dt * 5));
      if (l < 0.06) { a.state = REST; a.t = a.seed * 5; a.fly = 0; a.motion = 0; a.pitch = 0; a.wait = 1 + a.seed * 2; s.scare = false; }
      else if (d < 5) { a.state = FLY; a.t = 0; s.quiet = 0; }
    }
  };
  const prowl = (a: Animal, dt: number, d: number, k: number) => {
    const s = a.spot!, p = ctx.player.pos, cat = k === CRIT.cat;
    a.phase += dt * (a.state === RUN ? 17 : 8) * (a.motion > 0.05 ? 1 : 0);
    settle(a, dt);
    // eyes on the rider
    const to = Math.atan2(p.x - a.x, -(p.z - a.z)); let rel = (to - a.h) % (Math.PI * 2); if (rel > Math.PI) rel -= Math.PI * 2; if (rel < -Math.PI) rel += Math.PI * 2;
    a.look += ((d < 18 && Math.abs(rel) < 2 ? -Math.max(-1.1, Math.min(1.1, rel)) : cat ? 0.4 * Math.sin(a.t * 0.5) : 0) - a.look) * Math.min(1, dt * 5);
    if (a.state === REST) {
      if (cat) { a.motion *= 1 - Math.min(1, dt * 8); a.pitch += (0.42 - a.pitch) * Math.min(1, dt * 4); a.dip = -0.4; }
      else {
        if ((a.wait -= dt) < 0) { a.wait = 5 + a.seed * 5; const q = (a.seed * 11 + a.t * 0.31) % 1; a.gx = s.x + Math.cos(s.h) * (q - 0.5) * 7; a.gz = s.z + Math.sin(s.h) * (q - 0.5) * 7; }
        const here = d < 9 || steer(a, a.gx, a.gz, 0.7, dt); if (here) a.motion *= 1 - Math.min(1, dt * 8); a.dip = d < 9 ? -0.3 : here ? 0.55 + 0.15 * Math.sin(a.t * 6) : 0.2;
      }
      if (scared(a, d, cat ? 2 : 3.2, cat ? 0.12 : 0.2)) {
        a.state = RUN; a.t = 0; s.scare = false;
        const dx = a.x - p.x, dz = a.z - p.z, l = Math.hypot(dx, dz) || 1; let ux = dx / l, uz = dz / l;
        // the clearest way out of three
        let far = -1;
        for (let q = -1; q <= 1; q++) { const c = Math.cos(q), n = Math.sin(q), x = (dx / l) * c - (dz / l) * n, z = (dx / l) * n + (dz / l) * c, r = ctx.world.raycast(a.x, a.z, x, z, 9); if (r > far) { far = r; ux = x; uz = z; } }
        a.gx = a.x + ux * Math.max(0, far - 0.5); a.gz = a.z + uz * Math.max(0, far - 0.5);
      }
    } else {
      a.pitch *= 1 - Math.min(1, dt * 10); a.dip = 0;
      if (steer(a, a.gx, a.gz, cat ? 5.5 : 3, dt)) { a.state = REST; a.t = 0; s.x = a.x; s.z = a.z; }
    }
  };

  let scan = 0;
  const self: CrittersModule = {
    name: "critters",
    onTile(t: TileState) {
      self.offTile!(t);
      const S = t.built!.inst.crit;
      if (!S || t.lod !== 0) return;
      const l: Spot[] = [], ox = t.u * RIDE_TILE, oz = -t.w * RIDE_TILE;
      for (let i = 0; i < S.length; i += INST) l.push({ key: t.key, x: S[i] + ox, y: S[i + 1], z: S[i + 2] + oz, h: S[i + 3], kind: S[i + 5], seed: S[i + 6], n: S[i + 7], awake: false, quiet: 0, scare: false, tx: S[i] + ox, tz: S[i + 2] + oz, tr: S[i + 5] === CRIT.squirrel ? S[i + 7] : 0 });
      spots.set(t.key, l);
    },
    offTile(t: TileState) { const l = spots.get(t.key); if (!l) return; for (const s of l) if (s.awake) sleep(s); spots.delete(t.key); },
    update() {
      const dt = ctx.clock.dt, p = ctx.player.pos, night = L.night.value;
      if ((scan -= ctx.clock.realDt) < 0) {
        scan = 0.35;
        for (const l of spots.values()) for (const s of l) {
          const d = Math.hypot(s.x - p.x, s.z - p.z), up = s.kind === CRIT.raccoon ? night > 0.6 : s.kind === CRIT.cat ? true : night < 0.7;
          if (!s.awake && d < WAKE && d > 7 && up) wake(s); else if (s.awake && (d > SLEEP || (!up && d > 30))) sleep(s);
        }
      }
      if (dt > 0) for (const l of spots.values()) for (const s of l) if (s.awake) s.quiet += dt;
      eyes.value = night * 0.5;
      const c = ctx.camera.position, ax = Math.round(c.x / 200) * 200, az = Math.round(c.z / 200) * 200;
      if (ax !== group.position.x || az !== group.position.z) { group.position.set(ax, 0, az); group.updateMatrix(); group.updateMatrixWorld(true); }
      const cast = ctx.q.level === "high" || ctx.q.level === "film";
      for (let k = 0; k < herds.length; k++) {
        const H = herds[k], B = H.buf;
        let n = 0;
        for (const a of H.list) {
          if (!a.on) continue;
          const d = Math.hypot(a.x - p.x, a.z - p.z);
          if (dt > 0) { a.t += dt; if (k === CRIT.squirrel) squirrel(a, dt, d); else if (bird(k)) flock(a, dt, d, k); else prowl(a, dt, d, k); }
          const o = n++ * 12;
          B[o] = a.x - ax; B[o + 1] = a.y; B[o + 2] = a.z - az; B[o + 3] = a.h; B[o + 4] = a.pitch; B[o + 5] = a.scale; B[o + 6] = a.phase; B[o + 7] = a.motion; B[o + 8] = a.fly; B[o + 9] = a.look; B[o + 10] = a.dip; B[o + 11] = a.seed;
        }
        (H.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = n; H.mesh.visible = n > 0; H.mesh.castShadow = cast;
        if (n) H.at.needsUpdate = true;
      }
    },
    startle(x, z, r) { for (const l of spots.values()) for (const s of l) if (s.awake && Math.hypot(s.x - x, s.z - z) < r) { s.scare = true; s.quiet = 0; } },
    nearest(kind) {
      const H = herds[CRIT[kind]], p = ctx.player.pos; let hit: Animal | null = null, m = 1e9;
      for (const a of H.list) if (a.on) { const d = Math.hypot(a.x - p.x, a.y - p.y, a.z - p.z); if (d < m) { m = d; hit = a; } }
      if (!hit) return null;
      H.near.pos.set(hit.x, hit.y, hit.z); H.near.d = m; H.near.alarmed = hit.state !== REST;
      return H.near;
    },
    dispose() { off(); ctx.scene.remove(group); herds.forEach((h) => h.mesh.geometry.dispose()); mat.dispose(); depth.dispose(); },
  };
  const off = ctx.bus.on("bell", (e) => self.startle(e.pos.x, e.pos.z, 11));
  return self;
};
