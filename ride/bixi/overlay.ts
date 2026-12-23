/** Plain DOM over the canvas: the card at the dock, the label of a real ride, the curtain while the city moves. */
import "./overlay.css";

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
export interface CardText {
  title: string; sub?: string;
  nums?: Array<{ value: string; unit?: string; name: string }>;
  /** lengths 0…1 */
  bars?: Array<{ name: string; value: string; k: number; colour: string }>;
  foot?: string;
}
export interface Overlay {
  /** null takes it away; `ms` lets it leave by itself */
  card(c: CardText | null, ms?: number): void;
  /** over a point on the canvas, CSS pixels; null hides */
  label(strong: string, rest: string, x: number, y: number): void;
  unlabel(): void;
  curtain(title: string | null, sub?: string): void;
  dispose(): void;
}

let shared: { o: Overlay; users: number; at: HTMLElement } | null = null;
/** stations and trips write on the same sheet */
export function overlayOn(canvas: HTMLCanvasElement): Overlay {
  const at = canvas.parentElement ?? document.body;
  if (shared?.at === at) { shared.users++; return shared.o; }
  const root = el("div", "bx"), card = el("section", "bx-card"), label = el("p", "bx-label"), strong = el("b"), rest = el("span"), curtain = el("div", "bx-curtain"), cT = el("strong"), cS = el("span");
  card.setAttribute("role", "status"); label.setAttribute("aria-hidden", "true");
  card.dataset.off = label.dataset.off = curtain.dataset.off = "";
  label.append(strong, " ", rest); curtain.append(cT, cS); root.append(label, card, curtain); at.append(root);
  let timer: ReturnType<typeof setTimeout> | undefined, half = 0, text = "";
  const off = (e: HTMLElement, v: boolean) => { if (v) e.dataset.off = ""; else delete e.dataset.off; };
  const mine: { o: Overlay; users: number; at: HTMLElement } = { at, users: 1, o: {
    card(c, ms) {
      clearTimeout(timer);
      if (!c) { off(card, true); return; }
      const kids: HTMLElement[] = [el("h3", "", c.title)];
      if (c.sub) kids.push(el("p", "bx-sub", c.sub));
      if (c.nums) { const n = el("div", "bx-nums"); for (const x of c.nums) { const d = el("div"), b = el("b", "", x.value); if (x.unit) b.append(" ", el("small", "", x.unit)); d.append(b, el("span", "", x.name)); n.append(d); } kids.push(n); }
      if (c.bars) { const n = el("div", "bx-bars"); for (const x of c.bars) { const d = el("div"), i = el("i"); i.style.setProperty("--w", `${Math.round(x.k * 100)}%`); i.style.setProperty("--c", x.colour); d.append(el("span", "", x.name), el("b", "", x.value), i); n.append(d); } kids.push(n); }
      if (c.foot) kids.push(el("p", "bx-foot", c.foot));
      card.replaceChildren(...kids);
      off(card, false);
      if (ms) timer = setTimeout(() => off(card, true), ms);
    },
    label(s, r, x, y) {
      if (s + r !== text) { text = s + r; strong.textContent = s; rest.textContent = r; half = label.offsetWidth / 2; }
      const w = at.clientWidth, cx = Math.min(w - half - 8, Math.max(half + 8, x));
      label.style.transform = `translate(${(cx - half).toFixed(1)}px,${(y - label.offsetHeight - 14).toFixed(1)}px)`;
      off(label, false);
    },
    unlabel() { if (label.dataset.off === undefined) off(label, true); },
    curtain(t, s = "") { if (t !== null) { cT.textContent = t; cS.textContent = s; } off(curtain, t === null); },
    dispose() { if (--mine.users > 0) return; clearTimeout(timer); root.remove(); if (shared === mine) shared = null; },
  } };
  shared = mine;
  return mine.o;
}
