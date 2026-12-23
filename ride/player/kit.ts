/**
 * A small solid-modelling kit for the bike and the rider's things: swept tubes, lofts, plates. Everything goes into one
 * buffer with paint per vertex, so a whole assembly is one draw call of one material (see paint.ts).
 */
import * as THREE from "three";

export type P3 = readonly [number, number, number];
/** what a vertex is, beyond its paint: accent takes the bike's red or blue, the lamps glow, cranks turn with an instance's `phase` */
export const FLAG = { none: 0, accent: 1, front: 2, rear: 3, crank: 4 } as const;
export interface Paint { color: THREE.ColorRepresentation; rough: number; metal: number; flag?: number; /** 0…1 how worn: scratches and dull patches */ wear?: number }

const V = (p: P3) => new THREE.Vector3(p[0], p[1], p[2]);

export interface TubeOpt {
  /** half width and half height of the section, at t = 0…1 */
  r: number | ((t: number) => number | [number, number]);
  /** points along, points around */
  n?: number; m?: number;
  /** the section's height axis leans to this direction */
  up?: P3;
  /** 2 = ellipse; higher = squarer */
  power?: number;
  caps?: boolean; closed?: boolean;
  /** points are joined by straight lines instead of a curve */
  straight?: boolean;
}

export class Solid {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private pbr: number[] = []; private idx: number[] = [];
  private c = new THREE.Color(1, 1, 1); private p: [number, number, number, number] = [0.5, 0, 0, 0];
  /** scales every segment count */
  constructor(readonly detail = 1) {}

  paint(p: Paint): this { this.c.set(p.color); this.p = [p.rough, p.metal, p.flag ?? 0, p.wear ?? 0]; return this; }
  private vert(x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.col.push(this.c.r, this.c.g, this.c.b); this.pbr.push(...this.p);
    return this.pos.length / 3 - 1;
  }
  /** any three.js geometry, placed */
  add(g: THREE.BufferGeometry, at?: THREE.Matrix4 | P3): this {
    if (at) g.applyMatrix4(at instanceof THREE.Matrix4 ? at : new THREE.Matrix4().makeTranslation(...at));
    const a = g.attributes.position, n = g.attributes.normal, base = this.pos.length / 3;
    for (let i = 0; i < a.count; i++) this.vert(a.getX(i), a.getY(i), a.getZ(i), n.getX(i), n.getY(i), n.getZ(i));
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(base + g.index.getX(i));
    else for (let i = 0; i < a.count; i++) this.idx.push(base + i);
    g.dispose();
    return this;
  }
  segs(n: number, min = 3): number { return Math.max(min, Math.round(n * this.detail)); }

  /**
   * Skin over rings of equal length; normals come from the surface. `wrap` closes the ring.
   * Rings run so that (next around) × (next along) points out.
   */
  loft(rings: THREE.Vector3[][], o: { wrap?: boolean; closed?: boolean; caps?: boolean } = {}): this {
    const m = rings[0].length, n = rings.length, wrap = o.wrap ?? true, base = this.pos.length / 3;
    const du = new THREE.Vector3(), dv = new THREE.Vector3();
    for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) {
      const a = rings[j][wrap ? (i + m - 1) % m : Math.max(0, i - 1)], b = rings[j][wrap ? (i + 1) % m : Math.min(m - 1, i + 1)];
      const c = rings[o.closed ? (j + n - 1) % n : Math.max(0, j - 1)][i], d = rings[o.closed ? (j + 1) % n : Math.min(n - 1, j + 1)][i];
      const nn = du.subVectors(b, a).cross(dv.subVectors(d, c)).normalize(), p = rings[j][i];
      this.vert(p.x, p.y, p.z, nn.x, nn.y, nn.z);
    }
    for (let j = 0; j < (o.closed ? n : n - 1); j++) for (let i = 0; i < (wrap ? m : m - 1); i++) {
      const a = base + j * m + i, b = base + j * m + ((i + 1) % m), c = base + ((j + 1) % n) * m + i, d = base + ((j + 1) % n) * m + ((i + 1) % m);
      this.idx.push(a, b, d, a, d, c);
    }
    if (o.caps) for (const [j, flip] of [[0, true], [n - 1, false]] as const) this.fan(rings[j], flip);
    return this;
  }
  /** flat lid over a ring */
  fan(ring: THREE.Vector3[], flip = false): this {
    const c = ring.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(ring.length);
    const nn = new THREE.Vector3();
    for (let i = 0; i < ring.length; i++) nn.add(new THREE.Vector3().subVectors(ring[i], c).cross(new THREE.Vector3().subVectors(ring[(i + 1) % ring.length], c)));
    nn.normalize().multiplyScalar(flip ? -1 : 1);
    const k = this.vert(c.x, c.y, c.z, nn.x, nn.y, nn.z), b = k + 1;
    for (const p of ring) this.vert(p.x, p.y, p.z, nn.x, nn.y, nn.z);
    for (let i = 0; i < ring.length; i++) { const j = (i + 1) % ring.length; if (flip) this.idx.push(k, b + j, b + i); else this.idx.push(k, b + i, b + j); }
    return this;
  }

  /** a tube along points, with an oval section that may change on the way */
  tube(points: P3[], o: TubeOpt): this {
    const pts = points.map(V), curve: THREE.Curve<THREE.Vector3> = o.straight ? new THREE.CurvePath<THREE.Vector3>() : new THREE.CatmullRomCurve3(pts, o.closed ?? false, "centripetal");
    if (o.straight) for (let i = 1; i < pts.length; i++) (curve as THREE.CurvePath<THREE.Vector3>).add(new THREE.LineCurve3(pts[i - 1], pts[i]));
    const n = this.segs(o.n ?? points.length * 6, 2), m = this.segs(o.m ?? 12, 3), up = V(o.up ?? [0, 1, 0]).normalize(), pw = 2 / (o.power ?? 2);
    const rings: THREE.Vector3[][] = [], prev = new THREE.Vector3();
    for (let j = 0; j < (o.closed ? n : n + 1); j++) {
      const t = j / n, c = curve.getPointAt(t), d = curve.getTangentAt(t);
      const side = new THREE.Vector3().crossVectors(d, up);
      if (side.lengthSq() < 0.02) side.copy(prev.lengthSq() ? prev : new THREE.Vector3(1, 0, 0)); else side.normalize();
      if (prev.dot(side) < 0) side.negate();
      side.addScaledVector(d, -side.dot(d)).normalize();
      prev.copy(side);
      const h = new THREE.Vector3().crossVectors(side, d).normalize(), r = typeof o.r === "number" ? o.r : o.r(t), [rx, ry] = typeof r === "number" ? [r, r] : r;
      rings.push(Array.from({ length: m }, (_, i) => {
        const a = (i / m) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        return c.clone().addScaledVector(side, Math.sign(ca) * Math.abs(ca) ** pw * rx).addScaledVector(h, Math.sign(sa) * Math.abs(sa) ** pw * ry);
      }));
    }
    // which way round the rings run depends on the frame: make the skin face out
    const a = rings[0], cc = a.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(m);
    const nn = new THREE.Vector3().subVectors(a[1], a[0]).cross(new THREE.Vector3().subVectors(rings[1][0], a[0]));
    if (nn.dot(new THREE.Vector3().subVectors(a[0], cc)) < 0) rings.forEach((r) => r.reverse());
    return this.loft(rings, { closed: o.closed, caps: !o.closed && (o.caps ?? true) });
  }
  /** cylinder or cone between two points */
  rod(a: P3, b: P3, r0: number, r1 = r0, m = 14): this { return this.tube([a, b], { r: (t) => r0 + (r1 - r0) * t, n: 1 / this.detail, m, straight: true }); }

  /** revolve [radius, along] around an axis through `at` */
  lathe(at: P3, axis: P3, prof: Array<readonly [number, number]>, m = 28): this {
    // either order of points will do: the skin always faces out
    let out = 0;
    for (let i = 1; i < prof.length; i++) out += (prof[i][0] + prof[i - 1][0]) * (prof[i][1] - prof[i - 1][1]);
    if (out < 0) prof = prof.slice().reverse();
    const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), this.segs(m, 6));
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), V(axis).normalize());
    return this.add(g, new THREE.Matrix4().compose(V(at), q, new THREE.Vector3(1, 1, 1)));
  }
  ring(at: P3, axis: P3, R: number, r: number, m = 48, k = 8): this {
    const g = new THREE.TorusGeometry(R, r, this.segs(k, 3), this.segs(m, 8));
    return this.add(g, new THREE.Matrix4().compose(V(at), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), V(axis).normalize()), new THREE.Vector3(1, 1, 1)));
  }
  /** box with rounded edges; `q` turns it */
  block(at: P3, size: P3, r = 0.004, rot: P3 = [0, 0, 0]): this {
    const k = Math.min(r, size[0] / 2.02, size[1] / 2.02, size[2] / 2.02), s = new THREE.Shape(), w = size[0] / 2 - k, h = size[1] / 2 - k;
    s.absarc(w, h, k * 0.999, 0, Math.PI / 2); s.absarc(-w, h, k * 0.999, Math.PI / 2, Math.PI); s.absarc(-w, -h, k * 0.999, Math.PI, Math.PI * 1.5); s.absarc(w, -h, k * 0.999, Math.PI * 1.5, Math.PI * 2);
    const c = this.segs(3, 1), g = new THREE.ExtrudeGeometry(s, { depth: size[2] - 2 * k, bevelEnabled: true, bevelSize: 0, bevelThickness: k, bevelSegments: c, curveSegments: c, steps: 1 });
    // bevelSize 0 keeps the outline; pull the end faces in instead
    g.translate(0, 0, -size[2] / 2 + k);
    return this.add(g, new THREE.Matrix4().compose(V(at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(1, 1, 1)));
  }
  /** a flat outline given in a plane (origin, x axis, y axis), with thickness and softened edges */
  plate(shape: THREE.Shape, thick: number, at: THREE.Matrix4, bevel = 0.003, curve = 10): this {
    const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(1e-4, thick - 2 * bevel), bevelEnabled: bevel > 0, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: this.segs(2, 1), curveSegments: this.segs(curve, 3) });
    g.translate(0, 0, -thick / 2 + bevel);
    return this.add(g, at);
  }
  get tris(): number { return this.idx.length / 3; }
  finish(name = ""): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.name = name;
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("pbr", new THREE.Float32BufferAttribute(this.pbr, 4));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}
