/**
 * `onboarding.notifications` (§4.2 step 12), the last step: a preview of the
 * "your dove is back" notification, the request, then the finish (identity,
 * the alarm once, completeOnboarding; features/onboarding/finish.ts). The
 * root gate opens Home when it is done. A failed finish offers a retry.
 */
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Card, Text, useTheme } from "@/components/ui";
import { trackStepCompleted } from "@/features/onboarding/analytics";
import { useFinishOnboarding } from "@/features/onboarding/finish";
import { requestNotificationPermission } from "@/features/onboarding/permissions";
import { StepFrame } from "@/features/onboarding/StepFrame";
import { useDoveName } from "@/features/onboarding/useDoveName";

export default function NotificationsStep() {
  const theme = useTheme();
  const { t } = useTranslation();
  const name = useDoveName();
  const { finish, status } = useFinishOnboarding();
  const busy = status === "running" || status === "signingIn";
  const failed = status === "failed";

  const allow = async () => {
    if (busy) return;
    await requestNotificationPermission();
    trackStepCompleted("onboarding.notifications");
    await finish();
  };

  return (
    <StepFrame
      step="onboarding.notifications"
      title={failed ? t("onboarding.notifications.failedTitle") : t("onboarding.notifications.title", { name })}
      subtitle={failed ? t("onboarding.notifications.failedBody") : undefined}
      primary={
        failed
          ? { label: t("onboarding.retry"), onPress: () => void finish(), testID: "onboarding-retry" }
          : { label: t("onboarding.notifications.allow"), onPress: () => void allow(), disabled: busy, testID: "onboarding-notifications-allow" }
      }
      secondary={
        failed || busy
          ? undefined
          : {
              label: t("onboarding.notifications.later"),
              onPress: () => {
                trackStepCompleted("onboarding.notifications", { skipped: true });
                void finish();
              },
              testID: "onboarding-notifications-later",
            }
      }
    >
      <Card style={{ marginTop: theme.space[4] }}>
        <View style={{ flexDirection: "row", gap: theme.space[3], alignItems: "center" }}>
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: theme.radius.md,
              backgroundColor: theme.colors["fill.brand"],
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="sunny" size={22} color={theme.colors["text.onBrand"]} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="footnote" color="text.secondary">
              {t("onboarding.notifications.previewApp")}
            </Text>
            <Text variant="callout">{t("onboarding.notifications.preview", { name })}</Text>
          </View>
        </View>
      </Card>
      {busy ? (
        <Text variant="footnote" color="text.secondary" align="center" accessibilityLiveRegion="polite">
          {t("onboarding.notifications.finishing")}
        </Text>
      ) : null}
    </StepFrame>
  );
}
