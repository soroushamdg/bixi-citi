/**
 * Neighbourhoods. No open file draws them the way people speak of them, so their outlines are
 * given here as street corners (found in the street network) or plain positions. Small ones come first and win.
 */
import { project } from "../../lib/geo";
import type { Flat } from "../../lib/ride/format";
import { pointInRing, type Pt, type Ring } from "../city/geom";
import { streetKey } from "./names";
import type { Streets } from "./streets";

type Corner = [string, string] | [number, number];
const HOODS: Array<[string, Corner[]]> = [
  ["Quartier chinois", [["rene levesque ouest", "jeanne mance"], ["rene levesque est", "saint dominique"], ["viger est", "saint dominique"], ["viger ouest", "jeanne mance"]]],
  ["Vieux-Montréal", [["saint jacques", "mcgill"], ["viger ouest", "saint urbain"], ["viger est", "saint hubert"], [45.5165, -73.5515], [45.514, -73.5485], [45.5105, -73.5425], [45.499, -73.5475], [45.4965, -73.5535], ["mcgill", "william"]]],
  ["Quartier des spectacles", [["sherbrooke ouest", "de bleury"], ["sherbrooke est", "sanguinet"], ["rene levesque est", "sanguinet"], ["rene levesque ouest", "de bleury"]]],
  ["Quartier latin", [["sherbrooke est", "sanguinet"], ["sherbrooke est", "saint hubert"], ["rene levesque est", "saint hubert"], ["rene levesque est", "sanguinet"]]],
  ["Le Village", [["sherbrooke est", "saint hubert"], ["sherbrooke est", "de lorimier"], ["rene levesque est", "de lorimier"], ["rene levesque est", "saint hubert"]]],
  ["Milton-Parc", [["sherbrooke ouest", "university"], ["pins ouest", "university"], ["pins ouest", "saint urbain"], ["sherbrooke ouest", "saint urbain"]]],
  ["Parc La Fontaine", [["sherbrooke est", "parc la fontaine"], ["rachel est", "parc la fontaine"], ["rachel est", "papineau"], ["sherbrooke est", "papineau"]]],
  ["Petite Italie", [["saint zotique est", "drolet"], ["saint zotique ouest", "waverly"], ["jean talon ouest", "waverly"], ["jean talon est", "drolet"]]],
  ["Mile End", [["mont royal ouest", "hutchison"], ["mont royal est", "saint dominique"], ["saint joseph est", "henri julien"], [45.5285, -73.5935], [45.5265, -73.6055], ["van horne", "hutchison"]]],
  ["Mont-Royal", [["pins ouest", "parc"], ["mont royal ouest", "parc"], [45.5145, -73.5985], [45.5085, -73.6085], [45.498, -73.608], [45.4925, -73.6045], [45.4965, -73.5935], [45.5025, -73.5835]]],
  ["Outremont", [["mont royal ouest", "hutchison"], ["van horne", "hutchison"], [45.5265, -73.6115], [45.519, -73.628], [45.5085, -73.6165], [45.5095, -73.6075], [45.5145, -73.5985]]],
  ["Griffintown", [["notre dame ouest", "mcgill"], [45.4965, -73.5535], [45.4865, -73.5645], [45.4895, -73.5695], ["notre dame ouest", "guy"]]],
  ["Pointe-Saint-Charles", [[45.4965, -73.5535], [45.4865, -73.5645], [45.478, -73.575], [45.47, -73.56], [45.485, -73.541], [45.4935, -73.548]]],
  ["La Petite-Bourgogne", [["notre dame ouest", "guy"], [45.4865, -73.5645], [45.4785, -73.5755], [45.4835, -73.582], ["saint antoine ouest", "guy"]]],
  ["Cité du Havre", [[45.499, -73.5475], [45.511, -73.5425], [45.505, -73.535], [45.487, -73.535], [45.485, -73.541], [45.4935, -73.548]]],
  ["Parc Jean-Drapeau", [[45.505, -73.541], [45.525, -73.54], [45.53, -73.525], [45.50, -73.52], [45.495, -73.535]]],
  ["Le Plateau", [["sherbrooke ouest", "saint urbain"], ["pins ouest", "saint urbain"], ["pins ouest", "parc"], ["mont royal ouest", "parc"], [45.5285, -73.5935], [45.5405, -73.5755], [45.5405, -73.5625], ["sherbrooke est", "d'iberville"]]],
  ["Centre-Sud", [["sherbrooke est", "de lorimier"], ["sherbrooke est", "d'iberville"], [45.5385, -73.5545], [45.5295, -73.5395], [45.5165, -73.5515], ["rene levesque est", "saint hubert"], ["rene levesque est", "de lorimier"]]],
  ["Hochelaga", [["sherbrooke est", "d'iberville"], [45.5605, -73.561], [45.5665, -73.5485], [45.546, -73.5325], [45.5295, -73.5395], [45.5385, -73.5545]]],
  ["La Petite-Patrie", [[45.5285, -73.5935], [45.5265, -73.612], [45.533, -73.6245], ["jean talon est", "papineau"], ["rosemont", "papineau"], [45.537, -73.581]]],
  ["Villeray", [["jean talon ouest", "waverly"], ["jean talon est", "papineau"], [45.575, -73.592], [45.58, -73.61], [45.55, -73.638], [45.535, -73.6275]]],
  ["Parc-Extension", [[45.5265, -73.612], [45.535, -73.6275], [45.55, -73.638], [45.53, -73.65], [45.519, -73.628]]],
  ["Rosemont", [[45.537, -73.581], ["rosemont", "papineau"], ["jean talon est", "papineau"], [45.575, -73.59], [45.575, -73.55], [45.5605, -73.561], [45.5405, -73.5625]]],
  ["Westmount", [["sherbrooke ouest", "atwater"], [45.4965, -73.5935], [45.4925, -73.6045], [45.485, -73.625], [45.47, -73.61], [45.4835, -73.582]]],
  ["Côte-des-Neiges", [[45.4925, -73.6045], [45.498, -73.608], [45.5085, -73.6085], [45.5085, -73.6165], [45.519, -73.628], [45.52, -73.65], [45.48, -73.65], [45.485, -73.625]]],
  ["Mille carré doré", [["sherbrooke ouest", "university"], ["pins ouest", "university"], [45.5025, -73.5835], [45.4965, -73.5935], ["sherbrooke ouest", "atwater"]]],
  ["Centre-ville", [["sherbrooke ouest", "atwater"], ["sherbrooke ouest", "de bleury"], ["saint antoine ouest", "de bleury"], ["saint jacques", "mcgill"], ["notre dame ouest", "mcgill"], ["notre dame ouest", "guy"], [45.4835, -73.582]]],
];

export interface Hoods { list: Array<{ name: string; r: Ring }>; at(x: number, y: number): string }
export function makeHoods(s: Streets | null, log: (s: string) => void): Hoods {
  const by = new Map<number, Set<string>>();
  s?.edges.forEach((e) => { if (e.name) for (const n of [e.a, e.b]) { let k = by.get(n); if (!k) by.set(n, (k = new Set())); k.add(streetKey(e.name)); } });
  const corner = (p: string, q: string): Pt | null => {
    const a = streetKey(p), b = streetKey(q);
    let x = 0, y = 0, c = 0;
    for (const [n, k] of by) if (k.has(a) && k.has(b)) { x += s!.nodes[n].x; y += s!.nodes[n].y; c++; }
    return c ? [x / c, y / c] : null;
  };
  const lost: string[] = [];
  const list = HOODS.map(([name, cs]) => ({
    name,
    r: cs.flatMap(([a, b]): Ring => { if (typeof a === "number") return [project(a, b as number)]; const p = corner(a, b as string); if (!p) lost.push(`${name}: ${a} × ${b}`); return p ? [p] : []; }),
  })).filter((h) => h.r.length > 2);
  if (s && lost.length) log(`corners not found: ${lost.join("; ")}`);
  return { list, at: (x, y) => list.find((h) => pointInRing(x, y, h.r))?.name ?? "" };
}
export const hoodRings = (h: Hoods): Array<{ name: string; r: Flat[] }> => h.list.map((q) => ({ name: q.name, r: [q.r.flatMap(([x, y]) => [Math.round(x), Math.round(y)])] }));
