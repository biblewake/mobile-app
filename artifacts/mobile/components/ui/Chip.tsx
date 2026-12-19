import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import { usePressMotion } from "./motion";
import { Text } from "./Text";
import { useTheme } from "./theme";

export interface ChipProps {
  /** Already translated. */
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: React.ComponentProps<typeof Ionicons>["name"];
  disabled?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * A choice: a topic filter, a pillar in onboarding, a weekday. Sits on a
 * small lip and pushes down like a word tile. Selected chips turn olive with
 * a check, so the state never depends on colour alone.
 */
export function Chip({ label, selected = false, onPress, icon, disabled = false, testID, style }: ChipProps) {
  const theme = useTheme();
  const { pressed, onPressIn, onPressOut } = usePressMotion({
    reducedMotion: theme.reducedMotion,
    disabled: disabled || !onPress,
  });
  const lip = 3;
  const translateY = pressed.interpolate({ inputRange: [0, 1], outputRange: [0, lip] });
  const c = theme.colors;
  const face = selected ? c["bg.success"] : c["bg.surface"];
  const edge = selected ? c["fill.brand"] : c["border.subtle"];
  const textColor = disabled ? "text.secondary" : selected ? "text.success" : "text.primary";
  const leading = selected ? "checkmark-circle" : icon;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled || !onPress}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={[{ paddingBottom: lip, alignSelf: "flex-start", opacity: disabled ? 0.6 : 1 }, style]}
    >
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { top: lip, backgroundColor: edge, borderRadius: theme.radius.md }]}
      />
      <Animated.View
        style={[
          styles.chip,
          {
            backgroundColor: face,
            borderColor: edge,
            borderRadius: theme.radius.md,
            paddingHorizontal: theme.space[4],
            gap: theme.space[2],
            minHeight: theme.touchTarget.min - lip,
            transform: [{ translateY }],
          },
        ]}
      >
        {leading ? <Ionicons name={leading} size={18} color={c[textColor]} /> : null}
        <Text variant="callout" color={textColor}>
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 2,
  },
});
