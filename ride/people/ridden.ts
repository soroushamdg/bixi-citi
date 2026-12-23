/** Cyclists drawn in at most four calls: riders, BIXIs near and far, and everybody's own bikes. */
import * as THREE from "three";
import type { Lighting } from "../core/types";
import { bixiInstanced, GEO } from "../models/bixi";
import { riderInstanced } from "../models/rider";
import { FLAG, Solid, type P3 } from "../player/kit";
import { lampsOf } from "../player/paint";
import type { Look } from "./crowd";

/** a plain city bike with the same contact points as a BIXI, so the same rider fits */
function ownBike(): THREE.BufferGeometry {
  const s = new Solid(1), R = GEO.wheel, f = -0.6, r = 0.47, bb = GEO.bb, bar = (a: P3, b: P3, q: number, m = 5) => s.tube([a, b], { r: q, n: 1, m, straight: true, caps: false });
  const DARK = { color: "#191a1c", rough: 0.6, metal: 0 }, STEEL = { color: "#b9bcbe", rough: 0.3, metal: 0.9 }, PAINT = { color: "#ffffff", rough: 0.35, metal: 0.05, flag: FLAG.accent, wear: 0.4 };
  for (const z of [f, r]) {
    s.paint({ ...DARK, rough: 0.92 }).ring([0, R, z], [1, 0, 0], R - 0.016, 0.017, 22, 4); s.paint(STEEL).ring([0, R, z], [1, 0, 0], R - 0.038, 0.007, 18, 3);
    for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI; bar([0.01, R + Math.sin(a) * 0.29, z + Math.cos(a) * 0.29], [-0.01, R - Math.sin(a) * 0.29, z - Math.cos(a) * 0.29], 0.0018, 3); }
    bar([-0.05, R, z], [0.05, R, z], 0.016);
  }
  const seat: P3 = [0, 0.76, 0.27], head: P3 = [0, 0.84, -0.36], low: P3 = [0, 0.7, -0.41];
  s.paint(PAINT); bar(bb as unknown as P3, seat, 0.016, 6); bar(seat, head, 0.016, 6); bar(bb as unknown as P3, low, 0.019, 6); bar(low, [0, 0.9, -0.34], 0.021, 6);
  for (const x of [-1, 1]) { bar([x * 0.02, bb[1], bb[2]], [x * 0.055, R, r], 0.009, 4); bar([x * 0.015, 0.74, 0.268], [x * 0.055, R, r], 0.008, 4); s.tube([[x * 0.035, 0.68, -0.425], [x * 0.05, 0.5, -0.5], [x * 0.052, R, f]], { r: 0.011, n: 3, m: 4, caps: false }); }
  s.paint(DARK); bar(seat, [0, 0.93, 0.31], 0.014, 5); s.tube([[0, 0.9, -0.34], [0, 1.02, -0.32], [0, 1.05, -0.3]], { r: 0.014, n: 3, m: 5, caps: false });
  for (const x of [-1, 1]) { s.tube([[0, 1.05, -0.3], [x * 0.12, 1.06, -0.29], [x * 0.21, 1.078, -0.168], [x * 0.322, 1.068, -0.085]], { r: 0.012, n: 5, m: 5, caps: false }); bar(GEO.grip[0].map((v, i) => (i ? v : v * x)) as unknown as P3, GEO.grip[1].map((v, i) => (i ? v : v * x)) as unknown as P3, 0.017); }
  s.add(new THREE.ConeGeometry(0.095, 0.27, 7, 1), new THREE.Matrix4().makeRotationX(-Math.PI / 2).scale(new THREE.Vector3(1, 1, 0.42)).setPosition(0, 0.94, 0.32));
  s.tube([[0, R + 0.36, r + 0.12], [0, R + 0.37, r - 0.22]], { r: () => [0.07, 0.006], n: 1, m: 4, caps: false });
  s.paint({ ...DARK, flag: FLAG.crank });
  for (const x of [-1, 1]) { bar([x * 0.06, bb[1], bb[2]], [x * 0.1, bb[1] - GEO.crank * x, bb[2]], 0.009, 4); s.add(new THREE.BoxGeometry(0.09, 0.02, 0.07), [x * 0.15, bb[1] - GEO.crank * x, bb[2]]); }
  s.ring([0.05, bb[1], bb[2]], [1, 0, 0], 0.085, 0.006, 14, 3);
  s.paint({ color: "#e8edf0", rough: 0.12, metal: 0, flag: FLAG.front }).add(new THREE.BoxGeometry(0.05, 0.04, 0.04), [0, 0.95, -0.4]);
  s.paint({ color: "#a30d14", rough: 0.16, metal: 0, flag: FLAG.rear }).add(new THREE.BoxGeometry(0.035, 0.045, 0.025), [0, 0.84, 0.31]);
  return s.finish("own-bike");
}

export async function createRidden(max: number, light: Lighting) {
  const men = await riderInstanced(max, light), b = bixiInstanced(light), group = new THREE.Group(), white = new THREE.Color(1, 1, 1), lamps = lampsOf(b.material); group.name = "cyclists";
  const part = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const x = new THREE.InstancedMesh(g, m, max); x.frustumCulled = false; x.castShadow = x.receiveShadow = true; x.count = 0; x.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(x);
    return x;
  };
  const turned = (g: THREE.BufferGeometry) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage); g.setAttribute("phase", a); return a; };
  const ownG = ownBike(), kinds = [{ mesh: part(b.near, b.material), turn: turned(b.near) }, { mesh: part(b.far, b.material), turn: turned(b.far) }, { mesh: part(ownG, b.material), turn: turned(ownG) }], riders = part(men.geometry, men.material);
  riders.customDepthMaterial = men.depth; kinds[1].mesh.castShadow = false;
  for (const k of kinds) for (let i = 0; i < max; i++) k.mesh.setColorAt(i, white);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, "YXZ"), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  return {
    group,
    begin(night: number) { for (const k of kinds) k.mesh.count = 0; riders.count = 0; lamps.uLamp.value.set(0.4 + 3 * night, 0.4 + 2.4 * night); },
    add(x: number, y: number, z: number, heading: number, lean: number, slope: number, crank: number, own: boolean, accent: THREE.Color, d: number, l: Look) {
      if (riders.count >= max) return;
      m.compose(p.set(x, y, z), q.setFromEuler(e.set(slope, -heading, -lean)), one);
      const k = kinds[own ? 2 : d > 40 ? 1 : 0], i = k.mesh.count++, r = riders.count++;
      k.mesh.setMatrixAt(i, m); k.mesh.setColorAt(i, accent); k.turn.array[i] = crank; riders.setMatrixAt(r, m); men.setPhase(r, crank); men.setLook(r, l.top, l.legs, l.skin);
    },
    end() { for (const k of kinds) { k.mesh.visible = k.mesh.count > 0; k.mesh.instanceMatrix.needsUpdate = k.turn.needsUpdate = true; k.mesh.instanceColor!.needsUpdate = true; } riders.visible = riders.count > 0; riders.instanceMatrix.needsUpdate = true; men.commit(); },
    dispose() { for (const k of kinds) { k.mesh.geometry.dispose(); k.mesh.dispose(); } b.material.dispose(); men.geometry.dispose(); men.material.dispose(); men.depth.dispose(); riders.dispose(); group.removeFromParent(); },
  };
}
export type Ridden = Awaited<ReturnType<typeof createRidden>>;
