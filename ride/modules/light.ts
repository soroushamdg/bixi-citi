/** Placeholder lighting: sun, sky colour, plain render. */
import * as THREE from "three";
import type { Lighting, RideCtx } from "../core/types";

export interface LightCore extends Lighting {
  init(progress: (p: number) => void): Promise<void>;
  resize(w: number, h: number): void;
  retune(): void;
  update(): void;
  render(): void;
  dispose(): void;
}
export function createLight(ctx: Omit<RideCtx, "light" | "worldMaterial">): LightCore {
  const sun = new THREE.DirectionalLight("#fff1dc", 3), hemi = new THREE.HemisphereLight("#bcd3ee", "#6b6459", 1.4);
  ctx.scene.add(sun, sun.target, hemi);
  ctx.scene.background = new THREE.Color("#a9c4e0");
  return {
    setup: (m) => m, sunDir: new THREE.Vector3(0.5, 0.7, 0.4).normalize(),
    night: { value: 0 }, snow: { value: 0 }, wind: { value: new THREE.Vector3(1, 0, 0.3) }, time: { value: 0 }, exposure: 1,
    flash() {}, async init(p) { p(1); }, resize() {}, retune() {},
    update() { sun.target.position.copy(ctx.camera.position); sun.position.copy(ctx.camera.position).addScaledVector(this.sunDir, 200); this.time.value = ctx.clock.t; },
    render() { ctx.renderer.render(ctx.scene, ctx.camera); },
    dispose() {},
  };
}
