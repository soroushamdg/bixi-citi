/** What hand-made fronts say. The tile worker sends an index, ride/modules/signs.ts paints the letters. Plain lettering, no logos. */
export const WORDS = [
  "Schwartz's", "CHARCUTERIE HÉBRAÏQUE DE MONTRÉAL", "MONTREAL HEBREW DELICATESSEN", "SMOKED MEAT",
  "ST-VIATEUR BAGEL SHOP", "LA MAISON DU BAGEL", "OUVERT 24 HEURES", "FAIRMOUNT BAGEL", "DEPUIS 1919",
  "WILENSKY'S", "LIGHT LUNCH", "Beautys", "DEPUIS 1942", "LA BANQUISE", "POUTINE", "24 h", "CAFÉ OLIMPICO", "ESPRESSO BAR",
  "RIALTO", "THÉÂTRE OUTREMONT", "OUTREMONT", "CINÉMA L'AMOUR", "L'AMOUR", "ESPACE ST-DENIS", "ST-DENIS", "THÉÂTRE",
  "MARCHÉ JEAN-TALON", "CAFÉ", "GLACES",
] as const;
export type Word = (typeof WORDS)[number];
