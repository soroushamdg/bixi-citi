/**
 * Step 1 of the ride build: Montréal's open data, read through the public
 * CKAN datastore API (donnees.montreal.ca, CC BY 4.0) into gzipped NDJSON.
 *
 *   npm run ride:fetch            # skips layers that are already cached
 *
 * Outputs: .cache/mtl/{layer}.ndjson.gz, one record per line.
 */
import { createWriteStream, existsSync } from "node:fs";
import { mkdir, rename } from "node:fs/promises";
import { createGzip } from "node:zlib";
import { once } from "node:events";

export const MTL_DIR = ".cache/mtl";
const API = "https://donnees.montreal.ca/api/3/action/datastore_search";

export const LAYERS = {
  /** kerb-accurate polygons of roadways, sidewalks, islands and intersections */
  voirie: {
    id: "98af4fca-429a-41e3-8300-80a9f52e231b", page: 8000,
    fields: ["ID_VOI_VOIRIE_AGR", "ACTIF_VOIRIE", "CATEGORIECHAUSSEE_REF", "MATERIAUCHAUSSEE_REF", "MATERIAUTROTTOIR_REF", "MATERIAUINTER_REF", "MATERIAUILOT_REF", "TYPEILOT_REF", "TYPEZONE_REF", "TYPEUSAGECYCLABLE_REF", "UTILISATION_REF", "POSITION_REF", "GEOMETRY"],
  },
  /** property roll: storeys, year built, use, by civic address (no geometry) */
  uev: {
    id: "2b9dfc3d-91d3-48de-b32c-a2a6d9417079", page: 32000,
    fields: ["CIVIQUE_DEBUT", "CIVIQUE_FIN", "NOM_RUE", "ETAGE_HORS_SOL", "NOMBRE_LOGEMENT", "ANNEE_CONSTRUCTION", "CODE_UTILISATION", "LIBELLE_UTILISATION", "CATEGORIE_UEF", "SUPERFICIE_BATIMENT", "NO_ARROND_ILE_CUM"],
  },
  /** street-level premises: where a shop is and what trade it plies */
  shops: {
    id: "01ded48e-f982-4703-975e-4be0769ef3ee", page: 32000,
    fields: ["NOM_ETAB", "T_COMMERCE", "CIVIQUE", "NOM_VOIE", "ETAGE", "USAGE1", "USAGE2", "USAGE3", "VACANT_A_LOUER", "LAT", "LONG"],
  },
  /** every public tree, with species and trunk diameter */
  trees: {
    id: "64e28fe6-ef37-437a-972d-d1d3f1f7d891", page: 32000,
    fields: ["INV_TYPE", "Emplacement", "Sigle", "Essence_latin", "Essence_fr", "DHP", "Arbre_remarquable", "Longitude", "Latitude"],
  },
  poles: { id: "091a3d3a-716c-44d7-b1c0-3144d6953f66", page: 32000, fields: ["DESCRIPTION_RTP", "LONGITUDE", "LATITUDE"] },
  signals: { id: "e69f6f40-8241-4f21-b104-b2091d1cf122", page: 32000, fields: ["RUE_1", "RUE_2", "Longitude", "Latitude"] },
  murals: { id: "f02401c2-8336-4086-9955-4c5592ace72e", page: 32000, fields: ["artiste", "adresse", "annee", "latitude", "longitude"] },
} as const;
export type LayerName = keyof typeof LAYERS;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function page(url: string): Promise<{ total: number; records: Record<string, unknown>[] }> {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(180_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return ((await r.json()) as { result: { total: number; records: Record<string, unknown>[] } }).result;
    } catch (e) {
      if (attempt >= 4) throw e;
      await sleep(4000 * (attempt + 1));
    }
  }
}

async function fetchLayer(name: LayerName) {
  const { id, page: size, fields } = LAYERS[name];
  const out = `${MTL_DIR}/${name}.ndjson.gz`;
  if (existsSync(out)) return console.log(`${name}: cached`);
  const gz = createGzip({ level: 6 }), file = createWriteStream(out + ".part");
  gz.pipe(file);
  let n = 0, total = Infinity;
  while (n < total) {
    const q = new URLSearchParams({ resource_id: id, limit: String(size), offset: String(n), sort: "_id", fields: fields.join(",") });
    const r = await page(`${API}?${q}`);
    total = r.total;
    if (!r.records.length) break;
    for (const rec of r.records) if (!gz.write(JSON.stringify(rec) + "\n")) await once(gz, "drain");
    n += r.records.length;
    console.log(`${name}: ${n} / ${total}`);
    await sleep(700);
  }
  gz.end();
  await once(file, "close");
  await rename(out + ".part", out);
}

async function main() {
  await mkdir(MTL_DIR, { recursive: true });
  const only = process.argv.slice(2).filter((a) => a in LAYERS) as LayerName[];
  for (const name of only.length ? only : (Object.keys(LAYERS) as LayerName[])) await fetchLayer(name);
}
if (process.argv[1]?.endsWith("fetch-mtl.ts")) main().catch((e) => { console.error(e); process.exit(1); });
