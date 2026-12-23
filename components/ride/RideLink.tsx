import Link from "next/link";
import css from "./RideLink.module.css";

/** The way into the ride, for the main site. `small` leaves out the second line. */
export function RideLink({ small = false, className }: { small?: boolean; className?: string }) {
  return (
    <Link href="/ride" prefetch={false} title="Ride the city: take a BIXI down real streets in 3D" className={[css.link, small && css.small, className].filter(Boolean).join(" ")}>
      <svg viewBox="0 0 40 24" width="40" height="24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle className={css.wheel} cx="8.5" cy="15.5" r="6" /><circle className={css.wheel} cx="31" cy="15.5" r="6" />
        <path d="M8.5 15.5 13.5 8.5M13 5.5h-2.5M13 5.5 19 15.5h-10.5M31 15.5 26.5 3.5h3.5M27.3 7.5C25 11 22 13.5 19 15.5" />
      </svg>
      <span>
        <b>Ride the city</b>
        {!small && <small>Take a BIXI down real streets</small>}
      </span>
    </Link>
  );
}
