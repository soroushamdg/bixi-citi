/**
 * Famous places modelled by hand on their real footprints. ride/build/buildings.ts asks here before the generic kit:
 * a signature may set colours and heights, draw one wall, one shop, or the whole thing. Photographs were not used as
 * textures or traced; the paintings are our own.
 */
import type { RideBuilding } from "@/lib/ride/format";
import type { BuildCtx } from "../../core/build";
import type { MeshWriter } from "../../core/mesh";
import type { Site } from "../bld/houses";
import type { Plan } from "../bld/plan";
import type { FaceOf, Signature } from "./parts";
import { PLACES } from "./places";
import { SHOPS } from "./shops";
import { THEATRES } from "./theatres";

const ALL = new Map<number, Signature>([...SHOPS, ...THEATRES, ...PLACES]);

export const signatureOf = (g: RideBuilding): Signature | undefined => ALL.get(g.i);

/** true when nothing is left for the kit to draw */
export function nearSignature(q: Signature, s: Site, m: MeshWriter, face: FaceOf): boolean {
  s.k.shop = q.shop;
  if (!q.whole) return false;
  q.whole(s, m, face);
  return true;
}
export const farSignature = (q: Signature, b: BuildCtx, m: MeshWriter, p: Plan, face: FaceOf): boolean => q.far?.(b, m, p, face) ?? false;
