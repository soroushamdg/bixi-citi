/** The city past the near tiles: walls whose windows the shader draws, crowns, roofs and steeples. */
import { STYLE } from "@/lib/ride/format";
import { MAT, type MeshWriter } from "../../core/mesh";
import { int, type Face, type Sty } from "./face";
import { curtain, facade, glassOf } from "./blocks";
import { spire, towersOf } from "./church";
import { levels } from "./houses";
import { type Plan, type Wall } from "./plan";
import { gable, gableRoof, lid, skirt, SLATE, type Ring } from "./roof";

export function far(m: MeshWriter, p: Plan, rings: Ring[], face: (w: Wall) => Face, slope: (r: Ring, i: number, by: number) => { top: Ring; front: boolean[] } | null): void {
  const { look } = p, st = p.g.s, y = levels(p), wallTop = p.roof === "flat" ? p.h : p.eave, tower = st === STYLE.towerGlass, home = int(p.home);
  const solid = (f: Face, sty: Sty, w: Wall, top: number) => f.set(sty).strip(0, w.L, w.g0 - 0.3, w.g1 - 0.3, top, top, 0, 0.7, 1);
  const pitched = p.roof === "mansard" || p.roof === "false", crowned = st === STYLE.plex || st === STYLE.greystone || st === STYLE.office || st === STYLE.brickRow || (st === STYLE.oldMontreal && !pitched);
  for (const w of p.walls) {
    const f = face(w), L = w.L, front = w.use === "front";
    const back = w.use === "party" || w.use === "rear" || w.use === "alley" || w.use === "side", top = pitched && !front ? p.h : wallTop, sty = front ? look.front : look.back;
    const tall = p.h > 17 && L > 3;
    if ((w.use === "party" && !tall) || L < 1.6 || (w.use === "side" && L < 4 && !tall)) { solid(f, sty, w, top); continue; }
    if (tower && p.n > 1) { solid(f, look.stone, w, y[1]); curtain(f, look.front, 0, L, y[1], y[p.n], 1, p.n - 1, 1.5, glassOf(p)); f.set(look.front).rect(0, L, y[p.n], top); continue; }
    if (st === STYLE.church) { facade(f, sty, 0, L, w.g0 - 0.3, w.g1 - 0.3, p.eave, 13, 0, 1, 5.6, home); continue; }
    const shop = front && w.shops.length > 0, ground = shop ? y[1] : 0, crownH = crowned && front ? 0.85 : 0, end = back ? top : crownH ? y[p.n] : top;
    if (shop) facade(f, { mat: MAT.woodPaint, rgb: look.trim }, 0, L, w.g0 - 0.3, w.g1 - 0.3, y[1], 15, 0, 1, y[1] - y[0], home);
    if (!shop || p.n > 1) facade(f, sty, 0, L, shop ? ground : w.g0 - 0.3, shop ? ground : w.g1 - 0.3, end, st === STYLE.towerGlass ? 6 : st, shop ? 1 : 0, shop ? p.n - 1 : p.n, p.fh, home);
    if (end < top) f.set(sty).rect(0, L, end, top, 0, 0.9);
    if (crownH && L > 2.5) { // one box says "cornice" at this distance
      f.m.style(MAT.woodPaint, st === STYLE.office ? look.stone.rgb : look.cornice, { rand: p.rand });
      f.box(0, L, top - 0.6, top + 0.02, 0, 0.34, "fb");
    }
  }
  const tar = { mat: MAT.roofTar, rgb: [255, 255, 255] as const }, base = p.base;
  if (p.roof === "gable") {
    const church = st === STYLE.church, g = gable(rings[0], p.rx, p.rz, base + p.eave, church ? 1.15 : 1.15, p.h - p.eave);
    gableRoof(m, rings, g, church && p.rand < 0.5 ? { mat: MAT.slate, rgb: [235, 235, 240] } : { mat: MAT.metalSheet, rgb: [206, 210, 212] }, look.front, p.rand);
    const T = church ? towersOf(p) : null;
    if (T) {
      const f = face(T.front);
      for (const t of T.list) { const h = t.size / 2, a = f.sub(t.l, 0.5 - h, 0, 1); a.set(look.front).box(-h, h, -0.5, t.body, -h, h, "fklr", 1, 0.8); spire(a, t.body, h, t.tip, { mat: MAT.metalSheet, rgb: [226, 230, 232] }, 4); }
    }
    return;
  }
  if (pitched) {
    const s = slope(rings[0], 0, p.roof === "mansard" ? 0.95 : 0.5);
    if (s) {
      m.style(MAT.slate, look.slate ?? SLATE, { rand: p.rand });
      skirt(m, rings[0], base + p.eave, s.top, base + p.h, 1, 1, (k) => s.front[k]);
      m.style(MAT.roofTar, [255, 255, 255], { rand: p.rand }); lid(m, [s.top, ...rings.slice(1)], base + p.h);
      return;
    }
  }
  const white = st === STYLE.condo || st === STYLE.modernLow || (p.g.y > 2000 && p.rand < 0.6);
  m.style(tar.mat, white ? [255, 255, 255] : tar.rgb, { rand: p.rand });
  lid(m, rings, base + p.h);
  if (p.area > 400 && p.n > 3) { // plant room
    const w = p.walls.reduce((a, q) => (q.L > a.L ? q : a)), f = face(w), s = Math.min(9, Math.sqrt(p.area) * 0.32), l = (p.cx - w.x0) * w.ax + (p.cz - w.z0) * w.az, d = (p.cx - w.x0) * f.nx + (p.cz - w.z0) * f.nz;
    f.set(look.back).box(l - s / 2, l + s / 2, p.h, p.h + 3, d - s / 2, d + s / 2, "fklrt", 0.95);
  }
}
