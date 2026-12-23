/** Boards with lettering: positions come from the tile worker, letters are drawn on the main thread (ride/modules/signs.ts). */
import type { RGB } from "../../core/mesh";
import type { Face } from "./face";

/**
 * floats per board: x, y, z of the lower left corner seen from the front · direction along it (x, z) · width, height (m) ·
 * kind (0 shop name, 1 number, 2 "À LOUER", 3 the words of a hand-made front, see ../signature/words.ts) · building index in the tile · shop index or number · lettering style 0…5 ·
 * ink and board colour as 0xrrggbb · brightness at night 0…1
 */
export const SIGN = 14;
const rgb = (c: RGB) => (Math.round(c[0]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[2]);

/** across: the board stands at right angles to the wall and faces left (−1) or right (1) */
export function signRow(out: number[], bld: number, f: Face, l: number, y: number, d: number, w: number, h: number, kind: number, value: number, style: number, ink: RGB, board: RGB, night: number, across?: 1 | -1): void {
  let x: number, z: number, ax = f.ax, az = f.az;
  if (!across) { x = f.X(l, d); z = f.Z(l, d); }
  else {
    // facing right, the reader stands at larger l and reads from the street towards the wall
    const e = l + across * 0.032, o = across > 0 ? d + w : d;
    x = f.X(e, o); z = f.Z(e, o); ax = -f.nx * across; az = -f.nz * across;
  }
  out.push(x, f.base + y, z, ax, az, w, h, kind, bld, value, style, rgb(ink), rgb(board), night);
}
