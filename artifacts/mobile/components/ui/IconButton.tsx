import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { type StyleProp, type ViewStyle } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import { useTheme } from "./theme";

export type IconButtonVariant = "outlined" | "plain" | "ghost";

export interface IconButtonProps {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  /** Required: what the button does, already translated ("Close", "Back"). */
  accessibilityLabel: string;
  onPress?: () => void;
  /** outlined: white square with a border (Figma lesson close ×); plain: white, no border (onboarding back); ghost: no surface. */
  variant?: IconButtonVariant;
  disabled?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * A square icon button (Figma: 42 pt, radius 12). Drawn at 42 pt with a hit
 * slop up to the 48 pt touch target.
 */
export function IconButton({ icon, accessibilityLabel, onPress, variant = "outlined", disabled, testID, style }: IconButtonProps) {
  const theme = useTheme();
  const size = 42;
  const slop = (theme.touchTarget.min - size) / 2;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      haptic={/^(?:chevron-back|arrow-back|close)(?:-|$)/.test(icon) ? "none" : "medium"}
      hitSlop={slop}
      style={({ pressed }) => [
        {
          width: size,
          height: size,
          borderRadius: theme.radius.md,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: variant === "ghost" ? "transparent" : theme.colors["bg.surface"],
          borderWidth: variant === "outlined" ? 1 : 0,
          borderColor: theme.colors["border.subtle"],
          opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
        },
        style,
      ]}
    >
      <Ionicons name={icon} size={24} color={theme.colors["text.primary"]} />
    </Pressable>
  );
}
