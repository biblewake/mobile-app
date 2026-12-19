import React from "react";
import { Animated, View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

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
  selected,
  testID,
}: {
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
  used?: boolean;
  selected?: boolean;
  testID?: string;
}) {
  const theme = useTheme();
  const reducedMotion = useReducedMotionSetting();
  const { pressed, onPressIn, onPressOut } = usePressMotion({ reducedMotion, disabled: used });
  const translateY = pressed.interpolate({ inputRange: [0, 1], outputRange: [0, 2] });
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: used, selected }}
      disabled={used}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
    >
      <Animated.View style={{ transform: [{ translateY }] }}>
        <View
          style={{
            minHeight: Math.max(theme.touchTarget.min, 52),
            justifyContent: "center",
            paddingHorizontal: theme.space[3],
            paddingVertical: theme.space[2],
            borderRadius: theme.radius.md,
            borderWidth: 2,
            borderBottomWidth: used ? 2 : 4,
            borderColor: theme.colors[selected ? "fill.brandBright" : "border.subtle"],
            backgroundColor: theme.colors[used ? "bg.sunken" : selected ? "bg.info" : "bg.surface"],
          }}
        >
          <Text variant={selected === undefined ? "scripture.md" : "headline"} color={used ? "text.secondary" : "text.primary"}>
            {label}
          </Text>
        </View>
      </Animated.View>
    </Pressable>
  );
}
