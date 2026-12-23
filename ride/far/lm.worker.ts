/** Builds the landmark models off the main thread, the ones nearest the rider first. */
import * as modern from "./lm/modern";
import * as old from "./lm/old";
import type { LmPart } from "./lm/kit";

export type LmAsk = { keys: string[] };
/** the two moving parts come last */
export type LmReply = { parts: LmPart[] };
const BUILD = { ...old, ...modern, rotor: modern.wheelRotor } as unknown as Record<string, () => LmPart>;

self.onmessage = ({ data }: MessageEvent<LmAsk>) => {
  const parts = data.keys.flatMap((k) => { try { return [BUILD[k]()]; } catch (e) { console.error(`landmark ${k}`, e); return []; } });
  self.postMessage({ parts } satisfies LmReply, { transfer: parts.flatMap((p) => [...Object.values(p.mesh), p.flood].map((a) => a.buffer as ArrayBuffer)) });
};
