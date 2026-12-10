/**
 * `onboarding.alarmPermission` (§4.2 step 11): asked only after the user
 * chose an alarm, with the reason first. The request is the legacy one,
 * unchanged (features/onboarding/permissions.ts). "Not now" still goes on;
 * Home's banner asks again later.
 */
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Text, useTheme } from "@/components/ui";
import { requestAlarmPermission } from "@/features/onboarding/permissions";
import { StepFrame, useGoNext } from "@/features/onboarding/StepFrame";

export default function AlarmPermissionStep() {
  const theme = useTheme();
  const { t } = useTranslation();
  const next = useGoNext("onboarding.alarmPermission");
  const [busy, setBusy] = useState(false);

  const allow = async () => {
    if (busy) return;
    setBusy(true);
    await requestAlarmPermission();
    setBusy(false);
    next();
  };

  return (
    <StepFrame
      step="onboarding.alarmPermission"
      title={t("onboarding.alarmPermission.title")}
      primary={{ label: t("onboarding.alarmPermission.allow"), onPress: () => void allow(), disabled: busy, testID: "onboarding-alarm-allow" }}
      secondary={{ label: t("onboarding.alarmPermission.notNow"), onPress: () => next({ skipped: true }), testID: "onboarding-alarm-permission-not-now" }}
    >
      <View style={{ alignItems: "center", gap: theme.space[4], marginTop: theme.space[4] }}>
        <View
          style={{
            width: 112,
            height: 112,
            borderRadius: 56,
            backgroundColor: theme.colors["bg.info"],
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons name="alarm" size={56} color={theme.colors["fill.brand"]} />
        </View>
        <Text variant="body" color="text.secondary" align="center">
          {t("onboarding.alarmPermission.body")}
        </Text>
      </View>
    </StepFrame>
  );
}
