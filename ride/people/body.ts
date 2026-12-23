/**
 * Passers-by as geometry: the MakeHuman body of the rider (CC0) with things to wear and carry, posed on the CPU for a
 * few loops (walking, talking, sitting …) and kept as positions in a float texture. The vertex shader plays them back,
 * so a whole crowd is one instanced draw (see crowd.ts).
 */
import * as THREE from "three";
import type { BoneFile } from "../player/pose";
import type { RiderFile } from "../models/rider";

/** loops; each is `n` frames starting at `at` */
export const CLIP = { walk: 0, walkPhone: 1, push: 2, leash: 3, carry: 4, idle: 5, phone: 6, talk: 7, sit: 8, drink: 9, pockets: 10 } as const;
export type Clip = (typeof CLIP)[keyof typeof CLIP];
export const FRAMES = [12, 12, 12, 12, 12, 6, 6, 6, 6, 6, 6], START = FRAMES.map((_, i) => FRAMES.slice(0, i).reduce((a, b) => a + b, 0)), TOTAL = FRAMES.reduce((a, b) => a + b, 0);
/** metres walked in one loop by somebody 1.77 m tall */
export const STRIDE = 1.42;
/** things that can be put on; the code of a part is 10 + its bit */
export const WEAR = { longHair: 0, tuque: 1, coat: 2, skirt: 3, backpack: 4, bag: 5, phone: 6, cup: 7, scarf: 8, bun: 9, cap: 10 } as const;
/** drawn only into the shadow map */
export const UNSEEN = 1 << 14;

type V3 = THREE.Vector3; type Q4 = THREE.Quaternion;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const AHEAD = V(0, 0, -1), sm = (x: number, a: number, b: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/* ---------- posing ---------- */
interface Pose {
  /** hips moved from where they rest, their turn and lean, and the same for chest and head (radians: yaw right, pitch forward, roll) */
  hips: V3; hip: [number, number, number]; chest: [number, number, number]; head: [number, number, number];
  /** right, left */
  ankle: [V3, V3]; toe: [number, number]; knee: [V3, V3];
  /** directions of upper arm and forearm, or a place for the wrist and where the elbow points */
  arm: Array<{ a: V3; b: V3 } | { to: V3; elbow: V3; palm?: number }>;
  curl: [number, number];
}
export class Posing {
  readonly m: THREE.Matrix4[]; /** first and last vertex of what hangs from the hand */ readonly carried: number[] = []; private rest: V3[]; private inv: THREE.Matrix4[]; private rot: Q4[]; private key: string[];
  private limbs: Record<string, { a: number; b: number; c: number; la: number; lb: number; ia: Q4; ib: Q4 }> = {}; private curlAxis: V3[] = [];
  constructor(readonly bones: BoneFile[]) {
    this.rest = bones.map((b) => V(...b.head)); this.m = bones.map(() => new THREE.Matrix4()); this.inv = this.rest.map((r) => new THREE.Matrix4().makeTranslation(-r.x, -r.y, -r.z)); this.rot = bones.map(Q);
    this.key = bones.map((b) => b.name);
    for (const s of ["R", "L"]) {
      this.limb(`arm${s}`, `upperarm01.${s}`, `lowerarm01.${s}`, `wrist.${s}`, AHEAD);
      this.limb(`leg${s}`, `upperleg01.${s}`, `lowerleg01.${s}`, `foot.${s}`, V(0, 0, 1));
      const k = (f: number, j: number) => this.at(`finger${f}-${j}.${s}`), across = k(2, 1).clone().sub(k(5, 1)).normalize(), dir = k(3, 1).clone().sub(this.at(`wrist.${s}`)).normalize(), palm = dir.clone().cross(across).normalize();
      if (palm.dot(k(3, 3).clone().sub(k(3, 1))) < 0) palm.negate();
      this.curlAxis.push(dir.clone().cross(palm).normalize());
    }
  }
  id(n: string) { const i = this.key.indexOf(n); if (i < 0) throw new Error(`no bone ${n}`); return i; }
  at(n: string) { return this.rest[this.id(n)]; }
  private basis(u: V3, n: V3): Q4 { const x = u.clone().normalize(), z = n.clone().addScaledVector(x, -n.dot(x)).normalize(); return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, V().crossVectors(z, x), z)); }
  private limb(k: string, a: string, b: string, c: string, bend: V3) {
    const va = this.at(b).clone().sub(this.at(a)), vb = this.at(c).clone().sub(this.at(b)), n = va.clone().cross(bend);
    this.limbs[k] = { a: this.id(a), b: this.id(b), c: this.id(c), la: va.length(), lb: vb.length(), ia: this.basis(va, n).invert(), ib: this.basis(vb, n).invert() };
  }
  pose(p: Pose): THREE.Matrix4[] {
    const e = (r: [number, number, number]) => Q().setFromEuler(new THREE.Euler(-r[1], -r[0], r[2], "YXZ")), hip = e(p.hip), chest = e(p.chest), head = e(p.head), pos = this.rest.map((r) => r.clone());
    const spine = ["spine05", "spine04", "spine03", "spine02", "spine01"];
    const place = (i: number) => { const b = this.bones[i].parent; if (b < 0) pos[i].copy(this.rest[i]).add(p.hips); else pos[i].copy(this.rest[i]).sub(this.rest[b]).applyQuaternion(this.rot[b]).add(pos[b]); };
    const twist = (k: string) => this.limbs[k];
    this.bones.forEach((bone, i) => {
      place(i);
      const n = bone.name, s = n.endsWith(".L") ? 1 : 0, S = s ? "L" : "R", k = spine.indexOf(n), r = this.rot[i];
      if (n === "root") r.copy(hip);
      else if (k >= 0) r.copy(hip).slerp(chest, [0.15, 0.35, 0.55, 0.8, 1][k]);
      else if (n.startsWith("neck")) r.copy(chest).slerp(head, 0.5);
      else if (n === "head") r.copy(head);
      else if (n.startsWith("upperarm01")) {
        const l = twist(`arm${S}`), a = p.arm[s];
        let ua: V3, la: V3, nn: V3;
        if ("to" in a) [ua, la, nn] = this.bend(pos[i], a.to, a.elbow, l.la, l.lb); else { ua = a.a; la = a.b; nn = ua.clone().cross(la); if (nn.lengthSq() < 1e-4) nn = ua.clone().cross(AHEAD); }
        r.copy(this.basis(ua, nn)).multiply(l.ia);
        this.rot[l.b].copy(this.basis(la, nn)).multiply(l.ib);
        if ("to" in a && a.palm) this.rot[l.b].premultiply(Q().setFromAxisAngle(la.clone().normalize(), a.palm));
      } else if (n.startsWith("upperleg01")) {
        const l = twist(`leg${S}`), [ua, la, nn] = this.bend(pos[i], p.ankle[s], p.knee[s], l.la, l.lb);
        r.copy(this.basis(ua, nn)).multiply(l.ia); this.rot[l.b].copy(this.basis(la, nn)).multiply(l.ib);
      } else if (n.startsWith("lowerarm01") || n.startsWith("lowerleg01")) { /* set with the upper half */ }
      else if (n.startsWith("foot")) r.setFromAxisAngle(V(1, 0, 0), p.toe[s]);
      else if (n.startsWith("toe")) r.setFromAxisAngle(V(1, 0, 0), Math.max(p.toe[s] * (p.toe[s] < 0 ? 0.35 : 1), -0.4));
      else if (n.startsWith("finger")) { const f = n.startsWith("finger1") ? 0.4 : 1, j = +n.split("-")[1][0]; r.copy(this.rot[bone.parent]); if (p.curl[s]) r.multiply(Q().setFromAxisAngle(this.curlAxis[s], p.curl[s] * f * (j === 1 ? 0.8 : 1))); }
      else if (bone.parent >= 0) r.copy(n.startsWith("clavicle") ? chest : this.rot[bone.parent]);
      this.m[i].compose(pos[i], r, V(1, 1, 1)).multiply(this.inv[i]);
    });
    return this.m;
  }
  private bend(from: V3, to: V3, pole: V3, la: number, lb: number): [V3, V3, V3] {
    const u = to.clone().sub(from), d = Math.min(la + lb - 1e-3, Math.max(0.05, u.length())); u.normalize();
    const side = pole.clone().addScaledVector(u, -pole.dot(u)).normalize(), x = (la * la - lb * lb + d * d) / (2 * d), h = Math.sqrt(Math.max(0, la * la - x * x));
    const elbow = u.clone().multiplyScalar(x).addScaledVector(side, h), end = u.clone().multiplyScalar(d);
    return [elbow.clone().normalize(), end.sub(elbow).normalize(), u.clone().cross(side.negate())];
  }
}

const HEEL = 0.055, BALL = -0.135, ANKLE = 0.07, STANCE = 0.62, DEG = Math.PI / 180;
/** where the ankle is and how the foot tips at phase f of the gait; f = 0 when the heel lands */
function foot(f: number): { z: number; y: number; tip: number } {
  const A = (STRIDE * STANCE) / 2;
  const down = (g: number) => {
    const base = -A + STRIDE * g, tip = g < 0.09 ? 18 * (1 - g / 0.09) : g < 0.34 ? 0 : -52 * ((g - 0.34) / (STANCE - 0.34)) ** 1.6, a = tip * DEG, p = tip > 0 ? HEEL : BALL;
    // turn about heel or ball, whichever is on the ground
    return { z: base + p + (0 - p) * Math.cos(a) + ANKLE * Math.sin(a), y: ANKLE * Math.cos(a) - (0 - p) * Math.sin(a), tip: a };
  };
  f = ((f % 1) + 1) % 1;
  if (f <= STANCE) return down(f);
  const a = down(STANCE), b = down(0), t = (f - STANCE) / (1 - STANCE), t2 = t * t, t3 = t2 * t, m = STRIDE * (1 - STANCE);
  const h = (p: number, q: number, k: number) => p * (2 * t3 - 3 * t2 + 1) + q * (3 * t2 - 2 * t3) + k * (t3 - 2 * t2 + t + t3 - t2);
  return { z: h(a.z, b.z, m), y: h(a.y, b.y, 0) + 0.035 * Math.sin(Math.PI * t), tip: a.tip + (b.tip - a.tip) * sm(t, 0, 0.85) };
}

function poseOf(clip: Clip, f: number): Pose {
  const w = 2 * Math.PI * f, walking = clip <= CLIP.carry, sitting = clip === CLIP.sit || clip === CLIP.drink;
  const p: Pose = { hips: V(0, -0.012, 0), hip: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0], ankle: [V(0.1, ANKLE, 0), V(-0.1, ANKLE, 0)], toe: [0, 0], knee: [V(0.12, 0, -1), V(-0.12, 0, -1)], arm: [], curl: [0.35, 0.35] };
  const hang = (s: number, th: number, bend: number) => ({ a: V(s * 0.13, -Math.cos(th), -Math.sin(th)).normalize(), b: V(s * 0.03, -Math.cos(th + bend), -Math.sin(th + bend)).normalize() });
  p.arm = [hang(1, 0.03, 0.2), hang(-1, 0.03, 0.2)];
  const lookAt = { to: V(0.1, 1.27, -0.3), elbow: V(0.5, -1, 0.1), palm: 0.5 };
  if (walking) {
    const r = foot(f), l = foot(f + 0.5);
    p.ankle = [V(0.085, r.y, r.z), V(-0.085, l.y, l.z)]; p.toe = [r.tip, l.tip];
    p.hips.set(0.018 * Math.sin(w), -0.034 + 0.017 * -Math.cos(2 * w + 0.5), 0);
    // the hip on the side of the leading foot goes ahead, the shoulders against it
    const c = Math.cos(w);
    p.hip = [-0.09 * c, 0.03, 0.03 * Math.sin(w)]; p.chest = [0.08 * c, 0.045, 0]; p.head = [0, 0.02, 0];
    const sw = 0.38 * c;
    p.arm = [hang(1, -sw + 0.04, 0.22 + 0.16 * (1 - c) / 2), hang(-1, sw + 0.04, 0.22 + 0.16 * (1 + c) / 2)];
    if (clip === CLIP.walkPhone) { p.arm[0] = lookAt; p.head = [0.05, 0.42, 0]; p.curl[0] = 0.7; }
    if (clip === CLIP.push) { p.arm = [1, -1].map((s) => ({ to: V(s * 0.17, 1.03, -0.43), elbow: V(s * 0.6, -0.7, 0.6) })); p.chest[1] = 0.12; p.curl = [1.1, 1.1]; }
    if (clip === CLIP.leash) { p.arm[0] = { to: V(0.27, 0.93, -0.33 - 0.03 * c), elbow: V(0.4, -0.4, 1) }; p.curl[0] = 1.2; }
    if (clip === CLIP.carry) { p.arm[0] = hang(1, -sw * 0.25, 0.06); p.curl[0] = 1.3; p.chest[2] = 0.03; }
    return p;
  }
  if (sitting) {
    // on a seat 0.45 m up: hips there, thighs level, feet a little ahead
    p.hips.set(0, -0.385, 0.02 - 0.07); p.hip = [0, -0.16, 0]; p.chest = [0.02 * Math.sin(w), -0.04, 0]; p.head = [0.12 * Math.sin(w), 0.05, 0];
    p.ankle = [V(0.13, ANKLE, -0.43), V(-0.11, ANKLE, -0.36)]; p.knee = [V(0.1, 1, -0.6), V(-0.1, 1, -0.6)];
    p.arm = [{ to: V(0.1, 0.66, -0.27), elbow: V(0.8, -0.3, 0.6) }, { to: V(-0.12, 0.66, -0.25), elbow: V(-0.8, -0.3, 0.6) }];
    if (clip === CLIP.drink) { const up = sm(Math.sin(w), 0.1, 0.9); p.arm[0] = { to: V(0.17 - 0.07 * up, 0.86 + 0.24 * up, -0.4 + 0.18 * up), elbow: V(0.8, -0.8, 0.3) }; p.curl[0] = 0.9; p.head[1] = 0.08 - 0.12 * up; p.head[0] = 0.2 * Math.sin(w + 2); }
    return p;
  }
  // standing: weight on one leg, slowly swaying
  const sway = Math.sin(w);
  p.hips.set(0.028 + 0.008 * sway, -0.016, 0); p.hip = [0.03, 0.02, -0.045]; p.chest = [-0.03 + 0.02 * sway, 0.02 + 0.012 * sway, 0.02]; p.head = [0.12 * Math.sin(w + 0.6), 0.03, 0.02];
  p.ankle = [V(0.1, ANKLE, 0.0), V(-0.135, ANKLE, -0.07)];
  if (clip === CLIP.phone) { p.arm[0] = lookAt; p.head = [0.04, 0.44 + 0.02 * sway, 0]; p.curl[0] = 0.7; p.arm[1] = { to: V(-0.2, 0.96, -0.1), elbow: V(-0.6, 0, 1) }; }
  if (clip === CLIP.talk) { p.arm = [{ to: V(0.24 + 0.05 * Math.sin(w), 1.1 + 0.09 * Math.sin(w * 2 + 1), -0.3 - 0.05 * Math.cos(w)), elbow: V(0.6, -1, 0.5) }, { to: V(-0.2, 1.0 + 0.05 * Math.sin(w + 2), -0.24), elbow: V(-0.6, -0.8, 0.7) }]; p.head = [0.1 * Math.sin(w), 0.04 * Math.sin(w * 2), 0.03 * Math.cos(w)]; p.curl = [0.25, 0.5]; }
  if (clip === CLIP.pockets) p.arm = [1, -1].map((s) => ({ to: V(s * 0.2, 0.97, -0.09), elbow: V(s * 0.8, 0, 1) }));
  return p;
}

/* ---------- what is worn and carried ---------- */
class Sheet {
  p: number[] = []; w: number[] = []; b: number[] = []; code: number[] = []; idx: number[] = [];
  /** a ring of points per row; `bind` gives up to two bones and the weight of the second */
  loft(code: number, rows: V3[][], bind: (v: V3) => [number, number, number], wrap = true) {
    const m = rows[0].length, at = this.code.length;
    for (const r of rows) for (const v of r) { this.p.push(v.x, v.y, v.z); const [a, b, k] = bind(v); this.b.push(a, b, 0, 0); this.w.push(1 - k, k, 0, 0); this.code.push(code); }
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < (wrap ? m : m - 1); i++) { const a = at + j * m + i, b = at + j * m + ((i + 1) % m); this.idx.push(a, a + m, b, b, a + m, b + m); }
  }
  /** rounded box: superellipse rings along y */
  box(code: number, c: V3, h: V3, bone: number, m = 10, fine = true) {
    const rows = (fine ? [[-1, 0.02], [-1, 0.72], [-0.84, 1], [0, 1.04], [0.84, 1], [1, 0.72], [1, 0.02]] : [[-1, 0.02], [-0.92, 0.95], [0.92, 0.95], [1, 0.02]]).map(([t, k]) => Array.from({ length: m }, (_, i) => { const a = (i / m) * Math.PI * 2, s = Math.sin(a), q = Math.cos(a), f = (Math.abs(s) ** 4 + Math.abs(q) ** 4) ** -0.25; return V(c.x + s * f * h.x * k, c.y - t * h.y, c.z + q * f * h.z * k); }));
    this.loft(code, rows, () => [bone, bone, 0]);
  }
}
function wear(P: Posing, near: boolean): Sheet {
  const s = new Sheet(), id = (n: string) => P.id(n), head = id("head"), neck = id("neck01"), chest = id("spine01"), hip = id("root"), n = near ? 14 : 7, c = V(0, 1.672, -0.046);
  const at = (az: number, el: number, r: V3) => V(c.x + Math.sin(el) * Math.sin(az) * r.x, c.y + Math.cos(el) * r.y, c.z - Math.sin(el) * Math.cos(az) * r.z);
  const dome = (code: number, r: V3, rim: (az: number) => number, rows: number, m = n) => s.loft(code, Array.from({ length: rows + 1 }, (_, j) => Array.from({ length: m }, (_, i) => { const az = (i / m) * Math.PI * 2; return at(az, Math.max(0.03, (j / rows) * rim(az)), r); })), () => [head, head, 0]);
  // hair to the shoulders: over the crown, open at the face
  s.loft(10, Array.from({ length: near ? 9 : 4 }, (_, j) => { const t = j / (near ? 8 : 3); return Array.from({ length: n }, (_, i) => { const az = 0.62 + (i / (n - 1)) * (Math.PI * 2 - 1.24), el = Math.min(1.62, 0.03 + t * 2.5), v = at(az, el, V(0.096, 0.13, 0.117)), drop = Math.max(0, t * 2.5 - 1.6) / 0.9; v.y -= drop * 0.2; v.x *= 1 + drop * 0.12; v.z += drop * 0.035 * (v.z > -0.05 ? 1 : 0); return v; }); }), (v) => [head, chest, sm(1.56 - v.y, 0, 0.12) * 0.8], false);
  dome(11, V(0.092, 0.143, 0.113), (az) => 1.62 + 0.14 * Math.max(0, -Math.cos(az)) - 0.05 * Math.max(0, Math.cos(az)), near ? 6 : 3);
  if (near) s.box(11, V(0, 1.835, -0.036), V(0.027, 0.025, 0.027), head, 7);
  // coat and skirt: a bell from the waist, following the legs
  const legs = (v: V3): [number, number, number] => { const k = sm(0.93 - v.y, 0, 0.18); return Math.abs(v.x) < 0.02 ? [hip, id("upperleg01.R"), k * 0.5] : [hip, id(v.x > 0 ? "upperleg01.R" : "upperleg01.L"), k * (0.5 + 0.45 * sm(Math.abs(v.x), 0, 0.1))]; };
  const bell = (code: number, y0: number, y1: number, r0: [number, number], r1: [number, number], rows: number) => s.loft(code, Array.from({ length: rows + 1 }, (_, j) => { const t = j / rows, y = y0 + (y1 - y0) * t; return Array.from({ length: n + 2 }, (_, i) => { const a = (i / (n + 2)) * Math.PI * 2, f = near && code === 13 ? 1 + 0.05 * t * Math.cos(a * 7) : 1; return V(Math.sin(a) * (r0[0] + (r1[0] - r0[0]) * t) * f, y, 0.015 + Math.cos(a) * (r0[1] + (r1[1] - r0[1]) * t) * f); }); }), legs);
  bell(12, 1.1, 0.56, [0.17, 0.14], [0.25, 0.215], near ? 5 : 2); bell(13, 1.06, 0.5, [0.15, 0.125], [0.25, 0.2], near ? 5 : 2);
  s.box(14, V(0, 1.24, 0.19), V(0.145, 0.215, 0.075), chest, near ? 12 : 6, near);
  if (near) for (const x of [-1, 1]) s.loft(14, Array.from({ length: 6 }, (_, j) => { const a = -0.35 + (j / 5) * 3.3, y = 1.33 + Math.sin(a) * 0.172, z = 0.02 + Math.cos(a) * 0.178; return [V(x * 0.1, y, z), V(x * 0.135, y - 0.004, z)]; }), () => [chest, chest, 0], false);
  // held in the right hand: the hand hangs or lifts, the thing follows
  const hand = id("wrist.R"), w = P.at("wrist.R"), k3 = P.at("finger3-1.R"), palm = w.clone().lerp(k3, 0.95);
  P.carried.push(s.code.length); // bags hang straight down whatever the hand does: see bake
  s.box(15, V(palm.x, palm.y - 0.32, palm.z), V(0.055, 0.17, 0.16), hand, near ? 10 : 5, near);
  if (near) s.loft(15, [0, 1, 2].map((j) => { const t = j / 2; return [V(palm.x, palm.y - 0.15 + 0.15 * (1 - (2 * t - 1) ** 2), palm.z - 0.09 + 0.18 * t), V(palm.x + 0.012, palm.y - 0.15 + 0.15 * (1 - (2 * t - 1) ** 2), palm.z - 0.09 + 0.18 * t)]; }), () => [hand, hand, 0], false);
  P.carried.push(s.code.length);
  const tip = P.at("finger3-3.R"), d = tip.clone().sub(w).normalize(), knuck = P.at("finger2-1.R").clone().sub(P.at("finger5-1.R")).normalize(), out = d.clone().cross(knuck).normalize(); if (out.y > 0) out.negate();
  const slab = (code: number, mid: V3, a: V3, b: V3, e: V3) => { const q = (i: number, j: number, l: number) => mid.clone().addScaledVector(a, i).addScaledVector(b, j).addScaledVector(e, l); s.loft(code, [[q(-0.2, -0.2, -1), q(0.2, -0.2, -1), q(0.2, 0.2, -1), q(-0.2, 0.2, -1)], [q(-1, -1, -1), q(1, -1, -1), q(1, 1, -1), q(-1, 1, -1)], [q(-1, -1, 1), q(1, -1, 1), q(1, 1, 1), q(-1, 1, 1)], [q(-0.2, -0.2, 1), q(0.2, -0.2, 1), q(0.2, 0.2, 1), q(-0.2, 0.2, 1)]], () => [hand, hand, 0]); };
  slab(16, palm.clone().addScaledVector(out, 0.028).addScaledVector(d, 0.03), d.clone().multiplyScalar(0.075), knuck.clone().multiplyScalar(0.036), out.clone().multiplyScalar(0.004));
  { const m = near ? 8 : 5, o = palm.clone().addScaledVector(out, 0.045); s.loft(17, [[-0.055, 0.026], [0.05, 0.037], [0.052, 0.005]].map(([h, r]) => Array.from({ length: m }, (_, i) => { const a = (i / m) * Math.PI * 2; return o.clone().addScaledVector(knuck, h).addScaledVector(d, Math.sin(a) * r).addScaledVector(out, Math.cos(a) * r); })), () => [hand, hand, 0]); }
  // scarf: a fat ring round the neck
  { const nk = P.at("neck01"), m = near ? 12 : 6, k = near ? 6 : 3; s.loft(18, Array.from({ length: k + 1 }, (_, j) => { const b = (j / k) * Math.PI * 2; return Array.from({ length: m }, (_, i) => { const a = (i / m) * Math.PI * 2, r = 0.078 + 0.03 * Math.cos(b); return V(Math.sin(a) * r, nk.y - 0.022 + 0.045 * Math.sin(b) - 0.02 * -Math.cos(a), nk.z + 0.012 + Math.cos(a) * r); }); }), () => [neck, chest, 0.5]); }
  s.box(19, V(0, 1.742, 0.06), V(0.042, 0.042, 0.042), head, near ? 8 : 5, near);
  dome(20, V(0.092, 0.128, 0.112), (az) => 1.42 + 0.06 * Math.cos(az), near ? 5 : 2);
  s.loft(20, [0, 1].map((j) => Array.from({ length: 5 }, (_, i) => { const a = ((i - 2) / 2) * 0.95; return V(Math.sin(a) * (0.086 + j * 0.01), 1.695 - j * 0.02, c.z - Math.cos(a) * (0.1 + j * 0.075)); })), () => [head, head, 0], false);
  return s;
}

/* ---------- baking ---------- */
export interface Baked { /** position xyz and packed normal, one row per frame */ tex: THREE.DataTexture; geometry: THREE.InstancedBufferGeometry; verts: number; tris: number }

export function bake(file: RiderFile, near: boolean): Baked {
  const P = new Posing(file.bones), src = file.geometry(near ? "mid" : "low"), A = src.attributes, nv = A.position.count, ix = src.index!, names = file.bones.map((b) => b.name);
  const sheet = new Sheet();
  /* the body: everything the shader wants to know of a vertex */
  const up = Array.from({ length: nv }, (_, i) => i), find = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let i = 0; i < ix.count; i += 3) for (const k of [1, 2]) up[find(ix.getX(i + k))] = find(ix.getX(i));
  const size = new Map<number, number>(); for (let i = 0; i < nv; i++) size.set(find(i), (size.get(find(i)) ?? 0) + 1);
  const isArm = names.map((n) => /^(upperarm|lowerarm|wrist|finger)/.test(n)), along: number[] = [], pos = V(), body: number[] = [];
  // far away, vertices that lie together become one
  const cell = new Map<string, number>(), to = new Int32Array(nv);
  for (let i = 0; i < nv; i++) {
    pos.fromBufferAttribute(A.position, i);
    let arm = 0; for (let k = 0; k < 4; k++) if (isArm[A.skinIndex.getComponent(i, k)]) arm += A.skinWeight.getComponent(i, k);
    const eye = pos.y > 1.6 && pos.z < -0.1 && size.get(find(i))! < 60, S = pos.x > 0 ? "R" : "L", a = P.at(`upperarm01.${S}`), b = P.at(`wrist.${S}`), d = b.clone().sub(a), t = arm > 0.4 ? Math.max(0.01, pos.clone().sub(a).dot(d) / d.lengthSq()) : 0;
    if (!near) {
      if (eye) { to[i] = -1; continue; }
      const g = pos.y > 1.5 ? 0.05 : t > 0.9 ? 0.075 : 0.085, key = `${Math.round(pos.x / g - (pos.x > 0 ? 0.3 : -0.3))},${Math.round(pos.y / (g * 1.25))},${Math.round(pos.z / g)},${t > 0 ? 1 : 0},${pos.x > 0 ? 1 : 0}`, had = cell.get(key);
      if (had !== undefined) { to[i] = had; continue; }
      cell.set(key, sheet.code.length);
    }
    to[i] = sheet.code.length;
    sheet.p.push(pos.x, pos.y, pos.z); sheet.code.push(eye ? 1 : 0); along[to[i]] = t; body.push(i);
    for (let k = 0; k < 4; k++) { sheet.b.push(A.skinIndex.getComponent(i, k)); sheet.w.push(A.skinWeight.getComponent(i, k)); }
  }
  for (let i = 0; i < ix.count; i += 3) { const t = [0, 1, 2].map((k) => to[ix.getX(i + k)]); if (t.includes(-1) || t[0] === t[1] || t[1] === t[2] || t[0] === t[2]) continue; sheet.idx.push(...t); }
  const nBody = sheet.code.length, extra = wear(P, near);
  sheet.idx.push(...extra.idx.map((i) => i + nBody)); sheet.p.push(...extra.p); sheet.b.push(...extra.b); sheet.w.push(...extra.w); sheet.code.push(...extra.code);
  const n = sheet.code.length, idx = new Uint16Array(sheet.idx), rest = new Float32Array(sheet.p), reg = new Float32Array(n * 2), nor = new Float32Array(n * 3), out = new Float32Array(n * 3), data = new Float32Array(n * TOTAL * 4);
  for (let i = 0; i < n; i++) { reg[i * 2] = sheet.code[i]; reg[i * 2 + 1] = along[i] ?? 0; }
  const oct = (x: number, y: number, z: number) => { const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let a = x / s, b = z / s; if (y < 0) [a, b] = [(1 - Math.abs(b)) * (a < 0 ? -1 : 1), (1 - Math.abs(a)) * (b < 0 ? -1 : 1)]; return Math.round((a * 0.5 + 0.5) * 1023) * 1024 + Math.round((b * 0.5 + 0.5) * 1023); };
  /* seams: vertices in one place share their normal */
  const twin = new Int32Array(n), seen = new Map<string, number>();
  for (let i = 0; i < n; i++) { const k = `${Math.round(rest[i * 3] * 5000)},${Math.round(rest[i * 3 + 1] * 5000)},${Math.round(rest[i * 3 + 2] * 5000)},${sheet.code[i]}`; twin[i] = seen.get(k) ?? i; if (twin[i] === i) seen.set(k, i); }
  const [c0, c1] = P.carried.map((c) => c + nBody), hand = P.id("wrist.R"), hold = P.at("wrist.R").clone().lerp(P.at("finger3-1.R"), 0.95), now = V();
  let row = 0;
  FRAMES.forEach((count, clip) => {
    for (let f = 0; f < count; f++, row++) {
      const M = P.pose(poseOf(clip as Clip, f / count));
      now.copy(hold).applyMatrix4(M[hand]);
      for (let i = 0; i < n; i++) {
        const x = rest[i * 3], y = rest[i * 3 + 1], z = rest[i * 3 + 2]; let X = 0, Y = 0, Z = 0;
        if (i >= c0 && i < c1) { X = x - hold.x + now.x; Y = y - hold.y + now.y; Z = z - hold.z + now.z; }
        else for (let k = 0; k < 4; k++) { const w = sheet.w[i * 4 + k]; if (!w) continue; const e = M[sheet.b[i * 4 + k]].elements; X += w * (e[0] * x + e[4] * y + e[8] * z + e[12]); Y += w * (e[1] * x + e[5] * y + e[9] * z + e[13]); Z += w * (e[2] * x + e[6] * y + e[10] * z + e[14]); }
        out[i * 3] = X; out[i * 3 + 1] = Y; out[i * 3 + 2] = Z;
      }
      nor.fill(0);
      for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, ux = out[b] - out[a], uy = out[b + 1] - out[a + 1], uz = out[b + 2] - out[a + 2], vx = out[c] - out[a], vy = out[c + 1] - out[a + 1], vz = out[c + 2] - out[a + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        for (const q of [a, b, c]) { const t = twin[q / 3] * 3; nor[t] += nx; nor[t + 1] += ny; nor[t + 2] += nz; }
      }
      for (let i = 0; i < n; i++) { const t = twin[i] * 3; data.set([out[i * 3], out[i * 3 + 1], out[i * 3 + 2], oct(nor[t], nor[t + 1], nor[t + 2])], (row * n + i) * 4); }
    }
  });
  const tex = new THREE.DataTexture(data, n, TOTAL, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
  const g = new THREE.InstancedBufferGeometry();
  g.setIndex(new THREE.BufferAttribute(idx, 1)); g.setAttribute("position", new THREE.BufferAttribute(rest, 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(n * 3).fill(64), 3, true)); /* three draws facets without one */ g.setAttribute("reg", new THREE.BufferAttribute(reg, 2));
  g.setAttribute("vid", new THREE.BufferAttribute(Float32Array.from({ length: n }, (_, i) => i), 1));
  return { tex, geometry: g, verts: n, tris: idx.length / 3 };
}
