"use client";
import Link from "next/link";
import { PlanCanvas } from "./PlanCanvas";

/** The ride cannot go on: what happened, and two ways out. */
export function Failure({ why }: { why: string }) {
  const [title, text] =
    why === "webgl2" ? ["This browser can’t draw the city", "The ride needs WebGL 2. Turn on hardware acceleration in your browser’s settings, or open the ride in a current version of Chrome, Edge, Firefox or Safari."]
    : why === "lost" ? ["The graphics card stopped", "Your device took its graphics memory back, which happens after sleep or when many tabs are open. Your finds and settings are saved. If it happens again, choose a lower picture quality."]
    : ["The city didn’t load", "Part of the ride could not be downloaded or started. Check your connection and try again. Your finds and settings are saved."];
  return (
    <section className="rd-open rd-fail" role="alert">
      <PlanCanvas still />
      <div className="rd-open-text">
        <h1>{title}</h1>
        <p className="rd-lede">{text}</p>
        <div className="rd-row">
          <button type="button" className="rd-start" onClick={() => location.reload()}>Try again</button>
          <Link className="rd-quiet" href="/">Back to the dashboard</Link>
        </div>
        {why !== "webgl2" && why !== "lost" && <p className="rd-small">{why}</p>}
      </div>
    </section>
  );
}
