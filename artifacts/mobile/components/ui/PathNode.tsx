import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";

import { Text } from "./Text";
import { useTheme } from "./theme";

export type PathNodeState = "done" | "current" | "upcoming";

export interface PathNodeProps {
  state: PathNodeState;
  /** The step's number, shown on current and upcoming nodes. */
  index: number;
  /** Read by screen readers, already translated ("Psalm 23:1, introduced"). */
  accessibilityLabel: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * A marker on a vertical Scripture path (Figma Memorize V2 `35:40`, `35:53`,
 * `35:61`): done is a soft green circle with a check, current a larger brand
 * circle with its number, upcoming a grey circle with its number. A check
 * means "introduced", never "memorized forever" (Figma note 04).
 */
export function PathNode({ state, index, accessibilityLabel, testID, style }: PathNodeProps) {
  const theme = useTheme();
  const size = state === "current" ? 32 : 30;
  const bg = state === "done" ? theme.colors["bg.success"] : state === "current" ? theme.colors["fill.brand"] : theme.colors["fill.track"];
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={accessibilityLabel}
      style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: "center", justifyContent: "center" }, style]}
    >
      {state === "done" ? (
        <Ionicons name="checkmark" size={16} color={theme.colors["text.success"]} />
      ) : (
        <Text variant="label" color={state === "current" ? "text.onBrand" : "text.secondary"}>
          {index}
        </Text>
      )}
    </View>
  );
}
