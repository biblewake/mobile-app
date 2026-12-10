import React from "react";
import { Animated, Pressable, View } from "react-native";

import { Text, usePressMotion, useReducedMotionSetting, useTheme } from "@/components/ui";

/**
 * A word or phrase tile (DESIGN_DIRECTION §4.3, `press.lip`): a surface tile with a lip that
 * collapses on press. A used tile keeps its place, greyed, so the bank never jumps around.
 */
export function WordTile({
  label,
  accessibilityLabel,
  onPress,
  used = false,
  testID,
}: {
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
  used?: boolean;
  testID?: string;
}) {
  const theme = useTheme();
  const reducedMotion = useReducedMotionSetting();
  const { pressed, onPressIn, onPressOut } = usePressMotion({ reducedMotion, haptic: "selection", disabled: used });
  const translateY = pressed.interpolate({ inputRange: [0, 1], outputRange: [0, 2] });
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: used }}
      disabled={used}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
    >
      <Animated.View style={{ transform: [{ translateY }] }}>
        <View
          style={{
            minHeight: theme.touchTarget.min,
            justifyContent: "center",
            paddingHorizontal: theme.space[3],
            paddingVertical: theme.space[2],
            borderRadius: theme.radius.md,
            borderWidth: 2,
            borderBottomWidth: used ? 2 : 4,
            borderColor: theme.colors["border.subtle"],
            backgroundColor: used ? theme.colors["bg.sunken"] : theme.colors["bg.surface"],
          }}
        >
          <Text variant="scripture.md" color={used ? "text.secondary" : "text.primary"} style={{ opacity: used ? 0.35 : 1 }}>
            {label}
          </Text>
        </View>
      </Animated.View>
    </Pressable>
  );
}
