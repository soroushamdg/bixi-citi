/** Shapes for street furniture, on top of MeshWriter: turned profiles, bent tubes, and stamping a finished model into a tile. */
import { KIND, MeshWriter, type Mat, type MatKind, type MeshData, type RGB } from "../../core/mesh";

export type V = readonly [number, number, number];

/** turned on a vertical axis: profile = [radius, height, …] from bottom to top; `flat` keeps rings hard-edged */
export function lathe(w: MeshWriter, x: number, y: number, z: number, prof: number[], seg = 10, flat = false) {
  const n = prof.length / 2;
  const norm = (a: number, b: number): [number, number] => { const dr = prof[b * 2] - prof[a * 2], dy = prof[b * 2 + 1] - prof[a * 2 + 1], l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l]; };
  const ring = (i: number, nr: number, ny: number) => {
    const b = w.n, r = prof[i * 2], h = prof[i * 2 + 1];
    for (let k = 0; k <= seg; k++) { const a = (k / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); w.vert(x + c * r, y + h, z + s * r, c * nr, ny, s * nr, (k / seg) * 6.283 * Math.max(r, 0.02), h); }
    return b;
  };
  const join = (a: number, b: number) => { for (let k = 0; k < seg; k++) w.tri(a + k, b + k, b + k + 1).tri(a + k, b + k + 1, a + k + 1); };
  if (flat) { for (let i = 0; i + 1 < n; i++) { const [r, u] = norm(i, i + 1); join(ring(i, r, u), ring(i + 1, r, u)); } return; }
  let prev = -1;
  for (let i = 0; i < n; i++) {
    const a = norm(Math.max(0, i - 1), Math.max(1, i)), b = norm(Math.min(n - 2, i), Math.min(n - 1, i + 1)), l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
    const r = ring(i, (a[0] + b[0]) / l, (a[1] + b[1]) / l);
    if (prev >= 0) join(prev, r);
    prev = r;
  }
}
/** a round tube through points */
export function tube(w: MeshWriter, p: V[], r: number, seg = 6) { for (let i = 0; i + 1 < p.length; i++) w.bar(p[i], p[i + 1], r, seg); }
/** box by centre and size, turned by `yaw` about its own middle; optional tilt is up to the caller */
export function block(w: MeshWriter, cx: number, y0: number, cz: number, sx: number, sy: number, sz: number, yaw = 0, skip = "") {
  return w.box([cx, y0, cz], Math.cos(yaw), Math.sin(yaw), -sx / 2, sx / 2, 0, sy, -sz / 2, sz / 2, skip);
}
/** a flat ring standing in a plane: wheels, hoops. axis = unit normal in the ground plane */
export function hoop(w: MeshWriter, cx: number, cy: number, cz: number, R: number, r: number, ax: number, az: number, seg = 14, tubeSeg = 4) {
  const p: V[] = [];
  for (let k = 0; k <= seg; k++) { const a = (k / seg) * Math.PI * 2, c = Math.cos(a) * R; p.push([cx - az * c, cy + Math.sin(a) * R, cz + ax * c]); }
  tube(w, p, r, tubeSeg);
}
/** both sides of a thin sheet */
export function sheet(w: MeshWriter, a: V, b: V, c: V, d: V) { w.quad(a, b, c, d); w.quad(b, a, d, c); }
/** a leafy lump: a squashed, dented ball */
export function bush(w: MeshWriter, x: number, y: number, z: number, rx: number, ry: number, rz: number, seed: number, seg = 7) {
  const rows = 4, b = w.n, rnd = (i: number, j: number) => { const v = Math.sin(i * 12.99 + j * 78.23 + seed * 37.7) * 43758.5; return v - Math.floor(v); };
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) {
    const t = (j / rows) * Math.PI * 0.62, a = (i / seg) * Math.PI * 2, k = 0.8 + 0.35 * rnd(i % seg, j), s = Math.sin(t) * k, c = Math.cos(t) * (j ? k : 1);
    w.shade(j === rows ? 0.4 : 0.65 + 0.35 * (1 - j / rows));
    w.vert(x + Math.cos(a) * s * rx, y + ry * 0.35 + c * ry * 0.65, z + Math.sin(a) * s * rz, Math.cos(a) * Math.sin(t), Math.cos(t), Math.sin(a) * Math.sin(t), (a * rx), t * ry);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const p = b + j * (seg + 1) + i, q = p + seg + 1; w.tri(p, p + 1, q + 1).tri(p, q + 1, q); }
  w.shade(1);
}

const tint: [number, number, number] = [0, 0, 0], opt: { kind: MatKind; rand: number; extra: number; ao: number } = { kind: KIND.solid, rand: 0, extra: 0, ao: 1 };
/** copy a finished model into a tile at (x, y, z), turned to a heading (radians clockwise from north); `recolour` replaces pure magenta parts */
export function stamp(w: MeshWriter, d: MeshData, x: number, y: number, z: number, heading: number, scale = 1, recolour?: RGB) {
  const c = Math.cos(heading), s = Math.sin(heading), b = w.n;
  for (let i = 0, n = d.position.length / 3; i < n; i++) {
    const px = d.position[i * 3] * scale, py = d.position[i * 3 + 1] * scale, pz = d.position[i * 3 + 2] * scale, nx = d.normal[i * 4] / 127, nz = d.normal[i * 4 + 2] / 127;
    tint[0] = d.color[i * 4]; tint[1] = d.color[i * 4 + 1]; tint[2] = d.color[i * 4 + 2];
    if (recolour && tint[0] === 255 && tint[1] === 0 && tint[2] === 255) { tint[0] = recolour[0]; tint[1] = recolour[1]; tint[2] = recolour[2]; }
    opt.kind = d.mat[i * 4 + 1] as MatKind; opt.rand = (d.mat[i * 4 + 2] + 0.5) / 255; opt.extra = d.mat[i * 4 + 3]; opt.ao = d.color[i * 4 + 3] / 255;
    w.style(d.mat[i * 4] as Mat, tint, opt);
    w.vert(x + px * c - pz * s, y + py, z + px * s + pz * c, nx * c - nz * s, d.normal[i * 4 + 1] / 127, nx * s + nz * c, d.uv[i * 2], d.uv[i * 2 + 1]);
  }
  for (let i = 0; i < d.index.length; i += 3) w.tri(b + d.index[i], b + d.index[i + 1], b + d.index[i + 2]);
}
