"use client";
/** What a phone gets instead of the ride: it is made for a desktop. Nothing of the game is downloaded. */
import { useState } from "react";

export function RidePhone() {
  const [copied, setCopied] = useState(false);
  const send = async () => {
    const url = `${location.origin}/ride${location.search}`;
    try {
      if (navigator.share) await navigator.share({ title: "Ride Montréal", url });
      else { await navigator.clipboard.writeText(url); setCopied(true); }
    } catch { /* closed again, or not allowed: the address is still in the address bar */ }
  };
  return (
    <section className="rd-phone" aria-labelledby="rd-phone-title">
      <p className="rd-small">BIXI Citi · made for desktop</p>
      <h1 id="rd-phone-title">Open this on a bigger screen</h1>
      <p className="rd-lede">The 3D ride through Montréal needs a laptop or desktop. Send yourself the link and open it there.</p>
      <button type="button" className="rd-start" onClick={send}>{copied ? "Link copied" : "Send the link"}</button>
    </section>
  );
}
