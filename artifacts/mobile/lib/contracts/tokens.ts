/**
 * Design tokens contract (BW-G1-03).
 *
 * Human-readable contract: docs/contracts/design-tokens.md.
 * Source of the values (2.0.0): the founder's Figma file *Beyond the Horizon /
 * Asset Library* (D-028, D-030): Home V2, Memorize V2, Alarms V2 and the
 * celebration frames. Figma has no variables; values were read from the frames.
 * Text colours are the Figma colours adjusted, where needed, to the nearest
 * shade that meets WCAG AA on every listed background (see `themeContrastPairs`).
 *
 * Plain constants and types only: no React, no runtime dependencies. Screens
 * read colours through a theme (`colorThemes[scheme]`), never a hex literal.
 * Values listed in `PROVISIONAL_TOKENS` depend on an open founder design
 * question and may change without a version bump until that question is
 * answered.
 */

export const DESIGN_TOKENS_VERSION = "2.1.0" as const;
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
  | "bg.streak"
  | "text.primary"
  | "text.secondary"
  | "text.tertiary"
  | "text.onBrand"
  | "text.link"
  | "text.accent"
  | "text.success"
  | "text.retry"
  | "text.reward"
  | "text.celebrate"
  | "fill.brand"
  | "fill.brandLip"
  | "fill.brandBright"
  | "fill.brandTile"
  | "fill.success"
  | "fill.successTrack"
  | "fill.track"
  | "fill.toggleOn"
  | "fill.streak"
  | "fill.milestone"
  | "fill.milestonePast"
  | "fill.reward"
  | "fill.purple"
  | "fill.companion"
  | "border.subtle"
  | "border.brand"
  | "border.focus";

export type ColorTheme = Readonly<Record<ColorRole, HexColor>>;
export type ColorSchemeName = "light" | "dark";

/**
 * Light theme, Release 1 (D-030). Figma value in the comment where the token
 * differs (an AA adjustment); otherwise the token is the Figma value.
 */
export const lightColors: ColorTheme = {
  "bg.canvas": "#FFFCF7", // warm off-white
  "bg.surface": "#FFFFFF",
  "bg.sunken": "#F2F0EA", // quiet wells and empty states (Figma week dot #EDEBE4, lightened for text)
  "bg.success": "#DDF6E9", // done icon tile, Journey tile, path node done
  "bg.retry": "#F7E3DC", // answer feedback: try again (Figma draws no feedback sheet)
  "bg.info": "#DDF3FF", // selected tab pill, current day, hero, current verse card
  "bg.streak": "#FFF1CD", // streak pill, due-review strip

  "text.primary": "#19384B", // ink
  "text.secondary": "#5A6A75", // Figma #61727E (4.03:1 on the retry surface)
  "text.tertiary": "#657983", // inactive tab label; Figma #677C86. White tab bar only
  "text.onBrand": "#FFFFFF",
  "text.link": "#086DA8", // Figma #0871AE (4.26:1 on the retry surface)
  "text.accent": "#9D5526", // streak and review text; Figma #A85B29 (4.46:1 on the streak pill)
  "text.success": "#176D48",
  "text.retry": "#97402B",
  "text.reward": "#845018", // XP and reward tiles
  "text.celebrate": "#C56A08", // celebration numerals and display lines: large text only

  "fill.brand": "#147DB7", // primary buttons and the next-activity row: behind white text (D-030 #1688C7 is 3.90:1 with white)
  "fill.brandLip": "#0871AE", // button depth, the 6 px press lip
  "fill.brandBright": "#1688C7", // D-030 primary: active tab icon, progress, art accents (no text on it)
  "fill.brandTile": "#2097D1", // icon tile inside a brand surface
  "fill.success": "#36B878", // progress, segments, done dots
  "fill.successTrack": "#C6E9D2", // a progress track on a success surface
  "fill.track": "#E1E9E5", // empty segment and progress track
  "fill.toggleOn": "#21865B", // switch on
  "fill.streak": "#E57C06", // flame and streak accents (D-030); never text
  "fill.milestone": "#FFAB20", // gold (D-030)
  "fill.milestonePast": "#E8BA65", // a past done day on the celebration week (Figma 62:85)
  "fill.reward": "#F8D47F", // XP tile header and border; text.reward on it
  "fill.purple": "#7556CB", // D-030 accent
  "fill.companion": "#F4F2EE", // dove plumage placeholder; provisional (Q4)

  "border.subtle": "#DDE6E7",
  "border.brand": "#96D5F3", // current-verse card
  "border.focus": "#1688C7",
};

/**
 * Dark theme. The structure is required now; every value is provisional
 * until founder question 10 (dark mode at launch?) is answered, and Figma
 * draws no dark screens. Values are still contrast-checked so the theme is
 * usable if it ships.
 */
export const darkColors: ColorTheme = {
  "bg.canvas": "#0F1A21",
  "bg.surface": "#172530",
  "bg.sunken": "#1F2F3B",
  "bg.success": "#143526",
  "bg.retry": "#3D2520",
  "bg.info": "#13324A",
  "bg.streak": "#3A2A12",

  "text.primary": "#EEF4F7",
  "text.secondary": "#A9B8C1",
  "text.tertiary": "#9AAAB3",
  "text.onBrand": "#06263A",
  "text.link": "#7CC8F2",
  "text.accent": "#F2B27A",
  "text.success": "#7FD3A6",
  "text.retry": "#EE9A84",
  "text.reward": "#F8D47F",
  "text.celebrate": "#F5A445",

  "fill.brand": "#5CB8E8",
  "fill.brandLip": "#3A9AD0",
  "fill.brandBright": "#5CB8E8",
  "fill.brandTile": "#7CC8F2",
  "fill.success": "#4CC98A",
  "fill.successTrack": "#22543A",
  "fill.track": "#2A3A45",
  "fill.toggleOn": "#4CC98A",
  "fill.streak": "#F0922E",
  "fill.milestone": "#F5B23A",
  "fill.milestonePast": "#C9963F",
  "fill.reward": "#4A3510",
  "fill.purple": "#9C84E0",
  "fill.companion": "#FFFDF8",

  "border.subtle": "#2E3F4A",
  "border.brand": "#3A86B4",
  "border.focus": "#7CC8F2",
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
  "bg.streak",
] as const satisfies readonly ColorRole[];

export const themeContrastPairs: readonly ContrastPair<ColorRole>[] = [
  ...TEXT_ROLES.flatMap((fg) =>
    TEXT_BACKGROUNDS.map((bg) => ({ fg, bg, kind: "text" as const })),
  ),
  { fg: "text.onBrand", bg: "fill.brand", kind: "text" },
  // The inactive tab label sits on the white tab bar only.
  { fg: "text.tertiary", bg: "bg.surface", kind: "text" },
  { fg: "text.reward", bg: "fill.reward", kind: "text" },
  { fg: "text.reward", bg: "bg.surface", kind: "text" },
  // Celebration numerals and display lines (Baloo 2 ExtraBold, 30 pt and up): large text.
  { fg: "text.celebrate", bg: "bg.canvas", kind: "largeText" },
  { fg: "text.celebrate", bg: "bg.streak", kind: "largeText" },
  { fg: "fill.brand", bg: "bg.canvas", kind: "ui" },
  { fg: "fill.brand", bg: "bg.surface", kind: "ui" },
  { fg: "fill.brandBright", bg: "bg.surface", kind: "ui" },
  { fg: "fill.toggleOn", bg: "bg.surface", kind: "ui" },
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

export type FontFamilyRole = "ui" | "display" | "scripture";

/**
 * Font families (D-030): Inter for the UI and for Scripture text (Inter Bold,
 * as Figma sets verses), Baloo 2 ExtraBold for celebration display numerals
 * and lines. Scripture keeps its own family role so its face can change in
 * one place. Scripts a font does
 * not cover fall back to the system font (D-009); the fallback is not a design
 * choice.
 */
export const fontFamilies: Readonly<
  Record<FontFamilyRole, { family: string; fallback: "system" | "serif" }>
> = {
  ui: { family: "Inter", fallback: "system" },
  display: { family: "Baloo 2", fallback: "system" },
  scripture: { family: "Inter", fallback: "system" },
};

export type FontWeight = 400 | 500 | 600 | 700 | 800;

export type TypeRole =
  | "display.alarm"
  | "display.time"
  | "display.celebrate"
  | "display.headline"
  | "display.stat"
  | "stat"
  | "title.1"
  | "title.2"
  | "title.3"
  | "headline"
  | "button"
  | "body"
  | "callout"
  | "label"
  | "footnote"
  | "caption"
  | "eyebrow"
  | "tab"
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
  /** Upper-case the text (eyebrows). The source string stays in sentence case. */
  uppercase?: boolean;
}

/**
 * From the Figma frames (Inter unless noted). Figma sizes below 12 (meta 10–11,
 * eyebrows 10, tab labels 11) are raised to `MIN_TEXT_SIZE`.
 */
export const typeScale: Readonly<Record<TypeRole, TypeStyle>> = {
  "display.alarm": { family: "ui", size: 72, lineHeight: 76, weight: 800, tabularNumbers: true },
  "display.time": { family: "ui", size: 56, lineHeight: 60, weight: 800, tabularNumbers: true },
  // Celebration numeral ("8" day streak, 119 pt in Figma).
  "display.celebrate": { family: "display", size: 119, lineHeight: 124, weight: 800, tabularNumbers: true },
  // Celebration line ("day streak!", "You remembered it!").
  "display.headline": { family: "display", size: 36, lineHeight: 42, weight: 800 },
  // Reward numbers on celebration tiles ("+20").
  "display.stat": { family: "display", size: 30, lineHeight: 36, weight: 800, tabularNumbers: true },
  // UI numbers in cards: the alarm time on an alarm row.
  stat: { family: "ui", size: 30, lineHeight: 36, weight: 800, tabularNumbers: true },
  "title.1": { family: "display", size: 28, lineHeight: 34, weight: 800 },
  "title.2": { family: "display", size: 22, lineHeight: 28, weight: 800 },
  "title.3": { family: "ui", size: 19, lineHeight: 24, weight: 700 },
  headline: { family: "ui", size: 15, lineHeight: 20, weight: 700 },
  button: { family: "ui", size: 17, lineHeight: 22, weight: 700 },
  body: { family: "ui", size: 15, lineHeight: 21, weight: 500 },
  callout: { family: "ui", size: 13, lineHeight: 18, weight: 600 },
  label: { family: "ui", size: 12, lineHeight: 16, weight: 700 },
  footnote: { family: "ui", size: 12, lineHeight: 16, weight: 500 },
  caption: { family: "ui", size: 12, lineHeight: 16, weight: 600 },
  eyebrow: { family: "ui", size: 12, lineHeight: 16, weight: 700, letterSpacing: 0.6, uppercase: true },
  tab: { family: "ui", size: 12, lineHeight: 16, weight: 600 },
  // Figma lesson verse: Inter Bold, about 25 pt, with generous leading.
  "scripture.lg": { family: "scripture", size: 25, lineHeight: 36, weight: 700 },
  "scripture.md": { family: "scripture", size: 19, lineHeight: 27, weight: 700 },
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
  /** Screen gutter: 20. */
  screenPadding: space[5],
  /** Inside cards: 16. */
  cardPadding: space[4],
  /** Between stacked cards and rows: 8. */
  cardGap: space[2],
  /** Between side-by-side tiles: 12 (Figma 10, on the 4-point grid). */
  tileGap: space[3],
} as const;

export const radius = {
  /** Inline and small buttons. */
  sm: 10,
  /** Icon tiles, the tab pill. */
  md: 12,
  /** Primary buttons (Figma 15). */
  button: 15,
  /** Cards, activity rows, tiles. */
  lg: 16,
  /** Hero cards, the foreground sheet's top corners, bottom sheets. */
  xl: 24,
  pill: 999,
} as const;

export type RadiusRole = keyof typeof radius;

/**
 * Shadows as CSS `boxShadow` strings, which React Native supports on the New
 * Architecture on both platforms. Shadow colour is text.primary at low alpha.
 */
export const elevation = {
  0: "none",
  1: "0px 1px 2px rgba(25, 56, 75, 0.06), 0px 4px 12px rgba(25, 56, 75, 0.04)",
  2: "0px 8px 24px rgba(25, 56, 75, 0.10)",
} as const;

export type ElevationLevel = keyof typeof elevation;

/** The tactile bottom edge (Figma "Button depth") on primary buttons and word tiles; collapses on press. */
export const pressLip = {
  height: 6,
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
  "lightColors.fill.companion": [4],
  darkColors: [10],
  "motion.duration.celebrateMin": [7],
  "motion.duration.celebrateMax": [7],
  reducedMotion: [7],
  sceneTints: [4],
};
