import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import type { ColorRole } from "@/lib/contracts/tokens";

import { usePressMotion } from "./motion";
import { Text } from "./Text";
import { useTheme } from "./theme";

export type PillTone = "neutral" | "streak" | "milestone" | "brand";

const ICON_FILL: Record<PillTone, ColorRole> = {
  neutral: "text.secondary",
  streak: "fill.streak",
  milestone: "fill.milestone",
  brand: "fill.brand",
};

export interface PillProps {
  /** Already translated, or a formatted number. */
  label: string;
  icon?: React.ComponentProps<typeof Ionicons>["name"];
  tone?: PillTone;
  onPress?: () => void;
  /** Read instead of `label` when the label alone is unclear ("5" → "5 day streak"). */
  accessibilityLabel?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * A small rounded counter or status: the streak lamp and its number, a
 * flight status, a reference. The icon carries the colour; the text stays
 * `text.primary` so it passes contrast on any tone.
 */
export function Pill({ label, icon, tone = "neutral", onPress, accessibilityLabel, testID, style }: PillProps) {
  const theme = useTheme();
  const { pressed, onPressIn, onPressOut } = usePressMotion({
    reducedMotion: theme.reducedMotion,
    disabled: !onPress,
  });
  const scale = pressed.interpolate({ inputRange: [0, 1], outputRange: [1, 0.94] });
  const body = (
    <Animated.View
      style={[
        styles.pill,
        {
          backgroundColor: theme.colors["bg.surface"],
          borderColor: theme.colors["border.subtle"],
          borderRadius: theme.radius.pill,
          paddingHorizontal: theme.space[3],
          gap: theme.space[1],
          minHeight: 36,
          transform: [{ scale }],
        },
      ]}
    >
      {icon ? <Ionicons name={icon} size={18} color={theme.colors[ICON_FILL[tone]]} /> : null}
      <Text variant="callout">{label}</Text>
    </Animated.View>
  );

  if (!onPress) {
    return (
      <View testID={testID} accessible accessibilityLabel={accessibilityLabel ?? label} style={style}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      hitSlop={6}
      style={style}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    borderWidth: 2,
  },
});
