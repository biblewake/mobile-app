import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, View } from "react-native";

import AlarmPermissionSheet, { type AlarmPermissionType } from "@/components/AlarmPermissionSheet";
import { Card, Text, useTheme } from "@/components/ui";
import { useAlarmPermission } from "@/hooks/useAlarmPermission";

/**
 * Whether the OS would stop alarms from ringing, and which permission to fix first (the
 * permission sheet's type). `fullScreen` is the Android lock-screen case. Never an issue on web.
 */
export function useAlarmPermissionState(): { issue: boolean; type: AlarmPermissionType; fullScreen: boolean } {
  const { hasPermission, hasFullScreenIntentPermission, alarmKitAuthorized } = useAlarmPermission();
  const fullScreenOff = Platform.OS === "android" && !hasFullScreenIntentPermission;
  const alarmKitOff = Platform.OS === "ios" && !alarmKitAuthorized;
  const issue = Platform.OS !== "web" && !(hasPermission && !fullScreenOff && !alarmKitOff);
  const type: AlarmPermissionType = !hasPermission ? "notification" : fullScreenOff ? "fullScreen" : "alarmKit";
  return { issue, type, fullScreen: hasPermission && fullScreenOff };
}

/** True when the OS would stop alarms from ringing (never on web). Home's Next Step priority reads it. */
export function useAlarmPermissionIssue(): boolean {
  const { hasPermission, hasFullScreenIntentPermission, alarmKitAuthorized } = useAlarmPermission();
  const fullScreenOff = Platform.OS === "android" && !hasFullScreenIntentPermission;
  const alarmKitOff = Platform.OS === "ios" && !alarmKitAuthorized;
  return Platform.OS !== "web" && !(hasPermission && !fullScreenOff && !alarmKitOff);
}

/**
 * Shown when the OS would stop alarms from ringing: notifications denied,
 * Android full-screen alarms off, or AlarmKit not authorized on iOS. Opens
 * the existing permission sheet. Carried over from the legacy Home.
 */
export function AlarmPermissionBanner() {
  const theme = useTheme();
  const { t } = useTranslation();
  const { hasPermission, hasFullScreenIntentPermission, alarmKitAuthorized } = useAlarmPermission();
  const [sheet, setSheet] = useState<AlarmPermissionType | null>(null);

  const fullScreenOff = Platform.OS === "android" && !hasFullScreenIntentPermission;
  const alarmKitOff = Platform.OS === "ios" && !alarmKitAuthorized;
  if (Platform.OS === "web" || (hasPermission && !fullScreenOff && !alarmKitOff)) return null;

  const type: AlarmPermissionType = !hasPermission ? "notification" : fullScreenOff ? "fullScreen" : "alarmKit";
  const copy = hasPermission && fullScreenOff ? "fullScreen" : "denied";

  return (
    <>
      <Card tone="bg.retry" onPress={() => setSheet(type)} accessibilityLabel={t(`alarmPermission.${copy}.title`)}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[3] }}>
          <Ionicons name="alarm" size={28} color={theme.colors["text.retry"]} />
          <View style={{ flex: 1, gap: theme.space[1] }}>
            <Text variant="headline" color="text.retry">
              {t(`alarmPermission.${copy}.title`)}
            </Text>
            <Text variant="footnote" color="text.primary">
              {t(`alarmPermission.${copy}.body`)}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={theme.colors["text.retry"]} />
        </View>
      </Card>
      <AlarmPermissionSheet visible={sheet !== null} permissionType={sheet ?? "notification"} onClose={() => setSheet(null)} />
    </>
  );
}
