/**
 * Towers are often mapped as many overlapping parts (1000 De La Gauchetière is 45 of them). Parts of one tower share
 * one look, and where a part's wall runs inside a taller part nothing is drawn that would stick out of it.
 */
import { STYLE, type Flat, type RideBuilding } from "@/lib/ride/format";

export interface Kin {
  /** the part that decides style, colours and seed */
  lead: RideBuilding;
  /** height above the ground up to which another part encloses the spot at tile-local x, z; 0 when free */
  cover(x: number, z: number): number;
}
const APART = new Set<number>([STYLE.church, STYLE.shed, STYLE.plex]);

const inside = (r: Flat, x: number, y: number): boolean => {
  let c = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2)
    if (r[i + 1] > y !== r[j + 1] > y && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c;
  return c;
};

export function complexes(bld: RideBuilding[]): Array<Kin | null> {
  const n = bld.length, box = bld.map((g) => {
    const r = g.r[0], b = [1e9, 1e9, -1e9, -1e9];
    for (let i = 0; i < r.length; i += 2) { b[0] = Math.min(b[0], r[i]); b[1] = Math.min(b[1], r[i + 1]); b[2] = Math.max(b[2], r[i]); b[3] = Math.max(b[3], r[i + 1]); }
    return b;
  });
  const near: number[][] = bld.map(() => []), root = bld.map((_, i) => i), find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i])));
  const bulk = (i: number) => (box[i][2] - box[i][0]) * (box[i][3] - box[i][1]) * (bld[i].h - (bld[i].m ?? 0));
  /** how much of a's outline lies in b, 0…1 */
  const share = (a: number, b: number) => {
    const r = bld[a].r[0];
    let c = 0;
    for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; if (inside(bld[b].r[0], (r[i] + r[j]) / 2, (r[i + 1] + r[j + 1]) / 2)) c++; }
    return (c * 2) / r.length;
  };
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = box[i], b = box[j], tall = Math.min(bld[i].h, bld[j].h) > 1200 && !APART.has(bld[i].s) && !APART.has(bld[j].s);
    // wings under one name that only touch still belong together
    if (tall && bld[i].n && bld[i].n === bld[j].n && Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > -50 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > -50) { near[i].push(j); near[j].push(i); root[find(i)] = find(j); continue; }
    // touching neighbours share a box edge but not 80 cm of ground
    if (Math.max(bld[i].h, bld[j].h) < 1500 || Math.min(a[2], b[2]) - Math.max(a[0], b[0]) < 80 || Math.min(a[3], b[3]) - Math.max(a[1], b[1]) < 80) continue;
    const s = Math.max(share(i, j), share(j, i));
    if (s < 0.12) continue;
    near[i].push(j); near[j].push(i);
    if (s > 0.4 && tall) root[find(i)] = find(j);
  }
  const lead = new Map<number, number>();
  for (let i = 0; i < n; i++) if (near[i].length) { const q = find(i), l = lead.get(q); if (l === undefined || bulk(i) > bulk(l)) lead.set(q, i); }
  return bld.map((g, i) => {
    if (!near[i].length) return null;
    const low = (g.m ?? 0) + 50, over = near[i].map((j) => bld[j]).filter((o) => (o.m ?? 0) <= low && o.h > low);
    return { lead: bld[lead.get(find(i))!], cover: (x, z) => { let h = 0; for (const o of over) if (o.h / 100 > h && inside(o.r[0], x * 100, -z * 100)) h = o.h / 100; return h; } };
  });
}
