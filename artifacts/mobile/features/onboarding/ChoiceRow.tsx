import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Animated, StyleSheet, View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import { Text, usePressMotion, useTheme } from "@/components/ui";

const LIP = 4;

export interface ChoiceRowProps {
  title: string;
  body?: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  selected: boolean;
  onPress: () => void;
  /** "checkbox" for multi-select, "radio" for one-of. */
  role?: "checkbox" | "radio";
  testID?: string;
}

/**
 * A large answer row on a lip, as in Duolingo and Finch onboarding: an icon
 * tile, a title and one line, and a check that fills when chosen. Selected
 * rows turn soft olive with an olive edge, and the check shows it without colour.
 */
export function ChoiceRow({ title, body, icon, selected, onPress, role = "checkbox", testID }: ChoiceRowProps) {
  const theme = useTheme();
  const { pressed, onPressIn, onPressOut } = usePressMotion({ reducedMotion: theme.reducedMotion, haptic: "selection" });
  const translateY = pressed.interpolate({ inputRange: [0, 1], outputRange: [0, LIP] });
  const c = theme.colors;
  const edge = selected ? c["fill.brand"] : c["border.subtle"];

  return (
    <Pressable
      testID={testID}
      accessibilityRole={role}
      accessibilityState={{ checked: selected }}
      accessibilityLabel={body ? `${title}. ${body}` : title}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={{ paddingBottom: LIP }}
    >
      <View style={[StyleSheet.absoluteFill, { top: LIP, backgroundColor: edge, borderRadius: theme.radius.lg }]} />
      <Animated.View
        style={[
          styles.row,
          {
            backgroundColor: selected ? c["bg.success"] : c["bg.surface"],
            borderColor: edge,
            borderRadius: theme.radius.lg,
            padding: theme.space[4],
            gap: theme.space[3],
            transform: [{ translateY }],
          },
        ]}
      >
        <View style={[styles.tile, { backgroundColor: c["bg.info"], borderRadius: theme.radius.md }]}>
          <Ionicons name={icon} size={26} color={c["text.link"]} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline" color={selected ? "text.success" : "text.primary"}>
            {title}
          </Text>
          {body ? (
            <Text variant="footnote" color="text.secondary">
              {body}
            </Text>
          ) : null}
        </View>
        <Ionicons
          name={selected ? (role === "radio" ? "radio-button-on" : "checkmark-circle") : role === "radio" ? "radio-button-off" : "ellipse-outline"}
          size={28}
          color={selected ? c["fill.brand"] : c["border.subtle"]}
        />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 2,
  },
  tile: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
});
