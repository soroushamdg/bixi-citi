/**
 * Right-triangulated irregular network over a square grid of 2^k + 1 samples (Evans et al. 1997): as few
 * triangles as an error allowance permits, without cracks. `allow` may differ from place to place.
 */
export function rtin(h: Float32Array, size: number, allow: (i: number, j: number) => number): { at: number[]; idx: number[] } {
  const tile = size - 1, err = new Float32Array(size * size), nt = tile * tile * 2 - 2, parents = nt - tile * tile;
  // walk every triangle from the smallest up; each hands its midpoint's error to its parent
  for (let i = nt - 1; i >= 0; i--) {
    let id = i + 2, ax = 0, ay = 0, bx = 0, by = 0, cx = 0, cy = 0;
    if (id & 1) bx = by = cx = tile; else ax = ay = cy = tile;
    while ((id >>= 1) > 1) {
      const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
      if (id & 1) { bx = ax; by = ay; ax = cx; ay = cy; } else { ax = bx; ay = by; bx = cx; by = cy; }
      cx = mx; cy = my;
    }
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1, x = mx + my - ay, y = my + ax - mx, m = my * size + mx;
    const e = Math.abs((h[ay * size + ax] + h[by * size + bx]) / 2 - h[m]) / allow(mx, my);
    err[m] = Math.max(err[m], e);
    if (i < parents) {
      const l = ((ay + y) >> 1) * size + ((ax + x) >> 1), r = ((by + y) >> 1) * size + ((bx + x) >> 1);
      err[m] = Math.max(err[m], err[l], err[r]);
    }
  }
  const ids = new Int32Array(size * size).fill(-1), at: number[] = [], idx: number[] = [];
  const v = (x: number, y: number) => { const k = y * size + x; if (ids[k] < 0) { ids[k] = at.length; at.push(k); } return ids[k]; };
  const go = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => {
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
    if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1 && err[my * size + mx] > 1) { go(cx, cy, ax, ay, mx, my); go(bx, by, cx, cy, mx, my); } else idx.push(v(ax, ay), v(bx, by), v(cx, cy));
  };
  go(0, 0, tile, tile, tile, 0);
  go(tile, tile, 0, 0, 0, tile);
  return { at, idx };
}
