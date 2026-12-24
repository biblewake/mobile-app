/**
 * The dawn at the top of Alarms (V3, frames A01 to A04): full bleed behind the status bar, with the
 * dove on the branch and room below it for the card that overlaps the curve.
 *
 * Decoration only, so it never carries an alarm's state. The ringing screen doesn't use it.
 */
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import React, { useState, type ReactNode } from "react";
import { View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme } from "@/components/ui";
import { Art } from "@/features/art/Art";
import { PANEL_OVERLAP } from "@/features/art/WoodlandHero";
import { ILLUSTRATIONS } from "@/features/companion/illustrations";
import { stillFor } from "@/lib/art/artRegistry";
import { placeWoodland } from "@/lib/companion/companionArt";

/** How far the first card rises above the curved panel. */
export const CARD_RISE = 56;
const DOVE = 128;
/** The branch, just above the card. */
const BELOW_BRANCH = PANEL_OVERLAP + CARD_RISE + 14;

export function AlarmsHero({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [header, setHeader] = useState(48);
  const top = Math.max(12, insets.top);
  // The header grows with large text; the dove stays clear of it.
  const branchY = top + header + 28 + DOVE;
  const height = branchY + BELOW_BRANCH;
  const place = placeWoodland({ width, height }, branchY, "morning");
  return (
    <View testID="alarms-scene" style={{ height, overflow: "hidden", backgroundColor: theme.colors["bg.info"] }}>
      <Image
        source={ILLUSTRATIONS[stillFor("E01-dawn")]}
        contentFit="fill"
        style={{ position: "absolute", left: place.left, top: place.top, width: place.size, height: place.size }}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      {/* Keeps the title readable over the leaves. */}
      <LinearGradient
        pointerEvents="none"
        colors={["rgba(241,249,255,0.78)", "rgba(241,249,255,0)"]}
        style={{ position: "absolute", top: 0, left: 0, right: 0, height: top + header + 60 }}
      />
      <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: branchY + 6 - DOVE, alignItems: "center" }}>
        <Art name="M10-clock" height={DOVE} />
      </View>
      <View
        style={{ marginTop: top, paddingHorizontal: theme.layout.screenPadding }}
        onLayout={(e) => setHeader(Math.max(48, Math.round(e.nativeEvent.layout.height)))}
      >
        {children}
      </View>
    </View>
  );
}
