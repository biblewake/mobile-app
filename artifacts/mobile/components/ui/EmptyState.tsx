import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { Button } from "./Button";
import { Text } from "./Text";
import { useTheme } from "./theme";

export interface EmptyStateProps {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  /** Already translated. */
  title: string;
  body?: string;
  /** The one next step (design principle 3). */
  actionLabel?: string;
  onAction?: () => void;
  /** An illustration or the companion, in place of the icon badge. */
  art?: React.ReactNode;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * What a screen shows when it has nothing yet: a badge, one sentence of
 * why, and exactly one next step.
 */
export function EmptyState({ icon, title, body, actionLabel, onAction, art, testID, style }: EmptyStateProps) {
  const theme = useTheme();
  return (
    <View testID={testID} style={[styles.root, { gap: theme.space[4], padding: theme.space[6] }, style]}>
      {art ?? (
        <View
          style={[
            styles.badge,
            {
              backgroundColor: theme.colors["bg.info"],
              borderColor: theme.colors["border.subtle"],
              borderRadius: theme.radius.xl,
            },
          ]}
        >
          <Ionicons name={icon} size={44} color={theme.colors["text.link"]} />
        </View>
      )}
      <View style={{ gap: theme.space[2] }}>
        <Text variant="title.2" align="center" accessibilityRole="header">
          {title}
        </Text>
        {body ? (
          <Text variant="body" color="text.secondary" align="center">
            {body}
          </Text>
        ) : null}
      </View>
      {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} style={styles.action} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    width: 96,
    height: 96,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderBottomWidth: 6,
  },
  action: {
    alignSelf: "stretch",
    marginTop: 8,
  },
});
