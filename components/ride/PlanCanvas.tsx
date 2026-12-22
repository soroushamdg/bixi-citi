"use client";
/** Montréal drawn street by street, outwards from where the ride begins, as far as loading has come. */
import { useEffect, useRef } from "react";
import { GRID_BEARING, project } from "@/lib/geo";
import { loadPlan, type Plan } from "@/lib/ride/plan";
import { rideUI } from "@/lib/ride/store";

/** where the ride begins on the Plateau: the same point as START in ride/core/game.ts, which would pull three.js in here */
const [CX, CY] = project(45.52268, -73.57648);
/** as Montrealers draw it: "north" along Saint-Laurent points up */
const TURN = ((360 - GRID_BEARING) * Math.PI) / 180, C = Math.cos(TURN), S = Math.sin(TURN);

type Seg = { d: number; layer: 0 | 1 | 2; x0: number; y0: number; x1: number; y1: number };
let segs: Seg[] | undefined;
/** every street in short pieces, nearest first, so that the drawing can grow */
function pieces(plan: Plan): Seg[] {
  if (segs) return segs;
  const out: Seg[] = [];
  (["minor", "major", "bike"] as const).forEach((k, layer) => {
    for (const [l] of plan[k]) for (let i = 2; i < l.length; i += 2) {
      const ax = l[i - 2] - CX, ay = l[i - 1] - CY, dx = l[i] - CX - ax, dy = l[i + 1] - CY - ay, n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 160));
      for (let j = 0; j < n; j++) {
        const x0 = ax + (dx * j) / n, y0 = ay + (dy * j) / n, x1 = ax + (dx * (j + 1)) / n, y1 = ay + (dy * (j + 1)) / n;
        out.push({ d: Math.hypot((x0 + x1) / 2, (y0 + y1) / 2), layer: layer as 0 | 1 | 2, x0, y0, x1, y1 });
      }
    }
  });
  return (segs = out.sort((a, b) => a.d - b.d));
}

export function PlanCanvas({ still = false }: { still?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!, g = cv.getContext("2d");
    if (!g) return;
    let plan: Plan | null = null, off = false, raf = 0, last = 0, shown = 0, at = 0, w = 0, h = 0, k = 1, far = 1;
    const calm = still || matchMedia("(prefers-reduced-motion:reduce)").matches;

    /** paper, water and parks; the streets start over */
    const ground = () => {
      const dpr = Math.min(2, devicePixelRatio || 1);
      w = cv.clientWidth; h = cv.clientHeight;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      const tall = w < 720 && h > w, low = h < 520;
      // the start sits clear of the text; about 7 km of city across the free part of the screen
      k = tall ? w / 6200 : Math.max(w / 12500, h / 7600);
      const ox = tall ? w * 0.5 : w * (low ? 0.74 : 0.68), oy = tall ? h * 0.25 : h * 0.46;
      g.setTransform(dpr * k * C, dpr * k * S, dpr * k * S, -dpr * k * C, dpr * ox, dpr * oy);
      far = Math.hypot(Math.max(ox, w - ox), Math.max(oy, h - oy)) / k;
      at = 0;
      if (!plan) return;
      const fill = (layer: "water" | "green", colour: string) => {
        g.fillStyle = colour;
        for (const item of plan![layer]) {
          g.beginPath();
          for (const r of item) { for (let i = 0; i < r.length; i += 2) g[i ? "lineTo" : "moveTo"](r[i] - CX, r[i + 1] - CY); g.closePath(); }
          g.fill("evenodd");
        }
      };
      fill("green", "#1a231f");
      fill("water", "#0c1016");
    };
    const streets = (to: number) => {
      const all = pieces(plan!), px = 1 / k, from = at;
      while (at < all.length && all[at].d <= to) at++;
      if (at === from) return;
      const STYLE = [["rgba(214,220,232,.3)", 0.8], ["rgba(226,231,241,.62)", 1.25], ["rgba(133,196,158,.75)", 1.1]] as const;
      g.lineCap = "round";
      STYLE.forEach(([colour, width], layer) => {
        g.strokeStyle = colour; g.lineWidth = width * px;
        g.beginPath();
        for (let i = from; i < at; i++) { const s = all[i]; if (s.layer === layer) { g.moveTo(s.x0, s.y0); g.lineTo(s.x1, s.y1); } }
        g.stroke();
      });
      // the start: the one red mark on the plan
      g.fillStyle = "#14171d"; g.beginPath(); g.arc(0, 0, 9 * px, 0, 7); g.fill();
      g.fillStyle = "#e24b3f"; g.beginPath(); g.arc(0, 0, 5.5 * px, 0, 7); g.fill();
    };
    const target = () => { const { progress, failed } = rideUI.getState(); return still || failed ? far : 260 + far * progress; };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000), t = target();
      last = now;
      if (calm) shown = t;
      else if (shown < t) shown = Math.min(t, shown + Math.max(200, (t - shown) * 1.6) * dt);
      streets(shown);
      if (shown >= far) cancelAnimationFrame(raf);
    };
    const redraw = () => { ground(); if (plan) streets(shown); };
    const ro = new ResizeObserver(redraw);
    ro.observe(cv);
    loadPlan().then((p) => { if (off) return; plan = p; redraw(); last = performance.now(); raf = requestAnimationFrame(frame); }).catch(() => { /* the screen works without its drawing */ });
    return () => { off = true; cancelAnimationFrame(raf); ro.disconnect(); };
  }, [still]);
  return <canvas ref={ref} className="rd-plan" aria-hidden="true" />;
}
