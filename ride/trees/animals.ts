/**
 * Small animals built from a handful of soft shapes. Every vertex knows its body part and the joint it
 * turns about; the vertex shader poses legs, tails, heads and wings from four numbers per animal.
 * Models face −z (heading 0 = north), stand on y = 0, sizes in metres.
 */
import * as THREE from "three";
import type { CritterKind } from "./kinds";

const PART = { body: 0, head: 1, tail: 2, legFL: 3, legFR: 4, legBL: 5, legBR: 6, wingL: 7, wingR: 8, folded: 9, foot: 10, eye: 11 } as const;
type V = [number, number, number];

class Model {
  p: number[] = []; n: number[] = []; c: number[] = []; j: number[] = []; i: number[] = [];
  /** a soft tube through ellipse sections: centre, half width, half height; pinched shut at both ends */
  loft(part: number, joint: V, sec: Array<[x: number, y: number, z: number, w: number, h: number, col: V]>, seg = 8): this {
    const b = this.p.length / 3, m = sec.length;
    for (let k = 0; k < m; k++) {
      const [x, y, z, w, h, col] = sec[k], a = sec[Math.max(0, k - 1)], q = sec[Math.min(m - 1, k + 1)];
      const t = new THREE.Vector3(q[0] - a[0], q[1] - a[1], q[2] - a[2]).normalize(), up = Math.abs(t.y) > 0.8 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0), r = new THREE.Vector3().crossVectors(t, up).normalize(), u = new THREE.Vector3().crossVectors(r, t);
      const grow = (q[3] - a[3]) / (Math.hypot(q[0] - a[0], q[1] - a[1], q[2] - a[2]) || 1);
      for (let s = 0; s < seg; s++) {
        const e = (s / seg) * Math.PI * 2, c = Math.cos(e), v = Math.sin(e);
        this.p.push(x + r.x * c * w + u.x * v * h, y + r.y * c * w + u.y * v * h, z + r.z * c * w + u.z * v * h);
        const N = r.clone().multiplyScalar(c / Math.max(w, 1e-4)).add(u.clone().multiplyScalar(v / Math.max(h, 1e-4))).normalize().addScaledVector(t, -grow).normalize();
        this.n.push(N.x, N.y, N.z);
        // paler underneath, darker along the back
        const l = 1 - 0.16 * v + (v < -0.3 ? 0.22 : 0);
        this.c.push(col[0] * l, col[1] * l, col[2] * l); this.j.push(...joint, part);
      }
    }
    for (let k = 0; k + 1 < m; k++) for (let s = 0; s < seg; s++) { const a = b + k * seg + s, d = b + k * seg + ((s + 1) % seg); this.i.push(a, d, a + seg, d, d + seg, a + seg); }
    return this;
  }
  /** a flat feathered plate, seen from both sides */
  plate(part: number, joint: V, pts: Array<[V, V]>): this {
    const b = this.p.length / 3;
    for (const [p, c] of pts) { this.p.push(...p); this.n.push(0, 1, 0); this.c.push(...c); this.j.push(...joint, part); }
    for (let k = 1; k + 1 < pts.length; k++) this.i.push(b, b + k, b + k + 1);
    return this;
  }
  ball(part: number, joint: V, x: number, y: number, z: number, r: number, col: V, seg = 5): this { return this.loft(part, joint, [[x, y, z - r, r * 0.1, r * 0.1, col], [x, y, z - r * 0.5, r * 0.87, r * 0.87, col], [x, y, z + r * 0.5, r * 0.87, r * 0.87, col], [x, y, z + r, r * 0.1, r * 0.1, col]], seg); }
  done(): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(this.n), 3));
    g.setAttribute("aCol", new THREE.BufferAttribute(new Uint8Array(this.c.map((v) => Math.max(0, Math.min(255, v)))), 3, true)); g.setAttribute("aJoint", new THREE.BufferAttribute(new Float32Array(this.j), 4));
    g.setIndex(this.i); g.instanceCount = 0;
    return g;
  }
}

interface Beast { len: number; w: number; h: number; hip: number; col: V; dark: V; face: V; ear: number; snout: number; tail: "bush" | "thin" | "rings"; leg: number }
function beast(o: Beast): THREE.InstancedBufferGeometry {
  const m = new Model(), L = o.len, y = o.hip, z0 = -L * 0.5, z1 = L * 0.5, neck: V = [0, y + o.h * 0.35, z0 + L * 0.08];
  m.loft(PART.body, [0, y, 0], [[0, y + o.h * 0.1, z0, o.w * 0.3, o.h * 0.35, o.col], [0, y, z0 + L * 0.16, o.w * 0.8, o.h * 0.85, o.col], [0, y, 0, o.w * 0.92, o.h * 0.92, o.col], [0, y + o.h * 0.08, z1 - L * 0.24, o.w * 1.08, o.h * 1.08, o.col], [0, y, z1 - L * 0.06, o.w * 0.75, o.h * 0.8, o.col], [0, y, z1, o.w * 0.12, o.h * 0.15, o.col]], 9);
  const hr = o.w * 0.72, hy = y + o.h * 0.95, hz = z0 - hr * 0.55;
  m.loft(PART.head, neck, [[0, y + o.h * 0.3, z0 + L * 0.12, hr * 0.75, hr * 0.8, o.col], [0, hy, hz + hr * 0.75, hr * 0.9, hr * 0.92, o.col], [0, hy, hz, hr, hr * 0.92, o.face], [0, hy - hr * 0.25, hz - hr * 0.75, hr * 0.62, hr * 0.55, o.face], [0, hy - hr * 0.42, hz - hr * (0.9 + o.snout), hr * 0.3, hr * 0.28, o.face], [0, hy - hr * 0.42, hz - hr * (1 + o.snout), hr * 0.05, hr * 0.05, [30, 26, 26]]], 8);
  for (const s of [-1, 1]) {
    m.loft(PART.head, neck, [[s * hr * 0.55, hy + hr * 0.55, hz + hr * 0.2, hr * 0.34, hr * 0.16, o.dark], [s * hr * 0.66, hy + hr * (0.75 + o.ear * 0.5), hz + hr * 0.25, hr * 0.26, hr * 0.1, o.dark], [s * hr * 0.7, hy + hr * (0.8 + o.ear), hz + hr * 0.3, hr * 0.04, hr * 0.04, o.dark]], 5);
    m.ball(PART.eye, neck, s * hr * 0.66, hy + hr * 0.12, hz - hr * 0.42, hr * 0.17, [24, 18, 14], 5);
    // front and back legs
    for (const back of [0, 1]) {
      const zz = back ? z1 - L * 0.2 : z0 + L * 0.16, x = s * o.w * (back ? 0.72 : 0.6), j: V = [x, y, zz], part = (back ? PART.legBL : PART.legFL) + (s > 0 ? 1 : 0), t = o.leg * (back ? 1.35 : 1);
      m.loft(part, j, [[x, y + o.h * 0.15, zz, t * 0.7, t * (back ? 1.9 : 1.1), o.col], [x, y * 0.62, zz + (back ? t * 0.9 : 0), t * 0.85, t * (back ? 1.5 : 0.95), o.col], [x, y * 0.25, zz + (back ? t * 1.1 : 0), t * 0.55, t * 0.6, o.dark], [x, 0.004 + t * 0.3, zz - t * 0.2, t * 0.55, t * 0.95, o.dark], [x, 0.004, zz - t * 0.7, t * 0.2, t * 0.3, o.dark]], 6);
    }
  }
  const tj: V = [0, y + o.h * 0.3, z1 - L * 0.04], T: Array<[number, number, number, number, number, V]> = [], n = o.tail === "rings" ? 11 : 8;
  for (let k = 0; k <= n; k++) {
    const u = k / n;
    if (o.tail === "bush") { const a = u * 3.6; T.push([0, tj[1] + L * 0.62 * u ** 0.85, tj[2] + L * (0.24 * Math.sin(a * 0.9) + 0.06), o.w * (0.24 + 0.75 * Math.sin(Math.PI * Math.min(1, u * 0.92 + 0.06))), o.w * (0.2 + 0.5 * Math.sin(Math.PI * Math.min(1, u * 0.92 + 0.06))), [o.col[0] * 1.12, o.col[1] * 1.12, o.col[2] * 1.14]]); }
    else if (o.tail === "rings") T.push([0, tj[1] - L * 0.2 * Math.sin(u * 2.2), tj[2] + L * 0.52 * u, o.w * 0.36 * (1 - 0.35 * u) * (k === n ? 0.2 : 1), o.w * 0.36 * (1 - 0.35 * u) * (k === n ? 0.2 : 1), k % 2 ? o.dark : [170, 160, 146]]);
    else T.push([0, tj[1] + L * 0.34 * u * u, tj[2] + L * 0.62 * u, o.w * 0.2 * (1 - 0.5 * u), o.w * 0.2 * (1 - 0.5 * u), o.col]);
  }
  m.loft(PART.tail, tj, T, 7);
  return m.done();
}

interface Bird { len: number; r: number; leg: number; body: V; head: V; wing: V; tip: V; tail: V; beak: V; foot: V; span: number; neck: number }
function bird(o: Bird): THREE.InstancedBufferGeometry {
  const m = new Model(), L = o.len, y = o.leg + o.r, z0 = -L * 0.32, z1 = L * 0.36;
  m.loft(PART.body, [0, y, 0], [[0, y + o.r * 0.7, z0 - L * 0.02, o.r * 0.3, o.r * 0.4, o.body], [0, y + o.r * 0.25, z0 + L * 0.08, o.r * 0.85, o.r * 0.9, o.body], [0, y, -L * 0.02, o.r, o.r, o.body], [0, y, L * 0.14, o.r * 0.8, o.r * 0.75, o.body], [0, y + o.r * 0.1, z1, o.r * 0.2, o.r * 0.18, o.tail]], 8);
  const nk: V = [0, y + o.r * 0.4, z0 + L * 0.06], hr = o.r * 0.52, hy = y + o.r * (0.95 + o.neck), hz = z0 - L * 0.04;
  m.loft(PART.head, nk, [[0, y + o.r * 0.3, z0 + L * 0.07, hr * 1.15, hr * 1.2, o.head], [0, (y + hy) / 2 + o.r * 0.2, z0, hr * 0.85, hr * 0.9, o.head], [0, hy, hz, hr, hr, o.head], [0, hy + hr * 0.1, hz - hr * 0.7, hr * 0.7, hr * 0.7, o.head], [0, hy, hz - hr * 1.05, hr * 0.26, hr * 0.24, o.beak], [0, hy - hr * 0.12, hz - hr * 1.9, hr * 0.06, hr * 0.06, o.beak]], 7);
  for (const s of [-1, 1]) {
    m.ball(PART.eye, nk, s * hr * 0.72, hy + hr * 0.2, hz - hr * 0.45, hr * 0.2, [30, 20, 12], 4);
    m.loft(PART.foot, [s * o.r * 0.4, y, 0], [[s * o.r * 0.4, y - o.r * 0.6, 0.0, o.r * 0.12, o.r * 0.12, o.foot], [s * o.r * 0.4, o.leg * 0.1, 0, o.r * 0.07, o.r * 0.07, o.foot], [s * o.r * 0.4, 0.002, -o.r * 0.6, o.r * 0.12, o.r * 0.03, o.foot]], 4);
    // folded: a shell along the side; open: arm and hand feathers
    m.loft(PART.folded, [0, y, 0], [[s * o.r * 0.8, y + o.r * 0.3, z0 + L * 0.1, o.r * 0.1, o.r * 0.3, o.wing], [s * o.r * 0.95, y + o.r * 0.18, 0, o.r * 0.16, o.r * 0.62, o.wing], [s * o.r * 0.7, y + o.r * 0.2, L * 0.24, o.r * 0.12, o.r * 0.36, o.tip], [s * o.r * 0.3, y + o.r * 0.18, L * 0.45, o.r * 0.05, o.r * 0.08, o.tip]], 5);
    const S = o.span / 2, c = L * 0.36, j: V = [s * o.r * 0.6, y + o.r * 0.45, -L * 0.06], w = (x: number, z: number, col: V): [V, V] => [[s * (o.r * 0.6 + x * S), j[1], z], col];
    m.plate(s < 0 ? PART.wingL : PART.wingR, j, [w(0, -c * 0.45, o.wing), w(0.45, -c * 0.75, o.wing), w(0.8, -c * 0.4, o.wing), w(1, c * 0.35, o.tip), w(0.72, c * 0.45, o.tip), w(0.4, c * 0.62, o.tip), w(0, c * 0.6, o.wing)]);
  }
  m.plate(PART.body, [0, y, 0], [[[0, y + o.r * 0.15, L * 0.28], o.tail], [[-o.r * 0.62, y + o.r * 0.05, L * 0.55], o.tail], [[0, y + o.r * 0.08, L * 0.6], o.tail], [[o.r * 0.62, y + o.r * 0.05, L * 0.55], o.tail]]);
  return m.done();
}

export const MODELS: Record<CritterKind, () => THREE.InstancedBufferGeometry> = {
  squirrel: () => beast({ len: 0.24, w: 0.042, h: 0.05, hip: 0.062, col: [112, 104, 96], dark: [92, 82, 74], face: [122, 108, 94], ear: 0.55, snout: 0.25, tail: "bush", leg: 0.012 }),
  cat: () => beast({ len: 0.38, w: 0.062, h: 0.07, hip: 0.17, col: [128, 104, 80], dark: [96, 76, 58], face: [140, 116, 92], ear: 0.7, snout: 0.15, tail: "thin", leg: 0.02 }),
  raccoon: () => beast({ len: 0.52, w: 0.12, h: 0.115, hip: 0.17, col: [104, 98, 92], dark: [44, 40, 38], face: [150, 144, 136], ear: 0.35, snout: 0.5, tail: "rings", leg: 0.026 }),
  pigeon: () => bird({ len: 0.32, r: 0.062, leg: 0.045, body: [128, 134, 146], head: [74, 86, 98], wing: [150, 154, 162], tip: [62, 64, 72], tail: [84, 88, 98], beak: [60, 54, 52], foot: [176, 84, 78], span: 0.64, neck: 0.75 }),
  sparrow: () => bird({ len: 0.155, r: 0.034, leg: 0.022, body: [168, 152, 130], head: [120, 92, 66], wing: [116, 84, 58], tip: [72, 56, 44], tail: [86, 68, 54], beak: [58, 50, 42], foot: [150, 116, 92], span: 0.23, neck: 0.15 }),
  gull: () => bird({ len: 0.48, r: 0.078, leg: 0.07, body: [232, 232, 230], head: [236, 236, 234], wing: [164, 170, 178], tip: [44, 44, 48], tail: [228, 228, 226], beak: [214, 176, 56], foot: [206, 178, 84], span: 1.22, neck: 0.4 }),
};

/**
 * iA: x, y, z, heading · iB: pitch, scale, gait phase, motion · iC: flight, head turn, head dip, tint seed
 * Flight below zero is a coat instead: −1 black, −2 ginger, −3 grey.
 */
export const POSE = /* glsl */ `
attribute vec3 aCol; attribute vec4 aJoint; attribute vec4 iA; attribute vec4 iB; attribute vec4 iC;
varying vec3 vCol; varying float vEye;
mat3 rx(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 ry(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rz(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
vec3 cPos, cNor;
void pose() {
  vec3 p = position, n = normal, j = aJoint.xyz; float part = aJoint.w, ph = iB.z, mo = iB.w, fly = iC.x;
  vEye = part > 10.5 ? 1.0 : 0.0; vCol = aCol;
  if (fly < -0.5) { float g = dot(aCol, vec3(0.34)); vCol = fly > -1.5 ? aCol * vec3(0.27, 0.29, 0.34) : fly > -2.5 ? g * vec3(1.75, 1.15, 0.62) : g * vec3(1.12, 1.14, 1.18); }
  mat3 m = mat3(1.0);
  if (part == 1.0 || part == 11.0) m = ry(iC.y) * rx(iC.z);
  else if (part == 2.0) { float k = length(p - j); m = ry(sin(uTime * 1.7 + iC.w * 30.0 + k * 9.0) * 0.18) * rx(-mo * (1.0 + 0.25 * sin(ph))); }
  else if (part >= 3.0 && part <= 6.0) { float back = step(4.5, part), side = mod(part + 1.0, 2.0); m = rx(sin(ph + back * 2.4 + side * 0.7) * 0.95 * mo - iB.x * (1.0 - mo) * step(iB.x, 1.0)); }
  else if (part == 7.0 || part == 8.0) {
    float s = part == 7.0 ? -1.0 : 1.0, out_ = clamp(abs(p.x - j.x) * 4.0, 0.0, 1.0), beat = sin(ph) * mo;
    m = rz(s * (beat * 1.05 + 0.12 + sin(ph - 0.9) * out_ * 0.35 * mo));
    if (fly < 0.5) p = j;
  } else if (part == 9.0) { if (fly >= 0.5) p = j; }
  else if (part == 10.0) { m = fly >= 0.5 ? rx(1.3) : rx(sin(ph * 1.0 + step(0.0, p.x) * 3.14) * 0.6 * mo); }
  p = j + m * (p - j); n = m * n;
  if (fly < 0.5) p.y += abs(sin(ph * 0.5)) * mo * 0.03 * step(0.5, iB.w);
  mat3 w = ry(-iA.w) * rx(iB.x);
  cPos = iA.xyz + w * p * iB.y; cNor = normalize(w * n);
}`;
