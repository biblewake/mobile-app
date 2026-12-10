/**
 * Design tokens contract (BW-G1-03).
 *
 * Human-readable contract: docs/contracts/design-tokens.md.
 * Source of the draft values: docs/design/DESIGN_DIRECTION.md §6.
 *
 * Plain constants and types only: no React, no runtime dependencies. Screens
 * read colours through a theme (`colorThemes[scheme]`), never a hex literal.
 * Values listed in `PROVISIONAL_TOKENS` depend on an open founder design
 * question and may change without a version bump until that question is
 * answered.
 */

export const DESIGN_TOKENS_VERSION = "1.3.0" as const;
export const DESIGN_TOKENS_STATUS: "draft" | "frozen" = "draft";

/** A 6-digit hex colour, upper case, e.g. `#3F7D3A`. */
export type HexColor = `#${string}`;

// ── Colour ──────────────────────────────────────────────────────────────────

/**
 * Semantic colour roles. Name what a colour is for, not what it looks like.
 * - `bg.*`   surfaces that text sits on
 * - `text.*` text and icons that carry meaning (must meet WCAG AA as text)
 * - `fill.*` buttons, tiles, badges and decoration (not for text)
 * - `border.*` outlines and the focus ring (WCAG 1.4.11, 3:1)
 */
export type ColorRole =
  | "bg.canvas"
  | "bg.surface"
  | "bg.sunken"
  | "bg.success"
  | "bg.retry"
  | "bg.info"
  | "text.primary"
  | "text.secondary"
  | "text.onBrand"
  | "text.link"
  | "text.accent"
  | "text.success"
  | "text.retry"
  | "fill.brand"
  | "fill.brandLip"
  | "fill.streak"
  | "fill.milestone"
  | "fill.companion"
  | "border.subtle"
  | "border.focus";

export type ColorTheme = Readonly<Record<ColorRole, HexColor>>;
export type ColorSchemeName = "light" | "dark";

/** Light theme: required for Release 1. From DESIGN_DIRECTION.md §6.1. */
export const lightColors: ColorTheme = {
  "bg.canvas": "#F7F5EF", // warm cream; provisional (Q2)
  "bg.surface": "#FFFFFF",
  "bg.sunken": "#EFEBE1", // provisional (Q2): pairs with the canvas
  "bg.success": "#E6EBD8", // olive, soft (v2)
  "bg.retry": "#F7E3DC", // was feedback.retry.soft
  "bg.info": "#E3F0F6", // was accent.water.soft

  "text.primary": "#1F2A33", // sea ink (v2)
  "text.secondary": "#56636B", // sea grey (v2)
  "text.onBrand": "#FFFFFF",
  "text.link": "#245A73", // sea (v2); darker than border.focus, which fails as text on bg.success and bg.retry
  "text.accent": "#A34700", // Bible Wake orange darkened for text (v2); #FF6B00 is never text
  "text.success": "#41592A", // olive, dark (v2)
  "text.retry": "#97402B", // darker than the draft #B5523B, which fails on bg.retry

  "fill.brand": "#4E6B2E", // olive (v2): primary buttons, active tab, "Ready to fly"
  "fill.brandLip": "#3F5725", // press.lip: olive, pressed edge
  "fill.streak": "#FF6B00", // Bible Wake orange, the lamp glow; provisional (Q1). A fill only, never text
  "fill.milestone": "#E3A63B", // dawn gold; provisional (Q7)
  "fill.companion": "#F4F2EE", // dove plumage placeholder; provisional (Q4)

  "border.subtle": "#DDD8CB",
  "border.focus": "#2F6F8F",
};

/**
 * Dark theme. The structure is required now; every value is provisional
 * until founder question 10 (dark mode at launch?) is answered. Values are
 * still contrast-checked so the theme is usable if it ships.
 */
export const darkColors: ColorTheme = {
  "bg.canvas": "#121812",
  "bg.surface": "#1C241C",
  "bg.sunken": "#263026",
  "bg.success": "#1F3A1D",
  "bg.retry": "#3D2520",
  "bg.info": "#1B3240",

  "text.primary": "#F2F0E8",
  "text.secondary": "#B3BBB0",
  "text.onBrand": "#0E1F0C",
  "text.link": "#7FC0DE",
  "text.accent": "#F0A860",
  "text.success": "#8CCB83",
  "text.retry": "#EE9A84",

  "fill.brand": "#8CCB83",
  "fill.brandLip": "#77AD6F",
  "fill.streak": "#E8892B",
  "fill.milestone": "#D9A73A",
  "fill.companion": "#FFFDF8",

  "border.subtle": "#344034",
  "border.focus": "#7FC0DE",
};

export const colorThemes: Readonly<Record<ColorSchemeName, ColorTheme>> = {
  light: lightColors,
  dark: darkColors,
};

/**
 * The alarm-ringing screen is dark in every theme (DESIGN_DIRECTION.md §4.6).
 * Text sits on `alarm.night` or `alarm.dusk` only; `alarm.horizon` is the
 * bottom of the gradient and carries no text. Controls are solid pills
 * (`alarm.control` with `alarm.controlText`), so the gradient never decides
 * whether the Stop label is readable.
 */
export type AlarmColorRole =
  | "alarm.night"
  | "alarm.dusk"
  | "alarm.horizon"
  | "alarm.surface"
  | "alarm.text"
  | "alarm.textSecondary"
  | "alarm.control"
  | "alarm.controlText"
  | "alarm.holdRing";

export const alarmColors: Readonly<Record<AlarmColorRole, HexColor>> = {
  "alarm.night": "#1E2A44", // night.top
  "alarm.dusk": "#3B4F7A", // night.mid
  "alarm.horizon": "#F2B880", // dawn.horizon: no text on it
  "alarm.surface": "#2A3A5C", // snooze pill and cards on the gradient
  "alarm.text": "#FFFFFF",
  "alarm.textSecondary": "#C9D3EA",
  "alarm.control": "#FFFFFF", // Stop control fill
  "alarm.controlText": "#1E2A44",
  "alarm.holdRing": "#F2B880", // press-and-hold progress ring
};

/**
 * Time-of-day light for the companion scene (DESIGN_DIRECTION §4.1: "time of
 * day re-lights whichever scene is active"). Art only: an overlay A4's scene
 * draws over its plates. Never a UI colour and never under text, so these are
 * not colour roles and have no contrast pairs. Provisional (Q4).
 */
export type SceneTimeOfDay = "morning" | "day" | "evening" | "night";

export interface SceneTint {
  color: HexColor;
  /** 0–1. `day` is 0: the plates are drawn in daylight. */
  opacity: number;
}

export const sceneTints: Readonly<Record<SceneTimeOfDay, SceneTint>> = {
  morning: { color: "#F2B880", opacity: 0.18 }, // dawn peach, low and warm
  day: { color: "#FFFFFF", opacity: 0 },
  evening: { color: "#D98A5F", opacity: 0.22 }, // dusk amber
  night: { color: "#1E2A44", opacity: 0.45 }, // the alarm screen's night
};

/** WCAG 2.2 minimums: 1.4.3 text (AA), 1.4.11 non-text UI. */
export const CONTRAST_MIN = {
  text: 4.5,
  largeText: 3,
  ui: 3,
} as const;

export type ContrastKind = keyof typeof CONTRAST_MIN;

export interface ContrastPair<Role extends string> {
  fg: Role;
  bg: Role;
  kind: ContrastKind;
}

/**
 * Every foreground/background pairing a screen may use, per theme. A pairing
 * not listed here is not allowed for text. `tokens.test.mjs` checks each one.
 * Every pair uses the normal-text minimum unless it is UI-only, so any text
 * style may use any listed pair.
 */
const TEXT_ROLES = [
  "text.primary",
  "text.secondary",
  "text.link",
  "text.accent",
  "text.success",
  "text.retry",
] as const satisfies readonly ColorRole[];

const TEXT_BACKGROUNDS = [
  "bg.canvas",
  "bg.surface",
  "bg.sunken",
  "bg.success",
  "bg.retry",
  "bg.info",
] as const satisfies readonly ColorRole[];

export const themeContrastPairs: readonly ContrastPair<ColorRole>[] = [
  ...TEXT_ROLES.flatMap((fg) =>
    TEXT_BACKGROUNDS.map((bg) => ({ fg, bg, kind: "text" as const })),
  ),
  { fg: "text.onBrand", bg: "fill.brand", kind: "text" },
  { fg: "fill.brand", bg: "bg.canvas", kind: "ui" },
  { fg: "fill.brand", bg: "bg.surface", kind: "ui" },
  { fg: "border.focus", bg: "bg.canvas", kind: "ui" },
  { fg: "border.focus", bg: "bg.surface", kind: "ui" },
];

export const alarmContrastPairs: readonly ContrastPair<AlarmColorRole>[] = [
  { fg: "alarm.text", bg: "alarm.night", kind: "text" },
  { fg: "alarm.text", bg: "alarm.dusk", kind: "text" },
  { fg: "alarm.text", bg: "alarm.surface", kind: "text" },
  { fg: "alarm.textSecondary", bg: "alarm.night", kind: "text" },
  { fg: "alarm.textSecondary", bg: "alarm.dusk", kind: "text" },
  { fg: "alarm.textSecondary", bg: "alarm.surface", kind: "text" },
  { fg: "alarm.controlText", bg: "alarm.control", kind: "text" },
  { fg: "alarm.control", bg: "alarm.dusk", kind: "ui" },
  { fg: "alarm.holdRing", bg: "alarm.night", kind: "ui" },
];

// ── Type ────────────────────────────────────────────────────────────────────

export type FontFamilyRole = "ui" | "scripture";

/**
 * Font families. Names are provisional (Q3). Scripts a font does not cover
 * fall back to the system font (D-009); the fallback is not a design choice.
 */
export const fontFamilies: Readonly<
  Record<FontFamilyRole, { family: string; fallback: "system" | "serif" }>
> = {
  ui: { family: "Nunito", fallback: "system" },
  scripture: { family: "Literata", fallback: "serif" },
};

export type FontWeight = 400 | 500 | 600 | 700 | 800;

export type TypeRole =
  | "display.alarm"
  | "display.time"
  | "title.1"
  | "title.2"
  | "headline"
  | "body"
  | "callout"
  | "footnote"
  | "caption"
  | "scripture.lg"
  | "scripture.md"
  | "scripture.ref";

export interface TypeStyle {
  family: FontFamilyRole;
  /** Points at the default text size; scales with Dynamic Type / font scale. */
  size: number;
  lineHeight: number;
  weight: FontWeight;
  /** Points, positive = wider. */
  letterSpacing?: number;
  tabularNumbers?: boolean;
}

export const typeScale: Readonly<Record<TypeRole, TypeStyle>> = {
  "display.alarm": { family: "ui", size: 72, lineHeight: 76, weight: 700, tabularNumbers: true },
  "display.time": { family: "ui", size: 56, lineHeight: 60, weight: 700, tabularNumbers: true },
  "title.1": { family: "ui", size: 28, lineHeight: 34, weight: 800 },
  "title.2": { family: "ui", size: 22, lineHeight: 28, weight: 700 },
  headline: { family: "ui", size: 17, lineHeight: 22, weight: 700 },
  body: { family: "ui", size: 17, lineHeight: 24, weight: 500 },
  callout: { family: "ui", size: 15, lineHeight: 20, weight: 600 },
  footnote: { family: "ui", size: 13, lineHeight: 18, weight: 500 },
  caption: { family: "ui", size: 12, lineHeight: 16, weight: 600 },
  "scripture.lg": { family: "scripture", size: 24, lineHeight: 36, weight: 500 },
  "scripture.md": { family: "scripture", size: 19, lineHeight: 29, weight: 400 },
  // +2% tracking of 15 pt.
  "scripture.ref": { family: "ui", size: 15, lineHeight: 20, weight: 700, letterSpacing: 0.3 },
};

/** Smallest size any text may use, before font scaling. */
export const MIN_TEXT_SIZE = 12;

// ── Spacing, radius, elevation, touch ──────────────────────────────────────

/** 4-point grid. Keys are the multiple of 4. */
export const space = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  14: 56,
} as const;

export type SpaceStep = keyof typeof space;

export const layout = {
  screenPadding: space[5],
  cardPadding: space[5],
  cardGap: space[3],
} as const;

export const radius = {
  sm: 8,
  md: 14,
  lg: 22,
  xl: 28,
  pill: 999,
} as const;

export type RadiusRole = keyof typeof radius;

/**
 * Shadows as CSS `boxShadow` strings, which React Native supports on the New
 * Architecture on both platforms. Shadow colour is text.primary at low alpha.
 */
export const elevation = {
  0: "none",
  1: "0px 1px 2px rgba(31, 42, 51, 0.06), 0px 4px 12px rgba(31, 42, 51, 0.04)",
  2: "0px 8px 24px rgba(31, 42, 51, 0.10)",
} as const;

export type ElevationLevel = keyof typeof elevation;

/** The tactile bottom edge on primary buttons and word tiles; collapses on press. */
export const pressLip = {
  height: 4,
  color: "fill.brandLip",
} as const satisfies { height: number; color: ColorRole };

export const touchTarget = {
  min: 48,
  alarm: 64,
} as const;

// ── Motion ──────────────────────────────────────────────────────────────────

export type CubicBezier = readonly [number, number, number, number];

export const motion = {
  duration: {
    fast: 120,
    base: 220,
    slow: 360,
    /** Milestones only; provisional (Q7). */
    celebrateMin: 800,
    celebrateMax: 1200,
    /** Night → dawn brighten and alarm volume ramp. */
    alarmRamp: 30_000,
  },
  easing: {
    standard: [0.2, 0, 0, 1],
    enter: [0, 0, 0, 1],
    exit: [0.3, 0, 1, 1],
  } satisfies Record<string, CubicBezier>,
  spring: {
    /** Only the companion bounces. */
    companion: { damping: 14, stiffness: 180 },
  },
} as const;

/** What changes when the OS Reduce Motion setting is on. */
export const reducedMotion = {
  parallax: false,
  particles: false,
  celebration: "fade",
  companion: "still",
} as const;

// ── Provisional values ──────────────────────────────────────────────────────

/** Founder design questions, numbered as in DESIGN_DIRECTION.md §7. */
export type FounderQuestion = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

/**
 * Token paths whose value depends on an open founder question. Paths use the
 * export name, then the key: `lightColors.bg.canvas`, `typeScale`, `darkColors`
 * (a whole export). The test checks each path exists.
 */
export const PROVISIONAL_TOKENS: Readonly<Record<string, readonly FounderQuestion[]>> = {
  "lightColors.bg.canvas": [2],
  "lightColors.bg.sunken": [2],
  "lightColors.border.subtle": [2],
  "lightColors.fill.streak": [1],
  "lightColors.fill.milestone": [7],
  "lightColors.fill.companion": [4],
  darkColors: [10],
  fontFamilies: [3],
  typeScale: [3],
  "motion.duration.celebrateMin": [7],
  "motion.duration.celebrateMax": [7],
  reducedMotion: [7],
  sceneTints: [4],
};
