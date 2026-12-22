/** Small discoveries hidden around the city. The menu lists them; ride/modules/finds.ts places them. */
export interface Find {
  key: string;
  /** neighbourhood, spelled as in RideIndex.hoods */
  hood: string;
  title: string;
  /** shown until it is found */
  hint: string;
  /** shown once it is found */
  line: string;
}

export const FINDS: Find[] = [];
