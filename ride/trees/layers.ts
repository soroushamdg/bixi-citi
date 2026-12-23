/** Texture layers shared by the script that makes them and the shader that reads them. */
export const TEX = 512;
/** leaf sprays by TREE kind (0…15), then the rest */
export const LEAF_LAYER = {
  maple: 0, silverMaple: 1, ash: 2, linden: 3, honeyLocust: 4, elm: 5, oak: 6, hackberry: 7, ginkgo: 8, crabapple: 9, lilac: 10, birch: 11, poplar: 12, spruce: 13, pine: 14, other: 15,
  /** bare twigs, for winter and for trees that have dropped their leaves */
  bareA: 16, bareB: 17,
  /** sixteen single leaves, 4 × 4 in kind order */
  single: 18,
  /** a drift of fallen leaves */
  drift: 19,
  ivy: 20, shrub: 21, flower: 22,
} as const;
export const LAYERS = 23;

export const BARK = { ridged: 0, flaky: 1, furrowed: 2, smooth: 3, plated: 4, birch: 5 } as const;
/** Poly Haven scans, flattened to a mean of mid grey so that a species can tint them */
export const BARKS: Array<{ src: string; sat: number; contrast: number; birch?: boolean }> = [
  { src: "bark_willow_02", sat: 0.7, contrast: 1 },
  { src: "japanese_zelkova_bark", sat: 0.35, contrast: 0.9 },
  { src: "bark_brown_02", sat: 0.35, contrast: 1.1 },
  { src: "sakura_bark", sat: 0.5, contrast: 1 },
  { src: "pine_bark", sat: 0.8, contrast: 1 },
  { src: "sakura_bark", sat: 0.2, contrast: 0.6, birch: true },
];
