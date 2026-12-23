/** Statues in the records that ride/finds/props.ts models itself: the generic one stays away. World metres, x east, y north. */
import { project } from "@/lib/geo";

const OWN = ([[45.52524, -73.56988], [45.504418, -73.557195], [45.504496, -73.557489], [45.504571, -73.557843], [45.505188, -73.554079], [45.486845, -73.5463]] as const).map(([a, o]) => project(a, o));
export const ownStatue = (x: number, y: number) => OWN.some(([p, q]) => Math.hypot(p - x, q - y) < 14);
