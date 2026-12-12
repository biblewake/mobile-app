/**
 * Typography resolution for the shared UI (BW-G2-03).
 *
 * Pure functions, no React Native imports, so `lib/ui/typography.test.mjs`
 * can run them in Node. `components/ui/theme.tsx` wraps them.
 *
 * The type scale comes from the design tokens contract (`typeScale`). This
 * file only decides which font face draws each style:
 * - while the bundled fonts are loading, or if they failed to load, every
 *   style falls back to the system font (UI) or the platform serif
 *   (Scripture), with the same size, line height and weight;
 * - once they are loaded, each weight maps to its own font file, because a
 *   custom font family ignores `fontWeight` on Android.
 */
import { fontFamilies, type FontFamilyRole, type FontWeight, type TypeStyle } from "../contracts/tokens.ts";

/** The font faces bundled with the app, by family and weight. */
export const FONT_FACES: Readonly<Record<FontFamilyRole, Readonly<Partial<Record<FontWeight, string>>>>> = {
  ui: {
    400: "Inter_400Regular",
    500: "Inter_500Medium",
    600: "Inter_600SemiBold",
    700: "Inter_700Bold",
    800: "Inter_800ExtraBold",
  },
  // Celebration display only: Baloo 2 ExtraBold (D-030).
  display: {
    800: "Baloo2_800ExtraBold",
  },
  // Scripture is set in Inter (tokens 2.0.1, Figma): the same faces as the UI.
  scripture: {
    400: "Inter_400Regular",
    500: "Inter_500Medium",
    600: "Inter_600SemiBold",
    700: "Inter_700Bold",
    800: "Inter_800ExtraBold",
  },
};

const WEIGHTS: readonly FontWeight[] = [400, 500, 600, 700, 800];

/** The bundled face nearest to `weight` (heavier wins a tie), or undefined if the family has none. */
export function nearestFace(family: FontFamilyRole, weight: FontWeight): string | undefined {
  const faces = FONT_FACES[family];
  const exact = faces[weight];
  if (exact) return exact;
  const available = WEIGHTS.filter((w) => faces[w] !== undefined);
  if (available.length === 0) return undefined;
  const best = available.reduce((a, b) =>
    Math.abs(b - weight) < Math.abs(a - weight) || (Math.abs(b - weight) === Math.abs(a - weight) && b > a) ? b : a,
  );
  return faces[best];
}

export interface ResolvedTextStyle {
  /** Undefined means the platform's system font. */
  fontFamily?: string;
  /** Only set for fallbacks: a bundled face already carries its weight. */
  fontWeight?: `${FontWeight}`;
  fontSize: number;
  lineHeight: number;
  letterSpacing?: number;
  fontVariant?: ["tabular-nums"];
  textTransform?: "uppercase";
}

export interface ResolveOptions {
  /** True once the bundled fonts have loaded. */
  fontsReady: boolean;
  /** The platform serif, for a family whose fallback is "serif" (none since tokens 2.0.1). */
  serifFallback?: string;
}

/**
 * The style that draws a type role. Sizes are the contract's points at the
 * default text size; React Native scales them with the OS font size.
 */
export function resolveTextStyle(style: TypeStyle, { fontsReady, serifFallback }: ResolveOptions): ResolvedTextStyle {
  const out: ResolvedTextStyle = { fontSize: style.size, lineHeight: style.lineHeight };
  if (style.letterSpacing !== undefined) out.letterSpacing = style.letterSpacing;
  if (style.tabularNumbers) out.fontVariant = ["tabular-nums"];
  if (style.uppercase) out.textTransform = "uppercase";

  const face = fontsReady ? nearestFace(style.family, style.weight) : undefined;
  if (face) {
    out.fontFamily = face;
  } else {
    if (fontFamilies[style.family].fallback === "serif" && serifFallback) out.fontFamily = serifFallback;
    out.fontWeight = `${style.weight}`;
  }
  return out;
}

/** Clamp a progress value to 0–1 (honest numbers: nothing shows over 100%). */
export function clampProgress(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return value >= 1 ? 1 : value;
}
