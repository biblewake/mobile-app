/**
 * Home (`tabs.home`). Shell placeholder until BW-G2-07 builds the real Home:
 * the scene, the Next Step card and the Scripture goals. The next-alarm card
 * and the alarm-permission banner are real, so alarms stay easy to reach.
 */
import { Ionicons } from "@expo/vector-icons";
import { useRouter, type Href } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, Card, Pill, Screen, Text, useTheme } from "@/components/ui";
import { useAlarms } from "@/context/AlarmContext";
import { AlarmPermissionBanner } from "@/features/home/AlarmPermissionBanner";
import { formatAlarmTime } from "@/features/home/nextAlarm";
import { ScenePlaceholder } from "@/features/home/ScenePlaceholder";
import { hrefForScreen } from "@/features/shell/deepLinks";

export default function HomeScreen() {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { getNextAlarm } = useAlarms();
  const nextAlarm = getNextAlarm();
  const open = (screen: "tabs.alarms" | "alarms.new" | "alarms.edit", params: Record<string, string> = {}) =>
    router.push(hrefForScreen(screen, params) as Href);

  return (
    <Screen inTabs testID="home-screen">
      <ScenePlaceholder caption={t("home.sceneCaption")} />

      <AlarmPermissionBanner />

      <Card>
        <View style={{ gap: theme.space[2] }}>
          <Pill icon="construct-outline" tone="milestone" label={t("placeholder.badge")} />
          <Text variant="title.2">{t("home.placeholder.title")}</Text>
          <Text variant="body" color="text.secondary">
            {t("home.placeholder.body")}
          </Text>
        </View>
      </Card>

      {nextAlarm ? (
        <Card onPress={() => open("tabs.alarms")} accessibilityLabel={t("home.nextAlarm.open")}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[3] }}>
            <View style={{ flex: 1 }}>
              <Text variant="footnote" color="text.secondary">
                {t("home.nextAlarm.title")}
              </Text>
              <Text variant="display.time">{formatAlarmTime(nextAlarm, i18n.language)}</Text>
              {nextAlarm.name ? (
                <Text variant="callout" color="text.secondary" numberOfLines={1}>
                  {nextAlarm.name}
                </Text>
              ) : null}
            </View>
            <Ionicons name="chevron-forward" size={24} color={theme.colors["text.secondary"]} />
          </View>
        </Card>
      ) : (
        <Card>
          <View style={{ gap: theme.space[3] }}>
            <Text variant="footnote" color="text.secondary">
              {t("home.nextAlarm.title")}
            </Text>
            <Text variant="title.2">{t("home.nextAlarm.none")}</Text>
            <Button label={t("home.nextAlarm.setOne")} icon="alarm" onPress={() => open("alarms.new")} />
          </View>
        </Card>
      )}
    </Screen>
  );
}
