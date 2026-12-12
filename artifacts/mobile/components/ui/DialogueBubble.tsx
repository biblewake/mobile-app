import React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";

import { Text } from "./Text";
import { useTheme } from "./theme";

export interface DialogueBubbleProps {
  /** Already translated. Narrator's voice: the dove never talks as God (plan rule 8). */
  text: string;
  /** The companion (or any art) beside the bubble; the bubble's tail points at it. */
  art?: React.ReactNode;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * The dove beside a speech bubble (Figma onboarding `092 …/01`): an info-blue
 * bubble, radius 24, with a small tail toward the art on its left.
 */
export function DialogueBubble({ text, art, testID, style }: DialogueBubbleProps) {
  const theme = useTheme();
  const bubble = theme.colors["bg.info"];
  return (
    <View testID={testID} style={[{ flexDirection: "row", alignItems: "center", gap: theme.space[3] }, style]}>
      {art ? <View style={{ width: 96, alignItems: "center" }}>{art}</View> : null}
      <View style={{ flex: 1, justifyContent: "center" }}>
        {art ? (
          <View
            accessibilityElementsHidden
            importantForAccessibility="no"
            style={{
              position: "absolute",
              left: -6,
              width: 14,
              height: 14,
              backgroundColor: bubble,
              transform: [{ rotate: "45deg" }],
              borderRadius: 3,
            }}
          />
        ) : null}
        <View style={{ backgroundColor: bubble, borderRadius: theme.radius.xl, paddingHorizontal: theme.space[5], paddingVertical: theme.space[4] }}>
          <Text variant="title.3">{text}</Text>
        </View>
      </View>
    </View>
  );
}
