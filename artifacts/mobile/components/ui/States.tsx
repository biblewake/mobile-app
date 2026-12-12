import React from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View, type StyleProp, type ViewStyle } from "react-native";

import { EmptyState } from "./EmptyState";
import { Text } from "./Text";
import { useTheme } from "./theme";

interface StateProps {
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/** While data loads: a spinner and one quiet line. Never a placeholder number. */
export function LoadingState({ label, testID, style }: StateProps & { label?: string }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const text = label ?? t("ui.state.loading");
  return (
    <View testID={testID} accessible accessibilityRole="progressbar" accessibilityLabel={text} style={[{ alignItems: "center", justifyContent: "center", gap: theme.space[3], padding: theme.space[6] }, style]}>
      <ActivityIndicator color={theme.colors["fill.brandBright"]} />
      <Text variant="footnote" color="text.secondary" align="center">
        {text}
      </Text>
    </View>
  );
}

/** No connection and nothing saved to show. Says so, with a retry; what is saved stays safe. */
export function OfflineState({ onRetry, body, testID, style }: StateProps & { onRetry: () => void; body?: string }) {
  const { t } = useTranslation();
  return (
    <EmptyState
      testID={testID}
      style={style}
      icon="cloud-offline-outline"
      title={t("ui.state.offline.title")}
      body={body ?? t("ui.state.offline.body")}
      actionLabel={t("ui.state.retry")}
      onAction={onRetry}
    />
  );
}

/** Something failed (not the connection). One plain sentence and a retry. */
export function ErrorState({ onRetry, title, body, testID, style }: StateProps & { onRetry: () => void; title?: string; body?: string }) {
  const { t } = useTranslation();
  return (
    <EmptyState
      testID={testID}
      style={style}
      icon="alert-circle-outline"
      title={title ?? t("ui.state.error.title")}
      body={body ?? t("ui.state.error.body")}
      actionLabel={t("ui.state.retry")}
      onAction={onRetry}
    />
  );
}
