"use client";
/** What /ride sends first: the opening screen, at once. The interface and the game follow in their own chunks. */
import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";
import { isPhone } from "@/lib/device";
import { rideUI } from "@/lib/ride/store";
import { Failure } from "./Failure";
import { Opening } from "./Opening";
import { RidePhone } from "./RidePhone";

const GONE = "The ride itself could not be downloaded.";
// without this, a lost connection would leave the first screen loading for ever
const lost = () => { rideUI.setState({ failed: GONE }); return { default: () => <Failure why={GONE} /> }; };
const RideApp = dynamic(() => import("./RideApp").catch(lost), { ssr: false });

// asked once: a tablet window made narrow halfway through a ride keeps its ride
let phone: "yes" | "no" | undefined;
const never = () => () => {}, ask = () => (phone ??= isPhone() ? "yes" : "no");

export function RideEntry() {
  // the server cannot know; until the browser answers, ride.css shows the right one of the two and nothing is fetched
  const gate = useSyncExternalStore(never, ask, () => "unknown");
  return (
    <main className="rd" data-phone={gate}>
      {gate === "no" && <RideApp />}
      {gate !== "yes" && <Opening />}
      {gate !== "no" && <RidePhone />}
    </main>
  );
}
