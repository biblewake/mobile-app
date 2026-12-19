import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { useTranslation } from "react-i18next";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import { Text } from "./Text";
import { useTheme } from "./theme";

export interface StreakPillProps {
  /** The server's streak (never a local count). */
  days: number;
  onPress?: () => void;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * The streak pill in a screen header (Figma `29:18`): the flame on the soft
 * streak surface with "7 days".
 */
export function StreakPill({ days, onPress, testID, style }: StreakPillProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const label = t("ui.streak.days", { count: days });
  const body = (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          gap: theme.space[1],
          height: 34,
          paddingHorizontal: theme.space[3],
          borderRadius: theme.radius.pill,
          backgroundColor: theme.colors["bg.streak"],
          alignSelf: "flex-start",
        },
        style,
      ]}
    >
      <Ionicons name="flame" size={18} color={theme.colors["fill.streak"]} />
      <Text variant="label" color="text.accent">
        {label}
      </Text>
    </View>
  );
  if (!onPress) {
    return (
      <View testID={testID} accessible accessibilityLabel={t("ui.streak.a11y", { count: days })}>
        {body}
      </View>
    );
  }
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={t("ui.streak.a11y", { count: days })} onPress={onPress} hitSlop={7}>
      {body}
    </Pressable>
  );
}
