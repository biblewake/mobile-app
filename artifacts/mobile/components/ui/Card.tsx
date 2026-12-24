import React from "react";
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import type { ColorRole } from "@/lib/contracts/tokens";

import { usePressMotion } from "./motion";
import { useTheme } from "./theme";

export type CardTone = Extract<ColorRole, "bg.surface" | "bg.sunken" | "bg.success" | "bg.retry" | "bg.info" | "bg.streak">;

export interface CardProps {
  children: React.ReactNode;
  /** Makes the whole card one button, drawn on a lip that pushes down like a game tile. */
  onPress?: () => void;
  /** Required with `onPress`: what the card does, already translated. */
  accessibilityLabel?: string;
  tone?: CardTone;
  /** Inner padding. Default `layout.cardPadding`. */
  padding?: number;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * A rounded surface for one block of content (Figma cards: radius 16, a 1 pt
 * `border.subtle` outline, no shadow). A pressable card sits on a lip and
 * pushes down when tapped. Tinted tones (success, info, streak) drop the
 * outline, as in Figma's Journey and due-review tiles.
 */
export function Card({ children, onPress, accessibilityLabel, tone = "bg.surface", padding, testID, style }: CardProps) {
  const theme = useTheme();
  const { pressed, onPressIn, onPressOut } = usePressMotion({
    reducedMotion: theme.reducedMotion,
    disabled: !onPress,
  });
  const surface = {
    backgroundColor: theme.colors[tone],
    borderColor: tone === "bg.surface" ? theme.colors["border.subtle"] : theme.colors[tone],
    borderRadius: theme.radius.lg,
    padding: padding ?? theme.layout.cardPadding,
  };

  if (!onPress) {
    return (
      <View testID={testID} style={[styles.card, surface, style]}>
        {children}
      </View>
    );
  }

  const lip = theme.pressLip.height;
  const translateY = pressed.interpolate({ inputRange: [0, 1], outputRange: [0, lip] });
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={[{ paddingBottom: lip }, style]}
    >
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { top: lip, backgroundColor: theme.colors["border.subtle"], borderRadius: theme.radius.lg },
        ]}
      />
      <Animated.View style={[styles.card, surface, { transform: [{ translateY }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
  },
});
