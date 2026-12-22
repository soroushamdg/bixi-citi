/** Placeholder world material: vertex tint only. */
import * as THREE from "three";
import type { RideCtx } from "../core/types";

export async function createWorldMaterial(ctx: Omit<RideCtx, "worldMaterial">, progress: (p: number) => void): Promise<THREE.Material> {
  progress(1);
  return ctx.light.setup(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
}
