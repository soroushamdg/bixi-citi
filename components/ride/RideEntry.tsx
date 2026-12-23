"use client";
/** What /ride sends first: the opening screen, at once. The interface and the game follow in their own chunks. */
import dynamic from "next/dynamic";
import { rideUI } from "@/lib/ride/store";
import { Failure } from "./Failure";
import { Opening } from "./Opening";

const GONE = "The ride itself could not be downloaded.";
// without this, a lost connection would leave the first screen loading for ever
const lost = () => { rideUI.setState({ failed: GONE }); return { default: () => <Failure why={GONE} /> }; };
const RideApp = dynamic(() => import("./RideApp").catch(lost), { ssr: false });

export function RideEntry() {
  return (
    <main className="rd">
      <RideApp />
      <Opening />
    </main>
  );
}
