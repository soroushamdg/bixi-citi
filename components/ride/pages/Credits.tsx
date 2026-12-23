"use client";
import { CREDITS } from "@/lib/ride/credits";

export default function Credits() {
  return (
    <>
      <p>The city is built from public records. Buildings, streets, trees, lamps, shops and stations are real. Cars, passers-by and the weather are invented for atmosphere.</p>
      <p>Map data © OpenStreetMap contributors, under the Open Database Licence. Trees, shops, signals and street surfaces from Ville de Montréal open data, CC BY 4.0. Trips and station counts from BIXI Montréal open data.</p>
      <p className="rd-dim">This is an unofficial project. It is not affiliated with BIXI Montréal, the Ville de Montréal or the shops you pass.</p>
      {CREDITS.map((g) => (
        <section key={g.area} className="rd-credits">
          <h3>{g.title}</h3>
          <ul>
            {g.items.map((c) => (
              <li key={`${c.url}${c.title}${c.used}`}>
                <a href={c.url} target="_blank" rel="noreferrer">{c.title}</a>
                <span>{[c.author, c.licence].filter(Boolean).join(", ")}</span>
                <span className="rd-dim">{c.used}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
