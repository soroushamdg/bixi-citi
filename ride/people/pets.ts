/** Dogs on a leash and strollers: one instanced mesh each, legs swing in the vertex shader. */
import * as THREE from "three";
import type { Lighting } from "../core/types";
import { Solid, type P3 } from "../player/kit";

/** a middling dog, nose to −z; the leash ends where its owner's hand is */
export const HAND: P3 = [-0.42, 0.93, 0.62];
function dog(): THREE.BufferGeometry {
  const s = new Solid(1), coat = { color: "#ffffff", rough: 0.9, metal: 0 };
  s.paint(coat);
  s.tube([[0, 0.43, 0.27], [0, 0.45, 0.14], [0, 0.42, -0.06], [0, 0.45, -0.2], [0, 0.55, -0.31]], { r: (t) => { const k = Math.sin(Math.PI * (0.12 + 0.8 * t)); return [0.045 + 0.062 * k, 0.05 + 0.08 * k]; }, n: 9, m: 9 });
  s.tube([[0, 0.6, -0.28], [0, 0.62, -0.37], [0, 0.6, -0.45], [0, 0.585, -0.54]], { r: (t) => [0.07 - 0.042 * t, 0.072 - 0.044 * t], n: 6, m: 8 });
  s.tube([[0, 0.47, 0.27], [0, 0.55, 0.36], [0, 0.66, 0.4]], { r: (t) => 0.026 - 0.014 * t, n: 4, m: 6 });
  for (const x of [-1, 1]) {
    s.paint(coat).tube([[x * 0.055, 0.67, -0.35], [x * 0.085, 0.64, -0.33], [x * 0.092, 0.56, -0.35]], { r: () => [0.012, 0.03], n: 3, m: 5 });
    s.tube([[x * 0.065, 0.4, -0.17], [x * 0.066, 0.2, -0.165], [x * 0.066, 0.02, -0.18]], { r: (t) => 0.043 - 0.02 * t, n: 4, m: 6 });
    s.tube([[x * 0.065, 0.42, 0.19], [x * 0.07, 0.24, 0.2], [x * 0.068, 0.15, 0.255], [x * 0.068, 0.02, 0.235]], { r: (t) => 0.056 - 0.034 * Math.min(1, t * 1.4), n: 5, m: 6 });
    s.paint({ color: "#0c0a09", rough: 0.3, metal: 0 }).add(new THREE.IcosahedronGeometry(0.011, 0), [x * 0.048, 0.635, -0.43]);
  }
  s.paint({ color: "#0c0a09", rough: 0.5, metal: 0 }).add(new THREE.IcosahedronGeometry(0.02, 0), [0, 0.597, -0.55]);
  s.paint({ color: "#7c1f22", rough: 0.7, metal: 0 }).ring([0, 0.52, -0.27], [0, 0.5, -0.86], 0.092, 0.01, 12, 4);
  s.tube([[0, 0.6, -0.24], [HAND[0] * 0.5, 0.66, 0.2], HAND], { r: 0.0045, n: 6, m: 3, caps: false });
  return s.finish("dog");
}
/** pushed from behind: handle at z = 0, 1.03 m up */
function stroller(): THREE.BufferGeometry {
  const s = new Solid(1), frame = { color: "#2b2d30", rough: 0.4, metal: 0.4 };
  for (const x of [-1, 1]) {
    s.paint({ color: "#17181a", rough: 0.9, metal: 0 }).ring([x * 0.27, 0.13, -0.32], [1, 0, 0], 0.115, 0.02, 14, 5).ring([x * 0.2, 0.1, -0.95], [1, 0, 0], 0.085, 0.018, 12, 5);
    s.paint(frame).tube([[x * 0.22, 1.03, 0], [x * 0.24, 0.72, -0.3], [x * 0.2, 0.12, -0.93]], { r: 0.013, n: 6, m: 5, caps: false }).tube([[x * 0.24, 0.72, -0.3], [x * 0.26, 0.14, -0.32]], { r: 0.012, n: 2, m: 5, caps: false });
  }
  s.tube([[-0.22, 1.03, 0], [0.22, 1.03, 0]], { r: 0.018, n: 2, m: 6 });
  s.paint({ color: "#ffffff", rough: 0.95, metal: 0 });
  // seat, canopy, a blanket with somebody small under it
  s.tube([[0, 0.92, -0.3], [0, 0.52, -0.42], [0, 0.44, -0.66], [0, 0.5, -0.88]], { r: () => [0.2, 0.035], n: 7, m: 8, up: [0, 0.3, -1] });
  s.add(new THREE.SphereGeometry(0.24, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2.3).scale(0.95, 1, 1.05).rotateX(0.25).translate(0, 0.78, -0.45));
  s.paint({ color: "#d9d2c3", rough: 1, metal: 0 }).tube([[0, 0.64, -0.5], [0, 0.6, -0.68], [0, 0.54, -0.86]], { r: (t) => [0.14, 0.09 - 0.05 * t], n: 4, m: 8 });
  s.paint({ color: "#d3a587", rough: 0.7, metal: 0 }).add(new THREE.IcosahedronGeometry(0.075, 1), [0, 0.76, -0.49]);
  s.paint({ color: "#3a3d42", rough: 0.95, metal: 0 }).add(new THREE.BoxGeometry(0.3, 0.14, 0.36), [0, 0.27, -0.55]);
  return s.finish("stroller");
}

export function createPets(light: Lighting, max = 12) {
  const group = new THREE.Group(); group.name = "pets";
  const make = (g: THREE.BufferGeometry, legs: boolean) => {
    const gait = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage); g.setAttribute("gait", gait);
    const swing = `#include <begin_vertex>\nif (position.y < 0.4 && abs(position.x) > 0.03) { float s = (position.x > 0.0 ? 1.0 : -1.0) * (position.z > 0.0 ? 1.0 : -1.0); float a = sin(gait) * s; transformed.z += a * (0.4 - position.y) * 0.42; transformed.y += max(0.0, cos(gait) * s) * 0.05 * (0.4 - position.y); }`;
    const patch = (tint: boolean) => (s: { vertexShader: string; fragmentShader: string }) => {
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float gait; attribute vec4 pbr; varying float vRough;").replace("#include <begin_vertex>", `${legs ? swing : "#include <begin_vertex>"}\nvRough = pbr.x;`)
        // white takes the instance's colour, everything else keeps its own
        .replace("#include <color_vertex>", tint ? "vColor.rgb = color.g > 0.97 ? instanceColor.rgb : color.rgb;" : "#include <color_vertex>");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vRough;").replace("#include <roughnessmap_fragment>", "float roughnessFactor = vRough;");
    };
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }); m.onBeforeCompile = patch(true); m.customProgramCacheKey = () => `pet${legs}`; light.setup(m, { snow: false });
    const x = new THREE.InstancedMesh(g, m, max); x.frustumCulled = false; x.castShadow = x.receiveShadow = true; x.count = 0; x.setColorAt(0, new THREE.Color()); group.add(x);
    if (legs) { const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); d.onBeforeCompile = patch(false); d.customProgramCacheKey = () => "pet-depth"; x.customDepthMaterial = d; }
    return { x, gait };
  };
  const all = [make(dog(), true), make(stroller(), false)], E = new THREE.Matrix4();
  return {
    group,
    begin() { for (const a of all) a.x.count = 0; },
    /** 0 dog, 1 stroller; at the hands of somebody at x, z */
    add(kind: 0 | 1, x: number, y: number, z: number, heading: number, gait: number, tint: THREE.Color, size: number) {
      const a = all[kind]; if (a.x.count >= max) return;
      const c = Math.cos(heading) * size, s = Math.sin(heading) * size, i = a.x.count++;
      E.set(c, 0, -s, x, 0, size, 0, y, s, 0, c, z, 0, 0, 0, 1); a.x.setMatrixAt(i, E); a.x.setColorAt(i, tint); a.gait.array[i] = gait;
    },
    end() { for (const a of all) { a.x.visible = a.x.count > 0; a.x.instanceMatrix.needsUpdate = a.gait.needsUpdate = true; if (a.x.instanceColor) a.x.instanceColor.needsUpdate = true; } },
    dispose() { for (const a of all) { a.x.geometry.dispose(); (a.x.material as THREE.Material).dispose(); a.x.customDepthMaterial?.dispose(); a.x.dispose(); } group.removeFromParent(); },
  };
}
