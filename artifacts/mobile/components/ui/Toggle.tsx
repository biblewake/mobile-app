import React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import { useTheme } from "./theme";

export interface ToggleProps {
  value: boolean;
  onValueChange: (next: boolean) => void;
  /** Required: what the switch turns on, already translated ("Weekend wake"). */
  accessibilityLabel: string;
  disabled?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * The on/off switch (Figma `96:3` "Alarms / Switch / On"): 52 × 32, green
 * when on, track grey when off, with a white 26 pt thumb. Static: the thumb
 * jumps (no animation in this phase).
 */
export function Toggle({ value, onValueChange, accessibilityLabel, disabled, testID, style }: ToggleProps) {
  const theme = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      hitSlop={8}
      style={[{ opacity: disabled ? 0.4 : 1 }, style]}
    >
      <View
        style={{
          width: 52,
          height: 32,
          borderRadius: 16,
          padding: 3,
          justifyContent: "center",
          alignItems: value ? "flex-end" : "flex-start",
          backgroundColor: value ? theme.colors["fill.toggleOn"] : theme.colors["fill.track"],
        }}
      >
        <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: theme.colors["bg.surface"], boxShadow: theme.elevation[1] }} />
      </View>
    </Pressable>
  );
}
