"use client";
import dynamic from "next/dynamic";
import { goTo } from "./phase";
import { useRuntime } from "./runtime";
import { Icon, Key } from "./ui";

const Panel = dynamic(() => import("./data/Panel"), { loading: () => <p className="rd-dim">Fetching the numbers…</p> });

/** A sheet beside the street for BIXI's numbers; the ride goes on next to it. */
export default function DataSlot() {
  const touch = useRuntime((s) => s.input === "touch");
  return (
    <aside className="rd-data" aria-label="BIXI data">
      <header><h2>BIXI data</h2><button type="button" className="rd-btn" aria-label="Close" onClick={() => goTo("ride")}>{touch ? Icon.close : <Key>T</Key>}</button></header>
      <div className="rd-data-in"><Panel /></div>
    </aside>
  );
}
