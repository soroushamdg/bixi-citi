/** Words: street names, shop names, trades, species. Pure and tested. */
import { TREE, type Trade, type TreeKind } from "../../lib/ride/format";

export const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’`´]/g, "'").toLowerCase();

const TYPES = /^(rue|avenue|av|ave|boulevard|boul|blvd|chemin|ch|place|pl|square|allee|ruelle|cours|cote|terrasse|croissant|impasse|passage|promenade|rang|route|voie|quai|montee|esplanade|carre)\b\.?\s*/;
/**
 * One key per street whatever the source writes: "avenue du Mont-Royal Est  (MTL)", "Mont-Royal E" and
 * "Avenue du Mont-Royal Est" all become "mont royal est".
 */
export function streetKey(raw: string): string {
  let s = plain(raw).replace(/\([^)]*\)/g, " ").replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();
  if (TYPES.test(s) && s.replace(TYPES, "")) s = s.replace(TYPES, "");
  s = s.replace(/-/g, " ").replace(/^(d'|l')\s*/, "");
  s = s.replace(/^(de la|de l'|des|du|de|la|le|les)\s+(?=\S)/, "").replace(/^(l'|d')\s*/, "").replace(/'\s*/g, "'");
  s = s.replace(/^(la|le|les)\s+(?=\S)/, "");
  return s.replace(/\bst\b/g, "saint").replace(/\bste\b/g, "sainte").replace(/ (o|w|west)$/, " ouest").replace(/ (e|east)$/, " est").replace(/ n$/, " nord").replace(/ s$/, " sud").replace(/\s+/g, " ").trim();
}

/** short form for a name plate: "Rue Saint-Denis" → "rue Saint-Denis", "Avenue du Mont-Royal Est" → "av. du Mont-Royal E." */
export const plate = (n: string) =>
  n.replace(/^Rue\b/, "rue").replace(/^Avenue\b/, "av.").replace(/^Boulevard\b/, "boul.").replace(/^Chemin\b/, "ch.").replace(/^Place\b/, "pl.").replace(/ Est$/, " E.").replace(/ Ouest$/, " O.");

const SMALL = new Set(["de", "du", "des", "la", "le", "les", "et", "au", "aux", "à", "en", "sur", "chez", "d", "l", "the", "of", "and", "par", "pour", "un", "une"]);
const ACRONYM = /^(BMO|TD|RBC|CIBC|SAQ|SQDC|CLSC|CPE|YMCA|YWCA|IGA|PA|UPS|DHL|BBQ|DJ|MTL|KFC|A&W|CHUM|UQAM|STM|TV|PC|HSBC|SPA|H&M|NYX|EB|LL|XL|USA|CD|DVD|VR|3D|MMA|CF|SDC|OUI|II|III|IV|JJ|QG|AAA)$/;
const LEGAL = /[\s,]*\b(inc|ltée|ltee|ltd|limitée|limitee|enr|s\.?e\.?n\.?c\.?(r\.?l\.?)?|corp|corporation|llp|srl|cie)\b\.?\s*$/i;

/** A name fit for a sign: natural case, no legal suffix, numbered companies blank. */
export function shopName(raw: string): string {
  let s = (raw ?? "").replace(/\s+/g, " ").replace(/\s*\((?:[^)]*)\)\s*$/, "").trim();
  if (!s || /^(vacant|à louer|a louer|local vacant|n\/?a|inconnu|sans nom|aucun|aucune enseigne|pas de nom|non identifié)\b/i.test(s)) return "";
  if (/^\d{4}[\s-]?\d{4}\b/.test(s) && /qu[ée]bec|canada|inc|^\d{4}[\s-]?\d{4}$/i.test(s)) return "";
  for (let k = 0; k < 3; k++) s = s.replace(LEGAL, "").trim();
  s = s.replace(/[\s,;:/-]+$/, "").replace(/^["'“«\s]+|["”»\s]+$/g, "");
  const letters = s.replace(/[^\p{L}]/gu, "");
  if (letters.length > 3 && letters === letters.toUpperCase()) {
    let first = true;
    s = s.replace(/[\p{L}\p{N}&.]+/gu, (w, at: number) => {
      const lead = first;
      first = false;
      if (ACRONYM.test(w) || /^(\p{L}\.)+\p{L}?\.?$/u.test(w) || /\d/.test(w)) return w;
      const l = w.toLowerCase();
      if (!lead && SMALL.has(l)) return l;
      // "L'AMITIÉ" → "L'Amitié", but "CAFE'S" → "Cafe's"
      if (l.length === 1 && s[at - 1] === "'" ) return l;
      return l.charAt(0).toUpperCase() + l.slice(1);
    });
  }
  return s.length > 42 ? s.slice(0, 42).replace(/\s+\S*$/, "") : s;
}

const TRADE_RULES: Array<[RegExp, Trade]> = [
  [/^VACANT/, "vacant"], [/Café, Salon de thé/, "cafe"], [/Bar laitier/, "icecream"], [/Restaurants rapides/, "fastfood"], [/Restaurants|Traiteur/, "restaurant"],
  [/Débits de boisson|Microbrasserie|Discothèque|Bar de/, "bar"], [/Boulangerie/, "bakery"], [/Dépanneur|Kiosque de loterie/, "depanneur"], [/Boucherie/, "butcher"], [/Fromagerie/, "cheese"], [/Poissonnerie/, "fish"],
  [/Épicerie|Supermarché|Fruiterie|\|Alcool|Produits naturels/, "grocery"], [/Pharmacie/, "pharmacy"], [/Coiffure|Esthétique|Perruquier|Produits de beauté/, "hair"],
  [/Tatouage/, "tattoo"], [/Vêtements|Bagages|Bijou|Biens mode/, "clothes"], [/Librairie$/, "books"], [/Passe-temps|collections/, "toys"], [/Instruments de musique/, "records"],
  [/Fleuristes/, "florist"], [/Quincaillerie|Installation et vente|Location d'outils|Serrurier/, "hardware"], [/Sports, vélos/, "bike"], [/Banques|Bureau de change|Encaissement|Autres services financiers/, "bank"],
  [/Optométristes|Ophtalmologie/, "optician"], [/santé|Professionnels de la santé|Vétérinaires|Massage|Dentiste/, "clinic"], [/Galeries d'art|Musée/, "gallery"], [/Antiquaires/, "antiques"],
  [/Entretien des tissus/, "laundry"], [/conditionnement|sportives|Arts martiaux|danse/, "gym"], [/Hôtellerie/, "hotel"], [/spectacle|Cinéma|théâtre/, "theatre"],
  [/Téléphones|électroniques|Ordinateurs|Caméras/, "electronics"], [/ameublement|matelas|Accessoires et décoration/, "furniture"],
  [/Bureaux|Professionnels législatifs|Services d'affaires|Courtiers|Architecture|Organismes publiques/, "office"],
];
/** trade from the survey's three levels of use, helped by the name where the survey lumps trades together */
export function tradeOf(u1: string, u2: string, u3: string, name: string): Trade {
  const n = plain(name);
  if (/\bbagels?\b/.test(n)) return "bagel";
  if (/\b(velos?|bicyclettes?|cycles?|bikes?)\b/.test(n) && !/Restaur/.test(u2)) return "bike";
  if (/\b(disques?|vinyles?|records?)\b/.test(n) && !/Restaur|boisson/.test(u2)) return "records";
  if (/chaussures?|\bshoes?\b|cordonn/.test(n)) return "shoes";
  const use = `${u1}|${u2}|${u3}`;
  if (u1 === "VACANT") return "vacant";
  for (const [re, t] of TRADE_RULES) if (re.test(use) || re.test(u3)) return t;
  return "other";
}

const GENUS: Record<string, TreeKind> = {
  gleditsia: TREE.honeyLocust, ulmus: TREE.elm, zelkova: TREE.elm, fraxinus: TREE.ash, tilia: TREE.linden, quercus: TREE.oak, picea: TREE.spruce, abies: TREE.spruce, tsuga: TREE.spruce, pseudotsuga: TREE.spruce,
  gymnocladus: TREE.honeyLocust, robinia: TREE.honeyLocust, celtis: TREE.hackberry, ginkgo: TREE.ginkgo, malus: TREE.crabapple, prunus: TREE.crabapple, crataegus: TREE.crabapple, pyrus: TREE.crabapple, amelanchier: TREE.crabapple, sorbus: TREE.crabapple, cercis: TREE.crabapple, magnolia: TREE.crabapple,
  pinus: TREE.pine, larix: TREE.pine, populus: TREE.poplar, salix: TREE.poplar, liriodendron: TREE.poplar, syringa: TREE.lilac, betula: TREE.birch, ostrya: TREE.birch, alnus: TREE.birch, acer: TREE.maple, platanus: TREE.maple, liquidambar: TREE.maple,
  thuja: TREE.spruce, thuya: TREE.spruce, juniperus: TREE.spruce, juglans: TREE.ash, carya: TREE.ash, phellodendron: TREE.ash, sophora: TREE.honeyLocust, maackia: TREE.honeyLocust,
};
const COMMON: Array<[RegExp, TreeKind]> = [
  [/erable argente|silver maple|saccharinum/, TREE.silverMaple], [/erable|maple/, TREE.maple], [/frene|\bash\b/, TREE.ash], [/tilleul|linden|basswood/, TREE.linden], [/fevier|locust/, TREE.honeyLocust],
  [/\borme|\belm/, TREE.elm], [/chene|\boak/, TREE.oak], [/micocoulier|hackberry/, TREE.hackberry], [/ginkgo/, TREE.ginkgo], [/pommetier|pommier|crabapple|cherry|cerisier/, TREE.crabapple], [/lilas|lilac/, TREE.lilac],
  [/bouleau|birch/, TREE.birch], [/peuplier|poplar|saule|willow|cottonwood/, TREE.poplar], [/epinette|spruce|sapin|\bfir\b|thuya|cedar/, TREE.spruce], [/\bpin\b|\bpine\b|meleze|larch/, TREE.pine],
];
/** species group from a latin name, else a French or English one */
export function treeKind(latin: string, common = ""): TreeKind {
  const l = plain(latin).trim();
  if (/^acer sacch?arinum|freemanii/.test(l)) return TREE.silverMaple;
  const g = GENUS[l.split(/[\s×]/)[0]];
  if (g != null) return g;
  const c = `${l} ${plain(common)}`;
  for (const [re, k] of COMMON) if (re.test(c)) return k;
  return TREE.other;
}
