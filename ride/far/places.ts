/**
 * Landmarks the ride adds to the site's own list (lib/landmarks.ts), measured from the same OpenStreetMap outlines.
 * `axis` is the bearing of local +x, the front; L runs along it, W across.
 */
import { project } from "@/lib/geo";
import { LANDMARKS } from "@/lib/landmarks";

export interface Site { key: string; name: string; lat: number; lon: number; axis: number; L: number; W: number; H: number }

export const EXTRA: Site[] = [
  { key: "bonsecours", name: "Marché Bonsecours", lat: 45.508941, lon: -73.551515, axis: 288, L: 25.9, W: 163.3, H: 42 },
  { key: "cityhall", name: "Hôtel de Ville de Montréal", lat: 45.508821, lon: -73.554133, axis: 119.3, L: 47.2, W: 69.5, H: 43 },
  { key: "mille", name: "1000 De La Gauchetière", lat: 45.498186, lon: -73.566245, axis: 304, L: 108.2, W: 84.4, H: 205 },
];
/** these stand among the houses and are drawn with them: ride/build/signature */
export const SMALL = new Set(["schwartz", "fairmount", "stviateur", "jeantalon"]);
export const SITES: Site[] = [...LANDMARKS.filter((l) => !SMALL.has(l.key)).map(({ key, name, lat, lon, axis, L, W, H }) => ({ key, name, lat, lon, axis, L, W, H })), ...EXTRA];

/** world (x east, y north) to a site's own frame: along its front, and to the right of it (three.js +z) */
export function toLocal(s: Site, x: number, y: number): [number, number] {
  const [cx, cy] = project(s.lat, s.lon), a = (s.axis * Math.PI) / 180, dx = x - cx, dy = y - cy;
  return [dx * Math.sin(a) + dy * Math.cos(a), dx * Math.cos(a) - dy * Math.sin(a)];
}
/** a generic building with its middle here would stand inside one of the added landmarks */
export const insideExtra = (x: number, y: number) => EXTRA.some((s) => { const [p, q] = toLocal(s, x, y); return Math.abs(p) < s.L / 2 + 1 && Math.abs(q) < s.W / 2 + 1; });
