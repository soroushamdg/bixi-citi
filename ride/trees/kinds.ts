/** Animals, in the order the tile worker and the critters module agree on. */
export const CRIT = { squirrel: 0, pigeon: 1, sparrow: 2, gull: 3, cat: 4, raccoon: 5 } as const;
export type CritterKind = keyof typeof CRIT;
export const CRIT_NAMES = Object.keys(CRIT) as CritterKind[];
