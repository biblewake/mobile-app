import React from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { Button, Text, useTheme } from "@/components/ui";

export interface GateViewProps {
  /** `loading`: the access check is running. `cover`: a gate screen is on its way. */
  kind: "loading" | "cover";
  /** The access check failed and can be retried (offline trial check). */
  accessError?: boolean;
  onRetry?: () => void;
}

/**
 * Drawn over the stack while a gate decides, and only when the root decision
 * is `layer: "gate"` (navigation contract §3.4): never over the alarm layer.
 * Never a blank screen: a spinner, or the error with one retry.
 */
export function GateView({ kind, accessError = false, onRetry }: GateViewProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <View
      testID="root-gate-view"
      style={[
        StyleSheet.absoluteFill,
        styles.root,
        { backgroundColor: theme.colors["bg.canvas"], padding: theme.space[6], gap: theme.space[4] },
      ]}
    >
      {kind === "loading" && accessError ? (
        <>
          <Text variant="title.2" align="center" accessibilityRole="header">
            {t("gate.accessError.title")}
          </Text>
          <Text variant="body" color="text.secondary" align="center">
            {t("gate.accessError.body")}
          </Text>
          <Button testID="retry-free-access" label={t("actions.tryAgain")} onPress={onRetry} />
        </>
      ) : kind === "loading" ? (
        <ActivityIndicator size="large" color={theme.colors["fill.brand"]} accessibilityLabel={t("gate.loading")} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: "center",
    justifyContent: "center",
  },
});
