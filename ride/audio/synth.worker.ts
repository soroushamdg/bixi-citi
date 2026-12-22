/** Makes the sounds off the main thread and sends each one as soon as it is ready. */
import { impulse, RECIPES, render } from "./synth";

export type SynthOut = { name: string; data: Float32Array[] };
const w = self as unknown as { postMessage(m: SynthOut, t: Transferable[]): void };
const send = (name: string, data: Float32Array[]) => w.postMessage({ name, data }, data.map((d) => d.buffer as ArrayBuffer));
send("impulse", impulse());
for (const name of Object.keys(RECIPES)) send(name, [render(name)]);
