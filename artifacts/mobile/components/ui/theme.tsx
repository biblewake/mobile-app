/**
 * The theme hook over the design tokens contract (BW-G2-03).
 *
 * Screens read every colour, size and motion value through `useTheme()`,
 * never a literal. The values come from `lib/contracts/tokens.ts`.
 *
 * Release 1 forces the light theme (design tokens contract §3.1, founder
 * question 10). The dark theme exists in the tokens, so turning it on later
 * is a change to `RELEASE_COLOR_SCHEME` only.
 */
import { Baloo2_800ExtraBold } from "@expo-google-fonts/baloo-2/800ExtraBold";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";
import { Inter_800ExtraBold } from "@expo-google-fonts/inter/800ExtraBold";
import { Literata_400Regular } from "@expo-google-fonts/literata/400Regular";
import { Literata_500Medium } from "@expo-google-fonts/literata/500Medium";
import { Literata_600SemiBold } from "@expo-google-fonts/literata/600SemiBold";
import { Literata_700Bold } from "@expo-google-fonts/literata/700Bold";
import { useFonts } from "expo-font";
import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Platform, type TextStyle } from "react-native";

import {
  alarmColors,
  colorThemes,
  elevation,
  layout,
  motion,
  pressLip,
  radius,
  space,
  touchTarget,
  typeScale,
  type ColorRole,
  type ColorSchemeName,
  type ColorTheme,
  type TypeRole,
} from "@/lib/contracts/tokens";
import { resolveTextStyle } from "@/lib/ui/typography";

import { useReducedMotionSetting } from "./motion";

/** Release 1 is light only (founder question 10). */
export const RELEASE_COLOR_SCHEME: ColorSchemeName = "light";

/**
 * The bundled UI, display and Scripture faces (tokens 2.0, D-030). Keys must
 * match `FONT_FACES` in lib/ui/typography.ts. The legacy screens also draw
 * with Inter, so it serves both.
 */
export const APP_FONTS = {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  Baloo2_800ExtraBold,
  Literata_400Regular,
  Literata_500Medium,
  Literata_600SemiBold,
  Literata_700Bold,
};

/** How long the app waits for fonts before drawing with the system font. */
export const FONT_WAIT_MS = 1500;

/**
 * Loads the bundled fonts. `settled` turns true when they are loaded, failed,
 * or took longer than `FONT_WAIT_MS`: the app never waits on a font to draw
 * (the ringing alarm least of all). Text switches to the bundled faces when
 * `ready` turns true.
 */
export function useAppFonts(extra: Record<string, number> = {}): { ready: boolean; settled: boolean } {
  const [loaded, error] = useFonts({ ...APP_FONTS, ...extra });
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setTimedOut(true), FONT_WAIT_MS);
    return () => clearTimeout(id);
  }, []);
  return { ready: loaded, settled: loaded || !!error || timedOut };
}

const SERIF_FALLBACK = Platform.select({ ios: "Georgia", android: "serif", default: "Georgia, serif" });

export interface Theme {
  scheme: ColorSchemeName;
  colors: ColorTheme;
  /** The ringing screen's own roles: dark in every theme. */
  alarm: typeof alarmColors;
  space: typeof space;
  radius: typeof radius;
  layout: typeof layout;
  elevation: typeof elevation;
  pressLip: { height: number; color: string };
  touchTarget: typeof touchTarget;
  motion: typeof motion;
  /** The OS Reduce Motion setting. */
  reducedMotion: boolean;
  fontsReady: boolean;
  /** The text style for a type role (font, size, line height, weight). */
  type: (role: TypeRole) => TextStyle;
  color: (role: ColorRole) => string;
}

function buildTheme(scheme: ColorSchemeName, fontsReady: boolean, reducedMotion: boolean): Theme {
  const colors = colorThemes[scheme];
  const typeCache = new Map<TypeRole, TextStyle>();
  return {
    scheme,
    colors,
    alarm: alarmColors,
    space,
    radius,
    layout,
    elevation,
    pressLip: { height: pressLip.height, color: colors[pressLip.color] },
    touchTarget,
    motion,
    reducedMotion,
    fontsReady,
    type: (role) => {
      let style = typeCache.get(role);
      if (!style) {
        style = resolveTextStyle(typeScale[role], { fontsReady, serifFallback: SERIF_FALLBACK }) as TextStyle;
        typeCache.set(role, style);
      }
      return style;
    },
    color: (role) => colors[role],
  };
}

const ThemeContext = createContext<Theme>(buildTheme(RELEASE_COLOR_SCHEME, false, false));

export function UiThemeProvider({
  fontsReady,
  scheme = RELEASE_COLOR_SCHEME,
  children,
}: {
  fontsReady: boolean;
  scheme?: ColorSchemeName;
  children: React.ReactNode;
}) {
  const reducedMotion = useReducedMotionSetting();
  const theme = useMemo(() => buildTheme(scheme, fontsReady, reducedMotion), [scheme, fontsReady, reducedMotion]);
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

/** The current theme. Outside a provider it is the light theme with system fonts. */
export function useTheme(): Theme {
  return useContext(ThemeContext);
}
