"use client";
/** The pause menu. The street stays in sight, darkened, behind it. */
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { rideUI, useRide, type MenuPage } from "@/lib/ride/store";
import { FINDS } from "@/ride/finds/list";
import { Controls } from "./pages/Controls";
import { Settings } from "./pages/Settings";
import { goTo, menuBack as back } from "./phase";
import { useRuntime } from "./runtime";
import { Icon, Key } from "./ui";

// each with its own waiting state: without one, React would set the whole ride aside while a page loads
const loading = () => <p className="rd-dim">One moment…</p>;
const Finds = dynamic(() => import("./pages/Finds"), { loading });
const Credits = dynamic(() => import("./pages/Credits"), { loading });
const TITLE: Record<Exclude<MenuPage, "none">, string> = { finds: "Finds", settings: "Settings", controls: "Controls", credits: "Credits" };
const open = (page: MenuPage) => rideUI.setState({ page });

const FOCUS = "button:not([disabled]):not([tabindex='-1']),a[href],input:not([disabled]),[tabindex='0']";
const visible = (e: HTMLElement) => e.offsetParent !== null;
const stops = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>(FOCUS)].filter(visible);

/** one step in a direction, for arrow keys and the gamepad alike */
function move(root: HTMLElement, dir: "up" | "down" | "left" | "right") {
  const on = document.activeElement as HTMLElement | null, nav = root.querySelector<HTMLElement>("nav")!, page = root.querySelector<HTMLElement>(".rd-page");
  if (!on || !root.contains(on) || on === root) { stops(nav)[0]?.focus(); return; }
  const inNav = nav.contains(on);
  if (dir === "right" && inNav) { if (page) (stops(page).find((e) => !e.matches(".rd-back")) ?? page).focus(); else if (on.dataset.page) on.click(); return; }
  if (dir === "left" && !inNav && !on.matches("[role=radio],input")) { nav.querySelector<HTMLElement>("[aria-current]")?.focus(); return; }
  if (dir === "left" || dir === "right") {
    if (on.matches("input[type=range]")) {
      const i = on as HTMLInputElement, steps = Math.max(1, Math.round((+i.max - +i.min) / +i.step / 40));
      if (dir === "left") i.stepDown(steps); else i.stepUp(steps);
      // tell React: it watches the native event, not the property
      const v = i.value;
      i.value = "";
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(i, v);
      i.dispatchEvent(new Event("input", { bubbles: true }));
    } else if (on.matches("[role=radio]")) on.dispatchEvent(new KeyboardEvent("keydown", { key: dir === "left" ? "ArrowLeft" : "ArrowRight", bubbles: true }));
    return;
  }
  const list = stops(inNav || !page ? nav : page), next = list[list.indexOf(on) + (dir === "down" ? 1 : -1)];
  if (next) next.focus();
  else if (page && !inNav) page.scrollBy({ top: dir === "down" ? 160 : -160 });
}
function usePad(root: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    // buttons held while the menu opens do not count
    let was = ~0, hold = 0;
    const t = setInterval(() => {
      const p = [...(navigator.getGamepads?.() ?? [])].find((g) => g?.connected), el = root.current;
      if (!p || !el) return;
      const b = (i: number) => !!p.buttons[i]?.pressed, x = p.axes[0] ?? 0, y = p.axes[1] ?? 0;
      const now = [b(12) || y < -0.6, b(13) || y > 0.6, b(14) || x < -0.6, b(15) || x > 0.6, b(0), b(1), b(9)].reduce((s, v, i) => s | (v ? 1 << i : 0), 0);
      const hit = now & ~was, dirs = now & 15;
      hold = dirs && dirs === (was & 15) ? hold + 1 : 0;
      was = now;
      // a held direction repeats
      const go = hold > 6 && hold % 2 === 0 ? dirs : hit & 15;
      (["up", "down", "left", "right"] as const).forEach((d, i) => { if (go & (1 << i)) move(el, d); });
      if (hit & 16) (document.activeElement as HTMLElement | null)?.click();
      if (hit & 32) back();
      if (hit & 64) goTo("ride");
    }, 60);
    return () => clearInterval(t);
  }, [root]);
}

export function Menu() {
  const page = useRide((s) => s.page), found = useRide((s) => Object.keys(s.finds).length), root = useRef<HTMLDivElement>(null), router = useRouter();
  const keys = useRuntime((s) => s.input === "keys");
  usePad(root);
  useEffect(() => { root.current?.querySelector<HTMLElement>("nav button")?.focus({ preventScroll: true }); }, []);
  // a new page starts at its top
  useEffect(() => { root.current?.querySelector(".rd-page")?.scrollTo(0, 0); }, [page]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const el = root.current!;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); back(); return; }
    if (e.key === "Tab") {
      const l = stops(el), i = l.indexOf(document.activeElement as HTMLElement), n = e.shiftKey ? i - 1 : i + 1;
      if (n < 0 || n >= l.length) { e.preventDefault(); l[e.shiftKey ? l.length - 1 : 0]?.focus(); }
      return;
    }
    const dir = ({ ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" } as const)[e.key];
    if (!dir || e.defaultPrevented) return;
    // sliders answer to left and right themselves
    if ((e.target as HTMLElement).matches("input[type=range]") && (dir === "left" || dir === "right")) return;
    e.preventDefault();
    move(el, dir);
  };

  const pageItem = (p: Exclude<MenuPage, "none">, extra?: string) => (
    <button type="button" data-page={p} aria-current={page === p ? "page" : undefined} onClick={() => open(page === p && matchMedia("(min-width:761px)").matches ? "none" : p)}>
      {TITLE[p]}{extra && <small className="num">{extra}</small>}
    </button>
  );
  const go = (label: string, key: string, act: () => void) => <button type="button" onClick={act}>{label}{keys && <Key>{key}</Key>}</button>;
  return (
    <div ref={root} className="rd-menu" data-page={page} role="dialog" aria-modal="true" aria-label="Paused" onKeyDown={onKeyDown} tabIndex={-1}>
      <nav aria-label="Menu">
        {go("Ride on", "Esc", () => goTo("ride"))}
        {go("City map", "M", () => goTo("map"))}
        {go("Photo", "P", () => goTo("photo"))}
        {go("BIXI data", "T", () => goTo("data"))}
        <hr />
        {pageItem("finds", FINDS.length ? `${found} of ${FINDS.length}` : undefined)}
        {pageItem("settings")}
        {pageItem("controls")}
        {pageItem("credits")}
        <hr />
        <button type="button" className="rd-leave" onClick={() => router.push("/")}>Back to the dashboard</button>
      </nav>
      {page !== "none" && (
        <section className="rd-page" aria-labelledby="rd-page-title" tabIndex={-1}>
          <header>
            <button type="button" className="rd-back" onClick={back} aria-label="Back to the menu">{Icon.back}</button>
            <h2 id="rd-page-title">{TITLE[page]}</h2>
          </header>
          {page === "settings" && <Settings />}
          {page === "controls" && <Controls />}
          {page === "finds" && <Finds />}
          {page === "credits" && <Credits />}
        </section>
      )}
    </div>
  );
}
