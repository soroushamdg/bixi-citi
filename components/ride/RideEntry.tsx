"use client";
/** What /ride sends first: the opening screen, at once. The interface and the game follow in their own chunks. */
import dynamic from "next/dynamic";
import { Opening } from "./Opening";

const RideApp = dynamic(() => import("./RideApp"), { ssr: false });

export function RideEntry() {
  return (
    <main className="rd">
      <RideApp />
      <Opening />
    </main>
  );
}
