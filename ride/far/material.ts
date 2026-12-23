/** Variants of the shared world material: same textures, light and shader, with something added after light.setup has run. */
import * as THREE from "three";
import type { RideCtx } from "../core/types";
import type { Shader } from "../shaders/common";

/** adds to what is compiled already; the program gets a name of its own */
export function after<T extends THREE.Material>(m: T, key: string, f: (s: Shader) => void): T {
  const g = m.onBeforeCompile, k = m.customProgramCacheKey;
  m.onBeforeCompile = function (s, r) { g.call(this, s, r); f(s); };
  m.customProgramCacheKey = function () { return `${key}|${k.call(this)}`; };
  return m;
}
/** a replacement that must find its place: the shaders it reaches into belong to others */
export const swap = (s: string, a: string, b: string) => { if (!s.includes(a)) throw new Error(`shader changed: ${a.slice(0, 50)}`); return s.replace(a, b); };
/** where functions go that use the light's own */
export const LIT = "#include <clipping_planes_pars_fragment>";

export function worldVariant(ctx: RideCtx, name: string, f: (s: Shader) => void, o: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const base = ctx.worldMaterial as THREE.MeshStandardMaterial, m = new THREE.MeshStandardMaterial({ name, roughness: 0.9, ...o });
  m.defines = { ...m.defines, ...base.defines }; m.shadowSide = base.shadowSide;
  m.onBeforeCompile = (s, r) => base.onBeforeCompile(s, r);
  m.customProgramCacheKey = () => base.customProgramCacheKey();
  m.onBeforeRender = (...a) => base.onBeforeRender(...a);
  return after(m, name, f);
}
