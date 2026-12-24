/**
 * `<Art name="M03-wave" height={120} />`: artwork by production key (lib/art/artRegistry.ts, D-040).
 * Draws the still today. A motion version can replace it here without touching any screen.
 */
import { Image } from "expo-image";
import React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";

import { ILLUSTRATIONS, ILLUSTRATION_SIZE } from "@/features/companion/illustrations";
import { stillFor, type ArtKey } from "@/lib/art/artRegistry";

export interface ArtProps {
  name: ArtKey;
  /** Points high; the width follows the drawing. */
  height: number;
  style?: StyleProp<ViewStyle>;
  /** Artwork is decoration unless a label is given. */
  accessibilityLabel?: string;
}

export function Art({ name, height, style, accessibilityLabel }: ArtProps) {
  const id = stillFor(name);
  const size = ILLUSTRATION_SIZE[id];
  return (
    <View
      style={[{ height, width: Math.round((height * size.width) / size.height) }, style]}
      accessible={!!accessibilityLabel}
      accessibilityRole={accessibilityLabel ? "image" : undefined}
      accessibilityLabel={accessibilityLabel}
      importantForAccessibility={accessibilityLabel ? "yes" : "no-hide-descendants"}
    >
      <Image source={ILLUSTRATIONS[id]} contentFit="contain" style={{ flex: 1 }} />
    </View>
  );
}
