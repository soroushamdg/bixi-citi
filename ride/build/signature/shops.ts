/** Delis, bagel ovens, lunch counters and cafés. */
import { MAT, type RGB } from "../../core/mesh";
import type { Face, Sty } from "../bld/face";
import type { Site } from "../bld/houses";
import type { Plan } from "../bld/plan";
import { cornice, SASH } from "../bld/wall";
import { awning, bar, bench, BLACK, board, CREAM, disc, glow, goosenecks, ground, lathe, paint, say, spread, STEEL, street, upper, WHITE, type Entry } from "./parts";

const wood = (rgb: RGB): Sty => ({ mat: MAT.woodPaint, rgb });
const brick = (rgb: RGB, mat: Sty["mat"] = MAT.brickRed): Sty => ({ mat, rgb });
const house = (p: Plan, n: number, h: number, front: Sty, trim: RGB) => {
  p.n = n; p.h = p.eave = h; p.roof = "flat"; p.plinth = 0.17; p.fh = (h - 0.17 - p.parapet) / n; p.shops = true;
  p.look.front = front; p.look.trim = trim; p.look.cornice = trim; p.look.sash = undefined;
};
/** the board over a shopfront: a shallow box with a lip */
function fascia(f: Face, l0: number, l1: number, y0: number, y1: number, c: RGB, d = 0.16): void {
  paint(f, c).box(l0, l1, y0, y1, 0, d, "ftblr"); paint(f, [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8]).box(l0 - 0.03, l1 + 0.03, y1, y1 + 0.07, 0, d + 0.06, "ftblr");
}
/** posts with a belt between them, for the line at the door */
function queue(s: Site, f: Face, l0: number, l1: number, d: number, g: (l: number) => number, n: number): void {
  for (let i = 0; i < n; i++) {
    const l = l0 + ((l1 - l0) * i) / (n - 1), y = g(l);
    paint(f, STEEL, MAT.metalPaint); lathe(f, l, d, [[0.16, y], [0.16, y + 0.03], [0.03, y + 0.06], [0.03, y + 0.94], [0.045, y + 0.96], [0.045, y + 1.02], [0, y + 1.04]], 8);
    if (i) { const p = l0 + ((l1 - l0) * (i - 1)) / (n - 1); paint(f, [150, 34, 34], MAT.metalPaint).box(p, l, g((p + l) / 2) + 0.84, g((p + l) / 2) + 0.9, d - 0.006, d + 0.006, "fkt"); }
    s.b.cir(f.X(l, d), f.Z(l, d), 0.12, f.base + y + 1);
  }
}

/* ---------- Schwartz's, 3895 Saint-Laurent ---------- */
/** a side of smoked meat, dark with pepper */
const brisket = (f: Face, l: number, y: number, d: number, r: number) => { paint(f, STEEL, MAT.metalPaint); bar(f, [l, y + r * 2.5, d], [l, y + r * 4.2, d], 0.008, 4); f.m.style(MAT.soil, [196, 92, 64]); lathe(f, l, d, [[0, y], [r * 0.75, y + r * 0.35], [r, y + r * 1.1], [r * 0.8, y + r * 2], [0, y + r * 2.6]], 7, true); };
const jar = (f: Face, l: number, y: number, d: number, c: RGB) => { f.m.style(MAT.plain, c); lathe(f, l, d, [[0.085, y], [0.09, y + 0.2], [0.06, y + 0.25]], 7); paint(f, [214, 176, 60], MAT.metalPaint); lathe(f, l, d, [[0.066, y + 0.245], [0.066, y + 0.28], [0, y + 0.281]], 7); };
const schwartz: Entry = [148615595, {
  tune: (p) => house(p, 3, 10.6, brick([222, 214, 206], MAT.brickBrown), [236, 232, 222]),
  front(s, f, w) {
    if (w.use !== "front" || w.L < 5) return false;
    const L = w.L, g = ground(w), { k, b } = s, y = Math.max(w.g0, w.g1), T = y + 2.95, frame: RGB = [112, 30, 28];
    upper(s, f, w, T, [{ y0: y + 4.75, y1: y + 6.6, at: spread(3, 0.3, L - 0.3), w: 1.0, to: y + 7.1 }, { y0: y + 7.75, y1: y + 9.35, at: spread(3, 0.3, L - 0.3), w: 1.0, to: s.p.h }]);
    street(f, 0.06, L - 0.06, {
      top: T, frame, base: wood([228, 222, 208]), trade: "butcher", g, seed: 0.3,
      parts: [
        { t: "pier", w: 0.25 }, { t: "glass", w: 2.75, bulk: 0.62, panes: 2, trade: "restaurant", dress(F, a, z, y0, y1) {
          // the window everyone photographs: meat on hooks, jars of red peppers on the sill
          paint(F, STEEL, MAT.metalPaint); bar(F, [a + 0.1, y1 - 0.24, 0.02], [z - 0.1, y1 - 0.24, 0.02], 0.012, 4);
          for (let i = 0; i < 7; i++) brisket(F, a + 0.3 + i * ((z - a - 0.6) / 6), y1 - 0.92 + (i % 2) * 0.05, 0.02, 0.13);
          for (let i = 0; i < 11; i++) jar(F, a + 0.18 + i * ((z - a - 0.36) / 10), y0 + 0.02 + 0.045, 0.01, i % 3 === 1 ? [196, 178, 74] : [190, 36, 28]);
        } },
        { t: "pier", w: 0.14, sty: wood(frame) }, { t: "door", w: 1, color: frame, deep: 0.55 }, { t: "pier", w: 0.14, sty: wood(frame) }, { t: "glass", w: 1.7, bulk: 0.62, panes: 1 }, { t: "pier", w: 0.25 },
      ],
    });
    fascia(f, 0.04, L - 0.04, T, T + 1.28, [246, 243, 234], 0.2);
    say(k, f, "CHARCUTERIE HÉBRAÏQUE DE MONTRÉAL", 0.25, T + 0.99, 0.206, L - 0.5, 0.25, { style: 0, ink: [32, 32, 36], board: [246, 243, 234], night: 0.08 });
    say(k, f, "Schwartz's", 0.7, T + 0.27, 0.206, L - 1.4, 0.74, { style: 1, ink: [186, 26, 26], board: [246, 243, 234], night: 0.3 });
    say(k, f, "MONTREAL HEBREW DELICATESSEN", 0.25, T + 0.03, 0.206, L - 0.5, 0.25, { style: 0, ink: [32, 32, 36], board: [246, 243, 234], night: 0.08 });
    // red neon in the small window
    say(k, f.fine, "SMOKED MEAT", L - 1.8, y + 1.75, -0.03, 1.35, 0.3, { style: 3, ink: [255, 74, 52], board: [36, 18, 20], night: 1 });
    goosenecks(f, 0.2, L - 0.2, T + 1.36, 3);
    f.set(s.p.look.stone).box(0, L, y + 6.98, y + 7.1, 0, 0.05, "ftb");
    cornice(k, f, "bracket", 0, L, s.p.h, { h: 0.7 });
    queue(s, f, L * 0.62, L + 3.6, 1.15, (l) => g(Math.min(l, L)), 5);
    b.lamp(f.X(1.6, 0.6), f.base + y + 2.4, f.Z(1.6, 0.6), [0.7, 0.57, 0.41], 6);
    return true;
  },
  far(_b, _m, p, face) { for (const w of p.walls) if (w.use === "front" && w.L > 5) board(face(w), 0.04, w.L - 0.04, Math.max(w.g0, w.g1) + 2.95, Math.max(w.g0, w.g1) + 4.25, [240, 226, 214], 0.36); return false; },
}];

/* ---------- the two bagel ovens ---------- */
function bagel(f: Face, l: number, y: number, d: number, r: number): void {
  const N = 7, q = r * 0.42, P = (i: number, j: number) => { const a = (-i / N) * Math.PI * 2, t = (j / 3) * Math.PI, R = r - Math.cos(t) * q * 0.95; return [l + Math.cos(a) * R, y + Math.sin(t) * q, d + Math.sin(a) * R]; };
  for (let i = 0; i < N; i++) for (let j = 0; j < 3; j++) f.quad(P(i, j), P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), j === 0 ? 0.6 : 1);
}
/** the bakery behind the glass: a brick oven with fire in it, the long wooden peel, the chute full of bagels */
function ovenRoom(s: Site, warm: RGB) {
  return (f: Face, l0: number, l1: number, floor: number, head: number) => {
    const F = f.fine, D = -3.3, W = l1 - l0, c = l0 + W * 0.56, R = Math.min(1.15, W * 0.42), H = Math.min(2.5, head - floor);
    f.m.style(MAT.tiles, [196, 190, 178]).shade(0.7); f.flat(l0, l1, D, -0.1, floor, 1, 0.55, 0.8);
    glow(f, warm, 4).side(l0, D, -0.12, floor, head, 1).side(l1, D, -0.12, floor, head, -1).rect(l0, l1, floor, head, D);
    glow(f, [warm[0] * 0.8, warm[1] * 0.8, warm[2] * 0.8], 3).flat(l0, l1, D, -0.12, head, -1);
    for (const d of [-1, -2.3]) glow(F, [255, 238, 206], 18).box(l0 + W * 0.15, l1 - W * 0.15, head - 0.09, head - 0.03, d - 0.08, d + 0.08, "fbklr");
    // the oven: soot over the mouth, embers to the left where the wood burns
    f.m.style(MAT.brickRed, [255, 240, 226], { rand: 0.3 }); f.box(c - R, c + R, floor, floor + H, D, D + 1, "flrt", 1, 0.8);
    paint(F, [34, 26, 24], MAT.plain); disc(F, c, floor + 1.05, D + 1.012, 0.74, 12, 0, 0.5, 0.78);
    glow(F, [255, 122, 34], 32); disc(F, c, floor + 1.07, D + 1.022, 0.6, 12, 0, 0.5, 0.46);
    glow(F, [255, 214, 110], 55); disc(F, c - 0.24, floor + 1.08, D + 1.03, 0.26, 9, 0, 0.5, 0.3);
    F.m.style(MAT.brickRed, [214, 190, 180]); f.box(c - 0.85, c + 0.85, floor + 0.93, floor + 1.05, D + 1, D + 1.16, "ftlrb");
    f.m.style(MAT.wood, [206, 172, 128]); bar(f, [c + 0.1, floor + 1.12, D + 1.1], [c + 0.55, floor + 1.18, -0.95], 0.028, 5); f.box(c - 0.02, c + 0.2, floor + 1.1, floor + 1.125, D + 0.9, D + 1.9, "ftklr");
    // counter with its sloping chute
    f.m.style(MAT.wood, [188, 150, 106], { rand: 0.6 }); f.box(l0 + 0.15, l1 - 0.15, floor, floor + 0.86, -1.05, -0.4, "ftlrk", 1, 0.7);
    const n = Math.max(4, Math.floor((W - 0.6) / 0.17));
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { F.m.style(MAT.plain, (i * 7 + j * 3) % 5 < 2 ? [206, 146, 78] : [222, 172, 104]); bagel(F, l0 + 0.36 + i * 0.17 + (j % 2) * 0.05, floor + 0.88 + (2 - j) * 0.05 + ((i * 5 + j) % 3) * 0.02, -0.92 + j * 0.17, 0.072); }
    // firewood stacked against the wall
    f.m.style(MAT.wood, [214, 190, 160]); for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) f.box(l0 + 0.08, l0 + 0.5, floor + j * 0.15 + 0.02, floor + j * 0.15 + 0.14, D + 1.15 + i * 0.17, D + 1.29 + i * 0.17, "ftr", 0.85);
    s.b.lamp(f.X(c, 0.4), f.base + floor + 1.6, f.Z(c, 0.4), [0.7, 0.45, 0.23], 7);
  };
}
/** split logs in a rack on the sidewalk */
function logs(f: Face, l0: number, l1: number, y: number, d: number): void {
  const F = f.fine, r = 0.075, n = Math.floor((l1 - l0) / (r * 2));
  paint(f, BLACK, MAT.metalPaint); for (const l of [l0 - 0.05, l1]) f.box(l, l + 0.05, y - 0.1, y + 1.05, d, d + 0.4, "fklrt");
  for (let j = 0; j < 7; j++) for (let i = 0; i < n - (j % 2); i++) { const l = l0 + r + i * r * 2 + (j % 2) * r; F.m.style(MAT.wood, [232, 206, 170], { rand: ((i * 13 + j * 29) % 17) / 17 }).shade(0.95); disc(F, l, y + 0.08 + r + j * r * 1.72, d + 0.38, r * 0.95, 6); }
  f.m.style(MAT.wood, [120, 104, 90]); f.box(l0, l1, y + 0.05, y + 0.08 + 7 * r * 1.72, d + 0.02, d + 0.36, "ftlr", 0.7);
}
const stViateur: Entry = [186572492, {
  tune: (p) => house(p, 2, 7.6, brick([222, 226, 230]), [238, 234, 224]),
  front(s, f, w) {
    if (w.use !== "front") return false;
    const L = w.L, g = ground(w), { k, b } = s, y = Math.max(w.g0, w.g1), T = y + 2.85, frame: RGB = [236, 232, 222], red: RGB = [176, 30, 32];
    upper(s, f, w, T, [{ y0: y + 4.75, y1: y + 6.35, at: spread(3, 0.3, L - 0.3), w: 1.3, sash: SASH.hung, to: s.p.h }]);
    street(f, 0.06, L - 0.06, {
      top: T, frame, base: brick([222, 226, 230]), trade: "bagel", g, transom: false,
      parts: [{ t: "pier", w: 0.35 }, { t: "room", w: 3.9, bulk: 0.7, panes: 3, fill: ovenRoom(s, [255, 226, 180]) }, { t: "pier", w: 0.25 }, { t: "door", w: 1.05, color: red, deep: 0.35 }, { t: "pier", w: 0.25 }, { t: "glass", w: 2.5, bulk: 0.7, panes: 2 }, { t: "pier", w: 0.35 }],
    });
    fascia(f, 0.12, L - 0.12, T + 0.02, T + 1.28, [250, 246, 232], 0.22);
    say(k, f, "ST-VIATEUR BAGEL SHOP", 0.3, T + 0.5, 0.226, L - 0.6, 0.68, { style: 3, ink: red, board: [250, 246, 232], night: 0.95 });
    say(k, f, "LA MAISON DU BAGEL", 1.4, T + 0.12, 0.226, L - 2.8, 0.32, { style: 0, ink: [34, 52, 110], board: [250, 246, 232], night: 0.08 });
    say(k, f.fine, "OUVERT 24 HEURES", L - 2.6, y + 2.2, -0.03, 1.7, 0.3, { style: 3, ink: [255, 92, 60], board: [30, 26, 34], night: 1 });
    cornice(k, f, "brick", 0, L, s.p.h - 0.04); f.set(s.p.look.stone).box(-0.02, L + 0.02, s.p.h - 0.02, s.p.h + 0.1, -0.28, 0.06, "ftkblr");
    bench(b, f, L - 2.7, L - 0.7, g(L - 1.5), 0.28);
    return true;
  },
  far(_b, _m, p, face) { for (const w of p.walls) if (w.use === "front") board(face(w), 0.12, w.L - 0.12, Math.max(w.g0, w.g1) + 2.9, Math.max(w.g0, w.g1) + 4.15, [244, 222, 206], 0.36); return false; },
}];
const fairmount: Entry = [1728367547, {
  tune: (p) => house(p, 2, 7.3, brick([240, 240, 236], MAT.brickBuff), [150, 38, 34]),
  front(s, f, w) {
    if (w.use !== "front") return false;
    const L = w.L, g = ground(w), { k, b } = s, y = Math.max(w.g0, w.g1), T = y + 2.75, red: RGB = [158, 30, 32];
    s.p.look.sash = [240, 236, 226];
    upper(s, f, w, T, [{ y0: y + 4.6, y1: y + 6.15, at: [L * 0.2, L * 0.5, L * 0.8], w: 1.25, sash: SASH.slider, to: s.p.h }]);
    street(f, 0.06, L - 0.06, {
      top: T, frame: [238, 234, 226], base: brick([240, 240, 236], MAT.brickBuff), trade: "bagel", g, transom: false, seed: 0.7,
      parts: [{ t: "pier", w: 0.4 }, { t: "glass", w: 1.9, bulk: 0.95, panes: 2 }, { t: "pier", w: 0.35 }, { t: "door", w: 1.1, color: red, deep: 0.25 }, { t: "pier", w: 0.35 }, { t: "room", w: 3.6, bulk: 0.95, panes: 3, fill: ovenRoom(s, [255, 220, 168]) }, { t: "pier", w: 0.4 }],
    });
    fascia(f, 0.3, L - 0.3, T + 0.1, T + 1.2, red, 0.18);
    say(k, f, "FAIRMOUNT BAGEL", 0.45, T + 0.42, 0.186, L - 0.9, 0.7, { style: 3, ink: [252, 244, 222], board: red, night: 0.9 });
    say(k, f, "DEPUIS 1919", 2.8, T + 0.14, 0.186, L - 5.6, 0.27, { style: 5, ink: [246, 206, 110], board: red, night: 0.08 });
    awning(f, 0.4, L - 0.4, y + 2.28, T + 0.04, 0.85, red, [246, 240, 224], 0.18);
    f.set(s.p.look.stone).box(-0.02, L + 0.02, s.p.h - 0.02, s.p.h + 0.1, -0.28, 0.06, "ftkblr"); cornice(k, f, "brick", 0, L, s.p.h - 0.04);
    // the bench everybody eats the first one on, and the line for the next
    bench(b, f, 0.5, 2.5, g(1.5), 0.2); logs(f, L - 2.1, L - 0.5, g(L - 1.3), 0.12);
    queue(s, f, 2.9, 6.2, 1.25, g, 4);
    return true;
  },
  far(_b, _m, p, face) { for (const w of p.walls) if (w.use === "front") board(face(w), 0.3, w.L - 0.3, Math.max(w.g0, w.g1) + 2.4, Math.max(w.g0, w.g1) + 3.95, [158, 40, 38], 0.4); return false; },
}];

/* ---------- Wilensky's, on its corner of Clark ---------- */
const wilensky: Entry = [588988144, {
  tune(p) { house(p, 3, 10.7, brick([214, 222, 226]), [226, 224, 206]); p.look.cornice = [92, 116, 100]; },
  front(s, f, w) {
    if (w.use !== "front") return false;
    const L = w.L, g = ground(w), { k, b } = s, y = Math.max(...s.p.walls.filter((q) => q.use === "front").map((q) => Math.max(q.g0, q.g1))), T = y + 2.8, green: RGB = [122, 146, 122], corner = L < 3, avenue = Math.abs(L - 9.2) < 0.6;
    const n = corner ? 1 : avenue ? 4 : 3, at = spread(n, 0.3, L - 0.3);
    upper(s, f, w, T, [{ y0: y + 4.5, y1: y + 6.35, at, w: 1.02, arch: 0.13, head: 2, to: y + 7.1 }, { y0: y + 7.7, y1: y + 9.35, at, w: 1.02, arch: 0.13, head: 2, to: s.p.h }], undefined, corner ? 0 : 0.06);
    street(f, corner ? 0 : 0.06, corner ? L : L - 0.06, {
      top: T, frame: [232, 230, 214], base: wood(green), trade: "fastfood", g, seed: 0.52,
      parts: corner ? [{ t: "pier", w: 0.4 }, { t: "door", w: 1.05, color: green, deep: 0.2 }, { t: "pier", w: 0.4 }]
        : avenue ? [{ t: "pier", w: 0.3 }, { t: "door", w: 1, color: [96, 60, 40], deep: 0.15, trade: "vacant" }, { t: "pier", w: 0.5 }, { t: "glass", w: 2.9, bulk: 0.7, panes: 2 }, { t: "pier", w: 0.3 }, { t: "glass", w: 2.9, bulk: 0.7, panes: 2 }, { t: "pier", w: 0.35 }]
          : [{ t: "pier", w: 0.35 }, { t: "glass", w: 2.7, bulk: 0.7, panes: 2 }, { t: "pier", w: 0.3 }, { t: "glass", w: 2.7, bulk: 0.7, panes: 2 }, { t: "pier", w: 0.4 }],
    });
    fascia(f, corner ? 0 : 0.04, corner ? L : L - 0.04, T, T + 0.98, CREAM, 0.14);
    const ink: RGB = [34, 60, 48], N = 0.45;
    if (corner) say(k, f, "WILENSKY'S", 0.1, T + 0.3, 0.146, L - 0.2, 0.42, { style: 3, ink, board: CREAM, night: N });
    else { const c = avenue ? L * 0.56 : L / 2, W = Math.min(3, L * 0.42); say(k, f, "WILENSKY'S", c - W, T + 0.2, 0.146, W, 0.62, { style: 3, ink, board: CREAM, night: N }); say(k, f, "LIGHT LUNCH", c + 0.05, T + 0.2, 0.146, W, 0.62, { style: 3, ink: [168, 36, 34], board: CREAM, night: N }); }
    if (!corner) {
      bench(b, f, L * 0.55, L * 0.55 + 1.7, g(L * 0.6), 0.16, [150, 118, 84], false);
      // the counter stools, seen over the sill
      const F = f.fine, a = avenue ? 2.1 : 0.5;
      for (let i = 0; i < 5; i++) { paint(F, [150, 42, 38], MAT.metalPaint); lathe(F, a + i * 0.55, -0.1, [[0.02, y + 0.76], [0.02, y + 0.98], [0.15, y + 1], [0.15, y + 1.07], [0, y + 1.08]], 8); }
    }
    cornice(k, f, "bracket", corner ? -0.1 : 0, corner ? L + 0.1 : L, s.p.h, { caps: "", h: 0.8 });
    if (corner) b.lamp(f.X(L / 2, 0.6), f.base + y + 2.4, f.Z(L / 2, 0.6), [0.7, 0.6, 0.47], 6);
    return true;
  },
  far(_b, _m, p, face) { for (const w of p.walls) if (w.use === "front") board(face(w), 0, w.L, Math.max(w.g0, w.g1) + 2.8, Math.max(w.g0, w.g1) + 3.8, CREAM, 0.16); return false; },
}];

/* ---------- Beautys: one shop in a ten-storey block ---------- */
const BLUE: RGB = [28, 74, 146];
const beautys: Entry = [827173336, {
  shop(b, k, f, sh, l0, l1, top, g) {
    if (sh.index !== 0) return false;
    const y = Math.max(g(l0), g(l1)), T = Math.min(top - 0.85, y + 2.9);
    street(f, l0, l1, {
      top: T, frame: [214, 218, 220], base: { mat: MAT.tiles, rgb: [226, 232, 238] }, trade: "restaurant", g, seed: 0.21,
      parts: [{ t: "pier", w: 0.3 }, { t: "glass", w: 2.7, bulk: 0.6, panes: 2 }, { t: "pier", w: 0.12 }, { t: "door", w: 1.1, deep: 0.6, color: BLUE }, { t: "pier", w: 0.12 }, { t: "glass", w: 2.7, bulk: 0.6, panes: 2 }, { t: "pier", w: 0.3 }],
    });
    f.set({ mat: MAT.tiles, rgb: [226, 232, 238] }).rect(l0, l1, T, top, 0.02);
    awning(f, l0 + 0.15, l1 - 0.15, y + 2.45, T + 0.12, 1.1, BLUE, BLUE, 0.3);
    say(k, f, "DEPUIS 1942", (l0 + l1) / 2 - 1, y + 2.18, 1.106, 2, 0.24, { style: 5, ink: WHITE, board: BLUE, night: 0.2 });
    paint(f, BLUE).box(l0 + 0.9, l1 - 0.9, T + 0.2, top + 0.55, 0, 0.24, "ftblr");
    say(k, f, "Beautys", l0 + 1, T + 0.24, 0.246, l1 - l0 - 2, top + 0.5 - T - 0.24, { style: 2, ink: WHITE, board: BLUE, night: 1 });
    bench(b, f, l0 + 0.4, l0 + 2.5, g(l0 + 1.4), 0.12, [170, 130, 90]);
    return true;
  },
  far(_b, _m, p, face) { for (const w of p.walls) for (const q of w.shops) if (q.index === 0) board(face(w), q.at + 0.3, q.at + q.w - 0.3, 2.5, 4.4, BLUE, 0.5); return false; },
}];

/* ---------- La Banquise ---------- */
const banquise: Entry = [143394835, {
  tune(p) { house(p, 3, 10.4, brick([226, 230, 232]), [240, 188, 44]); p.look.cornice = [34, 92, 120]; },
  front(s, f, w) {
    if (!w.shops.length) return false;
    const L = w.L, g = ground(w), { k, b } = s, y = Math.max(w.g0, w.g1), T = y + 2.85, yellow: RGB = [244, 186, 40], at = spread(6, 0.3, L - 0.3), teal: RGB = [24, 110, 128];
    upper(s, f, w, T, [{ y0: y + 4.7, y1: y + 6.4, at, w: 1.15, to: y + 7.05 }, { y0: y + 7.65, y1: y + 9.15, at, w: 1.15, to: s.p.h }]);
    street(f, 0.06, L - 0.06, {
      top: T, frame: [214, 66, 34], base: wood(yellow), trade: "fastfood", g, seed: 0.64,
      parts: [{ t: "pier", w: 0.4 }, { t: "glass", w: 3, bulk: 0.7, panes: 3 }, { t: "pier", w: 0.4, sty: wood([214, 66, 34]) }, { t: "door", w: 1.9, leaves: 2, deep: 0.6, color: teal }, { t: "pier", w: 0.4, sty: wood([214, 66, 34]) }, { t: "glass", w: 3.4, bulk: 0.7, panes: 3 }, { t: "pier", w: 0.5, sty: wood([70, 142, 74]) }, { t: "glass", w: 2.6, bulk: 0.7, panes: 2 }, { t: "pier", w: 0.5, sty: wood(teal) }, { t: "door", w: 1, color: [214, 66, 34], trade: "vacant" }, { t: "pier", w: 0.4 }],
    });
    fascia(f, 0.1, L - 0.1, T, T + 1.35, teal, 0.2);
    const c = L * 0.42;
    say(k, f, "LA BANQUISE", c - 3.6, T + 0.16, 0.206, 7.2, 1.02, { style: 3, ink: [252, 206, 58], board: teal, night: 1 });
    say(k, f, "POUTINE", L - 3.9, T + 0.4, 0.206, 2.2, 0.55, { style: 4, ink: WHITE, board: teal, night: 0.9 });
    say(k, f.fine, "24 h", 1, y + 1.7, -0.03, 0.9, 0.5, { style: 3, ink: [255, 90, 50], board: [36, 22, 26], night: 1 });
    // each length of the painted sill has its own colour, like the planks of the terrace
    const P: RGB[] = [[214, 66, 34], yellow, [70, 142, 74], teal, [226, 118, 40], [122, 62, 120]], F = f.fine, room = Math.min(1.5, Math.max(1.2, w.setback));
    for (let i = 0; i < 34; i++) { const l = 7 + i * 0.2; if (l > L - 2) break; paint(f, P[(i * 5 + (i >> 2)) % 6]).box(l, l + 0.17, g(l) - 0.05, g(l) + 0.86 + (i % 3) * 0.05, room, room + 0.035, "fktlr"); }
    paint(F, [90, 70, 52]).box(7, L - 2, g(9) + 0.55, g(9) + 0.63, room - 0.05, room, "fkt");
    b.seg(f.X(7, room), f.Z(7, room), f.X(L - 2, room), f.Z(L - 2, room), f.base + y + 0.9);
    cornice(k, f, "bracket", 0, L, s.p.h, { h: 0.8 });
    b.lamp(f.X(c, 0.9), f.base + y + 2.7, f.Z(c, 0.9), [0.7, 0.55, 0.33], 8);
    return true;
  },
  far(_b, _m, p, face) { for (const w of p.walls) if (w.shops.length) { const y = Math.max(w.g0, w.g1); board(face(w), 0.1, w.L - 0.1, y + 2.85, y + 4.2, [70, 124, 116], 0.2); board(face(w), 0.1, w.L - 0.1, y, y + 0.7, [244, 186, 40], 0.06); } return false; },
}];

/* ---------- Café Olimpico ---------- */
const olimpico: Entry = [711860871, {
  tune(p) { house(p, 3, 10.9, brick([210, 220, 226]), [232, 228, 216]); p.look.back = brick([226, 230, 232], MAT.brickBrown); },
  front(s, f, w) {
    if (w.use !== "front") return false;
    const L = w.L, g = ground(w), { k, b } = s, y = Math.max(w.g0, w.g1), T = y + 2.95, navy: RGB = [24, 42, 84], at = spread(3, 0.3, L - 0.3);
    upper(s, f, w, T, [{ y0: y + 4.7, y1: y + 6.5, at, w: 1.15, to: y + 7.2 }, { y0: y + 7.8, y1: y + 9.5, at, w: 1.15, to: s.p.h }]);
    street(f, 0.06, L - 0.06, {
      top: T, frame: [40, 42, 46], base: wood(navy), trade: "cafe", g, seed: 0.83,
      parts: [{ t: "pier", w: 0.25 }, { t: "glass", w: 2.9, bulk: 0.55, panes: 3 }, { t: "pier", w: 0.12 }, { t: "door", w: 1.15, deep: 0.5, color: navy }, { t: "pier", w: 0.12 }, { t: "glass", w: 2.9, bulk: 0.55, panes: 3 }, { t: "pier", w: 0.25 }],
    });
    fascia(f, 0.05, L - 0.05, T, T + 1.02, navy, 0.16);
    say(k, f, "CAFÉ OLIMPICO", 0.7, T + 0.22, 0.166, L - 1.4, 0.68, { style: 5, ink: WHITE, board: navy, night: 0.85 });
    say(k, f, "ESPRESSO BAR", L / 2 - 1, T + 0.05, 0.166, 2, 0.17, { style: 0, ink: [214, 178, 96], board: navy, night: 0.08 });
    // a thin Italian tricolour under the board
    for (const [i, c] of ([[36, 128, 70], [240, 238, 230], [190, 40, 40]] as RGB[]).entries()) paint(f.fine, c).rect(0.05 + (i * (L - 0.1)) / 3, 0.05 + ((i + 1) * (L - 0.1)) / 3, T - 0.09, T - 0.01, 0.012);
    awning(f, 0.15, L - 0.15, y + 2.4, T - 0.1, 0.95, navy, navy, 0.2);
    bench(b, f, 0.35, 2.95, g(1.6), 0.12, [186, 144, 98]); bench(b, f, L - 2.95, L - 0.35, g(L - 1.6), 0.12, [186, 144, 98]);
    cornice(k, f, "bracket", 0, L, s.p.h, { h: 0.75 });
    b.lamp(f.X(L / 2, 0.8), f.base + y + 2.3, f.Z(L / 2, 0.8), [0.7, 0.59, 0.44], 7);
    return true;
  },
  far(_b, _m, p, face) { for (const w of p.walls) if (w.use === "front") board(face(w), 0.05, w.L - 0.05, Math.max(w.g0, w.g1) + 2.4, Math.max(w.g0, w.g1) + 3.95, [24, 42, 84], 0.3); return false; },
}];

export const SHOPS: Entry[] = [schwartz, stViateur, fairmount, wilensky, beautys, banquise, olimpico];
