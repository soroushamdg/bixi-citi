/** The property roll by street and civic number: storeys, year, use, dwellings. */
import { records } from "./records";
import { streetKey } from "./names";

export interface Lot { lo: number; hi: number; year: number; storeys: number; use: number; units: number; area: number; condo: boolean }

/** Several records at one address (condominiums) read as one building. */
export function mergeLots(a: Lot[]): Lot {
  if (a.length === 1) return a[0];
  const mode = (v: number[]) => { const m = new Map<number, number>(); let best = 0, n = 0; for (const x of v) if (x) { const c = (m.get(x) ?? 0) + 1; m.set(x, c); if (c > n) { n = c; best = x; } } return best; };
  return {
    lo: Math.min(...a.map((l) => l.lo)), hi: Math.max(...a.map((l) => l.hi)), year: mode(a.map((l) => l.year)),
    storeys: Math.max(...a.map((l) => l.storeys)), use: mode(a.map((l) => l.use)), units: a.reduce((s, l) => s + l.units, 0), area: a.reduce((s, l) => s + l.area, 0), condo: a.some((l) => l.condo),
  };
}

export class Roll {
  readonly by = new Map<string, Lot[]>();
  size = 0;
  add(street: string, l: Lot) { const k = streetKey(street), a = this.by.get(k); if (a) a.push(l); else this.by.set(k, [l]); this.size++; }
  done() { for (const a of this.by.values()) a.sort((p, q) => p.lo - q.lo); }
  /** the lot that holds a civic number: same side of the street, range covering it */
  find(key: string, civic: number): Lot | null {
    const a = this.by.get(key);
    if (!a || !civic) return null;
    const hit = a.filter((l) => l.lo <= civic && l.hi >= civic && (l.lo - civic) % 2 === 0);
    if (!hit.length) return null;
    const tight = Math.min(...hit.map((l) => l.hi - l.lo));
    return mergeLots(hit.filter((l) => l.hi - l.lo <= tight + 8));
  }
}

export async function readRoll(): Promise<Roll> {
  const r = new Roll();
  for await (const u of records("uev")) {
    const lo = parseInt(u.CIVIQUE_DEBUT ?? "", 10), hi = parseInt(u.CIVIQUE_FIN ?? "", 10) || lo, use = parseInt(u.CODE_UTILISATION ?? "", 10) || 0;
    if (!lo || !u.NOM_RUE) continue;
    // parking spaces, lockers, vacant land and streets say nothing about a building
    if ((use >= 4500 && use < 4700) || use >= 9000 || (use >= 1900 && use < 2000)) continue;
    const year = parseInt(u.ANNEE_CONSTRUCTION ?? "", 10) || 0, condo = u.CATEGORIE_UEF === "Condominium";
    r.add(u.NOM_RUE, { lo, hi: Math.max(lo, hi), year: year >= 1640 && year <= 2026 ? year : 0, storeys: parseInt(u.ETAGE_HORS_SOL ?? "", 10) || 0, use, units: parseInt(u.NOMBRE_LOGEMENT ?? "", 10) || 0, area: parseFloat(u.SUPERFICIE_BATIMENT ?? "") || 0, condo });
  }
  r.done();
  return r;
}
