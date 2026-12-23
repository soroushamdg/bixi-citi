/**
 * How Montréal's traffic lights run when nobody drives them. Two axes take
 * turns; each green opens with a straight-ahead arrow while people start to
 * cross, then a plain green, yellow, and a second of red all round.
 */
export type SignalMain = "red" | "yellow" | "green" | "arrow";
/** walking man, flashing hand, steady hand */
export type SignalPed = "walk" | "clear" | "stop";
export interface SignalState { main: SignalMain; ped: SignalPed }

const ARROW = 6, GREEN = 20, YELLOW = 3.2, ALL_RED = 1.3, WALK = 13, HALF = ARROW + GREEN + YELLOW + ALL_RED;
/** seconds for both axes once */
export const CYCLE = HALF * 2;

/** which of a junction's two axes a heading belongs to; `ref` is the heading of any street there */
export const axisOf = (heading: number, ref: number): 0 | 1 => (Math.cos(2 * (heading - ref)) >= 0 ? 0 : 1);

/** state at time t (seconds) for traffic on an axis of a node; people counted here cross beside that traffic */
export function phaseAt(node: number, axis: 0 | 1, t: number): SignalState {
  const off = ((Math.imul(node + 1, 2654435761) >>> 0) / 4294967296) * CYCLE;
  const s = (((t + off - axis * HALF) % CYCLE) + CYCLE) % CYCLE;
  if (s >= ARROW + GREEN + YELLOW) return RED;
  if (s >= ARROW + GREEN) return STATES.yellow;
  return s < ARROW ? STATES.arrow : s < WALK ? STATES.walk : s < ARROW + GREEN - 3 ? STATES.clear : STATES.green;
}
const RED: SignalState = { main: "red", ped: "stop" };
const STATES = {
  yellow: { main: "yellow", ped: "stop" }, arrow: { main: "arrow", ped: "walk" }, walk: { main: "green", ped: "walk" }, clear: { main: "green", ped: "clear" }, green: { main: "green", ped: "stop" },
} satisfies Record<string, SignalState>;
