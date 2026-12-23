/**
 * Face: draws in the plane of one wall. Coordinates are l (metres along the wall, left → right
 * seen from outside), y (metres above the building's base) and d (metres out from the wall).
 */
import { KIND, MeshWriter, type Mat, type MatKind, type RGB } from "../../core/mesh";

export interface Sty { mat: Mat; rgb: RGB; kind?: MatKind; extra?: number }
export const int = (n: number) => (n + 0.5) / 255;

export class Face {
  readonly nx: number; readonly nz: number;
  constructor(
    readonly m: MeshWriter, readonly ox: number, readonly oz: number, readonly ax: number, readonly az: number,
    readonly L: number, readonly base: number, readonly rand: number, readonly uo = 0,
    /** where flat trim, glass and small parts go: same picture, but they cast no shadow and cost nothing in the shadow maps */
    readonly small: MeshWriter = m,
  ) { this.nx = -az; this.nz = ax; }
  private twin: Face | null = null;
  /** the same plane, drawing into the shadowless mesh */
  get fine(): Face { return this.small === this.m ? this : (this.twin ??= new Face(this.small, this.ox, this.oz, this.ax, this.az, this.L, this.base, this.rand, this.uo)); }
  X(l: number, d: number) { return this.ox + this.ax * l + this.nx * d; }
  Z(l: number, d: number) { return this.oz + this.az * l + this.nz * d; }
  set(s: Sty): this { this.m.style(s.mat, s.rgb, { kind: s.kind, extra: s.extra, rand: this.rand }); return this; }
  /** another face in the same building: from a point (l, d) here, turned by `turn` radians clockwise from above */
  sub(l: number, d: number, turn: number, L: number): Face {
    const c = Math.cos(turn), s = Math.sin(turn);
    return new Face(this.m, this.X(l, d), this.Z(l, d), this.ax * c - this.az * s, this.ax * s + this.az * c, L, this.base, this.rand, this.uo + l, this.small);
  }

  /** upright rectangle facing out; ao at its bottom and top */
  rect(l0: number, l1: number, y0: number, y1: number, d = 0, a0 = 1, a1 = a0): this {
    if (l1 - l0 < 1e-3 || y1 - y0 < 1e-3) return this;
    return this.strip(l0, l1, y0, y0, y1, y1, d, a0, a1);
  }
  /** like rect with its own heights left and right: bottom b0, b1, top t0, t1 */
  strip(l0: number, l1: number, b0: number, b1: number, t0: number, t1: number, d = 0, a0 = 1, a1 = a0): this {
    const { m, nx, nz, base } = this, x0 = this.X(l0, d), z0 = this.Z(l0, d), x1 = this.X(l1, d), z1 = this.Z(l1, d), u = this.uo;
    m.shade(a0);
    const i = m.vert(x0, base + b0, z0, nx, 0, nz, u + l0, b0);
    m.vert(x1, base + b1, z1, nx, 0, nz, u + l1, b1);
    m.shade(a1);
    m.vert(x1, base + t1, z1, nx, 0, nz, u + l1, t1);
    m.vert(x0, base + t0, z0, nx, 0, nz, u + l0, t0);
    m.tri(i, i + 1, i + 2).tri(i, i + 2, i + 3);
    return this;
  }
  /** pane or picture: uv from its own corner */
  pane(l0: number, l1: number, y0: number, y1: number, d: number, u0 = 0, v0 = 0, u1 = l1 - l0, v1 = y1 - y0, a0 = 1, a1 = a0): this {
    const { m, nx, nz, base } = this, x0 = this.X(l0, d), z0 = this.Z(l0, d), x1 = this.X(l1, d), z1 = this.Z(l1, d);
    m.shade(a0);
    const i = m.vert(x0, base + y0, z0, nx, 0, nz, u0, v0);
    m.vert(x1, base + y0, z1, nx, 0, nz, u1, v0);
    m.shade(a1);
    m.vert(x1, base + y1, z1, nx, 0, nz, u1, v1);
    m.vert(x0, base + y1, z0, nx, 0, nz, u0, v1);
    m.tri(i, i + 1, i + 2).tri(i, i + 2, i + 3);
    return this;
  }
  /** upright rectangle across the wall at l, from d0 to d1; dir −1 faces left, +1 right */
  side(l: number, d0: number, d1: number, y0: number, y1: number, dir: 1 | -1, a = 1, a0 = a): this {
    const { m, base } = this, p = dir < 0 ? d0 : d1, q = dir < 0 ? d1 : d0, nx = this.ax * dir, nz = this.az * dir;
    const x0 = this.X(l, p), z0 = this.Z(l, p), x1 = this.X(l, q), z1 = this.Z(l, q);
    m.shade(a0);
    const i = m.vert(x0, base + y0, z0, nx, 0, nz, p * -dir, y0);
    m.vert(x1, base + y0, z1, nx, 0, nz, q * -dir, y0);
    m.shade(a);
    m.vert(x1, base + y1, z1, nx, 0, nz, q * -dir, y1);
    m.vert(x0, base + y1, z0, nx, 0, nz, p * -dir, y1);
    m.tri(i, i + 1, i + 2).tri(i, i + 2, i + 3);
    return this;
  }
  /** level rectangle at y: up (dir 1) or down (−1). ao at d0 and d1 */
  flat(l0: number, l1: number, d0: number, d1: number, y: number, dir: 1 | -1 = 1, a0 = 1, a1 = a0): this {
    const { m, base } = this, Y = base + y;
    m.shade(a1);
    const i = m.vert(this.X(l0, d1), Y, this.Z(l0, d1), 0, dir, 0, l0, -d1);
    m.vert(this.X(l1, d1), Y, this.Z(l1, d1), 0, dir, 0, l1, -d1);
    m.shade(a0);
    m.vert(this.X(l1, d0), Y, this.Z(l1, d0), 0, dir, 0, l1, -d0);
    m.vert(this.X(l0, d0), Y, this.Z(l0, d0), 0, dir, 0, l0, -d0);
    if (dir > 0) m.tri(i, i + 1, i + 2).tri(i, i + 2, i + 3); else m.tri(i, i + 2, i + 1).tri(i, i + 3, i + 2);
    return this;
  }
  /** box; faces: f front, k back, t top, b bottom, l left, r right */
  box(l0: number, l1: number, y0: number, y1: number, d0: number, d1: number, faces = "ftlr", a = 1, a0 = a): this {
    for (let i = 0; i < faces.length; i++) switch (faces.charCodeAt(i)) {
      case 102: this.rect(l0, l1, y0, y1, d1, a0, a); break;
      case 107: this.back(l0, l1, y0, y1, d0, a0, a); break;
      case 116: this.flat(l0, l1, d0, d1, y1, 1, a); break;
      case 98: this.flat(l0, l1, d0, d1, y0, -1, a0 * 0.7); break;
      case 108: this.side(l0, d0, d1, y0, y1, -1, a, a0); break;
      case 114: this.side(l1, d0, d1, y0, y1, 1, a, a0); break;
    }
    return this;
  }
  /** upright rectangle facing in, towards the wall */
  back(l0: number, l1: number, y0: number, y1: number, d: number, a0 = 1, a1 = a0): this {
    const { m, base } = this, x0 = this.X(l1, d), z0 = this.Z(l1, d), x1 = this.X(l0, d), z1 = this.Z(l0, d);
    m.shade(a0);
    const i = m.vert(x0, base + y0, z0, -this.nx, 0, -this.nz, -l1, y0);
    m.vert(x1, base + y0, z1, -this.nx, 0, -this.nz, -l0, y0);
    m.shade(a1);
    m.vert(x1, base + y1, z1, -this.nx, 0, -this.nz, -l0, y1);
    m.vert(x0, base + y1, z0, -this.nx, 0, -this.nz, -l1, y1);
    m.tri(i, i + 1, i + 2).tri(i, i + 2, i + 3);
    return this;
  }
  /** any four corners [l, y, d], counter-clockwise from the visible side */
  quad(a: readonly number[], b: readonly number[], c: readonly number[], d: readonly number[], ao = 1): this {
    const p = (q: readonly number[]) => [this.X(q[0], q[2]), this.base + q[1], this.Z(q[0], q[2])] as const;
    this.m.shade(ao).quad(p(a), p(b), p(c), p(d));
    return this;
  }
  tri3(a: readonly number[], b: readonly number[], c: readonly number[], ao = 1): this {
    const { m, base } = this;
    const ax = this.X(a[0], a[2]), ay = base + a[1], az = this.Z(a[0], a[2]), bx = this.X(b[0], b[2]), by = base + b[1], bz = this.Z(b[0], b[2]), cx = this.X(c[0], c[2]), cy = base + c[1], cz = this.Z(c[0], c[2]);
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const k = Math.hypot(nx, ny, nz) || 1, up = Math.abs(ny / k) > 0.7; nx /= k; ny /= k; nz /= k;
    m.shade(ao);
    const i = m.vert(ax, ay, az, nx, ny, nz, up ? a[0] : a[0] + a[2], up ? a[2] : a[1]);
    m.vert(bx, by, bz, nx, ny, nz, up ? b[0] : b[0] + b[2], up ? b[2] : b[1]);
    m.vert(cx, cy, cz, nx, ny, nz, up ? c[0] : c[0] + c[2], up ? c[2] : c[1]);
    m.tri(i, i + 1, i + 2);
    return this;
  }
  /**
   * a moulding: profile [d, y] from bottom to top, run from l0 to l1. ao is darker under each step.
   * caps: "l", "r" close the ends.
   */
  extrude(l0: number, l1: number, prof: ReadonlyArray<readonly [d: number, y: number]>, caps = "lr", ao = 1): this {
    const { m, base } = this;
    let v = 0;
    for (let i = 0; i + 1 < prof.length; i++) {
      const [d0, y0] = prof[i], [d1, y1] = prof[i + 1], L = Math.hypot(d1 - d0, y1 - y0);
      if (L < 1e-4) continue;
      // outward normal of the segment in (d, y): bottom-to-top profile, solid behind
      const nd = (y1 - y0) / L, ny = -(d1 - d0) / L, nx = this.nx * nd, nz = this.nz * nd;
      m.shade(ny < -0.3 ? ao * 0.55 : ao);
      const k = m.vert(this.X(l0, d0), base + y0, this.Z(l0, d0), nx, ny, nz, this.uo + l0, v);
      m.vert(this.X(l1, d0), base + y0, this.Z(l1, d0), nx, ny, nz, this.uo + l1, v);
      v += L;
      m.vert(this.X(l1, d1), base + y1, this.Z(l1, d1), nx, ny, nz, this.uo + l1, v);
      m.vert(this.X(l0, d1), base + y1, this.Z(l0, d1), nx, ny, nz, this.uo + l0, v);
      m.tri(k, k + 1, k + 2).tri(k, k + 2, k + 3);
    }
    for (const c of caps) {
      const dir = c === "l" ? -1 : 1, l = c === "l" ? l0 : l1;
      m.shade(ao);
      // the profile seen from the end, as slices back to the wall
      for (let i = 0; i + 1 < prof.length; i++) {
        const [d0, y0] = prof[i], [d1, y1] = prof[i + 1];
        if (Math.abs(y1 - y0) < 1e-4) continue;
        const q = (d: number, y: number) => m.vert(this.X(l, d), base + y, this.Z(l, d), this.ax * dir, 0, this.az * dir, d, y);
        const a = q(0, y0), b = q(d0, y0), e = q(d1, y1), f = q(0, y1);
        if (dir < 0) m.tri(a, b, e).tri(a, e, f); else m.tri(a, e, b).tri(a, f, e);
      }
    }
    return this;
  }
}

/** patterns drawn by the ironwork shader in ride/modules/signs.ts */
export const IRON = { plate: 0, bars: 1, scroll: 2, turned: 3, lattice: 4, boards: 5, fret: 6, crest: 7, mesh: 8, glass: 9 } as const;
export type Iron = (typeof IRON)[keyof typeof IRON];

/** Railings, stringers and grilles: flat double-sided panels whose holes are drawn by a shader. */
export class IronPen {
  constructor(readonly m: MeshWriter) {}
  /** panel standing on the line (l0, y0, d0) → (l1, y1, d1), h high */
  panel(f: Face, l0: number, d0: number, y0: number, l1: number, d1: number, y1: number, h: number, kind: Iron, rgb: RGB, u0 = 0): number {
    const { m } = this, x0 = f.X(l0, d0), z0 = f.Z(l0, d0), x1 = f.X(l1, d1), z1 = f.Z(l1, d1), L = Math.hypot(x1 - x0, z1 - z0);
    if (L < 0.02) return u0;
    m.style(0, rgb, { rand: int(Math.min(254, Math.round(h * 100))), extra: kind });
    const nx = -(z1 - z0) / L, nz = (x1 - x0) / L, b = f.base;
    const i = m.vert(x0, b + y0, z0, nx, 0, nz, u0, 0);
    m.vert(x1, b + y1, z1, nx, 0, nz, u0 + L, 0);
    m.vert(x1, b + y1 + h, z1, nx, 0, nz, u0 + L, h);
    m.vert(x0, b + y0 + h, z0, nx, 0, nz, u0, h);
    m.tri(i, i + 1, i + 2).tri(i, i + 2, i + 3);
    return u0 + L;
  }
}
/** glass size byte for KIND.window */
export const paneSize = (w: number, h: number) =>
  Math.max(0, Math.min(15, Math.round(w / 0.2) - 1)) | (Math.max(0, Math.min(15, Math.round(h / 0.2) - 1)) << 4);
export const WINDOW = KIND.window;
