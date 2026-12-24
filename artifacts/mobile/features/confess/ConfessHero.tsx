/** The golden grove at the top of Confess (Figma A01 to A03): full bleed behind the status bar. */
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import React, { type ReactNode } from "react";
import { View } from "react-native";

import { useTheme } from "@/components/ui";
import { Art } from "@/features/art/Art";
import { PANEL_OVERLAP } from "@/features/art/WoodlandHero";
import { ILLUSTRATIONS } from "@/features/companion/illustrations";
import { stillFor } from "@/lib/art/artRegistry";

export function ConfessHero({ height, children }: { height: number; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ minHeight: height, overflow: "hidden", backgroundColor: theme.colors["bg.streak"] }}>
      <Image source={ILLUSTRATIONS[stillFor("E08-grove")]} contentFit="cover" contentPosition="top"
        style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
        accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
      {/* Keeps the title readable over the leaves. */}
      <LinearGradient pointerEvents="none" colors={["rgba(255,250,238,0.92)", "rgba(255,250,238,0.78)", "rgba(255,250,238,0)"]}
        locations={[0, 0.6, 1]} style={{ position: "absolute", top: 0, left: 0, right: 0, height: height * 0.62 }} />
      {children}
      <View style={{ flex: 1, justifyContent: "flex-end", alignItems: "center", paddingTop: 12, paddingBottom: PANEL_OVERLAP + 10 }}>
        <Art name="M03-wave" height={132} />
      </View>
    </View>
  );
}
