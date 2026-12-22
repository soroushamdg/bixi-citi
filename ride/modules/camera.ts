import * as THREE from "three";
import type { ModuleFactory } from "../core/types";

/** Placeholder: rider's eyes, straight ahead. */
export const createCamera: ModuleFactory = (ctx) => ({
  name: "camera",
  late() {
    const p = ctx.player;
    ctx.camera.position.copy(p.pos).add(new THREE.Vector3(0, 1.6, 0));
    ctx.camera.rotation.set(-0.12, -p.heading, 0);
  },
});
