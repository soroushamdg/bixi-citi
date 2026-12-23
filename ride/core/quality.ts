import type { Quality } from "./types";
import type { Settings } from "@/lib/ride/store";

const P: Record<Quality["level"], Omit<Quality, "mobile" | "dpr"> & { dpr: number }> = {
  low: { level: "low", dpr: 0.75, near: 60, mid: 450, shadow: 1024, shadowRange: 60, ao: false, bloom: false, taa: false, crowd: 0.4, foliage: 0.4 },
  standard: { level: "standard", dpr: 1, near: 90, mid: 650, shadow: 2048, shadowRange: 90, ao: false, bloom: true, taa: true, crowd: 0.7, foliage: 0.7 },
  high: { level: "high", dpr: 1.25, near: 130, mid: 900, shadow: 2048, shadowRange: 120, ao: true, bloom: true, taa: true, crowd: 1, foliage: 1 },
  film: { level: "film", dpr: 2, near: 200, mid: 1300, shadow: 4096, shadowRange: 160, ao: true, bloom: true, taa: true, crowd: 1.3, foliage: 1.4 },
};

/** Pick a level from the graphics card's name when the player leaves it on Auto. */
export function guessLevel(gpu: string): Quality["level"] {
  const g = gpu.toLowerCase();
  if (/swiftshader|llvmpipe|software|basic render/.test(g)) return "low";
  if (/apple m\d+ (max|ultra)|rtx [3-9]0[789]0|radeon rx (7[89]|6[89]|9)/.test(g)) return "high";
  if (/apple|rtx|radeon pro|radeon rx|geforce gtx 1[06]/.test(g)) return "high";
  if (/intel.*(uhd|hd graphics)|mali|adreno [1-5]/.test(g)) return "low";
  return "standard";
}
export function qualityFor(pick: Settings["picture"], gpu: string): Quality {
  const mobile = matchMedia("(pointer: coarse)").matches, guess = guessLevel(gpu);
  // Safari calls every chip "Apple GPU", a phone's like a Mac's
  const p = P[pick === "auto" ? (mobile && guess === "high" ? "standard" : guess) : pick];
  return { ...p, dpr: Math.min(p.dpr, Math.max(0.75, devicePixelRatio || 1)), mobile };
}
