import React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";

import type { ColorRole } from "@/lib/contracts/tokens";

import { Text } from "./Text";
import { useTheme } from "./theme";

export type BadgeTone = "brand" | "success" | "streak" | "reward" | "neutral";

const TONES: Record<BadgeTone, { bg: ColorRole; text: ColorRole }> = {
  brand: { bg: "bg.info", text: "text.link" },
  success: { bg: "bg.success", text: "text.success" },
  streak: { bg: "bg.streak", text: "text.accent" },
  reward: { bg: "fill.reward", text: "text.reward" },
  neutral: { bg: "bg.sunken", text: "text.secondary" },
};

export interface BadgeProps {
  /** Already translated; shown upper case ("Milestone unlocked", "Chapter 1 · Now"). */
  label: string;
  tone?: BadgeTone;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/** A small upper-case tag (Figma "MILESTONE UNLOCKED", "CHAPTER 1 · NOW", "PREVIEW"). */
export function Badge({ label, tone = "brand", testID, style }: BadgeProps) {
  const theme = useTheme();
  const c = TONES[tone];
  return (
    <View
      testID={testID}
      style={[
        {
          alignSelf: "flex-start",
          paddingHorizontal: theme.space[2],
          paddingVertical: 3,
          borderRadius: theme.radius.pill,
          backgroundColor: theme.colors[c.bg],
        },
        style,
      ]}
    >
      <Text variant="eyebrow" color={c.text as "text.link"}>
        {label}
      </Text>
    </View>
  );
}
