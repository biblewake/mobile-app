/**
 * Why alarms can't ring yet, and the settings page that fixes it (V3, Figma E01). It opens the
 * phone's own settings and never imitates a system prompt or promises more than the permission does.
 */
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { useTranslation } from "react-i18next";
import { Linking, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AlarmSafeModal } from "@/components/AlarmSafeModal";
import { Button, Card, Text, useTheme } from "@/components/ui";
import { Pressable } from "@/components/ui/TapTarget";
import { openAndroidAppSettings, openAndroidFullScreenSettings } from "@/lib/androidAlarmPermissions";

export type AlarmPermissionType = "notification" | "fullScreen" | "alarmKit";

interface AlarmPermissionSheetProps {
  visible: boolean;
  onClose: () => void;
  permissionType?: AlarmPermissionType;
}

export default function AlarmPermissionSheet({ visible, onClose, permissionType = "notification" }: AlarmPermissionSheetProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const copy = `alarmAccess.${permissionType}` as const;

  const openSettings = async () => {
    try {
      if (Platform.OS === "android" && permissionType === "fullScreen") await openAndroidFullScreenSettings();
      else if (Platform.OS === "android" && permissionType === "notification") await openAndroidAppSettings();
      else await Linking.openSettings();
    } catch {
      // Settings didn't open. The steps stay on screen.
    }
  };

  return (
    <AlarmSafeModal visible={visible} animationType={theme.reducedMotion ? "none" : "slide"} onRequestClose={onClose} statusBarTranslucent>
      <View testID="alarm-access" style={{ flex: 1, backgroundColor: theme.colors["bg.canvas"] }}>
        <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: theme.layout.screenPadding, paddingBottom: 20, gap: 14 }}>
          <View>
            <Pressable haptic="none" accessibilityRole="button" accessibilityLabel={t("actions.close")} onPress={onClose}
              style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, alignSelf: "flex-start", paddingRight: 12 }}>
              <Ionicons name="chevron-back" size={18} color={theme.colors["text.link"]} />
              <Text variant="callout" color="text.link">{t("actions.close")}</Text>
            </Pressable>
            <Text variant="title.1" accessibilityRole="header">{t(`${copy}.title`)}</Text>
            <Text variant="callout" color="text.secondary">{t(`${copy}.body`)}</Text>
          </View>
          <Card tone="bg.info">
            <Text variant="title.3">{t("alarmAccess.how")}</Text>
            <Text variant="callout" color="text.secondary" style={{ marginTop: 4 }}>{t(`${copy}.steps`)}</Text>
          </Card>
          <Card>
            <Text variant="title.3">{t("alarmAccess.why")}</Text>
            <Text variant="callout" color="text.secondary" style={{ marginTop: 4 }}>{t(`${copy}.why`)}</Text>
          </Card>
        </ScrollView>
        <View style={{ paddingHorizontal: theme.layout.screenPadding, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 12), gap: 8 }}>
          <Button label={t("alarmAccess.open")} onPress={() => void openSettings()} testID="alarm-access-open" />
          <Button variant="secondary" label={t("alarmAccess.later")} onPress={onClose} testID="alarm-access-later" />
        </View>
      </View>
    </AlarmSafeModal>
  );
}
