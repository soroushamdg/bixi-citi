/** The way to go, painted on the street in light: chevrons that come up ahead of the wheel and fade with distance. */
import * as THREE from "three";
import type { RideCtx } from "../core/types";

const AHEAD = 90, STEP = 1.5, N = AHEAD / STEP + 1, HALF = 0.42;
/** clear of the ground mesh, which follows the terrain a little more loosely than the wheels do */
const LIFT = 0.07;

function chevrons(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 64; c.height = 256;
  const g = c.getContext("2d")!;
  g.strokeStyle = "#fff"; g.lineCap = g.lineJoin = "round"; g.lineWidth = 15;
  g.beginPath(); g.moveTo(10, 106); g.lineTo(32, 76); g.lineTo(54, 106); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

export class Guide {
  readonly mesh: THREE.Mesh;
  private pos = new Float32Array(N * 6); private uv = new Float32Array(N * 4); private col = new Float32Array(N * 8);
  private map = chevrons(); private m: THREE.MeshBasicMaterial; private lx = NaN; private lz = NaN;
  constructor(private ctx: RideCtx) {
    const g = new THREE.BufferGeometry(), idx: number[] = [];
    const attr = (a: Float32Array, n: number) => new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", attr(this.pos, 3)); g.setAttribute("uv", attr(this.uv, 2)); g.setAttribute("color", attr(this.col, 4));
    for (let i = 0; i + 1 < N; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(idx);
    this.m = new THREE.MeshBasicMaterial({ name: "guide", map: this.map, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(g, this.m);
    this.mesh.name = "guide"; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.matrixAutoUpdate = false; this.mesh.renderOrder = 3;
  }
  /** `path` as x, z pairs with running metres `s`; `at` is how far along it the rider is */
  update(path: Float32Array, s: Float32Array, at: number) {
    const { world, player, light } = this.ctx, k = light.night.value;
    // as bright as sunlit paint by day, like a lamp's reflection at night
    this.m.color.setRGB(1.7, 1.12, 0.55).multiplyScalar(1 - 0.55 * k);
    this.mesh.visible = true;
    if (Math.hypot(player.pos.x - this.lx, player.pos.z - this.lz) < 0.4) return;
    this.lx = player.pos.x; this.lz = player.pos.z;
    const L = s[s.length - 1], from = Math.floor(at / STEP) * STEP;
    let i = 1;
    for (let k2 = 0; k2 < N; k2++) {
      const m = Math.min(L, from + k2 * STEP);
      while (i < s.length - 1 && s[i] < m) i++;
      const a = i * 2 - 2, d = s[i] - s[i - 1] || 1, t = (m - s[i - 1]) / d, dx = (path[a + 2] - path[a]) / d, dz = (path[a + 3] - path[a + 1]) / d, x = path[a] + (path[a + 2] - path[a]) * t, z = path[a + 1] + (path[a + 3] - path[a + 1]) * t, ahead = m - at;
      for (const e of [0, 1]) {
        const o = k2 * 2 + e, w = e ? HALF : -HALF, vx = x - dz * w, vz = z + dx * w;
        this.pos[o * 3] = vx; this.pos[o * 3 + 1] = Math.max(world.surfaceAt(vx, vz).y, world.groundY(vx, vz)) + LIFT; this.pos[o * 3 + 2] = vz;
        this.uv[o * 2] = e; this.uv[o * 2 + 1] = m / 4;
        this.col.fill(1, o * 4, o * 4 + 3);
        this.col[o * 4 + 3] = Math.max(0, Math.min(1, (ahead - 3) / 5)) * Math.max(0, 1 - ahead / AHEAD) * 0.9 * Math.min(1, Math.max(0, (L - m) / 3));
      }
    }
    for (const n of ["position", "uv", "color"]) this.mesh.geometry.attributes[n].needsUpdate = true;
  }
  hide() { this.mesh.visible = false; this.lx = NaN; }
  dispose() { this.mesh.geometry.dispose(); this.m.dispose(); this.map.dispose(); }
}
