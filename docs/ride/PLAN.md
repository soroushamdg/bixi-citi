# The ride: a playable 3D Montréal inside Bixi Citi

You get on a BIXI and ride real streets, from the site, at `/ride`. The city comes from public records: kerb-accurate
streets and sidewalks, real buildings with their real age and height, real shops with their real names, real trees by
species, real street lamps, real BIXI stations with live counts, and real BIXI trips passing you in the bike lane.

Quality bar: a showcase. The reference (bikenyc.netlify.app) sets the level for mood and density; we take no code or
assets from it, only ideas and the same public sources. Look at `/tmp/ref/*.jpg` (local) for what "good" looks like.

## What it must feel like

Late October on the Plateau, 3:30 pm: low warm sun, maples in orange and red, leaves in the gutters, brick triplexes
with curling black iron stairs, a dépanneur on the corner, an orange cone where nobody needs one. Smooth: 60 fps on a
laptop with integrated graphics at Standard, 30+ on Low.

## Rules everyone follows

1. **Files.** Write only the files your brief lists. Need a change elsewhere (core, format, another module)? Do it only if
   it is a clear bug and tiny; otherwise put it in your final report. Never run git commands that change anything: the
   lead commits. Never touch `app/page.tsx`, `scene/`, `components/*.tsx` outside your list.
2. **Contracts** are `ride/core/types.ts`, `ride/core/build.ts`, `ride/core/mesh.ts`, `lib/ride/format.ts`, `lib/ride/store.ts`. Read them first.
   World space: metres, true scale, x east, y up, z = −north. Heading: radians, 0 = north, clockwise.
   A tile's group sits at (u·200, 0, −w·200); builders write tile-local x and z with **absolute** y.
3. **Heavy work in the worker** as a pure builder (`ride/build/*`). The main thread only turns arrays into meshes. A LOD 0
   tile builds in under 150 ms, LOD 1 under 40 ms (Node timing on this machine). No per-frame allocation in update().
4. **Lit materials** go through `ctx.light.setup(material)`. Anything static and shared uses `ctx.worldMaterial` through MeshWriter.
   Repeated things are `InstancedMesh` (or instanced buffer geometry) drawn from all nearby tiles in one call, not one per tile.
5. **Budgets** at High, on a dense Plateau street: ≤ 350 draw calls and ≤ 2.5 M triangles including shadows; texture memory ≤ 300 MB;
   first load ≤ 20 MB before the first pedal stroke. Every module respects `ctx.q` (level, crowd, foliage) and `retune()`.
6. **WebGL2 only**, three.js r186, GLSL via onBeforeCompile or ShaderMaterial. It must work on ANGLE/Metal, D3D11 and SwiftShader.
   No new npm dependencies without need; say so in the report.
7. **Sources.** Only CC0, CC BY, ODbL, OFL, Apache, MIT, BSL. Note each in `docs/ride/credits/<area>.json`:
   `[{ "what", "title", "author", "source", "url", "licence", "used" }]`. No brand logos; shop names in plain lettering.
   Downloads go to `.cache/ride/<area>/` first; only optimised results land in `public/ride/<area>/`. Use a generic User-Agent.
   Never put the user's name, email or project in a request. Archives are untrusted: unpack in their own empty directory.
8. **Real or not.** What comes from records is real. What we invent (cars on the road, passers-by) is atmosphere and must never be shown as data.
9. **Accuracy to Montréal.** French street furniture and signs (ARRÊT, rue, av., boul.), 50/40/30 km/h, right-hand traffic, no right turn on red,
   priority green arrows, blue and red BIXI, STM blue buses, yellow centre lines. Text the player reads in-game is English like the site, place names French.
10. Style of code: like the repo. TypeScript strict, short comments that say why, no dead code, no TODOs left.

## Test without a GPU

`node scripts/ride/shot.mjs [--size 960x540] [--at lat,lon,heading] [--set '{"minute":1290}'] steps…` bundles the game and draws stepped
frames in software. Read its header. Frames take seconds: use small sizes, few frames, `--skip` for modules you do not need, one run at a time,
and look at every picture with the Read tool. Two browsers at most run at once on this machine; others queue.
Pure logic: vitest files beside the code (`*.test.ts`), run only your own. `npx tsc --noEmit` before reporting; ignore errors in others' files.
Look critically: compare with `/tmp/ref`. If it looks like a grey-box demo it is not finished.

## Parts

| Area | Files | 
|---|---|
| data | `scripts/ride/*.ts` (not shot/harness), `public/ride/{index.json,terrain.bin.gz,graph.json.gz,tiles}`, `lib/ride/places.ts` |
| light | `ride/modules/light.ts`, `ride/modules/materials.ts`, `ride/shaders/*`, `scripts/ride/textures.*`, `public/ride/tex` |
| buildings | `ride/build/buildings.ts`, `ride/build/bld/*`, `ride/modules/signs.ts` |
| ground | `ride/build/ground.ts`, `ride/build/props.ts`, `ride/build/street/*`, `ride/modules/props.ts` |
| trees | `ride/build/trees.ts`, `ride/modules/trees.ts`, `ride/modules/critters.ts`, `public/ride/trees` |
| bike | `ride/modules/player.ts`, `ride/modules/camera.ts`, `ride/player/*`, `ride/models/bixi.ts`, `public/ride/model` |
| audio | `ride/modules/audio.ts`, `ride/audio/*`, `public/ride/audio` |
| ui | `app/ride/*`, `components/ride/*`, `ride/modules/hud.ts` |
| traffic | `ride/core/graph.ts`, `ride/modules/traffic.ts`, `ride/modules/people.ts`, `ride/traffic/*`, `ride/people/*`, `ride/models/cars/*` |
| bixi | `ride/modules/stations.ts`, `ride/modules/trips.ts`, `ride/bixi/*`, `components/ride/data/*` |
| far | `ride/modules/far.ts`, `ride/modules/landmarks.ts`, `ride/modules/map.ts`, `ride/modules/photo.ts`, `ride/far/*` |
| finds | `ride/modules/finds.ts`, `ride/finds/*` |
| lead | `ride/core/*`, `ride/build/index.ts`, `ride/modules/index.ts`, `docs/ride`, site entry points, README, git |

## Controls (same muscle memory as the reference)

W/↑ pedal · A D/← → steer · S/↓ brake · Shift stand up and sprint · Space hop · C skid · X wheelie (track-stand when stopped) · X+S stoppie ·
Z no hands · E dock, take a bike · B bell · V view · Q look back · R back to the street · M map · P photo · T Bixi data · H hide HUD · Esc pause.
Drag or right stick looks around. Gamepad and touch work.

## Sources

Ville de Montréal open data (CC BY 4.0) in `.cache/mtl`: see `scripts/ride/fetch-mtl.ts`. OpenStreetMap (ODbL) in `.cache/osm/Montreal.osm.pbf`.
Terrain: AWS terrain tiles through `scripts/lib/dem.ts`. BIXI trips and live GBFS: already in the site. Textures: ambientCG, Poly Haven (CC0).
Sounds: Freesound (CC0 or CC BY). The city's file downloads refuse this client; its datastore API answers. Do not work around the refusal.
