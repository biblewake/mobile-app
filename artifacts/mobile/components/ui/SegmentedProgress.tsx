import React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";

import { Text } from "./Text";
import { useTheme } from "./theme";

export interface SegmentedProgressProps {
  /** Number of segments (steps). */
  count: number;
  /** How many are complete. Clamped to 0..count. */
  done: number;
  /** Highlight the segment after the done ones as the current step (Figma lessons). Home's day bar leaves it off. */
  showCurrent?: boolean;
  /** Right of the bar ("2 of 4"). Already translated. */
  label?: string;
  /** Read by screen readers, already translated ("Step 2 of 4"). */
  accessibilityLabel: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Equal segments (Figma Home "1 of 3" and the lesson header): done in success
 * green, the current one in the bright brand blue, the rest on the track.
 */
export function SegmentedProgress({ count, done, showCurrent = false, label, accessibilityLabel, testID, style }: SegmentedProgressProps) {
  const theme = useTheme();
  const n = Math.max(1, Math.floor(count));
  const complete = Math.min(n, Math.max(0, Math.floor(done)));
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: n, now: complete }}
      style={[{ flexDirection: "row", alignItems: "center", gap: theme.space[3] }, style]}
    >
      <View style={{ flex: 1, flexDirection: "row", gap: 4 }}>
        {Array.from({ length: n }, (_, i) => (
          <View
            key={i}
            style={{
              flex: 1,
              height: 5,
              borderRadius: 3,
              backgroundColor:
                i < complete
                  ? theme.colors["fill.success"]
                  : showCurrent && i === complete
                    ? theme.colors["fill.brandBright"]
                    : theme.colors["fill.track"],
            }}
          />
        ))}
      </View>
      {label ? (
        <Text variant="callout" color="text.secondary">
          {label}
        </Text>
      ) : null}
    </View>
  );
}
