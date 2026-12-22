# Ride data

The tiles in `public/ride` cover 45.487–45.562° N, 73.628–73.535° W: 1,554 tiles of 200 m, 13.3 MB gzipped, the largest 17 kB. The counts below come from the build of 22 December 2026; `index.json` holds the same counts for whichever build is present.

## Rebuild

```
npm run ride:fetch                       # city layers into .cache/mtl
npm run ride:build                       # everything, about 2.5 min and 2.5 GB
npm run ride:build -- --sample           # a few areas only
npm run ride:build -- --at 45.52,-73.58  # around one point
npx tsx scripts/ride/draw.ts 45.5235,-73.5870,300,900 out.png   # top-down picture: lat,lon,span m,px
```

The build is deterministic: anything inferred is seeded by position.

## What is real and what is inferred

| | From a record | Inferred |
|---|---|---|
| Ground | Kerbs, sidewalks, islands and their materials (city survey); parks, paths and water (OpenStreetMap) | Westmount and private land: roads are widened OpenStreetMap lines |
| Buildings | 73,597 from OpenStreetMap footprints. 61,565 (84%) have a year built on record, and 60,428 of the 68,059 larger than 60 m² (89%). 59,695 have storeys on record | Style, always. Height where none is mapped. 1,561 long terraces were cut into 3,556 houses at an even width |
| Shops | 10,950 of the 11,229 surveyed premises, with their names and trades | Exact place along the wall, width, and all sign design |
| Trees | 93,903 from the city inventory, 13,566 from OpenStreetMap | 48,921 in woods, 12,482 in yards, 10,064 in cemeteries |
| Traffic lights | Which intersections have them; 1,951 of 2,439 heads stand on a surveyed post | The other heads, facing, and timing |
| Stop signs | 1,898 | 1,356, at unsignalled corners |
| Lamps and poles | Lamps on surveyed posts; 6,686 utility poles | 4,998 utility poles, mostly in alleys |
| Paint | Bike lanes (survey and OpenStreetMap), lane counts and crossings (OpenStreetMap) | Crossing pattern where untagged, exact line positions, stop lines, arrows, symbols |
| Parking | — | All 144,176 slots, wherever a kerb leaves room. No sign rules are read |
| Fences | 2,623 mapped | 21,232 front, 16,841 back yard |
| Furniture | Benches, bins, hydrants, racks, bus stops and similar, where mapped | Café tables (1,104) and roadworks cones |
| Murals | 198 places, artists and years | Wall size; the art is not reproduced |
| Terrain | True-scale elevation, resampled to 12 m | Smoothing, which removes steps in the source and also softens small rises |
| Neighbourhoods | — | 27 outlines drawn by hand between street corners. They are not official limits |

A building with `y` = 0 has no year on record. Never show a year for it.

## Reading a tile

`lib/ride/format.ts` is the reference. These points are easy to miss:

- Surfaces never overlap. Rings are counter-clockwise, holes clockwise.
- Water surfaces carry `z`, a flat level in centimetres above the sea. The river is at 6.9 m.
- A shop's or front's edge index refers to the building's outer ring.
- One landmark can be several buildings with the same `lm`.
- Lines are cut at tile edges. Crossings, stop lines and symbols belong whole to the tile holding their middle, so they can extend past its edge.
- Parking stands outside a protected bike lane, between it and traffic.
- The street graph has 14,743 nodes and 21,231 edges, 1,328 nodes with signals.

## Known gaps

- There is one ground level. The high bridges and the elevated Bonaventure are left out; smaller viaducts, such as Van Horne, lie on the ground.
- Westmount is not in the city's layers, so it has no surveyed kerbs, poles or city trees.
- 1,388 buildings have no wall marked as a street front.
- 94 surveyed shops could not be placed because their wall was already full.
- Only one small hall of the Jean-Talon market carries its landmark tag.
