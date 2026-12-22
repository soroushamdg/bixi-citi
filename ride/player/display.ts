/** The little screen on the handlebar: speed, clock, battery. Redrawn only when a figure changes. */
import * as THREE from "three";

export interface Display {
  texture: THREE.CanvasTexture;
  /** speed already in the shown unit; minute after midnight; battery 0…1 */
  set(v: Partial<Shown>): void;
  readonly draws: number;
  dispose(): void;
}
interface Shown { speed: number; unit: "km/h" | "mph"; minute: number; battery: number; ebike: boolean; assist: number }

export function createDisplay(): Display {
  const W = 328, H = 224, c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d")!, t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const v: Shown = { speed: 0, unit: "km/h", minute: 930, battery: 0.82, ebike: false, assist: 0 };
  let key = "", draws = 0;
  const draw = () => {
    const spd = Math.round(v.speed), min = Math.floor(v.minute), bars = Math.ceil(v.battery * 5), as = Math.round(v.assist * 8);
    const k = `${spd}|${v.unit}|${min}|${v.ebike ? `${bars}|${as}` : ""}`;
    if (k === key) return;
    key = k; draws++;
    g.fillStyle = "#04070a"; g.fillRect(0, 0, W, H);
    const ink = "#e9f4ff", dim = "#26333d", font = (px: number, w = 700) => `${w} ${px}px "Helvetica Neue", Arial, sans-serif`;
    g.textBaseline = "alphabetic"; g.fillStyle = ink;
    g.font = font(30, 600); g.textAlign = "left";
    g.fillText(`${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`, 20, 42);
    g.font = font(128, 700); g.textAlign = "right"; g.fillText(String(spd), 210, 164);
    g.font = font(32, 600); g.textAlign = "left"; g.fillText(v.unit, 226, 162);
    if (v.ebike) {
      g.strokeStyle = ink; g.lineWidth = 3; g.strokeRect(246, 18, 56, 26); g.fillRect(303, 25, 5, 12);
      g.fillStyle = bars > 1 ? "#7fe0a0" : "#ff5a4a";
      for (let i = 0; i < bars; i++) g.fillRect(251 + i * 10, 23, 7, 16);
    }
    // foot line: motor help on the e-bike, plain rule otherwise
    for (let i = 0; i < 16; i++) { g.fillStyle = v.ebike && i < as * 2 ? "#54a8ff" : dim; g.fillRect(20 + i * 18.2, 190, 14, 10); }
    t.needsUpdate = true;
  };
  draw();
  return { texture: t, set(n) { Object.assign(v, n); draw(); }, get draws() { return draws; }, dispose() { t.dispose(); } };
}
