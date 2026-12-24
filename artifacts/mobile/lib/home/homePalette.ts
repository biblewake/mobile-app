/**
 * Home's activity colours (V3 frames H01 to H08): gold for Wake, blue for Memorize, purple for
 * Confess, a softer blue in the evening and green for a day that counts. Light theme only, like the
 * woodland art above them. Contrast is checked in homePalette.test.mjs.
 */
export interface CardColors {
  bg: string;
  tile: string;
  icon: string;
  title: string;
  body: string;
  button: string;
  buttonText: string;
}

const WHITE = "#FFFFFF";
/** Figma #1688C7 is 3.9:1 behind white text; this is the token fill.brand (D-030). */
const BLUE = "#147DB7";

export const CARD: Readonly<Record<"wake" | "memorize" | "confess" | "evening", CardColors>> = {
  wake: { bg: "#FFF0D8", tile: "#FFDDA9", icon: "#8A5010", title: "#68420D", body: "#68420D", button: BLUE, buttonText: WHITE },
  memorize: { bg: BLUE, tile: "#2F93CB", icon: WHITE, title: WHITE, body: WHITE, button: WHITE, buttonText: "#086DA8" },
  confess: { bg: "#EEE7FA", tile: "#DDD0F4", icon: "#5F4C90", title: "#473677", body: "#473677", button: "#7460A4", buttonText: WHITE },
  evening: { bg: "#E6EEF8", tile: "#D1E5F4", icon: "#5F4C90", title: "#244766", body: "#244766", button: BLUE, buttonText: WHITE },
};

export const ROW_TILE = {
  wake: { bg: "#FFF1DB", icon: "#8A5010" },
  memorize: { bg: "#E8F4FA", icon: "#086DA8" },
  confess: { bg: "#F1EAF8", icon: "#5F4C90" },
} as const;

/** The contextual card at the bottom, and the banner that says whether today counts. */
export const TILE = { info: "#E8F4FA", confess: "#F1EAF8", success: "#E2F4E8" } as const;
