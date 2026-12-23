/** Trees, shrubs, fallen and falling leaves, snowflakes. The parts live in ride/trees. */
import type { ModuleFactory, RideModule } from "../core/types";
import { createForest, type Forest } from "../trees/forest";
import { createLitter, type Litter } from "../trees/litter";

export interface TreesModule extends RideModule {
  /** trees around a place: x, y, z of the foot, trunk radius, height (m), TREE kind, seed */
  each: Forest["each"];
  /** what the last frame drew, by part */
  counts: Forest["counts"] & Litter["counts"];
}

export const createTrees: ModuleFactory = (ctx) => {
  const forest = createForest(ctx), litter = createLitter(ctx, forest);
  return {
    name: "trees",
    each: forest.each,
    get counts() { return { ...forest.counts, ...litter.counts }; },
    init: (p) => forest.init(p),
    onTile(t) { forest.onTile(t); litter.onTile(t); },
    offTile(t) { forest.offTile(t); litter.offTile(t); },
    update: () => litter.update(),
    late() { forest.late(); litter.late(); },
    retune() { forest.retune(); litter.retune(); },
    dispose() { forest.dispose(); litter.dispose(); },
  } satisfies TreesModule;
};
