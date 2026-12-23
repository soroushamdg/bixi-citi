/** Which dock holds what. The feed only counts; the places are ours, steady from one snapshot to the next. Pure. */
export const DOCK = { free: 0, classic: 1, electric: 2, broken: 3 } as const;
export interface Counts { classic: number; electric: number; broken: number }
export type Rack = Uint8Array;

const count = (r: Rack, k: number) => { let n = 0; for (const v of r) if (v === k) n++; return n; };
export const countsOf = (r: Rack): Counts => ({ classic: count(r, DOCK.classic), electric: count(r, DOCK.electric), broken: count(r, DOCK.broken) });
/** what the numbers ask for, cut to the docks there are */
export function wanted(docks: number, bikes: number, ebikes: number, broken: number): Counts {
  const electric = Math.min(docks, Math.max(0, ebikes)), classic = Math.min(docks - electric, Math.max(0, bikes - ebikes));
  return { classic, electric, broken: Math.min(docks - classic - electric, Math.max(0, broken)) };
}
function pick(r: Rack, kind: number, rand: () => number, keep: number): number {
  let n = 0, at = -1;
  r.forEach((v, i) => { if (v === kind && i !== keep && rand() * ++n < 1) at = i; });
  return at;
}
/** One bike comes or goes, of the kind the numbers miss most. Returns the dock, or −1 when nothing fits. `keep` is never touched. */
export function move(r: Rack, want: Counts, dir: 1 | -1, rand: () => number, keep = -1): number {
  const have = countsOf(r), dc = (want.classic - have.classic) * dir, de = (want.electric - have.electric) * dir;
  if (dc <= 0 && de <= 0) return -1;
  const kind = de > dc ? DOCK.electric : DOCK.classic, at = pick(r, dir > 0 ? DOCK.free : kind, rand, keep);
  if (at >= 0) r[at] = dir > 0 ? kind : DOCK.free;
  return at;
}
/** Bring the rack to the numbers at once; returns the docks that changed. */
export function settle(r: Rack, want: Counts, rand: () => number, keep = -1): number[] {
  const out: number[] = [];
  const set = (kind: number, n: number) => {
    for (let d = count(r, kind) - n; d > 0; d--) { const i = pick(r, kind, rand, keep); if (i < 0) break; r[i] = DOCK.free; out.push(i); }
  };
  set(DOCK.broken, want.broken); set(DOCK.classic, want.classic); set(DOCK.electric, want.electric);
  for (const [kind, n] of [[DOCK.broken, want.broken], [DOCK.classic, want.classic], [DOCK.electric, want.electric]] as const)
    for (let d = n - count(r, kind); d > 0; d--) { const i = pick(r, DOCK.free, rand, keep); if (i < 0) break; r[i] = kind; out.push(i); }
  return out;
}
