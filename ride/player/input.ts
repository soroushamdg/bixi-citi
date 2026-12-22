/**
 * Hands on the controls: keyboard (by position, so AZERTY works), mouse or finger drag, wheel, gamepad, and touch through
 * the shared `input` object. Everything is let go the moment the ride is not on screen.
 */
import { rideUI } from "@/lib/ride/store";
import type { Controls } from "./physics";

/** What the touch controls hold down. Anyone may write it; the ride reads it every frame. */
export const input = {
  steer: 0, pedal: 0, brake: 0,
  sprint: false, hop: false, skid: false, wheelie: false, noHands: false,
};
export type Press = "bell" | "view" | "reset";
const PRESS: Record<string, Press> = { KeyB: "bell", KeyV: "view", KeyR: "reset" };
const OURS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ShiftLeft", "ShiftRight", "Space", "KeyC", "KeyX", "KeyZ", "KeyQ", ...Object.keys(PRESS)]);
/** gamepad buttons of the standard layout */
const PAD = { hop: 0, bell: 1, wheelie: 2, dock: 3, skid: 4, sprint: 5, brake: 6, pedal: 7, stickL: 10, view: 11, up: 12, down: 13 } as const;
const curve = (v: number) => { const a = Math.max(0, Math.abs(v) - 0.12) / 0.88; return Math.sign(v) * a ** 1.5; };
const typing = (t: EventTarget | null) => t instanceof HTMLElement && t.matches("input,textarea,select,[contenteditable]");

export interface Look {
  /** dragged since last frame, CSS pixels */
  dx: number; dy: number; dragging: boolean;
  /** right stick, −1…1 */
  x: number; y: number;
  /** wheel since last frame, notches */
  zoom: number; back: boolean;
}

export function createInput(canvas: HTMLCanvasElement, onPress: (p: Press) => void) {
  const held = new Set<string>(), c: Controls = { pedal: 0, steer: 0, brake: 0, sprint: false, hop: false, skid: false, wheelie: false, noHands: false };
  const look: Look = { dx: 0, dy: 0, dragging: false, x: 0, y: 0, zoom: 0, back: false };
  let pointer = -1, px = 0, py = 0, was = 0, dragX = 0, dragY = 0, notch = 0;
  const riding = () => rideUI.getState().phase === "ride";
  const letGo = () => { held.clear(); pointer = -1; };

  const down = (e: KeyboardEvent) => {
    if (!riding() || e.metaKey || e.ctrlKey || e.altKey || typing(e.target) || !OURS.has(e.code)) return;
    // Space and arrows would scroll the page or press a focused button
    e.preventDefault();
    if (e.repeat) return;
    held.add(e.code);
    const p = PRESS[e.code];
    if (p) onPress(p);
  };
  const up = (e: KeyboardEvent) => { held.delete(e.code); };
  const pdown = (e: PointerEvent) => {
    if (!riding() || pointer !== -1 || (e.pointerType === "mouse" && e.button > 2)) return;
    pointer = e.pointerId; px = e.clientX; py = e.clientY;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
  };
  const pmove = (e: PointerEvent) => { if (e.pointerId !== pointer) return; dragX += e.clientX - px; dragY += e.clientY - py; px = e.clientX; py = e.clientY; };
  const pup = (e: PointerEvent) => { if (e.pointerId === pointer) pointer = -1; };
  const wheel = (e: WheelEvent) => { if (riding()) notch += Math.max(-3, Math.min(3, (e.deltaMode ? e.deltaY * 33 : e.deltaY) / 100)); };
  const menu = (e: Event) => { if (riding()) e.preventDefault(); };
  addEventListener("keydown", down); addEventListener("keyup", up); addEventListener("blur", letGo);
  canvas.addEventListener("pointerdown", pdown); canvas.addEventListener("pointermove", pmove);
  canvas.addEventListener("pointerup", pup); canvas.addEventListener("pointercancel", pup); canvas.addEventListener("lostpointercapture", pup);
  canvas.addEventListener("wheel", wheel, { passive: true }); canvas.addEventListener("contextmenu", menu);

  const key = (a: string, b?: string) => held.has(a) || (b !== undefined && held.has(b));
  let pads = 0, pad: Gamepad | null = null;
  return {
    c, look,
    /** once a frame */
    read() {
      const on = riding();
      if (!on && (held.size || pointer !== -1)) letGo();
      // asking for gamepads makes garbage: look for a new one twice a second, for its state only when there is one
      if (pad || pads-- <= 0) {
        pads = 30; pad = null;
        const list = navigator.getGamepads?.() ?? [];
        for (let i = 0; i < list.length; i++) if (list[i]?.connected) { pad = list[i]; break; }
      }
      const g = pad, b = (i: number) => (g?.buttons[i]?.pressed ? 1 : 0), v = (i: number) => g?.buttons[i]?.value ?? 0;
      const now = g ? b(PAD.bell) | (b(PAD.view) << 1) | (b(PAD.up) << 2) | (b(PAD.dock) << 3) : 0, hit = now & ~was;
      was = now;
      if (on && hit) {
        if (hit & 1) onPress("bell");
        if (hit & 2) onPress("view");
        if (hit & 4) onPress("reset");
        // whoever offers a dock listens for E
        if (hit & 8) { dispatchEvent(new KeyboardEvent("keydown", { code: "KeyE", key: "e" })); dispatchEvent(new KeyboardEvent("keyup", { code: "KeyE", key: "e" })); }
      }
      const k = on ? 1 : 0, t = input;
      c.pedal = k * Math.min(1, Math.max(key("KeyW", "ArrowUp") ? 1 : 0, v(PAD.pedal), t.pedal));
      c.brake = k * Math.min(1, Math.max(key("KeyS", "ArrowDown") ? 1 : 0, v(PAD.brake), t.brake));
      c.steer = k * Math.max(-1, Math.min(1, (key("KeyD", "ArrowRight") ? 1 : 0) - (key("KeyA", "ArrowLeft") ? 1 : 0) + curve(g?.axes[0] ?? 0) + t.steer));
      c.sprint = on && (key("ShiftLeft", "ShiftRight") || !!b(PAD.sprint) || !!b(PAD.stickL) || t.sprint || t.pedal > 1);
      c.hop = on && (key("Space") || !!b(PAD.hop) || t.hop);
      c.skid = on && (key("KeyC") || !!b(PAD.skid) || t.skid);
      c.wheelie = on && (key("KeyX") || !!b(PAD.wheelie) || t.wheelie);
      c.noHands = on && (key("KeyZ") || t.noHands);
      look.dx = on ? dragX : 0; look.dy = on ? dragY : 0; look.zoom = on ? notch : 0; dragX = dragY = notch = 0;
      look.dragging = on && pointer !== -1;
      look.x = k * curve(g?.axes[2] ?? 0); look.y = k * curve(g?.axes[3] ?? 0);
      look.back = on && (key("KeyQ") || !!b(PAD.down));
    },
    dispose() {
      removeEventListener("keydown", down); removeEventListener("keyup", up); removeEventListener("blur", letGo);
      canvas.removeEventListener("pointerdown", pdown); canvas.removeEventListener("pointermove", pmove);
      canvas.removeEventListener("pointerup", pup); canvas.removeEventListener("pointercancel", pup); canvas.removeEventListener("lostpointercapture", pup);
      canvas.removeEventListener("wheel", wheel); canvas.removeEventListener("contextmenu", menu);
    },
  };
}
export type RideInput = ReturnType<typeof createInput>;
