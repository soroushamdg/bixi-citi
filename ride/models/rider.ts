/**
 * The rider: a MakeHuman body (CC0) dressed for the season, posed by inverse kinematics on the BIXI.
 *
 *   loadRider({ light, season })   the player's own rider: skinned, about 25 000 triangles, 8 draw calls.
 *                                  Add `root` to the bike's root; call pose() every frame.
 *   riderInstanced(max, light)     for ghost riders and cyclists: { geometry, material, depth } of a 1 460-triangle
 *                                  rider who pedals in the vertex shader. Same matrix as the bike (origin between the wheels, forward −z);
 *                                  setPhase(i, crank radians), setLook(i, top, legs, skin), commit().
 *   CyclistCrowd.create(max, light)  bikes and riders together in 2 or 3 draw calls: begin(night), add(…) for each, end().
 */
import * as THREE from "three";
import type { Lighting } from "../core/types";
import type { Season } from "@/lib/ride/store";
import { Solid, type P3 } from "../player/kit";
import { bikeMaterial, lampsOf } from "../player/paint";
import { fabric } from "../player/fabric";
import { Poser, type BoneFile, type RiderPose } from "../player/pose";
import { bixiInstanced } from "./bixi";

const URL_BIN = "/ride/model/rider.bin.gz";
type Arr = [at: number, n: number];
interface PartFile { pos: Arr; nor: Arr; uv: Arr; si: Arr; sw: Arr; idx: Arr }
export interface RiderFile { bones: BoneFile[]; height: number; geometry(name: string): THREE.BufferGeometry }

let file: Promise<RiderFile> | null = null;
export const riderFile = () => (file ??= fetch(URL_BIN).then(async (r) => {
  if (!r.ok) throw new Error(`${URL_BIN}: HTTP ${r.status}`);
  const b = await r.arrayBuffer(), h = new Uint8Array(b, 0, 2);
  return parseRider(h[0] === 0x1f && h[1] === 0x8b ? await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : b);
}).catch((e) => { file = null; throw e; }));

export function parseRider(b: ArrayBuffer): RiderFile {
  const n = new DataView(b).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))) as { bones: BoneFile[]; height: number; parts: Record<string, PartFile> }, o = 4 + n;
  return {
    bones: h.bones, height: h.height,
    geometry(name) {
      const p = h.parts[name], g = new THREE.BufferGeometry();
      g.name = name;
      g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(new Int16Array(b, o + p.pos[0], p.pos[1]), (v) => v / 16000), 3));
      g.setAttribute("normal", new THREE.BufferAttribute(Float32Array.from(new Int8Array(b, o + p.nor[0], p.nor[1]), (v) => v / 127), 3));
      g.setAttribute("uv", new THREE.BufferAttribute(new Uint16Array(b, o + p.uv[0], p.uv[1]), 2, true));
      g.setAttribute("skinIndex", new THREE.BufferAttribute(new Uint8Array(b, o + p.si[0], p.si[1]), 4));
      g.setAttribute("skinWeight", new THREE.BufferAttribute(new Uint8Array(b, o + p.sw[0], p.sw[1]), 4, true));
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(b, o + p.idx[0], p.idx[1]), 1));
      return g;
    },
  };
}

/** Push a garment outwards, metres by vertex. */
function inflate(g: THREE.BufferGeometry, by: (x: number, y: number, z: number, i: number) => number) {
  const p = g.attributes.position as THREE.BufferAttribute, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = by(x, y, z, i);
    p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d, z + n.getZ(i) * d);
  }
  return g;
}

/** metres along the sleeve from the shoulder, or down the body: quilting and creases follow it */
function limbAttribute(g: THREE.BufferGeometry, bones: BoneFile[]) {
  const id = (n: string) => bones.findIndex((b) => b.name === n), out = new Float32Array(g.attributes.position.count), p = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const arm = ["L", "R"].map((s) => ({ a: new THREE.Vector3(...bones[id(`upperarm01.${s}`)].head), b: new THREE.Vector3(...bones[id(`wrist.${s}`)].head), ids: [id(`upperarm01.${s}`), id(`lowerarm01.${s}`), id(`lowerarm02.${s}`), id(`wrist.${s}`)] }));
  const v = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i < out.length; i++) {
    v.fromBufferAttribute(p, i);
    let k = 0, side = arm[0];
    for (let j = 0; j < 4; j++) for (const s of arm) if (s.ids.includes(si.getComponent(i, j))) { k += sw.getComponent(i, j); side = s; }
    d.subVectors(side.b, side.a);
    const t = v.clone().sub(side.a).dot(d) / d.length();
    out[i] = 0.35 + k * t + (1 - k) * (1.42 - v.y);
  }
  g.setAttribute("limb", new THREE.BufferAttribute(out, 1));
  return g;
}

export interface Rider {
  root: THREE.Group;
  poser: Poser;
  pose(p: RiderPose): void;
  dress(season: Season): void;
  /** hides head and hat from the eye but not from the sun */
  setFirstPerson(on: boolean): void;
  /** between the eyes, in the space of `root` */
  eye(out: THREE.Vector3): THREE.Vector3;
  dispose(): void;
}

export async function loadRider(o: { light?: Lighting; season?: Season } = {}): Promise<Rider> {
  const f = await riderFile(), load = new THREE.TextureLoader();
  const tex = async (n: string, srgb = true) => { const t = await load.loadAsync(`/ride/model/${n}.webp`); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; return t; };
  const [skinT, jeansT, clothN, shoesT, hairT] = await Promise.all([tex("skin"), tex("jeans"), tex("cloth_n", false), tex("shoes"), tex("hair")]);
  const poser = new Poser(f.bones), root = new THREE.Group();
  root.name = "rider"; root.add(poser.bones[0]);
  const lit = <T extends THREE.Material>(m: T) => { o.light?.setup(m, { snow: false }); return m; };

  const mats = {
    skin: lit(new THREE.MeshStandardMaterial({ map: skinT, roughness: 0.56, color: "#f2dccb" })),
    head: lit(new THREE.MeshStandardMaterial({ map: skinT, roughness: 0.56, color: "#f2dccb" })),
    hair: lit(new THREE.MeshStandardMaterial({ map: hairT, roughness: 0.62, color: "#8a6a4c", alphaTest: 0.45, side: THREE.DoubleSide })),
    eyes: lit(new THREE.MeshStandardMaterial({ color: "#d8d4cc", roughness: 0.12 })),
    jeans: lit(new THREE.MeshStandardMaterial({ map: jeansT, normalMap: clothN, normalScale: new THREE.Vector2(1.3, 1.3), roughness: 0.93, color: "#a4aebd" })),
    shoes: lit(new THREE.MeshStandardMaterial({ map: shoesT, roughness: 0.62, color: "#c9c2ba" })),
    jacket: lit(fabric("shell", "#24344c")), parka: lit(fabric("quilt", "#2b3230")), tee: lit(fabric("jersey", "#c9c5bb")),
    glove: lit(fabric("leather", "#2d2925")), mitt: lit(fabric("wool", "#8e2026")), toque: lit(fabric("wool", "#a3222a")), trim: lit(fabric("wool", "#1b2430")),
    gear: lit(bikeMaterial()),
  };
  // what the rider's own eyes must not see: the head, and the garment's body round it
  const own = { jacket: lit(fabric("shell", "#24344c")), parka: lit(fabric("quilt", "#2b3230")), tee: lit(fabric("jersey", "#c9c5bb")) };
  const only = { jacket: lit(fabric("shell", "#24344c")), parka: lit(fabric("quilt", "#2b3230")), tee: lit(fabric("jersey", "#c9c5bb")) };
  const unseen: THREE.Material[] = [mats.head, mats.hair, mats.eyes, mats.gear, mats.toque, own.jacket, own.parka, own.tee];

  const skel = poser.skeleton, list: THREE.Mesh[] = [];
  const add = (g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], name: string) => {
    const s = new THREE.SkinnedMesh(g, m);
    s.name = name; s.castShadow = s.receiveShadow = true; s.frustumCulled = false;
    s.bind(skel, new THREE.Matrix4());
    root.add(s); list.push(s);
    return s;
  };
  const boneMesh = (g: THREE.BufferGeometry, m: THREE.Material, bone: string, name: string) => {
    // built in the rest pose's space, then hung on the bone
    const b = poser.id(bone), h = f.bones[b].head;
    g.translate(-h[0], -h[1], -h[2]);
    const s = new THREE.Mesh(g, m);
    s.name = name; s.castShadow = s.receiveShadow = true; s.frustumCulled = false;
    poser.bones[b].add(s); list.push(s);
    return s;
  };

  const wristY = f.bones[poser.id("wrist.L")].head[1], neck = f.bones[poser.id("neck01")].head;
  const sleeve = (g: THREE.BufferGeometry) => limbAttribute(g, f.bones);
  /** loosens towards hem and cuffs, stays put at the neck */
  const loose = (d: number, hem: number) => (x: number, y: number, z: number) => {
    const near = Math.hypot(x, z - neck[2]);
    const hemK = Math.abs(x) < 0.26 ? THREE.MathUtils.smoothstep(1.02 - y, 0, 0.16) : 0;
    return d * THREE.MathUtils.smoothstep(near + (1.5 - y) * 0.6, 0.06, 0.16) + hem * hemK;
  };
  /** sleeves first, then the body: two groups, two materials. A short sleeve hangs on the shoulder nearly all the way: `none` counts it with the body */
  const armBones = new Set(f.bones.flatMap((b, i) => (/^(upperarm|lowerarm|wrist)/.test(b.name) ? [i] : [])));
  const split = (g: THREE.BufferGeometry, none = false) => {
    const ix = g.index!, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, arm: number[] = [], body: number[] = [];
    const isArm = (v: number) => { let w = 0; for (let k = 0; k < 4; k++) if (armBones.has(si.getComponent(v, k))) w += sw.getComponent(v, k); return !none && w > 0.985; };
    for (let i = 0; i < ix.count; i += 3) { const t = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)]; (t.every(isArm) ? arm : body).push(...t); }
    g.setIndex([...arm, ...body]); g.clearGroups(); g.addGroup(0, arm.length, 0); g.addGroup(arm.length, body.length, 1);
    return g;
  };
  /**
   * What the rider's own eyes see of an arm ends at the shoulder, and a turn of the head would show the cut. A third group carries
   * the arm on a little and rounds it off. Only drawn in first person: the body covers the place otherwise.
   */
  const ROUND = [[0, 1], [0.02, 1], [0.05, 0.95], [0.08, 0.8], [0.1, 0.55], [0.11, 0.25], [0.112, 0]];
  /** on a bare arm it is the short sleeve itself: a hem, then cloth up to the shoulder */
  const SHORT = [[0, 1], [0.004, 1.13], [0.05, 1.2], [0.11, 1.22], [0.16, 1.08], [0.19, 0.7], [0.2, 0]];
  const stump = (g: THREE.BufferGeometry, shape = ROUND, reach = 0.14, inner = 0) => {
    const arm = g.groups[0] ?? { start: 0, count: g.index!.count }, ix = Array.from(g.index!.array), p = g.attributes.position, n0 = p.count;
    if (!g.groups.length) g.addGroup(0, ix.length, 0);
    const key = new Map<string, number>(), weld = Array.from({ length: n0 }, (_, i) => { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 5000)).join(); if (!key.has(k)) key.set(k, i); return key.get(k)!; });
    const edges = new Map<string, [number, number]>();
    for (let i = arm.start; i < arm.start + arm.count; i += 3) for (let k = 0; k < 3; k++) {
      const a = weld[ix[i + k]], b = weld[ix[i + ((k + 1) % 3)]];
      if (a === b) continue;
      if (!edges.delete(`${b},${a}`)) edges.set(`${a},${b}`, [a, b]);
    }
    const from: number[] = [], add: number[] = [], pos: number[] = [], tris: number[] = [], start = ix.length;
    for (const side of ["L", "R"]) {
      const sh = new THREE.Vector3(...f.bones[poser.id(`upperarm01.${side}`)].head), dir = sh.clone().sub(new THREE.Vector3(...f.bones[poser.id(`lowerarm01.${side}`)].head)).normalize();
      const rim = [...edges.values()].filter(([a]) => Math.sign(p.getX(a)) === Math.sign(sh.x) && new THREE.Vector3().fromBufferAttribute(p, a).distanceTo(sh) < reach && Math.abs(p.getX(a)) > inner);
      if (rim.length < 5) continue;
      const ids = [...new Set(rim.flat())], c = new THREE.Vector3(), v = new THREE.Vector3(), rings: Array<Map<number, number>> = [];
      ids.forEach((i) => c.add(v.fromBufferAttribute(p, i))); c.multiplyScalar(1 / ids.length);
      // a round shoulder; the ragged cut is evened out on the way
      for (const [l, k] of shape) {
        const ring = new Map<number, number>();
        for (const i of ids) {
          v.fromBufferAttribute(p, i);
          if (l) { v.sub(c); v.addScaledVector(dir, -v.dot(dir)).multiplyScalar(k).add(c).addScaledVector(dir, l); }
          ring.set(i, n0 + from.length); from.push(i); pos.push(v.x, v.y, v.z); add.push(l);
        }
        rings.push(ring);
      }
      for (let j = 0; j + 1 < rings.length; j++) for (const [a, b] of rim) { const A = rings[j], B = rings[j + 1]; tris.push(A.get(b)!, A.get(a)!, B.get(a)!, A.get(b)!, B.get(a)!, B.get(b)!); }
    }
    const bone = ["L", "R"].map((q) => poser.id(`upperarm01.${q}`));
    for (const [name, a] of Object.entries(g.attributes) as Array<[string, THREE.BufferAttribute]>) {
      const z = a.itemSize, T = a.array.constructor as new (n: number) => THREE.TypedArray, out = new T(a.array.length + from.length * z);
      out.set(a.array);
      from.forEach((i, q) => {
        for (let k = 0; k < z; k++) out[(n0 + q) * z + k] = a.array[i * z + k];
        if (name === "position") for (let k = 0; k < 3; k++) out[(n0 + q) * 3 + k] = pos[q * 3 + k];
        if (add[q] && name === "limb") out[n0 + q] -= add[q];
        if (add[q] && name === "skinIndex") out[(n0 + q) * 4] = p.getX(i) < 0 ? bone[0] : bone[1];
        if (add[q] && name === "skinWeight") out.set([255, 0, 0, 0], (n0 + q) * 4);
      });
      g.setAttribute(name, new THREE.BufferAttribute(out, z, a.normalized));
    }
    g.setIndex([...ix, ...tris]); g.addGroup(start, tris.length, 2);
    return g;
  };
  /** pulls a sleeve back from the hand so it ends `back` metres before the wrist, and gathers it there */
  const cuff = (g: THREE.BufferGeometry, back: number, slim: number) => {
    const p = g.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3(), si = g.attributes.skinIndex;
    // the hand must not drag the cloth along
    for (let i = 0; i < si.count; i++) for (let k = 0; k < 4; k++) { const n = f.bones[si.getComponent(i, k)].name; if (/^(wrist|finger)/.test(n)) si.setComponent(i, k, poser.id(`lowerarm02.${n.slice(-1)}`)); }
    for (const s of ["L", "R"]) {
      const e = new THREE.Vector3(...f.bones[poser.id(`lowerarm01.${s}`)].head), w = new THREE.Vector3(...f.bones[poser.id(`wrist.${s}`)].head), d = w.clone().sub(e), L = d.length(); d.normalize();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const t = v.sub(e).dot(d);
        if (Math.sign(p.getX(i)) !== Math.sign(w.x) || t < L * 0.35 || Math.abs(p.getX(i)) < 0.3) continue;
        const k = THREE.MathUtils.smoothstep(t, L * 0.35, L + 0.035), t1 = t - k * (0.035 + back);
        c.copy(e).addScaledVector(d, t); v.fromBufferAttribute(p, i).sub(c).multiplyScalar(1 - slim * k * k).add(e).addScaledVector(d, t1);
        p.setXYZ(i, v.x, v.y, v.z);
      }
    }
    return g;
  };
  const M = {
    head: add(f.geometry("head"), mats.head, "head"), eyes: add(f.geometry("eyes"), mats.eyes, "eyes"), hair: add(f.geometry("hair"), mats.hair, "hair"),
    jeans: add(f.geometry("jeans"), mats.jeans, "jeans"),
    shoes: add(f.geometry("shoes"), mats.shoes, "shoes"),
    tee: add(split(sleeve(f.geometry("tee")), true), [mats.tee, own.tee], "tee"), arms: add(stump(sleeve(f.geometry("arms")), SHORT, 0.3, 0.19), [mats.skin, mats.skin, only.tee], "arms"), hands: add(f.geometry("hands"), mats.skin, "hands"),
    jacket: add(stump(split(sleeve(cuff(inflate(f.geometry("top"), loose(0.009, 0.008)), 0.012, 0.24)))), [mats.jacket, own.jacket, only.jacket], "jacket"),
    parka: add(stump(split(sleeve(cuff(inflate(f.geometry("top"), loose(0.023, 0.012)), 0.018, 0.2)))), [mats.parka, own.parka, only.parka], "parka"),
    gloves: add(withLimb(inflate(f.geometry("hands"), (_, y) => 0.0016 + 0.006 * THREE.MathUtils.smoothstep(y - wristY, 0.0, 0.03))), mats.glove, "gloves"),
  };
  const hood = boneMesh(hoodie(neck), own.jacket, "spine01", "hood"), collar = boneMesh(parkaCollar(neck), own.parka, "spine01", "collar");
  const helmet = boneMesh(helmetGeometry(), mats.gear, "head", "helmet"), toque = boneMesh(toqueGeometry(), mats.toque, "head", "toque");
  const mitts = (["L", "R"] as const).map((s) => boneMesh(poser.mitt(s), mats.mitt, `wrist.${s}`, `mitt${s}`));

  const cuffs = (["L", "R"] as const).flatMap((s) => [boneMesh(poser.cuff(s, 0.0335), mats.trim, `lowerarm02.${s}`, `cuff${s}`), boneMesh(poser.cuff(s, 0.0375), mats.trim, `lowerarm02.${s}`, `cuffW${s}`)]);

  let season: Season = o.season ?? "autumn", first = false;
  const dress = () => {
    const w = season === "winter", s = season === "summer";
    M.tee.visible = M.arms.visible = M.hands.visible = s;
    M.jacket.visible = hood.visible = season === "autumn"; M.gloves.visible = season === "autumn";
    M.parka.visible = collar.visible = toque.visible = w; mitts.forEach((m) => { m.visible = w; });
    cuffs.forEach((m, i) => { m.visible = !s && w === (i % 2 === 1); });
    helmet.visible = !w; M.hair.visible = false;
    // the head stays in the shadow pass: only its colour is withheld
    for (const m of unseen) { m.colorWrite = !first; m.depthWrite = !first; }
    for (const m of Object.values(only)) m.visible = first;
  };
  dress();
  return {
    root, poser,
    pose: (p) => poser.pose(p),
    dress(v) { season = v; dress(); },
    setFirstPerson(on) { if (on !== first) { first = on; dress(); } },
    eye: (out) => poser.eye(out),
    dispose() { list.forEach((m) => m.geometry.dispose()); [...Object.values(mats), ...Object.values(own), ...Object.values(only)].forEach((m) => m.dispose()); [skinT, jeansT, clothN, shoesT, hairT].forEach((t) => t.dispose()); skel.dispose(); },
  };
}

/* ---------- things that are sewn or moulded ---------- */
/** rings of a dome over the head: `rad(az, el)` in metres from the centre, `rim(az)` how far down it comes (radians from the pole) */
function dome(s: Solid, c: P3, rad: (az: number, k: number) => P3, rim: (az: number) => number, na = 48, nk = 18) {
  const rings: THREE.Vector3[][] = [];
  for (let j = 0; j <= nk; j++) rings.push(Array.from({ length: na }, (_, i) => {
    const az = (i / na) * Math.PI * 2, el = Math.max(0.02, (j / nk) * rim(az)), r = rad(az, j / nk);
    return new THREE.Vector3(c[0] + Math.sin(el) * Math.sin(az) * r[0], c[1] + Math.cos(el) * r[1], c[2] - Math.sin(el) * Math.cos(az) * r[2]);
  }));
  const [a, b] = rings, out = new THREE.Vector3().subVectors(a[1], a[0]).cross(new THREE.Vector3().subVectors(b[0], a[0]));
  if (out.y < 0) rings.forEach((r) => r.reverse());
  s.loft(rings);
  return rings[nk];
}
const HEAD: P3 = [0, 1.672, -0.046];

/** a plain city helmet: matt shell, vents, a peak, straps */
function helmetGeometry() {
  const s = new Solid(1), rim = (az: number) => 1.62 + 0.10 * Math.cos(az * 2) - 0.12 * Math.max(0, Math.cos(az)) + 0.26 * Math.max(0, -Math.cos(az)) ** 2;
  const base: P3 = [0.0965, 0.119, 0.121];
  s.paint({ color: "#dfe0dc", rough: 0.42, metal: 0, wear: 0.25 });
  dome(s, HEAD, (az, k) => {
    // five long vents over the crown, sunk 9 mm
    const x = Math.sin(az) * k, v = Math.abs(((x + 1) * 4.5) % 1 - 0.5), slot = (1 - THREE.MathUtils.smoothstep(v, 0.13, 0.2)) * THREE.MathUtils.smoothstep(k, 0.16, 0.26) * (1 - THREE.MathUtils.smoothstep(k, 0.62, 0.72)) * (Math.abs(Math.cos(az)) > 0.25 ? 1 : 0);
    const e = 1 - 0.09 * slot;
    return [base[0] * e, base[1] * e, base[2] * e];
  }, rim, 96, 30);
  // foam edge and the strip that closes it to the head
  const edge = Array.from({ length: 49 }, (_, i) => { const az = (i / 48) * Math.PI * 2, el = rim(az); return [HEAD[0] + Math.sin(el) * Math.sin(az) * (base[0] - 0.007), HEAD[1] + Math.cos(el) * base[1] - 0.001, HEAD[2] - Math.sin(el) * Math.cos(az) * (base[2] - 0.007)] as P3; });
  s.paint({ color: "#232426", rough: 0.85, metal: 0 }).tube(edge.slice(0, 48), { r: () => [0.0085, 0.006], n: 64, m: 8, closed: true });
  s.paint({ color: "#1a1b1c", rough: 0.8, metal: 0 });
  for (const x of [-1, 1]) {
    s.tube([[x * 0.079, 1.668, -0.105], [x * 0.075, 1.625, -0.075], [x * 0.055, 1.572, -0.085], [0, 1.548, -0.10]], { r: () => [0.0011, 0.007], n: 16, m: 6, up: [0, 0, 1] });
    s.tube([[x * 0.079, 1.668, 0.006], [x * 0.077, 1.64, -0.045], [x * 0.075, 1.625, -0.075]], { r: () => [0.0011, 0.006], n: 8, m: 6, up: [0, 0, 1] });
  }
  s.paint({ color: "#b01218", rough: 0.25, metal: 0 }).block([0, 1.668, 0.088], [0.05, 0.026, 0.014], 0.006, [0.1, 0, 0]);
  return s.finish("helmet");
}
/** the tuque: ribbed wool, turned-up edge, pompon */
function toqueGeometry() {
  const s = new Solid(1), rib = (az: number) => 1 + 0.012 * Math.cos(az * 44);
  const rim = (az: number) => 1.66 + 0.16 * Math.max(0, -Math.cos(az)) - 0.05 * Math.max(0, Math.cos(az));
  s.paint({ color: "#ffffff", rough: 1, metal: 0 });
  dome(s, HEAD, (az, k) => { const r = rib(az) * (1 + 0.03 * Math.sin(k * 9 + az * 2)); return [0.087 * r, 0.142 * r, 0.111 * r]; }, rim, 176, 14);
  const cuff = (az: number, out: number, up: number): THREE.Vector3 => { const el = rim(az), r = rib(az); return new THREE.Vector3(HEAD[0] + Math.sin(el) * Math.sin(az) * (0.087 + out) * r, HEAD[1] + Math.cos(el) * 0.142 + up, HEAD[2] - Math.sin(el) * Math.cos(az) * (0.111 + out) * r); };
  s.loft([[0.000, -0.004], [0.006, -0.007], [0.0105, 0.002], [0.0115, 0.026], [0.009, 0.05], [0.003, 0.055], [-0.004, 0.05]].map(([o, u]) => Array.from({ length: 176 }, (_, i) => cuff((-i / 176) * Math.PI * 2, o, u))));
  const pom = new THREE.IcosahedronGeometry(0.034, 5), p = pom.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = 1 + 0.16 * Math.sin(p.getX(i) * 610) * Math.sin(p.getY(i) * 570 + 1) * Math.sin(p.getZ(i) * 640 + 2); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.92, p.getZ(i) * k); }
  s.add(pom, [0, HEAD[1] + 0.165, HEAD[2] + 0.01]);
  return withLimb(s.finish("toque"));
}
/** the hood lying on the shoulders, and the collar that carries it round the neck */
function hoodie(neck: P3) {
  const s = new Solid(1), n = 40;
  s.paint({ color: "#ffffff", rough: 1, metal: 0 });
  const ring = Array.from({ length: n }, (_, i): P3 => { const a = (i / n) * Math.PI * 2, b = Math.max(0, -Math.cos(a)); return [Math.sin(a) * (0.082 + 0.016 * b), neck[1] - 0.035 + 0.03 * b * 0.5 - 0.035 * Math.max(0, Math.cos(a)), neck[2] + 0.012 - Math.cos(a) * (0.074 + 0.018 * b)]; });
  s.tube(ring, { r: (t) => { const b = Math.max(0, -Math.cos(t * Math.PI * 2)); return [0.012 + 0.017 * b, 0.026 + 0.012 * b]; }, n: 72, m: 14, closed: true });
  // the bag of the hood: a soft fold hanging between the shoulder blades
  const rings: THREE.Vector3[][] = [];
  for (let j = 0; j <= 14; j++) {
    const t = j / 14, w = 0.122 * Math.sqrt(1 - (0.97 * t) ** 4) * (0.86 + 0.14 * Math.sin(Math.PI * t)), y = neck[1] + 0.012 - 0.15 * t, z = neck[2] + 0.085 + 0.045 * t, d = 0.043 * Math.sin(Math.PI * (0.18 + 0.78 * t)) + 0.004 * Math.sin(t * 19);
    rings.push(Array.from({ length: 28 }, (_, i) => { const a = (i / 28) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a); return new THREE.Vector3(Math.sign(c) * Math.abs(c) ** 0.85 * w, y - 0.03 * c * c * (1 - t), z + sn * d - 0.035 * c * c); }));
  }
  s.loft(rings, { caps: true });
  return withLimb(s.finish("hood"));
}
function parkaCollar(neck: P3) {
  const s = new Solid(1);
  s.paint({ color: "#ffffff", rough: 1, metal: 0 });
  for (const [y, k] of [[-0.045, 1.08], [-0.005, 1], [0.034, 0.98]] as const) {
    const ring = Array.from({ length: 36 }, (_, i): P3 => { const a = (i / 36) * Math.PI * 2; return [Math.sin(a) * 0.092 * k, neck[1] + y - 0.026 * Math.cos(a), neck[2] + 0.004 - Math.cos(a) * 0.09 * k]; });
    s.tube(ring, { r: () => [0.02, 0.0245], n: 60, m: 12, closed: true });
  }
  return withLimb(s.finish("collar"));
}
/** fabric() wants `limb` on everything it dresses */
export function withLimb(g: THREE.BufferGeometry) {
  const n = g.attributes.position.count, a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = -g.attributes.position.getY(i);
  g.setAttribute("limb", new THREE.BufferAttribute(a, 1));
  return g;
}

/* ---------- crowds ---------- */
const PHASES = 16, HEM = 0.97;
export interface RiderBatch { geometry: THREE.InstancedBufferGeometry; material: THREE.Material; /** for InstancedMesh.customDepthMaterial: shadows that pedal */ depth: THREE.Material; setPhase(i: number, crank: number): void; setLook(i: number, top: THREE.Color, legs: THREE.Color, skin: THREE.Color): void; commit(): void }

/**
 * One rider for many: the low-poly body is posed on the CPU at 16 crank angles, kept in a float texture, and
 * played back in the vertex shader.
 */
export async function riderInstanced(max: number, light?: Lighting): Promise<RiderBatch> {
  const f = await riderFile(), src = f.geometry("low"), poser = new Poser(f.bones);
  // clothes by bone: 0 skin, 1 top, 2 legs, 3 dark (shoes, eyes), 4 helmet. A triangle has one, so vertices split along the hems;
  // 5 (top and legs) and 6 (skin and helmet) are cut to a clean edge per pixel
  {
    const si = src.attributes.skinIndex, sw = src.attributes.skinWeight, P = src.attributes.position, ix = src.index!, nv = P.count;
    const up = Array.from({ length: nv }, (_, i) => i), find = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    for (let i = 0; i < ix.count; i += 3) for (const k of [1, 2]) up[find(ix.getX(i + k))] = find(ix.getX(i));
    const size = new Map<number, number>(); for (let i = 0; i < nv; i++) size.set(find(i), (size.get(find(i)) ?? 0) + 1);
    const cls = Array.from({ length: nv }, (_, i) => {
      let b = 0; for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, b)) b = k;
      const name = f.bones[si.getComponent(i, b)].name, y = P.getY(i);
      if (y > 1.62 && P.getZ(i) < -0.1 && size.get(find(i))! < 60) return 3;
      return /^(head|neck)/.test(name) ? (y > 1.672 + Math.max(0, -P.getZ(i) - 0.08) * 0.45 ? 4 : 0) : /^(wrist|finger)/.test(name) ? 0 : /^(foot|toe)/.test(name) ? 3 : !/^(clavicle|shoulder|upperarm|lowerarm)/.test(name) && y < HEM ? 2 : 1;
    });
    const seen = new Map<number, number>(), from: number[] = [], cl: number[] = [], idx: number[] = [];
    for (let i = 0; i < ix.count; i += 3) {
      const t = [0, 1, 2].map((k) => ix.getX(i + k)), [a, b, c] = t.map((v) => cls[v]), all = [a, b, c].every((q) => q === 1 || q === 2) ? 5 : [a, b, c].every((q) => q === 0 || q === 4) ? 6 : 0, k = a === b && b === c ? a : all || (b === c ? b : a);
      for (const v of t) { const key = v * 8 + k; if (!seen.has(key)) { seen.set(key, from.length); from.push(v); cl.push(k); } idx.push(seen.get(key)!); }
    }
    for (const name of Object.keys(src.attributes)) {
      const a = src.attributes[name] as THREE.BufferAttribute, T = a.array.constructor as new (n: number) => THREE.TypedArray, o = new T(from.length * a.itemSize);
      from.forEach((v, i) => { for (let k = 0; k < a.itemSize; k++) o[i * a.itemSize + k] = a.array[v * a.itemSize + k]; });
      src.setAttribute(name, new THREE.BufferAttribute(o, a.itemSize, a.normalized));
    }
    src.setIndex(idx); src.userData.cls = cl;
  }
  const n = src.attributes.position.count, part = new Float32Array(n * 4), si = src.attributes.skinIndex, sw = src.attributes.skinWeight, P = src.attributes.position;
  // cloth stands off the body; where two pieces meet they share the larger step, so no gap opens
  const off = new Map<string, number>(), cls = src.userData.cls as number[];
  const at = (i: number) => `${P.getX(i)},${P.getY(i)},${P.getZ(i)}`;
  cls.forEach((c, i) => off.set(at(i), Math.max(off.get(at(i)) ?? 0, [0.002, 0.014, 0.011, 0.012, 0.02, 0.014, 0.02][c])));
  cls.forEach((c, i) => { part.set([c, off.get(at(i))!, P.getY(i), P.getZ(i)], i * 4); });
  const N = src.attributes.normal, pos = new Float32Array(n * PHASES * 4), v = new THREE.Vector3();
  const rest = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const d = part[i * 4 + 1]; rest.set([P.getX(i) + N.getX(i) * d, P.getY(i) + N.getY(i) * d, P.getZ(i) + N.getZ(i) * d], i * 3); }
  const m = new THREE.Matrix4(), acc = new THREE.Vector3(), nn = new THREE.Vector3(), nrm = new THREE.Vector3();
  const oct = (x: number, y: number, z: number) => { const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let a = x / s, b = z / s; if (y < 0) [a, b] = [(1 - Math.abs(b)) * (a < 0 ? -1 : 1), (1 - Math.abs(a)) * (b < 0 ? -1 : 1)]; return Math.floor((a * 0.5 + 0.5) * 255) * 256 + Math.floor((b * 0.5 + 0.5) * 255); };
  for (let k = 0; k < PHASES; k++) {
    poser.pose({ crank: (k / PHASES) * Math.PI * 2, cadence: 6 });
    poser.bones[0].updateMatrixWorld(true);
    const mats = poser.bones.map((b, i) => m.clone().multiplyMatrices(b.matrixWorld, poser.skeleton.boneInverses[i]));
    for (let i = 0; i < n; i++) {
      acc.set(0, 0, 0); nn.set(0, 0, 0);
      for (let j = 0; j < 4; j++) {
        const w = sw.getComponent(i, j); if (!w) continue;
        const M = mats[si.getComponent(i, j)];
        acc.addScaledVector(v.fromArray(rest, i * 3).applyMatrix4(M), w);
        nn.addScaledVector(nrm.fromBufferAttribute(N, i).transformDirection(M), w);
      }
      nn.normalize();
      pos.set([acc.x, acc.y, acc.z, oct(nn.x, nn.y, nn.z)], (k * n + i) * 4);
    }
  }
  const t = new THREE.DataTexture(pos, n, PHASES, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  const g = new THREE.InstancedBufferGeometry();
  g.setIndex(src.index); g.setAttribute("position", new THREE.BufferAttribute(pos.filter((_, i) => i < n * 4 && i % 4 < 3), 3)); g.setAttribute("normal", src.attributes.normal);
  g.setAttribute("part", new THREE.BufferAttribute(part, 4)); g.setAttribute("vid", new THREE.BufferAttribute(Float32Array.from({ length: n }, (_, i) => i), 1));
  const phase = new THREE.InstancedBufferAttribute(new Float32Array(max), 1), cols = ["top", "legs", "skin"].map((k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); g.setAttribute(k, a); return a; });
  phase.setUsage(THREE.DynamicDrawUsage); g.setAttribute("phase", phase);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0.1), 1.1);

  const fetchCode = `
float fr = fract(phase / 6.2831853) * ${PHASES}.0; int ka = int(fr) % ${PHASES}, kb = (ka + 1) % ${PHASES};
vec4 pa = texelFetch(uPoses, ivec2(int(vid), ka), 0), pb = texelFetch(uPoses, ivec2(int(vid), kb), 0);
vec3 posed = mix(pa.xyz, pb.xyz, fract(fr));`;
  const decl = `uniform highp sampler2D uPoses; attribute float vid; attribute float phase; attribute vec4 part; attribute vec3 top; attribute vec3 legs; attribute vec3 skin; varying vec3 vCol; varying vec3 vAlt; varying vec3 vCut;
vec3 deoct(float w) { vec2 e = vec2(floor(w / 256.0), mod(w, 256.0)) / 255.0 * 2.0 - 1.0; vec3 v = vec3(e.x, 1.0 - abs(e.x) - abs(e.y), e.y); if (v.y < 0.0) v.xz = (1.0 - abs(v.zx)) * vec2(v.x < 0.0 ? -1.0 : 1.0, v.z < 0.0 ? -1.0 : 1.0); return normalize(v); }`;
  const material = new THREE.MeshStandardMaterial({ roughness: 0.88, side: THREE.DoubleSide });
  const patch = (color: boolean) => (s: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }) => {
    s.uniforms.uPoses = { value: t };
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${decl}`).replace("#include <begin_vertex>", color ? "vec3 transformed = posed;" : `${fetchCode}\nvec3 transformed = posed;`);
    if (!color) return;
    s.vertexShader = s.vertexShader.replace("#include <beginnormal_vertex>", `${fetchCode}\nvec3 objectNormal = deoct(fract(fr) < 0.5 ? pa.w : pb.w);\nvec3 lid = mix(vec3(0.62), top, step(0.5, fract(top.r * 37.0)));
vCut = part.xzw; vAlt = part.x < 5.5 ? legs : skin;
vCol = part.x < 0.5 ? skin : part.x < 1.5 ? top : part.x < 2.5 ? legs : part.x < 3.5 ? vec3(0.03) : part.x < 4.5 ? lid : part.x < 5.5 ? top : lid;`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vCol; varying vec3 vAlt; varying vec3 vCut;").replace("#include <color_fragment>", `diffuseColor.rgb *= vCut.x > 4.5 && vCut.y < (vCut.x < 5.5 ? ${HEM} : 1.672 + max(0.0, -vCut.z - 0.08) * 0.45) ? vAlt : vCol;`);
  };
  material.onBeforeCompile = patch(true); material.customProgramCacheKey = () => "rider-i";
  light?.setup(material, { snow: false });
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = patch(false); depth.customProgramCacheKey = () => "rider-d";
  return {
    geometry: g, material, depth,
    setPhase(i, a) { phase.array[i] = ((a % 6.2831853) + 6.2831853) % 6.2831853; },
    setLook(i, a, b, c) { [a, b, c].forEach((q, k) => q.toArray(cols[k].array as unknown as number[], i * 3)); cols.forEach((q) => { q.needsUpdate = true; }); },
    commit() { phase.needsUpdate = true; },
  };
}
/** Bikes with riders, drawn in two calls (three when some are far away). */
export class CyclistCrowd {
  readonly group = new THREE.Group();
  private near: THREE.InstancedMesh; private far: THREE.InstancedMesh; private men: THREE.InstancedMesh;
  private turn: THREE.InstancedBufferAttribute; private lamps; private nNear = 0; private nFar = 0; private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(0, 0, 0, "YXZ"); private one = new THREE.Vector3(1, 1, 1); private p = new THREE.Vector3();
  private constructor(readonly max: number, readonly riders: RiderBatch, light?: Lighting) {
    const b = bixiInstanced(light), white = new THREE.Color(1, 1, 1);
    this.turn = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    b.near.setAttribute("phase", this.turn); // the cranks follow the feet
    this.near = new THREE.InstancedMesh(b.near, b.material, max); this.far = new THREE.InstancedMesh(b.far, b.material, max); this.men = new THREE.InstancedMesh(riders.geometry, riders.material, max);
    this.lamps = lampsOf(b.material);
    for (const x of [this.near, this.far, this.men]) { x.frustumCulled = false; x.receiveShadow = true; x.count = 0; x.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(x); }
    this.near.castShadow = this.men.castShadow = true; this.men.customDepthMaterial = riders.depth;
    for (let i = 0; i < max; i++) { this.near.setColorAt(i, white); this.far.setColorAt(i, white); }
  }
  static async create(max: number, light?: Lighting) { return new CyclistCrowd(max, await riderInstanced(max, light), light); }
  begin(night = 0) { this.nNear = this.nFar = this.men.count = 0; this.lamps.uLamp.value.set(0.4 + 3 * night, 0.4 + 2.4 * night); }
  /** one cyclist this frame; `d` is the distance to the eye, `slope` the rise in radians */
  add(x: number, y: number, z: number, heading: number, lean: number, crank: number, accent: THREE.Color, d: number, look: { top: THREE.Color; legs: THREE.Color; skin: THREE.Color }, slope = 0) {
    if (this.nNear + this.nFar >= this.max) return -1;
    this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(slope, -heading, -lean)), this.one);
    const far = d > 45, bike = far ? this.far : this.near, i = far ? this.nFar++ : this.nNear++, k = this.men.count++;
    bike.setMatrixAt(i, this.m); bike.setColorAt(i, accent); this.men.setMatrixAt(k, this.m); this.riders.setPhase(k, crank); this.riders.setLook(k, look.top, look.legs, look.skin);
    if (!far) this.turn.array[i] = crank;
    return k;
  }
  end() {
    this.near.count = this.nNear; this.far.count = this.nFar;
    for (const x of [this.near, this.far, this.men]) { x.instanceMatrix.needsUpdate = true; if (x.instanceColor) x.instanceColor.needsUpdate = true; }
    this.turn.needsUpdate = true;
    this.riders.commit();
  }
}
