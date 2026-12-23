/**
 * Every building of a tile. bld/plan.ts reads the records, bld/layout.ts places doors and stairs, the other files
 * draw. LOD 0 also returns, for ride/modules/signs.ts:
 *   extra["iron.p" | "iron.n" | "iron.t" | "iron.c" | "iron.m" | "iron.i"]  railings and grilles, see IRON in bld/face.ts
 *   extra["signs"]  SIGN floats per board, see bld/sign.ts
 */
import { STYLE } from "@/lib/ride/format";
import { RIDE_TILE } from "@/lib/ride/geo";
import type { Builder } from "../core/build";
import { MAT, MeshWriter, type RGB } from "../core/mesh";
import { blockWall, buried, glassWall, shedWall } from "./bld/blocks";
import { church } from "./bld/church";
import { complexes, type Kin } from "./bld/complex";
import { Face, IRON, IronPen } from "./bld/face";
import { houseBack, houseFront, houseSide, type Site } from "./bld/houses";
import { far } from "./bld/lod1";
import { Occupancy, planOf, type Plan, type Wall } from "./bld/plan";
import { flatRoof, gable, gableRoof, inset, lid, ringsOf, roofThings, skirt, SLATE, type FlatRoof, type Ring } from "./bld/roof";
import { signRow } from "./bld/sign";
import { blank, opening, SASH, type Kit } from "./bld/wall";
import { insideExtra } from "../far/places";
import { farSignature, nearSignature, signatureOf } from "./signature";

const DOMESTIC = new Set<number>([STYLE.plex, STYLE.greystone, STYLE.brickRow]);

export const buildings: Builder = (b) => {
  const { tile } = b, m = b.mesh("bld"), kin = complexes(tile.bld);
  // ride/modules/landmarks.ts draws these on top of the same outlines
  const taken = (p: Plan) => insideExtra(tile.u * RIDE_TILE + p.cx, tile.w * RIDE_TILE - p.cz);
  if (b.lod === 1) {
    tile.bld.forEach((g, index) => {
      const sig = signatureOf(g);
      if (g.lm && !sig) return;
      const p = planOf(b, tile, g, kin[index]);
      if (!p || taken(p)) return;
      sig?.tune?.(p);
      const face = (w: Wall) => faceOf(m, m, p, w);
      if (sig && farSignature(sig, b, m, p, face)) return;
      if (kin[index]) p.walls = p.walls.filter((w) => buried(w) < p.h - 0.3);
      far(m, p, ringsOf(p), face, (r, _i, by) => slopeIn(p, r, by));
    });
    return;
  }
  const occ = new Occupancy(tile.bld), iron = new MeshWriter(), signs: number[] = [];
  tile.bld.forEach((g, index) => {
    const sig = signatureOf(g);
    if (g.lm && !sig) return;
    const p = planOf(b, tile, g, kin[index]);
    if (!p || taken(p)) return;
    sig?.tune?.(p);
    const k: Kit = {
      p, look: p.look, iron: new IronPen(iron), detail: 2,
      sign: (f, l, y, d, w, h, kind, value, style, ink, board, night, across) => signRow(signs, index, f, l, y, d, w, h, kind, value, style, ink, board, night, across),
    };
    const s: Site = { b, occ, self: index + 1, k, p, seg: (x0, z0, x1, z1, y) => b.seg(x0, z0, x1, z1, y) };
    const face = (w: Wall) => faceOf(m, b.mesh("trim:ns"), p, w);
    // the few places modelled by hand; they may leave walls and roof to the kit
    if (!sig || !nearSignature(sig, s, m, face)) {
      near(s, m, ringsOf(p), kin[index], (f, w) => sig?.front?.(s, f, w) ?? false);
      sig?.extra?.(s, m, face);
    }
    if (!g.m) for (const w of p.walls) b.seg(w.x0, w.z0, w.x0 + w.ax * w.L, w.z0 + w.az * w.L, p.base + p.h);
  });
  if (iron.ni) {
    const d = iron.finish();
    Object.assign(b.extra, { "iron.p": d.position, "iron.n": new Uint8Array(d.normal.buffer), "iron.t": d.uv, "iron.c": d.color, "iron.m": d.mat, "iron.i": d.index });
  }
  if (signs.length) b.extra["signs"] = new Float32Array(signs);
};

const faceOf = (m: MeshWriter, small: MeshWriter, p: Plan, w: Wall) => new Face(m, w.x0, w.z0, w.ax, w.az, w.L, p.base, p.rand, 0, small);

/** which edges of a ring lie on a street front, and the ring those edges lean back to */
function slopeIn(p: Plan, r: Ring, by: number): { top: Ring; front: boolean[] } | null {
  const front = r.map((a, k) => {
    const c = r[(k + 1) % r.length], x = (a[0] + c[0]) / 2, z = (a[1] + c[1]) / 2;
    return p.walls.some((w) => w.use === "front" && Math.abs((x - w.x0) * -w.az + (z - w.z0) * w.ax) < 0.06 && (x - w.x0) * w.ax + (z - w.z0) * w.az > -0.05 && (x - w.x0) * w.ax + (z - w.z0) * w.az < w.L + 0.05);
  });
  const top = inset(r, (k) => (front[k] ? by : 0));
  return top && { top, front };
}

function near(s: Site, m: MeshWriter, rings: Ring[], kin: Kin | null, own: (f: Face, w: Wall) => boolean): void {
  const { p, k, b } = s, st = p.g.s, small = b.mesh("trim:ns"), face = (w: Wall) => faceOf(m, small, p, w), { look } = p;
  const fronts = p.walls.filter((w) => w.use === "front");
  /* the main front: on a corner, the side without a party wall behind it is only a flank */
  let main: Wall | null = null, best = -1;
  for (const w of fronts) {
    const opposite = p.walls.some((q) => q.use === "party" && q.ax * w.ax + q.az * w.az < -0.9 && q.L > w.L * 0.5);
    const v = w.L * (opposite && fronts.length > 1 ? 0.2 : 1) + (w.civic ? 4 : 0) + (w.shops.length ? 6 : 0);
    if (v > best) { best = v; main = w; }
  }
  if (st === STYLE.church) { church(s, rings, face); return; }

  const lean = p.roof === "mansard" || p.roof === "false" ? slopeIn(p, rings[0], p.roof === "mansard" ? 0.95 : 0.5) : null;
  if (!lean && (p.roof === "mansard" || p.roof === "false")) { p.roof = "flat"; p.eave = p.h; }
  for (const w of p.walls) {
    if (kin && buried(w) > p.h - 0.3) continue;
    const f = face(w);
    if (own(f, w)) continue;
    if (st === STYLE.shed) shedWall(s, f, w);
    else if (st === STYLE.towerGlass) glassWall(s, f, w, w === main);
    else if (!DOMESTIC.has(st)) blockWall(s, f, w, w === main);
    else if (w.use === "front") {
      // walls that run the same way as the main front are fronts too; the others are flanks
      const same = main !== null && w.ax * main.ax + w.az * main.az > 0.8;
      houseFront(s, f, w, w === main || same || (w.setback > 1.2 && w.L < 9.5 && w.civic > 0));
    } else if (w.use === "rear" || w.use === "alley") houseBack(s, f, w);
    else if (w.use === "side") houseSide(s, f, w);
    else blank(k, f, look.back, w.g0, w.g1, p.eave);
  }
  if (p.g.m) { m.style(MAT.panel, [190, 190, 186], { rand: p.rand, extra: 1 }); lid(m, rings, p.base, -1, 0.6); }

  /* roofs */
  const top = p.base + p.h, modern = st === STYLE.condo || st === STYLE.modernLow || (p.g.y > 2000 && p.rand < 0.6), first = main ?? p.walls.reduce((a, w) => (w.L > a.L ? w : a));
  if (p.roof === "gable") {
    const g = gable(rings[0], p.rx, p.rz, p.base + p.eave, 1.15, p.h - p.eave);
    gableRoof(m, rings, g, st === STYLE.shed ? { mat: MAT.metalSheet, rgb: [176, 178, 178] } : { mat: MAT.metalSheet, rgb: [206, 210, 212] }, look.back, p.rand);
    if (st === STYLE.oldMontreal) oldRoof(s, m, g, face(first));
    return;
  }
  let roof: FlatRoof;
  if (lean) {
    const r = rings[0], e = p.base + p.eave;
    m.style(MAT.slate, look.slate ?? SLATE, { rand: p.rand });
    skirt(m, r, e, lean.top, top, 0.9, 1, (q) => lean.front[q]);
    // the other walls carry on upwards; backs already went the whole way
    m.style(look.back.mat, look.back.rgb, { rand: p.rand });
    skirt(m, r, e, lean.top, top, 1, 1, (q) => !lean.front[q] && !isBack(p, r, q));
    roof = flatRoof(k, m, [lean.top, ...rings.slice(1)], top, 0.12, { w: 0.18 });
    for (const w of fronts) if (w.L > 3) mansardFront(s, face(w), w);
  } else roof = flatRoof(k, m, rings, top, Math.min(p.parapet * 0.6, 0.9), { roof: modern ? { mat: MAT.gravel, rgb: [236, 236, 236] } : undefined, w: p.h > 20 ? 0.4 : 0.24, cope: DOMESTIC.has(st) || st === STYLE.shed ? undefined : { mat: MAT.concrete, rgb: [214, 212, 206] } });
  if (kin && kin.cover(p.cx, p.cz) - (p.g.m ?? 0) / 100 > p.h) return;
  if (st !== STYLE.shed && p.area > 24) roofThings(k, face(first), roof, { kind: DOMESTIC.has(st) || p.area < 200 ? "house" : "block" });
  if (p.area > 380 && p.n > 4 && (!kin || kin.lead.i === p.g.i && kin.lead.h === p.g.h)) penthouse(s, face(first), roof.y - p.base);
  if (st === STYLE.industrial && p.area > 500 && p.n > 2 && p.rand < 0.5) waterTank(s, face(first), roof.y - p.base);
}

const isBack = (p: Plan, r: Ring, k: number): boolean => {
  const a = r[k], c = r[(k + 1) % r.length], x = (a[0] + c[0]) / 2, z = (a[1] + c[1]) / 2;
  return p.walls.some((w) => (w.use === "rear" || w.use === "alley") && Math.abs((x - w.x0) * -w.az + (z - w.z0) * w.ax) < 0.06 && Math.hypot(x - w.x0 - (w.ax * w.L) / 2, z - w.z0 - (w.az * w.L) / 2) <= w.L / 2 + 0.05);
};

/** dormers in the slates, or the small gable of a false mansard; iron cresting along the ridge */
function mansardFront(s: Site, f: Face, w: Wall): void {
  const { p, k } = s, { look, rnd } = p, y = p.eave, back = p.roof === "mansard" ? 0.95 : 0.5;
  f.m.style(MAT.metalPaint, look.cornice, { rand: p.rand }); f.box(back * 0.2, w.L - back * 0.2, p.h - 0.06, p.h + 0.12, -back - 0.1, -back + 0.07, "ftk");
  if (p.roof === "mansard") {
    const n = Math.max(1, Math.round(w.L / 2.7)), round = rnd() < 0.5;
    for (let i = 0; i < n; i++) {
      const c = (w.L * (i + 0.5)) / n, h = Math.min(0.62, w.L / n / 3), y0 = y + 0.25, y1 = Math.min(p.h - 0.35, y0 + 1.75), d = -0.06;
      f.m.style(MAT.woodPaint, look.trim, { rand: p.rand });
      f.box(c - h - 0.14, c - h, y0 - 0.1, y1, d - back, d, "fl").box(c + h, c + h + 0.14, y0 - 0.1, y1, d - back, d, "fr").rect(c - h, c + h, y0 - 0.1, y0, d);
      const F = f.sub(0, d, 0, w.L);
      opening(k, F, { mat: MAT.woodPaint, rgb: look.trim }, { t: "win", l0: c - h, l1: c + h, y0, y1: y1 - 0.05, recess: 0.1, sash: SASH.hung, home: (p.home + p.n * 5) & 63, room: i & 3 });
      f.m.style(MAT.woodPaint, look.trim, { rand: p.rand });
      const W = h + 0.26, up = round ? 0.36 : 0.5, N = round ? 6 : 2, P = (j: number): [number, number] => { const t = j / N; return [c - W + 2 * W * t, y1 + (round ? Math.sin(Math.PI * t) : 1 - Math.abs(2 * t - 1)) * up]; };
      f.box(c - W, c + W, y1 - 0.08, y1 + 0.02, d, d + 0.12, "fblr");
      for (let j = 0; j < N; j++) {
        const [a, ya] = P(j), [z, yz] = P(j + 1);
        f.m.style(MAT.woodPaint, look.trim); f.tri3([c, y1, d + 0.04], [z, yz, d + 0.04], [a, ya, d + 0.04]);
        f.m.style(MAT.metalSheet, [150, 154, 158], { rand: p.rand }); f.quad([a, ya + 0.02, d + 0.14], [z, yz + 0.02, d + 0.14], [z, yz + 0.02, d - back], [a, ya + 0.02, d - back]);
        f.m.style(MAT.woodPaint, look.trim); f.quad([z, yz - 0.06, d + 0.14], [z, yz + 0.02, d + 0.14], [a, ya + 0.02, d + 0.14], [a, ya - 0.06, d + 0.14]).quad([a, ya - 0.06, d + 0.14], [z, yz - 0.06, d + 0.14], [z, yz + 0.02, d + 0.14], [a, ya + 0.02, d + 0.14]);
      }
    }
    if (rnd() < 0.5) k.iron.panel(f, back, -back, p.h + 0.12, w.L - back, -back, p.h + 0.12, 0.42, IRON.crest, look.iron);
  } else {
    // a little gable breaks the slates in the middle of each house
    const n = Math.max(1, Math.round(w.L / 7.6)), tower = rnd() < 0.4;
    for (let i = 0; i < n; i++) {
      const c = (w.L * (i + 0.5)) / n, W = tower ? 0.9 : 1.3, top = p.h + (tower ? 1.5 : 0.55);
      f.m.style(MAT.woodPaint, look.cornice, { rand: p.rand });
      f.tri3([c - W, y, 0.1], [c + W, y, 0.1], [c, top, 0.02]);
      f.m.style(MAT.slate, look.slate ?? SLATE, { rand: p.rand });
      f.quad([c - W - 0.1, y, 0.2], [c, top + 0.1, 0.1], [c, top + 0.1, -back - 0.5], [c - W - 0.1, y, -back]).quad([c, top + 0.1, 0.1], [c + W + 0.1, y, 0.2], [c + W + 0.1, y, -back], [c, top + 0.1, -back - 0.5]);
      f.m.style(MAT.woodPaint, look.trim); f.box(c - 0.03, c + 0.03, top, top + 0.55, -0.05, 0.01, "fklrt");
    }
  }
}

/** stone gables with chimneys at both ends, and dormers on the tin */
function oldRoof(s: Site, m: MeshWriter, g: ReturnType<typeof gable>, f: Face): void {
  const { p, k } = s, { look } = p, y = g.ridge - p.base, dr = -((g.px - f.ox) * f.nx + (g.pz - f.oz) * f.nz), pitch = (g.ridge - g.eave) / (dr || 1);
  if (dr < 1.5) return;
  for (const e of [0, 1]) {
    const l0 = e ? f.L - 0.55 : 0, l1 = e ? f.L : 0.55;
    f.set(look.back);
    f.box(l0, l1, y - 1.2, y + 1.5, -dr - 0.9, -dr + 0.9, "fklr"); f.set(look.stone).box(l0 - 0.06, l1 + 0.06, y + 1.5, y + 1.66, -dr - 0.96, -dr + 0.96, "fklrtb");
    m.style(MAT.brickRed, [225, 160, 130]); for (const d of [-0.45, 0.45]) f.box((l0 + l1) / 2 - 0.12, (l0 + l1) / 2 + 0.12, y + 1.66, y + 2.05, -dr + d - 0.12, -dr + d + 0.12, "fklrt");
    // the fire wall stands a hand above the tin
    f.set(look.back).quad([l0, p.eave + 0.35, 0.05], [l1, p.eave + 0.35, 0.05], [l1, y + 0.35, -dr], [l0, y + 0.35, -dr]).box(l0, l1, p.eave - 0.5, p.eave + 0.35, 0, 0.05, "flrb");
    f.quad([e ? l0 : l1, p.eave - 0.3, 0.05], [e ? l0 : l1, y - 0.3, -dr], [e ? l0 : l1, y + 0.35, -dr], [e ? l0 : l1, p.eave + 0.35, 0.05]).quad([e ? l0 : l1, p.eave + 0.35, 0.05], [e ? l0 : l1, y + 0.35, -dr], [e ? l0 : l1, y - 0.3, -dr], [e ? l0 : l1, p.eave - 0.3, 0.05]);
  }
  const n = Math.floor((f.L - 1.6) / 2.6);
  if (y - p.eave < 2.2) return;
  for (let i = 0; i < n; i++) {
    const c = 0.8 + ((f.L - 1.6) * (i + 0.5)) / n, d = -0.75, y0 = p.eave + 0.75 * pitch + 0.02, y1 = y0 + 1.15, back = -(y1 - p.eave) / pitch - 0.1, r0 = y1 + 0.42, rb = -(r0 - p.eave) / pitch - 0.1;
    m.style(MAT.woodPaint, look.trim); f.box(c - 0.55, c + 0.55, y0 - 0.1, y1, back, d, "flr");
    opening(k, f.sub(0, d + 0.02, 0, f.L), { mat: MAT.woodPaint, rgb: look.trim }, { t: "win", l0: c - 0.36, l1: c + 0.36, y0: y0 + 0.08, y1: y1 - 0.06, recess: 0.02, sash: SASH.small, home: p.home, room: i & 3 });
    m.style(MAT.woodPaint, look.trim); f.tri3([c - 0.55, y1, d], [c + 0.55, y1, d], [c, r0, d]);
    m.style(MAT.metalSheet, [206, 210, 212], { rand: p.rand });
    f.quad([c - 0.66, y1 - 0.08, d + 0.12], [c, r0 + 0.03, d + 0.12], [c, r0 + 0.03, rb], [c - 0.66, y1 - 0.08, back]).quad([c, r0 + 0.03, d + 0.12], [c + 0.66, y1 - 0.08, d + 0.12], [c + 0.66, y1 - 0.08, back], [c, r0 + 0.03, rb]);
  }
}

function penthouse(s: Site, f: Face, y: number): void {
  const { p } = s, S = Math.min(16, Math.sqrt(p.area) * 0.36), l = (p.cx - f.ox) * f.ax + (p.cz - f.oz) * f.az, d = (p.cx - f.ox) * f.nx + (p.cz - f.oz) * f.nz, H = p.n > 12 ? 5 : 3.2, h = S / 2;
  f.set({ mat: p.g.s === STYLE.towerGlass ? MAT.metalSheet : p.look.back.mat, rgb: p.g.s === STYLE.towerGlass ? [150, 154, 158] : p.look.back.rgb });
  f.box(l - h, l + h, y, y + H, d - h * 0.7, d + h * 0.7, "fklr", 1, 0.7);
  f.m.style(MAT.roofTar, [235, 235, 235]); f.flat(l - h, l + h, d - h * 0.7, d + h * 0.7, y + H);
  f.m.style(MAT.metalPaint, [92, 96, 100]);
  for (const e of [-1, 1]) { const D = d + e * (h * 0.7 + 0.02); for (let i = 0; i < 6; i++) { const q = y + H * 0.45 + i * 0.22; f.box(l - h * 0.6, l + h * 0.6, q, q + 0.12, D - 0.03, D + 0.03, "fkt"); } }
  if (p.n > 12) { f.m.style(MAT.metalPaint, [180, 60, 50]); f.box(l - 0.08, l + 0.08, y + H, y + H + 6, d - 0.08, d + 0.08, "fklr"); }
}
function waterTank(s: Site, f: Face, y: number): void {
  const { p } = s, l = (p.cx - f.ox) * f.ax + (p.cz - f.oz) * f.az + 7, d = (p.cx - f.ox) * f.nx + (p.cz - f.oz) * f.nz, R = 2, N = 12, c: RGB = [186, 176, 164];
  f.m.style(MAT.metalPaint, [70, 62, 56]);
  for (const a of [-1, 1]) for (const e of [-1, 1]) f.box(l + a * 1.3 - 0.1, l + a * 1.3 + 0.1, y, y + 4, d + e * 1.3 - 0.1, d + e * 1.3 + 0.1, "fklr");
  f.box(l - 1.9, l + 1.9, y + 3.9, y + 4.1, d - 1.9, d + 1.9, "fklrtb");
  const P = (i: number, r: number, h: number) => { const a = (-i / N) * Math.PI * 2; return [l + Math.cos(a) * r, h, d + Math.sin(a) * r]; };
  for (let i = 0; i < N; i++) {
    f.m.style(MAT.wood, c, { rand: p.rand }); f.quad(P(i, R, y + 4.1), P(i + 1, R, y + 4.1), P(i + 1, R * 0.96, y + 7.6), P(i, R * 0.96, y + 7.6));
    f.m.style(MAT.metalSheet, [120, 116, 110]); f.tri3(P(i, R + 0.15, y + 7.5), P(i + 1, R + 0.15, y + 7.5), [l, y + 9, d]);
  }
}
