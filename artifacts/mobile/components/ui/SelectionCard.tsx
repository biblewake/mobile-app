import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import type { ColorRole } from "@/lib/contracts/tokens";

import { Text } from "./Text";
import { useTheme } from "./theme";

export type SelectionTone = "info" | "purple" | "success" | "streak";

const TILE: Record<SelectionTone, { bg: string; icon: ColorRole }> = {
  info: { bg: "bg.info", icon: "text.link" },
  // A light wash of fill.purple (Figma's lavender tile); the icon is the purple itself.
  purple: { bg: "purple", icon: "fill.purple" },
  success: { bg: "bg.success", icon: "text.success" },
  streak: { bg: "bg.streak", icon: "text.accent" },
};

export interface SelectionCardProps {
  /** Already translated. */
  title: string;
  subtitle?: string;
  icon?: React.ComponentProps<typeof Ionicons>["name"];
  tone?: SelectionTone;
  selected: boolean;
  onPress: () => void;
  /** single: a radio (one answer); multiple: a checkbox. Changes only what screen readers announce. */
  mode?: "single" | "multiple";
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * An answer card (Figma onboarding "What brings you here?"): a tinted icon
 * tile, a title and subtitle, and a round check at the end. Selected: the
 * info surface with a 2 pt blue outline and a filled check; otherwise white
 * with a hollow circle. The state never depends on colour alone.
 */
export function SelectionCard({ title, subtitle, icon, tone = "info", selected, onPress, mode = "single", testID, style }: SelectionCardProps) {
  const theme = useTheme();
  const tile = TILE[tone];
  const tileBg = tile.bg === "purple" ? `${theme.colors["fill.purple"]}1F` : theme.colors[tile.bg as ColorRole];
  return (
    <Pressable
      testID={testID}
      accessibilityRole={mode === "single" ? "radio" : "checkbox"}
      accessibilityState={mode === "single" ? { selected } : { checked: selected }}
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      onPress={onPress}
      style={({ pressed }) => [
        {
          flexDirection: "row",
          alignItems: "center",
          gap: theme.space[4],
          minHeight: 80,
          paddingHorizontal: theme.space[3],
          paddingVertical: theme.space[3],
          borderRadius: theme.radius.lg,
          backgroundColor: selected ? theme.colors["bg.info"] : theme.colors["bg.surface"],
          borderWidth: selected ? 2 : 1,
          borderColor: selected ? theme.colors["fill.brandBright"] : theme.colors["border.subtle"],
          opacity: pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {icon ? (
        <View
          style={{
            width: 48,
            height: 48,
            borderRadius: theme.radius.md,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: selected ? "transparent" : tileBg,
          }}
        >
          <Ionicons name={icon} size={26} color={theme.colors[tile.icon]} />
        </View>
      ) : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline">{title}</Text>
        {subtitle ? (
          <Text variant="footnote" color="text.secondary">
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 12,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: selected ? theme.colors["fill.brandBright"] : "transparent",
          borderWidth: selected ? 0 : 2,
          borderColor: theme.colors["border.subtle"],
        }}
      >
        {selected ? <Ionicons name="checkmark" size={16} color={theme.colors["text.onBrand"]} /> : null}
      </View>
    </Pressable>
  );
}
