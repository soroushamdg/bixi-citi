/** What a building looks like, reasoned from what the records say about it. Pure and tested. */
import { STYLE, type Style } from "../../lib/ride/format";

export interface Facts {
  year: number;      // 0 unknown
  storeys: number;
  use: number;       // property-roll land-use code, 0 unknown (1000 housing, 2xxx–3xxx industry, 5xxx trade, 6xxx services…)
  units: number;
  type: string;      // OSM building=*
  area: number;      // footprint m²
  height: number;    // m
  hood: string;
  frontage: number;  // m of street front
  shops: boolean;
  alleyOnly: boolean; // sees an alley or a yard but no street
  tags: Record<string, string>;
  seed: number;      // 0…1
}

const OLD = /Vieux-Montréal/, PLEX_HOODS = /Plateau|Mile End|Patrie|Rosemont|Italie|Village|Centre-Sud|Hochelaga|Maisonneuve|Villeray|Pointe|Sud-Ouest|Outremont|Extension|Henri/;

export function styleOf(f: Facts): Style {
  const { year: y, storeys: l, use, type: t, area, hood, tags, seed } = f;
  if (/^(church|cathedral|chapel|synagogue|temple|mosque)$/.test(t) || (tags.amenity === "place_of_worship" && !/^(yes|retail|commercial|apartments)$/.test(t))) return STYLE.church;
  if (/^(garage|garages|shed|carport|hut|outbuilding|allotment_house|kiosk|service|greenhouse|cabin|toilets)$/.test(t) && l <= 3 && f.height < 14) return STYLE.shed;
  if (f.alleyOnly && area < 70 && l <= 2 && f.height < 9) return STYLE.shed;
  if (/^(school|hospital|university|college|kindergarten|public|civic|government|library|fire_station|train_station|transportation|museum|stadium|sports_centre|sports_hall|grandstand|dormitory)$/.test(t) || /^(school|hospital|university|college|library|fire_station|police|townhall|courthouse|theatre|arts_centre|community_centre)$/.test(tags.amenity ?? "") || tags.tourism === "museum" || (use >= 6500 && use < 6900 && area > 400 && l < 12))
    return l > 12 ? STYLE.towerConcrete : STYLE.civic;
  if (l >= 12 || f.height > 40) {
    if (y && y < 1945) return STYLE.office;
    if (y >= 1995) return STYLE.towerGlass;
    return use >= 5000 && use < 7000 && (y >= 1975 || seed < 0.4) ? STYLE.towerGlass : STYLE.towerConcrete;
  }
  if (l <= 2 && area > 2500 && /Vieux-Montréal|Havre|Griffintown/.test(hood) && !/^(retail|office|hotel)$/.test(t)) return STYLE.warehouse; // port sheds
  if (OLD.test(hood) && (!y || y < 1935)) return STYLE.oldMontreal;
  if (t === "warehouse") return !y || y < 1945 ? STYLE.industrial : STYLE.warehouse;
  if (t === "industrial" || (use >= 2000 && use < 4000) || use === 6379 || (use >= 5030 && use < 5040)) return y && y > 1955 && l <= 2 ? STYLE.warehouse : l <= 1 && area > 700 ? STYLE.warehouse : STYLE.industrial;
  const trade = (use >= 5000 && use < 7000) || /^(office|commercial|retail|hotel|bank)$/.test(t);
  if (trade || !use) {
    if (l >= 6 && (trade || area > 600)) return y && y >= 1985 ? STYLE.condo : y && y >= 1950 ? STYLE.towerConcrete : STYLE.office;
    if (trade && area > 900 && l <= 2) return y && y > 1950 ? STYLE.warehouse : STYLE.industrial;
    if (trade && l >= 3 && area > 350) return y && y > 1965 ? STYLE.modernLow : STYLE.office;
    if (trade && t === "office" && l >= 3) return STYLE.office;
  }
  if (y >= 2000) return l >= 4 && (area > 220 || f.units > 8) ? STYLE.condo : STYLE.modernLow;
  if (y >= 1980) return l >= 5 ? STYLE.condo : STYLE.modernLow;
  if (y >= 1948) return l >= 3 || f.units > 4 ? STYLE.walkup : STYLE.brickRow;
  // the older city; with no year the neighbourhood decides
  if (l >= 4) return area > 260 || f.units > 6 ? STYLE.brickRow : l === 4 && seed < 0.35 ? STYLE.greystone : STYLE.brickRow;
  if (f.shops && l <= 3 && area > 420) return STYLE.brickRow;
  const early = y > 0 && y <= 1912;
  if (/Quartier latin|Milton|Mille carré|Carré Saint-Louis/.test(hood)) return seed < 0.72 ? STYLE.greystone : STYLE.plex;
  if (l === 1) return STYLE.brickRow;
  if (early && /Plateau|Village|Mile End|Sud-Ouest|Pointe/.test(hood) && seed < 0.3) return STYLE.greystone;
  if (PLEX_HOODS.test(hood) && f.frontage < 16 && (!f.units || f.units <= 7) && l <= 3) return STYLE.plex;
  if (area > 380 || f.units > 7) return STYLE.brickRow;
  if (y >= 1935 || !PLEX_HOODS.test(hood)) return /Westmount|Mille carré/.test(hood) && seed < 0.3 ? STYLE.greystone : STYLE.brickRow;
  return STYLE.plex;
}

/** metres from the ground to the top of the parapet */
export function heightOf(style: Style, storeys: number, area: number, seed: number): number {
  switch (style) {
    case STYLE.church: return Math.min(24, 9 + Math.sqrt(area) * 0.28);
    case STYLE.shed: return Math.max(1, storeys) * 2.7 + 0.2;
    case STYLE.industrial: return storeys * 4.1 + 1;
    case STYLE.warehouse: return storeys * 4.6 + 0.8;
    case STYLE.oldMontreal: return storeys * 3.4 + 1.1;
    case STYLE.greystone: return storeys * 3.35 + 1.5;
    case STYLE.plex: return storeys * 3.15 + 1 + seed * 0.5;
    case STYLE.office: return storeys * 3.8 + 1.2;
    case STYLE.towerGlass: return storeys * 3.5 + 3;
    case STYLE.towerConcrete: return storeys * 3.1 + 2.5;
    case STYLE.civic: return storeys * 4 + 1.2;
    default: return storeys * 3.1 + 0.9 + seed * 0.3;
  }
}
/** storeys that fit a known height */
export const storeysFor = (style: Style, h: number) => Math.max(1, Math.round((h - 1) / (style === STYLE.towerGlass || style === STYLE.office || style === STYLE.civic ? 3.75 : style === STYLE.industrial || style === STYLE.warehouse ? 4.2 : 3.15)));
