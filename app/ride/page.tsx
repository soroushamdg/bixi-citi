import type { Metadata, Viewport } from "next";
import { RideEntry } from "@/components/ride/RideEntry";
import "./ride.css";

const title = "Ride Montréal · BIXI Citi", description = "Take a BIXI down real Montréal streets in 3D: real buildings, trees, shops and live stations, built from the city’s open records. Unofficial.";
export const metadata: Metadata = {
  title, description,
  alternates: { canonical: "/ride" },
  // the picture is opengraph-image.png beside this file
  openGraph: { title: "Ride Montréal", description, type: "website", url: "/ride" },
  twitter: { card: "summary_large_image", title: "Ride Montréal", description },
};
export const viewport: Viewport = { themeColor: "#14171d", colorScheme: "dark", width: "device-width", initialScale: 1, viewportFit: "cover" };

/** The first screen is static; links with ?at=, ?station= or ?trip= are read in the browser. */
export default function RidePage() {
  return <RideEntry />;
}
