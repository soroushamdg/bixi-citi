/** The builders the tile worker runs, in order: ground first (others read its SurfaceGrid). */
import type { Builder } from "../core/build";
import { ground } from "./ground";
import { buildings } from "./buildings";
import { props } from "./props";
import { trees } from "./trees";

export const BUILDERS: Array<[string, Builder]> = [
  ["ground", ground],
  ["buildings", buildings],
  ["props", props],
  ["trees", trees],
];
