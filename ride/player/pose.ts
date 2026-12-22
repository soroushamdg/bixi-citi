/**
 * Puts the rider on the bike: pelvis on the saddle, balls of the feet on the pedals, palms round the grips, all solved
 * from the bike's own measures each frame (no keyframes). Everything here is in the bike's space (see models/bixi.ts).
 */
import * as THREE from "three";
import { GEO } from "../models/bixi";
import { Solid, type P3 } from "./kit";

export interface BoneFile { name: string; parent: number; head: P3; tail: P3 }

export interface RiderPose {
  crank?: number; cadence?: number; steer?: number;
  /** 0 on the saddle … 1 standing on the pedals */
  stand?: number;
  /** 0 … 1 left foot on the road; needs `lean` to know where the road is */
  footDown?: number;
  /** the bike's lean, right positive, so the head stays level */
  lean?: number;
  noHands?: number;
  /** squeeze of the levers, front and rear */
  brakeF?: number; brakeR?: number;
  /** thumb on the bell 0…1 */
  bell?: number;
  /** where the eyes go, relative to the bike */
  yaw?: number; pitch?: number;
  /** arms and back give over bumps: metres, down positive */
  dip?: number;
  /** upright for the view over the bars */
  first?: boolean;
  /** seconds, for breathing */
  t?: number;
  /** stagger after a knock, −1…1 */
  sway?: number;
}

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), AHEAD = new THREE.Vector3(0, 0, -1);
const D = Math.PI / 180, mix = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;
/** finger bend by joint, round the grip, index to little finger; the thumb turns towards the palm and forward under the bar */
const GRIP = [[10, 60, 44], [14, 60, 44], [16, 60, 42], [18, 58, 40]], ON_LEVER = [[-6, 26, 22], [-3, 28, 24]], THUMB = [[16, 12, 10], [-22, -48, -66]], LOOSE = [[18, 22, 14], [20, 26, 16], [24, 28, 18], [28, 30, 20]];

interface Limb { a: number; b: number; c: number; la: number; lb: number; va: THREE.Vector3; vb: THREE.Vector3; ia: THREE.Quaternion; ib: THREE.Quaternion }
interface Hand { side: 1 | -1; wrist: number; fore2: number; arm: Limb; clav: number; fingers: number[][]; rest: THREE.Quaternion; across: THREE.Vector3; grip: THREE.Vector3; thumbAxis: THREE.Vector3; foreAxis: THREE.Vector3; palm: THREE.Vector3; dir: THREE.Vector3 }
interface Leg { side: 1 | -1; limb: Limb; foot: number; toe: number; ankle: THREE.Vector3; ball: THREE.Vector3 }

export class Poser {
  readonly bones: THREE.Bone[]; readonly skeleton: THREE.Skeleton;
  private readonly rest: THREE.Vector3[]; private readonly wq: THREE.Quaternion[]; private readonly wp: THREE.Vector3[];
  private readonly spine: number[]; private readonly hands: Hand[]; private readonly legs: Leg[]; private readonly hipMid = V();
  private readonly head: number; private readonly neck: number;
  private readonly q1 = Q(); private readonly q2 = Q(); private readonly q3 = Q(); private readonly q4 = Q();
  private readonly v1 = V(); private readonly v2 = V(); private readonly v3 = V(); private readonly v4 = V(); private readonly v5 = V(); private readonly v6 = V(); private readonly m = new THREE.Matrix4();
  private readonly gripA = V(); private readonly gripB = V(); private readonly sq = Q(); private readonly e = new THREE.Euler(0, 0, 0, "YXZ");

  constructor(readonly file: BoneFile[]) {
    this.rest = file.map((b) => new THREE.Vector3(...b.head));
    this.bones = file.map((b) => { const o = new THREE.Bone(); o.name = b.name; return o; });
    file.forEach((b, i) => {
      if (b.parent >= 0) { this.bones[b.parent].add(this.bones[i]); this.bones[i].position.copy(this.rest[i]).sub(this.rest[b.parent]); }
      else this.bones[i].position.copy(this.rest[i]);
    });
    this.skeleton = new THREE.Skeleton(this.bones, this.rest.map((h) => new THREE.Matrix4().makeTranslation(-h.x, -h.y, -h.z)));
    this.wq = file.map(Q); this.wp = this.rest.map((h) => h.clone());
    const id = (n: string) => this.id(n), at = (n: string) => this.rest[id(n)];
    this.spine = ["spine05", "spine04", "spine03", "spine02", "spine01"].map(id);
    this.head = id("head"); this.neck = id("neck01");
    this.hipMid.addVectors(at("upperleg01.L"), at("upperleg01.R")).multiplyScalar(0.5);
    const limb = (a: string, b: string, c: string, bendTo: THREE.Vector3): Limb => {
      const va = at(b).clone().sub(at(a)), vb = at(c).clone().sub(at(b)), n = va.clone().cross(bendTo).normalize();
      return { a: id(a), b: id(b), c: id(c), la: va.length(), lb: vb.length(), va, vb, ia: this.basis(va, n, Q()).invert(), ib: this.basis(vb, n, Q()).invert() };
    };
    this.hands = (["R", "L"] as const).map((s) => {
      const wr = at(`wrist.${s}`), k = (f: number, j: number) => at(`finger${f}-${j}.${s}`), side = s === "R" ? 1 : -1;
      const dir = k(3, 1).clone().sub(wr).normalize(), across = k(2, 1).clone().sub(k(5, 1)); across.addScaledVector(dir, -across.dot(dir)).normalize();
      // palm normal: away from the back of the hand
      const palm = dir.clone().cross(across).multiplyScalar(-side).normalize();
      if (palm.dot(k(3, 3).clone().sub(k(3, 1))) < 0) palm.negate();
      const grip = k(3, 1).clone().add(k(4, 1)).multiplyScalar(0.5).addScaledVector(palm, GEO.gripR + 0.0125).addScaledVector(dir, 0.004).sub(wr);
      const thumb = k(1, 2).clone().sub(k(1, 1)).normalize();
      return {
        side, wrist: id(`wrist.${s}`), fore2: id(`lowerarm02.${s}`), clav: id(`clavicle.${s}`), arm: limb(`upperarm01.${s}`, `lowerarm01.${s}`, `wrist.${s}`, AHEAD),
        fingers: [1, 2, 3, 4, 5].map((f) => [1, 2, 3].map((j) => id(`finger${f}-${j}.${s}`))),
        rest: this.basis(across, palm, Q()).invert(), across, palm, dir, grip, thumbAxis: thumb.clone().cross(palm).normalize(), foreAxis: wr.clone().sub(at(`lowerarm01.${s}`)).normalize(),
      } as Hand;
    });
    this.legs = (["R", "L"] as const).map((s) => ({
      side: s === "R" ? 1 : -1, limb: limb(`upperleg01.${s}`, `lowerleg01.${s}`, `foot.${s}`, Z), foot: id(`foot.${s}`), toe: id(`toe1-1.${s}`),
      ankle: at(`foot.${s}`), ball: at(`toe1-1.${s}`).clone().setX(at(`foot.${s}`).x).setY(-0.012),
    }));
  }
  id(n: string): number { const i = this.file.findIndex((b) => b.name === n); if (i < 0) throw new Error(`no bone ${n}`); return i; }

  /** frame with x along u and z as near n as it can be */
  private basis(u: THREE.Vector3, n: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
    const x = V().copy(u).normalize(), z = V().copy(n).addScaledVector(x, -n.dot(x)).normalize(), y = V().crossVectors(z, x);
    return out.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  }
  private readonly bx = V(); private readonly by = V(); private readonly bz = V();
  /** the same without garbage, for every frame */
  private frame(u: THREE.Vector3, n: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
    const x = this.bx.copy(u).normalize(), z = this.bz.copy(n); z.addScaledVector(x, -n.dot(x)).normalize();
    return out.setFromRotationMatrix(this.m.makeBasis(x, this.by.crossVectors(z, x), z));
  }
  /** give a bone a world rotation (0 = as in the rest pose) */
  private set(i: number, q: THREE.Quaternion) {
    const p = this.file[i].parent;
    this.wq[i].copy(q);
    if (p < 0) { this.bones[i].quaternion.copy(q); return; }
    this.bones[i].quaternion.copy(this.wq[p]).invert().multiply(q);
    this.wp[i].copy(this.bones[i].position).applyQuaternion(this.wq[p]).add(this.wp[p]);
  }
  /** two-bone reach; `pole` is where the joint points */
  private reach(l: Limb, target: THREE.Vector3, pole: THREE.Vector3, bendSign: number) {
    // where the limb starts follows from its parent, which is already in place
    const par = this.file[l.a].parent, from = this.wp[l.a].copy(this.bones[l.a].position).applyQuaternion(this.wq[par]).add(this.wp[par]), d = this.v1.subVectors(target, from), L = clamp(d.length(), 0.08, (l.la + l.lb) * 0.9985);
    d.normalize();
    const side = this.v2.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
    const c = clamp((l.la * l.la + L * L - l.lb * l.lb) / (2 * l.la * L), -1, 1), s = Math.sqrt(1 - c * c);
    const a = this.v3.copy(d).multiplyScalar(c).addScaledVector(side, s), b = this.v4.copy(d).multiplyScalar(L).addScaledVector(a, -l.la);
    const n = this.v5.crossVectors(a, b).normalize();
    if (s < 1e-3) n.crossVectors(side, d).multiplyScalar(bendSign).normalize();
    this.set(l.a, this.frame(a, n, this.q1).multiply(l.ia));
    this.set(l.b, this.frame(b, n, this.q1).multiply(l.ib));
  }

  pose(p: RiderPose) {
    const crank = p.crank ?? 0, stand = p.stand ?? 0, foot = p.footDown ?? 0, lean = p.lean ?? 0, noH = p.noHands ?? 0, t = p.t ?? 0, sway = p.sway ?? 0;
    const work = Math.min(1, (p.cadence ?? 0) / 7) * (1 - foot), beat = Math.sin(crank) * work, dip = p.dip ?? 0, breath = Math.sin(t * 1.7) * 0.35;
    /* pelvis */
    // through the rider's eyes the chest must stay behind the camera, also when standing
    const eyes = p.first && noH < 0.5, up = eyes ? 0.35 : 1;
    const a0 = -(mix(9 * up + 1, eyes ? 1 : 24, stand) - 7 * noH) * D, a1 = -(mix(25 * up - 3 * (1 - up), eyes ? 3 : 44, stand) - 20 * noH + dip * 160 + breath) * D;
    const roll = (beat * mix(1.6, 5, stand) + sway * 9) * D - lean * 0.25, side = Math.sin(crank) * work;
    const hip = this.v6.set(
      side * mix(0.004, 0.03, stand) - 0.055 * foot, GEO.saddle[1] + 0.102 + mix(0, eyes ? 0.05 : 0.105, stand) - 0.035 * foot - dip * 0.25 + Math.abs(beat) * 0.02 * stand,
      GEO.saddle[2] + 0.012 - (eyes ? -0.05 : 0.19) * stand - 0.03 * foot);
    const qp = this.q2.setFromEuler(this.e.set(a0, -side * 0.05, -roll * 0.6));
    this.wp[0].copy(this.rest[0]).sub(this.hipMid).applyQuaternion(qp).add(hip);
    this.bones[0].position.copy(this.wp[0]);
    this.set(0, qp);
    this.spine.forEach((b, i) => { const k = (i + 1) / 5; this.set(b, this.q2.setFromEuler(this.e.set(mix(a0, a1, k * k * 0.4 + k * 0.6), side * 0.06 * k - (p.steer ?? 0) * 0.12 * k, -roll * (0.6 - 1.1 * k)))); });
    /* head: level, looking where the rider looks */
    const yaw = p.yaw ?? 0, pit = p.pitch ?? 0;
    this.set(this.neck, this.q2.setFromEuler(this.e.set(a1 * 0.5 + pit * 0.3, -yaw * 0.45, lean * 0.3)));
    this.set(this.head, this.q2.setFromEuler(this.e.set(pit + a1 * 0.08, -yaw, lean * 0.75)));
    /* legs */
    for (const l of this.legs) {
      const ang = crank + (l.side > 0 ? 0 : Math.PI), down = l.side < 0 ? foot : 0;
      // pedal axle: straight down at crank 0 on the right, then back and up
      const py = GEO.bb[1] - Math.cos(ang) * GEO.crank, pz = GEO.bb[2] + Math.sin(ang) * GEO.crank;
      const pitch = (mix(-10 - 13 * Math.cos(ang + 0.5) * Math.max(0.4, work), -22, stand * 0.5)) * D;
      const q = this.q3.setFromEuler(this.e.set(pitch, -l.side * 0.09, 0));
      const target = this.v1.copy(l.ankle).sub(l.ball).applyQuaternion(q);
      target.x += l.side * GEO.pedalX * 1.27; target.y += py + 0.0125; target.z += pz;
      if (down > 0) {
        // the road under a leaning bike: sole flat on it, a step to the left of the wheels
        const gx = -0.36, gz = 0.10, gy = -gx * Math.tan(-lean);
        const qf = this.q4.setFromEuler(this.e.set(-17 * D, 0.22, 0));
        const g = this.v2.copy(l.ankle).sub(l.ball).applyQuaternion(qf); g.x += gx; g.y += gy + 0.004; g.z += gz;
        const lift = Math.sin(down * Math.PI) * 0.06;
        target.lerp(g, down); target.y += lift; target.x -= lift * 0.8;
        q.slerp(qf, down);
      }
      const tx = this.gripA.copy(target);
      const pole = this.gripB.set(l.side * (0.16 + 0.2 * (l.side < 0 ? foot : 0)), 0.1, -1);
      this.reach(l.limb, tx, pole, 1);
      this.set(l.foot, q);
      this.set(l.toe, this.q4.setFromAxisAngle(X, (12 + 14 * down) * D).premultiply(q));
    }
    /* arms */
    this.sq.setFromAxisAngle(this.v1.set(...GEO.axis), -(p.steer ?? 0));
    for (const h of this.hands) {
      const bell = h.side < 0 ? p.bell ?? 0 : 0, brake = h.side > 0 ? p.brakeR ?? 0 : p.brakeF ?? 0, lever = Math.min(1, brake * 3);
      this.set(h.clav, this.q2.copy(this.wq[this.spine[4]]).multiply(this.q3.setFromEuler(this.e.set(0, h.side * 0.10 * (1 - noH), h.side * -0.03))));
      // the grip's frame after steering
      const s0 = this.v2.set(...GEO.axis0), a = this.gripA.set(GEO.grip[0][0] * h.side, GEO.grip[0][1], GEO.grip[0][2]).sub(s0).applyQuaternion(this.sq).add(s0);
      const b = this.gripB.set(GEO.grip[1][0] * h.side, GEO.grip[1][1], GEO.grip[1][2]).sub(s0).applyQuaternion(this.sq).add(s0);
      const across = this.v3.subVectors(a, b).normalize(), centre = a.lerp(b, 0.47);
      // palm lies on top, knuckles a little lower than the wrist
      const palm = this.v4.set(0, -0.97, 0.22 - 0.12 * lever);
      const hq = this.q3.copy(this.frame(across, palm, this.q1)).multiply(h.rest);
      const wrist = centre.sub(this.v5.copy(h.grip).applyQuaternion(hq));
      if (noH > 0) {
        // arms hang, hands resting by the thighs
        this.v5.set(h.side * 0.262, GEO.saddle[1] + 0.15, GEO.saddle[2] - 0.115);
        wrist.lerp(this.v5, noH);
        const ax = this.v3.set(-h.side * 0.25, 0.1, -1), pa = this.v4.set(-h.side, -0.15, 0);
        hq.slerp(this.q2.copy(this.frame(ax, pa, this.q1)).multiply(h.rest), noH);
      }
      const pole = this.gripB.set(h.side * mix(eyes ? 0.62 - 0.4 * stand : 0.62, 0.35, noH), -1, mix(0.45, 1.2, noH));
      this.v6.copy(wrist);
      // seen from behind the bars the sleeves must come in from the corners: shoulders move down and out (nobody sees them)
      const sh = this.bones[h.arm.a].position.copy(this.rest[h.arm.a]).sub(this.rest[h.clav]);
      if (p.first && noH < 0.5) sh.add(this.v1.set(h.side * 0.115, -0.21, 0.06).applyQuaternion(this.q2.copy(this.wq[h.clav]).invert()));
      this.reach(h.arm, this.v6, pole, -1);
      // share the hand's roll along the forearm
      const fq = this.wq[h.arm.b], rel = this.q2.copy(fq).invert().multiply(hq), ax = h.foreAxis, w = rel.w, k = rel.x * ax.x + rel.y * ax.y + rel.z * ax.z;
      let ang = 2 * Math.atan2(k, w); if (ang > Math.PI) ang -= 2 * Math.PI; if (ang < -Math.PI) ang += 2 * Math.PI;
      this.set(h.fore2, this.q4.copy(fq).multiply(this.q2.setFromAxisAngle(ax, ang * 0.55)));
      this.set(h.wrist, hq);
      for (let f = 0; f < 5; f++) {
        let sum = 0;
        for (let j = 0; j < 3; j++) {
          if (f === 0) {
            // thumb: under the bar, or up on the bell's hammer
            sum += mix(mix(THUMB[0][j], [6, -4, -8][j], bell), 10, noH) * D;
            const q = this.q2.setFromAxisAngle(h.thumbAxis, sum).premultiply(this.q1.setFromAxisAngle(h.across, mix(mix(THUMB[1][j], -4, bell), 6, noH) * D * this.curlSign(h)));
            this.set(h.fingers[0][j], this.q4.copy(hq).multiply(q));
          } else {
            const base = GRIP[f - 1][j], on = f < 3 ? mix(base, ON_LEVER[f - 1][j], lever) : base;
            sum += mix(on, LOOSE[f - 1][j], noH) * D;
            this.set(h.fingers[f][j], this.q4.copy(hq).multiply(this.q2.setFromAxisAngle(h.across, sum * this.curlSign(h))));
          }
        }
      }
    }
  }
  /** a ribbed cuff that closes a sleeve on the wrist, for the lower forearm; `wide` in metres */
  cuff(side: "L" | "R", wide: number): THREE.BufferGeometry {
    const h = this.hands[side === "R" ? 0 : 1], w = this.rest[h.wrist], s = new Solid(1), limb: number[] = [], m = 96;
    s.paint({ color: "#ffffff", rough: 1, metal: 0 });
    const u = h.across.clone().addScaledVector(h.foreAxis, -h.across.dot(h.foreAxis)).normalize(), v = h.foreAxis.clone().cross(u);
    const prof: Array<[number, number]> = [[-0.062, 0.002], [-0.05, 0.0035], [-0.03, 0.003], [-0.012, 0.002], [-0.004, -0.001], [-0.006, -0.008]];
    const rings = prof.map(([t, d]) => Array.from({ length: m }, (_, i) => { const a = (i / m) * Math.PI * 2, rr = wide + d + 0.0009 * Math.cos(a * 32); limb.push(t); return w.clone().addScaledVector(h.foreAxis, t).addScaledVector(u, Math.cos(a) * rr * 1.1).addScaledVector(v, Math.sin(a) * rr * 0.9); }));
    s.loft(rings);
    const g = s.finish(`cuff${side}`);
    g.setAttribute("limb", new THREE.Float32BufferAttribute(limb, 1));
    return g;
  }
  /** thumb joints in the rest pose's space, closed under the bar */
  private thumb(h: Hand): THREE.Vector3[] {
    const p = [this.rest[h.fingers[0][0]].clone()], sign = this.curlSign(h); let sum = 0;
    h.fingers[0].forEach((b, j) => { sum += THUMB[0][j] * D; p.push(p[j].clone().add(new THREE.Vector3(...this.file[b].tail).sub(this.rest[b]).applyAxisAngle(h.thumbAxis, sum).applyAxisAngle(h.across, THUMB[1][j] * D * sign))); });
    return p;
  }
  /** which way about `across` a finger bends into the palm */
  private curlSign(h: Hand): number { return this.bx.crossVectors(h.across, h.dir).dot(h.palm) > 0 ? 1 : -1; }

  eye(out: THREE.Vector3): THREE.Vector3 { return out.set(0, 1.661, -0.128).sub(this.rest[this.head]).applyQuaternion(this.wq[this.head]).add(this.wp[this.head]); }

  /** a winter mitt closed round the grip, in the rest pose's space, to hang on the wrist */
  mitt(side: "L" | "R"): THREE.BufferGeometry {
    const h = this.hands[side === "R" ? 0 : 1], cs = this.curlSign(h), w = this.rest[h.wrist], s = new Solid(1);
    const chain = (f: number, ang: number[], axis: THREE.Vector3, sign: number) => {
      const ids = h.fingers[f], p = [this.rest[ids[0]].clone()]; let sum = 0;
      ids.forEach((b, j) => {
        sum += ang[j] * D;
        const tail = new THREE.Vector3(...this.file[b].tail), next = j < 2 ? this.rest[ids[j + 1]] : tail;
        p.push(p[j].clone().add(next.clone().sub(this.rest[b]).applyAxisAngle(axis, sum * sign)));
      });
      return p;
    };
    const mid = chain(2, GRIP[1], h.across, cs).map((p, j) => p.lerp(chain(3, GRIP[2], h.across, cs)[j], 0.5));
    const back = h.palm.clone().multiplyScalar(-1), P = (v: THREE.Vector3): P3 => [v.x, v.y, v.z];
    const arm = h.foreAxis;
    s.paint({ color: "#ffffff", rough: 1, metal: 0 });
    // it starts along the hand, not the arm: the arm's angle changes, the mitt does not
    const main = [w.clone().addScaledVector(h.dir, -0.022), w.clone().addScaledVector(h.dir, 0.004), w.clone().addScaledVector(h.dir, 0.035).addScaledVector(back, 0.003), mid[0].clone().addScaledVector(back, 0.004), mid[1].clone().addScaledVector(back, 0.002), mid[2].clone().addScaledVector(h.dir, 0.004), mid[3].clone().addScaledVector(h.palm, 0.004)];
    s.tube(main.map(P), { up: P(h.palm), n: 40, m: 26, power: 2.5, r: (t) => [t < 0.3 ? mix(0.036, 0.050, t / 0.3) : 0.050 - 0.010 * Math.max(0, t - 0.72) / 0.28, t < 0.3 ? mix(0.031, 0.026, t / 0.3) : mix(0.025, 0.0175, (t - 0.3) / 0.7) * (t > 0.97 ? 0.7 : 1)] });
    const th = this.thumb(h);
    s.tube([w.clone().addScaledVector(h.dir, 0.03).addScaledVector(h.across, 0.018), ...th.map((p) => p.addScaledVector(back, 0.001))].map(P), { n: 20, m: 16, r: (t) => (t > 0.94 ? 0.012 : 0.0215 - 0.004 * t) });
    const g = s.finish(`mitt${side}`), limb = new Float32Array(g.attributes.position.count), v = V();
    for (let i = 0; i < limb.length; i++) limb[i] = v.fromBufferAttribute(g.attributes.position, i).sub(w).dot(arm);
    g.setAttribute("limb", new THREE.BufferAttribute(limb, 1));
    return g;
  }
}
