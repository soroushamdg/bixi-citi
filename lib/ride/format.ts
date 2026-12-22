/**
 * What the ride build (scripts/ride) writes and the game reads.
 *
 * public/ride/index.json            RideIndex
 * public/ride/terrain.bin.gz        lib/ride/terrain.ts
 * public/ride/graph.json.gz         StreetGraphFile
 * public/ride/tiles/{u}_{w}.json.gz RideTile
 *
 * Every coordinate inside a tile is an integer in CENTIMETRES from the tile's
 * south-west corner, x east, y north. Coordinates may run past the tile's
 * edge for whole objects (a building belongs to the tile of its centroid);
 * surfaces and markings are clipped to the tile so neighbours never overlap.
 * Polygons are flat rings [x0,y0,x1,y1,…], not closed; ring 0 is the outer
 * ring, counter-clockwise; the rest are holes, clockwise.
 */
export type Flat = number[];

/** What the ground is made of. The numeric value is also what SurfaceGrid stores. */
export const SURF = {
  none: 0,       // yards and anything unmapped: grass or gravel, level with the kerb
  road: 1,       // carriageway, kerb-low
  sidewalk: 2,   // raised 15 cm
  island: 3,     // raised median or bump-out
  alley: 4,      // ruelle, level with the road
  greenAlley: 5, // ruelle verte: planted, half paved
  bikeway: 6,    // separated track, kerb-low
  path: 7,       // park path (stone dust or asphalt)
  plaza: 8,      // paved square, raised
  grass: 9,      // park lawn
  parking: 10,
  water: 11,
  wood: 12,      // forest floor (Mount Royal)
  sand: 13,      // playgrounds
  pitch: 14,     // sports field
  rail: 15,
} as const;
export type Surf = (typeof SURF)[keyof typeof SURF];

/** Paving, where the records name it. */
export const PAVE = { asphalt: 0, concrete: 1, paver: 2, stone: 3, cobble: 4, brick: 5, gravel: 6 } as const;
export type Pave = (typeof PAVE)[keyof typeof PAVE];

/**
 * One polygon of ground. The build has already cut the polygons of a tile against each other, so they
 * never overlap: draw them in any order, no depth offsets needed. What is in no polygon is SURF.none.
 * Who won where sources overlapped, first to last: road, bikeway, alley, island, sidewalk (city survey),
 * then from OSM path, water, pitch, sand, plaza, parking, rail, wood, grass.
 * Levels: road, bikeway, alley, greenAlley, parking and rail lie at kerb-low; all else is up on the kerb.
 */
export interface Surface {
  s: Surf; p: Pave; r: Flat[];
  /** water only: its flat level, absolute, cm. The terrain under it keeps the height of the banks near the shore */
  z?: number;
}

/** Architectural family, chosen by the build from year, storeys, use and neighbourhood. */
export const STYLE = {
  plex: 0,        // duplex/triplex with outside stairs, 1895–1930: the Plateau's signature
  greystone: 1,   // Victorian row in Montréal greystone, bay windows, mansard
  brickRow: 2,    // plain brick row or walk-up, 1900–1950
  walkup: 3,      // 1950–1980 apartment block, balconies, buff brick
  modernLow: 4,   // post-1980 infill: brick and panel, big windows
  condo: 5,       // post-2000 mid-rise
  towerGlass: 6,
  towerConcrete: 7,
  office: 8,      // pre-war or stone-faced commercial block
  oldMontreal: 9, // 18th–19th c. grey limestone, small casements, steep or flat roof
  industrial: 10, // brick mill, big steel sash
  warehouse: 11,  // low metal or block shed
  civic: 12,      // school, hospital, library
  church: 13,
  shed: 14,       // garage or hangar on an alley
} as const;
export type Style = (typeof STYLE)[keyof typeof STYLE];

export interface RideBuilding {
  /** stable id for seeding (hash of the OSM id) */
  i: number;
  r: Flat[];
  /** height above base and start height of floating parts, cm */
  h: number; m?: number;
  /** storeys above ground */
  l: number;
  /** year built, 0 unknown */
  y: number;
  s: Style;
  /**
   * street fronts: edge index in ring 0 (edge k runs from point k to k+1), distance to the
   * sidewalk or kerb in cm, and the civic number (0 unknown).
   * Edges missing here face yards, alleys or neighbours.
   */
  f: Array<[edge: number, setback: number, civic: number]>;
  /** edges that touch a neighbour (party walls): draw no windows */
  p?: number[];
  /** edges that face an alley (rear façades: sheds, wooden stairs, wires) */
  a?: number[];
  /**
   * ground-floor shops: edge, start and width along it (cm), trade, and the real name from the
   * city's 2025 survey ("" when vacant). Names are set in plain lettering, never as a brand's logo.
   */
  sh?: Array<[edge: number, at: number, width: number, trade: Trade, name: string]>;
  /** OSM name for notable buildings */
  n?: string;
  /** key in lib/landmarks.ts when a hand-made model stands here: draw nothing */
  lm?: string;
}

/** Trades of real premises. */
export const TRADES = [
  "cafe", "restaurant", "bar", "bakery", "bagel", "grocery", "depanneur", "pharmacy", "clothes", "shoes", "books", "records",
  "hair", "florist", "hardware", "bike", "bank", "clinic", "gallery", "antiques", "laundry", "optician", "toys", "gym",
  "office", "hotel", "theatre", "fastfood", "icecream", "butcher", "cheese", "fish", "tattoo", "electronics", "furniture", "vacant", "other",
] as const;
export type Trade = (typeof TRADES)[number];

/** Species groups that need their own silhouette, leaf and autumn colour. */
export const TREE = { maple: 0, silverMaple: 1, ash: 2, linden: 3, honeyLocust: 4, elm: 5, oak: 6, hackberry: 7, ginkgo: 8, crabapple: 9, lilac: 10, birch: 11, poplar: 12, spruce: 13, pine: 14, other: 15 } as const;
export type TreeKind = (typeof TREE)[keyof typeof TREE];

/** Things on the pavement. */
export const PROP = {
  lampCobra: 0,    // tall arm over the carriageway
  lampGlobe: 1,    // pedestrian lamp (Old Montréal, squares, Mount Royal)
  signal: 2,       // traffic light mast; heading faces oncoming traffic
  streetSign: 3,   // corner post with name plates; `t` is "rue A|rue B", heading = the way rue A runs
  stopSign: 4,     // heading faces oncoming traffic
  noParking: 5,
  hydrant: 6, bench: 7, bin: 8, bikeRack: 9, busStop: 10, busShelter: 11,
  metro: 12,       // station entrance totem; `t` is the station
  planter: 13, utilityPole: 14, mailbox: 15, bollard: 16, table: 17, fountain: 18, statue: 19,
  cone: 20,        // the orange cone, Montréal's unofficial emblem
  barrier: 21, playground: 22,
  mural: 23,       // middle of the painted wall at its foot, heading = out of the wall; `t` is "artist|year|wall width cm|height cm"
  picnic: 24, parkingMeter: 25, flag: 26,
} as const;
export type PropKind = (typeof PROP)[keyof typeof PROP];
/**
 * Heading in degrees clockwise from north. Lamps, hydrants, racks, shelters, benches, meters and posts face the
 * carriageway (a lamp's arm reaches that way).
 */
export type RideProp = [kind: PropKind, x: number, y: number, heading: number, t?: string];

export const MARK = {
  centre: 0,      // yellow solid
  centreDash: 1,  // yellow dashed
  lane: 2,        // white dashed
  edge: 3,        // white solid
  bikeEdge: 4,    // white solid beside a bike lane
  stop: 5,        // stop line, white 30 cm
  zebra: 6,       // crosswalk: pts = the two end centres; width = its depth. Drawn as bars
  crossLines: 7,  // crosswalk of two lines
  bikeSymbol: 8,  // pts = position, then a point ahead
  sharrow: 9,
  arrow: 10,      // pts = position, then a point ahead; a turn adds a third point off to its side
  diamond: 11,    // reserved bus/bike lane
  parkingT: 12,
  bikeCross: 13,  // green or elephant-foot crossing of a bikeway
} as const;
export type MarkKind = (typeof MARK)[keyof typeof MARK];
export interface RideMark { k: MarkKind; w: number; p: Flat }

/** Fences, hedges, retaining walls, railings. h in cm. */
export const BARRIER = { iron: 0, wood: 1, chain: 2, hedge: 3, wall: 4, railing: 5 } as const;
export interface RideBarrier { k: (typeof BARRIER)[keyof typeof BARRIER]; h: number; p: Flat }

export interface RideTile {
  v: 1; u: number; w: number;
  surf: Surface[];
  bld: RideBuilding[];
  /** species, position, trunk diameter in cm */
  tree: Array<[TreeKind, x: number, y: number, dbh: number]>;
  prop: RideProp[];
  mark: RideMark[];
  bar: RideBarrier[];
  /** parked-car slots along kerbs: position, heading, length (cm). The game decides which are taken */
  park: Array<[x: number, y: number, heading: number, len: number]>;
}

export interface RidePlace { key: string; name: string; hood: string; lat: number; lon: number; heading: number; blurb: string }

export interface RideIndex {
  v: 1;
  builtAt: string;
  tile: number;
  /** "u_w" of every tile that exists, with gz bytes */
  tiles: Record<string, number>;
  /** neighbourhood name → outline(s) in whole metres (world coordinates) */
  hoods: Array<{ name: string; r: Flat[] }>;
  counts: Record<string, number>;
}

/* ---------- street graph ---------- */

export const ROAD = { motorway: 0, primary: 1, secondary: 2, tertiary: 3, residential: 4, service: 5, alley: 6, bikeway: 7, path: 8, pedestrian: 9, steps: 10 } as const;
export type RoadClass = (typeof ROAD)[keyof typeof ROAD];
export const BIKE = { none: 0, shared: 1, lane: 2, track: 3 } as const;

export interface StreetGraphFile {
  v: 1;
  /** node positions, decimetres in world coordinates, flat */
  n: number[];
  /** nodes with traffic lights */
  sig: number[];
  names: string[];
  /**
   * edges: a, b, class, name index (-1 none), oneway (1 a→b, 0 both, -1 b→a), oneway for bikes,
   * bike infra (BIKE), lanes in total, carriageway width dm, speed limit km/h,
   * then the inner points in dm, flat
   */
  e: Array<[a: number, b: number, cls: RoadClass, name: number, oneway: number, bikeOneway: number, bike: number, lanes: number, width: number, kmh: number, ...pts: number[]]>;
}
