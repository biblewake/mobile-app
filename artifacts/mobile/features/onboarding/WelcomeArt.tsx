import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import React from "react";
import { View, useWindowDimensions } from "react-native";
import Svg, { Path } from "react-native-svg";

import { useTheme } from "@/components/ui";
import { Companion } from "@/features/companion";
import { ILLUSTRATIONS } from "@/features/companion/illustrations";

/** Decorative open book. All Scripture text is supplied separately by the lesson. */
function OpenBook({ width }: { width: number }) {
  const { colors } = useTheme();
  return (
    <Svg width={width} height={width * 0.4} viewBox="0 0 300 120">
      <Path fill={colors["fill.purple"]} d="M0 19 Q77 -2 150 29 Q223 -2 300 19 L284 112 Q212 98 150 120 Q88 98 16 112Z" />
      <Path fill={colors["bg.streak"]} d="M6 14 Q80 -8 150 25 Q220 -8 294 14 L280 100 Q208 82 150 110 Q92 82 20 100Z" />
      <Path fill={colors["bg.canvas"]} d="M10 10 Q82 -10 150 21 Q218 -10 290 10 L276 88 Q208 70 150 99 Q92 70 24 88Z" />
      <Path stroke={colors["fill.reward"]} strokeWidth={5} d="M150 21V99" />
      {[25, 41, 57].map((y) => (
        <Path key={y} fill="none" stroke={colors["fill.brandBright"]} strokeWidth={4} strokeLinecap="round"
          d={`M41 ${y} q44 -6 83 8 M259 ${y} q-44 -6 -83 8`} />
      ))}
    </Svg>
  );
}

export function WelcomeArt({ reveal = false }: { reveal?: boolean }) {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const size = Math.min(314, width - 48, Math.max(185, height * 0.37));
  const ring = reveal ? colors["fill.purple"] : colors["fill.brandBright"];
  return (
    <View style={{ width: size, height: size * 1.07, alignSelf: "center", alignItems: "center" }}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={{ position: "absolute", width: size, height: size, borderRadius: size, backgroundColor: ring, opacity: 0.2 }} />
      <View style={{ position: "absolute", top: size * 0.12, width: size * 0.76, height: size * 0.76, borderRadius: size,
        backgroundColor: reveal ? ring : colors["fill.reward"], opacity: reveal ? 0.24 : 0.85 }} />
      <Companion pose="wingsOpen" expression="happy" size={size * 0.49} style={{ marginTop: size * 0.15 }} />
      {reveal ? (
        <Image source={ILLUSTRATIONS.nest} contentFit="contain" style={{ width: size * 0.76, height: size * 0.39 }} />
      ) : <OpenBook width={size * 0.96} />}
      {[0.02, 0.89, 0.8].map((x, i) => (
        <Ionicons key={x} name="star" size={i === 1 ? 28 : 21} color={colors["fill.reward"]}
          style={{ position: "absolute", top: size * [0.12, 0.04, 0.63][i], left: size * x }} />
      ))}
    </View>
  );
}

