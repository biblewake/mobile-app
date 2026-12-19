import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { ActivityIndicator, Animated, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Pressable, type TapHaptic } from "@/components/ui/TapTarget";

import { usePressMotion } from "./motion";
import { Text } from "./Text";
import { useTheme, type Theme } from "./theme";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "lg" | "md";

export interface ButtonProps {
  /** Already translated. */
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** An Ionicons name shown before the label. */
  icon?: React.ComponentProps<typeof Ionicons>["name"];
  disabled?: boolean;
  loading?: boolean;
  /** Stretch to the container's width (the default for `lg`). */
  fullWidth?: boolean;
  haptic?: TapHaptic;
  accessibilityHint?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

function palette(theme: Theme, variant: ButtonVariant, disabled: boolean) {
  const c = theme.colors;
  if (disabled) {
    return { face: c["bg.sunken"], lip: c["border.subtle"], text: "text.secondary" as const, border: c["border.subtle"] };
  }
  switch (variant) {
    case "primary":
      return { face: c["fill.brand"], lip: c["fill.brandLip"], text: "text.onBrand" as const, border: c["fill.brand"] };
    case "secondary":
      return { face: c["bg.surface"], lip: c["border.subtle"], text: "text.link" as const, border: c["border.subtle"] };
    case "ghost":
      return { face: "transparent", lip: "transparent", text: "text.link" as const, border: "transparent" };
    case "danger":
      // A destructive text action (delete, discard): the retry colour, never the brand blue.
      return { face: "transparent", lip: "transparent", text: "text.retry" as const, border: "transparent" };
  }
}

/**
 * The game button (Figma "Primary / Continue"): a face sitting on a darker
 * 6 pt lip (`pressLip`, Figma "Button depth") that pushes down onto it under
 * the finger, with a medium haptic. `lg` is the 49 + 6 pt footer button, `md`
 * the inline one inside a card. Primary is the one obvious next step on a
 * screen; secondary (white, outlined, blue label) and ghost (a text link) are
 * for everything else.
 */
export function Button({
  label,
  onPress,
  variant = "primary",
  size = "lg",
  icon,
  disabled = false,
  loading = false,
  fullWidth,
  haptic = "medium",
  accessibilityHint,
  testID,
  style,
}: ButtonProps) {
  const theme = useTheme();
  const inactive = disabled || loading;
  const colors = palette(theme, variant, disabled);
  const lip = variant === "ghost" || variant === "danger" ? 0 : theme.pressLip.height;
  const { pressed, onPressIn, onPressOut } = usePressMotion({
    reducedMotion: theme.reducedMotion,
    disabled: inactive,
  });
  // Figma: footer button 49 + 6 lip; inline 36, raised to 40 with a 4 pt hit slop (48 pt target).
  const height = size === "lg" ? 49 : 40;
  const radius = size === "lg" ? theme.radius.button : theme.radius.sm;
  const stretch = fullWidth ?? size === "lg";
  const translateY = pressed.interpolate({ inputRange: [0, 1], outputRange: [0, lip] });
  const textColor = theme.colors[colors.text];

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      haptic={haptic}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      hitSlop={size === "md" ? 4 : 0}
      style={[{ alignSelf: stretch ? "stretch" : "flex-start", paddingBottom: lip }, style]}
    >
      {lip > 0 && (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { top: lip, backgroundColor: colors.lip, borderRadius: radius },
          ]}
        />
      )}
      <Animated.View
        style={[
          styles.face,
          {
            minHeight: height,
            paddingHorizontal: size === "lg" ? theme.space[6] : theme.space[4],
            backgroundColor: colors.face,
            borderColor: colors.border,
            borderWidth: variant === "secondary" ? 1 : 0,
            borderRadius: radius,
            gap: theme.space[2],
            transform: [{ translateY }],
          },
        ]}
      >
        {loading ? (
          <ActivityIndicator color={textColor} />
        ) : (
          <>
            {icon ? <Ionicons name={icon} size={size === "lg" ? 22 : 18} color={textColor} /> : null}
            <Text variant={size === "lg" ? "button" : "label"} color={colors.text} align="center" style={styles.label}>
              {label}
            </Text>
          </>
        )}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  face: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    flexShrink: 1,
    textTransform: "none",
  },
});
