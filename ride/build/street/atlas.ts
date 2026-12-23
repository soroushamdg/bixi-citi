/** The runtime atlas of printed and lit faces: fixed signs along the top, street names written below as they come near. Main thread only. */
import * as THREE from "three";

/** layout is in 2048ths; the low setting halves the pixels */
const S = 2048, ROW = 640, W = 512, H = 144, COLS = 4, ROWS = Math.floor((S - ROW) / H);
const rect = (x: number, y: number, w: number, h: number) => [(x + 2) / S, (y + 2) / S, (w - 4) / S, (h - 4) / S] as const;
const SPOT = {
  stop: [0, 0, 384, 384], back: [384, 0, 384, 384], noParking: [768, 0, 256, 384], bus: [1024, 0, 360, 612],
  red: [0, 400, 128, 128], yellow: [128, 400, 128, 128], green: [256, 400, 128, 128], arrow: [384, 400, 128, 128], redSquare: [512, 400, 128, 128], yellowDiamond: [640, 400, 128, 128],
  hand: [1400, 0, 192, 192], walk: [1600, 0, 192, 192],
} as const;
export type CellName = keyof typeof SPOT;
export const CELL = Object.fromEntries(Object.entries(SPOT).map(([k, [x, y, w, h]]) => [k, rect(x, y, w, h)])) as unknown as Record<CellName, readonly number[]>;
const FONT = '"Helvetica Neue", Arial, "Liberation Sans", sans-serif';

type G = CanvasRenderingContext2D;
const canvas = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

export class Atlas {
  readonly texture: THREE.CanvasTexture;
  private slots: Array<string | null> = Array(COLS * ROWS).fill(null);
  private by = new Map<string, number>();
  private pen: HTMLCanvasElement; private penTex: THREE.CanvasTexture; private k: number;
  constructor(private renderer: THREE.WebGLRenderer, private size: number) {
    this.k = size / S;
    const c = canvas(size, size), g = c.getContext("2d")!;
    g.scale(this.k, this.k);
    signs(g);
    this.texture = this.tex(c);
    this.texture.generateMipmaps = true; this.texture.minFilter = THREE.LinearMipmapLinearFilter; this.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.pen = canvas(W * this.k, H * this.k);
    this.penTex = this.tex(this.pen);
    this.penTex.generateMipmaps = false; this.penTex.minFilter = THREE.LinearFilter;
  }
  private tex(c: HTMLCanvasElement) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; return t; }
  async ready() { this.renderer.initTexture(this.texture); }
  /** where a name is written; writes it if it is new, over one that is no longer in view */
  text(name: string, style: "street" | "station" | "nouveau", inUse: ReadonlySet<string>): readonly number[] {
    let i = this.by.get(name);
    if (i === undefined) {
      i = this.slots.findIndex((s) => s === null);
      if (i < 0) i = this.slots.findIndex((s) => !inUse.has(s!));
      if (i < 0) return CELL.back;
      const old = this.slots[i];
      if (old !== null) this.by.delete(old);
      this.slots[i] = name; this.by.set(name, i);
      const g = this.pen.getContext("2d")!;
      g.setTransform(this.k, 0, 0, this.k, 0, 0);
      write(g, name, style);
      this.penTex.needsUpdate = true;
      this.renderer.copyTextureToTexture(this.penTex, this.texture, null, new THREE.Vector2((i % COLS) * W * this.k, (ROW + Math.floor(i / COLS) * H) * this.k));
    }
    return rect((i % COLS) * W, ROW + Math.floor(i / COLS) * H, W, H);
  }
  dispose() { this.texture.dispose(); this.penTex.dispose(); }
}

/** "rue", "av. du", "boul.": the small print of a street name */
const GENERIC = /^((?:rue|av(?:enue|\.)?|boul(?:evard|\.)?|place|pl\.|ch(?:emin|\.)?|c(?:ô|o)te|square|ruelle|all(?:é|e)e|parc|mont(?:é|e)e|terrasse|rang|voie|quai|croissant|passage|cours|esplanade)(?:\s+(?:de\s+la|de\s+l['’]|du|des|de|d['’]))?)\s*(.+)$/i;
export function splitName(name: string): [small: string, big: string] {
  const m = GENERIC.exec(name);
  return m ? [m[1], m[2]] : ["", name];
}
const fit = (g: G, text: string, weight: number, size: number, max: number) => {
  g.font = `${weight} ${size}px ${FONT}`;
  const w = g.measureText(text).width;
  return Math.min(1, max / w);
};
function write(g: G, name: string, style: "street" | "station" | "nouveau") {
  if (style !== "street") {
    g.fillStyle = style === "nouveau" ? "#e2cf8f" : "#0a86c6"; g.fillRect(0, 0, W, H);
    g.fillStyle = style === "nouveau" ? "#2c5a40" : "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
    const k = fit(g, name, 700, 72, W - 36);
    g.save(); g.translate(W / 2, H / 2 + 4); g.scale(k, Math.max(k, 0.75)); g.fillText(name, 0, 0); g.restore();
    return;
  }
  // white enamel, a thin black line round the edge
  g.fillStyle = "#f3f2ec"; g.fillRect(0, 0, W, H);
  g.strokeStyle = "#1b1b1b"; g.lineWidth = 3; g.strokeRect(6, 6, W - 12, H - 12);
  const [small, big] = splitName(name);
  g.fillStyle = "#121212"; g.textBaseline = "alphabetic"; g.textAlign = "left";
  if (small) { g.font = `600 40px ${FONT}`; g.fillText(small, 24, 50); }
  const size = small ? 78 : 88, k = fit(g, big, 700, size, W - 44);
  g.save(); g.translate(22, small ? 122 : 102); g.scale(k, Math.max(k, 0.82)); g.fillText(big, 0, 0); g.restore();
}

function signs(g: G) {
  const at = (n: CellName, f: (w: number, h: number) => void) => { const [x, y, w, h] = SPOT[n]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); f(w, h); g.restore(); };
  const oct = (w: number, m: number) => { const r = (w / 2 - m) / Math.cos(Math.PI / 8); g.beginPath(); for (let k = 0; k < 8; k++) { const a = Math.PI / 8 + (k * Math.PI) / 4; g.lineTo(w / 2 + Math.cos(a) * r, w / 2 + Math.sin(a) * r); } g.closePath(); };
  at("stop", (w) => {
    oct(w, 6); g.fillStyle = "#f4f2ee"; g.fill(); oct(w, 17); g.fillStyle = "#bd1622"; g.fill();
    g.fillStyle = "#f6f4f0"; g.textAlign = "center"; g.textBaseline = "alphabetic";
    const k = fit(g, "ARRÊT", 700, 118, 300); g.translate(w / 2, w / 2 + 44); g.scale(k, 1.08); g.fillText("ARRÊT", 0, 0);
  });
  at("back", (w) => { oct(w, 6); g.fillStyle = "#9aa0a3"; g.fill(); g.fillStyle = "#6f7578"; for (const y of [120, 264]) { g.beginPath(); g.arc(w / 2, y, 9, 0, 7); g.fill(); } });
  at("noParking", (w, h) => {
    g.fillStyle = "#f5f4f0"; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 18); g.fill(); g.strokeStyle = "#1c1c1c"; g.lineWidth = 4; g.stroke();
    g.fillStyle = "#111"; g.font = `700 150px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("P", w / 2, 122);
    g.strokeStyle = "#c21826"; g.lineWidth = 20; g.beginPath(); g.arc(w / 2, 116, 88, 0, 7); g.stroke();
    g.beginPath(); g.moveTo(w / 2 - 62, 54); g.lineTo(w / 2 + 62, 178); g.stroke();
    g.fillStyle = "#111"; g.font = `700 40px ${FONT}`; g.fillText("9h – 10h", w / 2, 246); g.font = `700 32px ${FONT}`; g.fillText("MAR.  VEN.", w / 2, 290);
    g.font = `600 22px ${FONT}`; g.fillText("1 AVRIL – 1 DÉC.", w / 2, 326);
    g.fillRect(70, 350, 116, 6); for (const s of [-1, 1]) { g.beginPath(); g.moveTo(w / 2 + s * 78, 353); g.lineTo(w / 2 + s * 54, 340); g.lineTo(w / 2 + s * 54, 366); g.fill(); }
  });
  at("bus", (w, h) => {
    g.fillStyle = "#0a86c6"; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 22); g.fill();
    // the front of a bus, in white
    g.fillStyle = "#fff"; g.beginPath(); g.roundRect(90, 60, 180, 210, 26); g.fill(); g.fillRect(108, 262, 34, 30); g.fillRect(218, 262, 34, 30); g.fillRect(70, 112, 14, 56); g.fillRect(276, 112, 14, 56);
    g.fillStyle = "#0a86c6"; g.beginPath(); g.roundRect(106, 104, 148, 84, 8); g.fill(); g.fillRect(122, 74, 116, 16); for (const x of [122, 238]) { g.beginPath(); g.arc(x, 226, 14, 0, 7); g.fill(); }
    g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = `700 64px ${FONT}`; g.fillText("ARRÊT", w / 2, 356);
    g.fillRect(28, 404, w - 56, 176); g.fillStyle = "#0b3d5c"; g.font = `600 30px ${FONT}`; g.fillText("autobus", w / 2, 436); for (let k = 0; k < 4; k++) g.fillRect(52, 470 + k * 26, w - 104 - (k % 2) * 60, 9);
  });
  const lamp = (n: CellName, c: string, core: string, f: (w: number) => void) => at(n, (w) => { const q = g.createRadialGradient(w / 2, w / 2, 4, w / 2, w / 2, w / 2); q.addColorStop(0, core); q.addColorStop(1, c); g.fillStyle = q; f(w); });
  const round = (w: number) => { g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 4, 0, 7); g.fill(); };
  lamp("red", "#ff1a10", "#ff3a22", round); lamp("yellow", "#ffa200", "#ffb224", round); lamp("green", "#00d67a", "#22e892", round);
  lamp("redSquare", "#ff1a10", "#ff3a22", (w) => g.fillRect(5, 5, w - 10, w - 10));
  lamp("yellowDiamond", "#ffa200", "#ffb224", (w) => { g.beginPath(); g.moveTo(w / 2, 3); g.lineTo(w - 3, w / 2); g.lineTo(w / 2, w - 3); g.lineTo(3, w / 2); g.fill(); });
  lamp("arrow", "#00d67a", "#22e892", () => { g.beginPath(); g.moveTo(64, 10); g.lineTo(108, 62); g.lineTo(78, 62); g.lineTo(78, 116); g.lineTo(50, 116); g.lineTo(50, 62); g.lineTo(20, 62); g.fill(); });
  at("hand", () => {
    g.fillStyle = "#ff7a18"; g.strokeStyle = "#ff7a18"; g.lineCap = "round"; g.lineWidth = 19;
    for (const [x, y] of [[66, 48], [88, 32], [110, 34], [131, 50]]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + (98 - x) * 0.12, 108); g.stroke(); }
    g.beginPath(); g.moveTo(154, 92); g.lineTo(126, 128); g.stroke(); g.beginPath(); g.roundRect(58, 94, 82, 74, 26); g.fill();
  });
  at("walk", () => {
    g.fillStyle = "#f4f6ff"; g.strokeStyle = "#f4f6ff"; g.lineCap = "round"; g.lineJoin = "round";
    g.beginPath(); g.arc(100, 28, 16, 0, 7); g.fill();
    const l = (w: number, ...p: number[]) => { g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
    l(28, 98, 62, 94, 106); l(16, 94, 110, 112, 140, 118, 174); l(16, 92, 110, 78, 142, 54, 168); l(12, 98, 60, 124, 84, 138, 104); l(12, 94, 60, 68, 82, 62, 108);
  });
}
