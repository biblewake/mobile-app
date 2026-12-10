/**
 * Home (`tabs.home`, DESIGN_DIRECTION §4.1): the Ark deck scene with the
 * dove, its caption and the flight chip (A4's `CompanionScene`), then one
 * Next Step card chosen by the Home priority, then today's Scripture goals
 * (Wake / Memorize / Confess rings), then the next-alarm card.
 *
 * The streak pill and the goal rings come only from the server's Home state
 * (`HomeState.streak`, `HomeState.today`): before it loads, or signed out,
 * neither shows (never a made-up number).
 */
import { Ionicons } from "@expo/vector-icons";
import { useRouter, type Href } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { View, useWindowDimensions } from "react-native";

import { Button, Card, Pill, Screen, Text, useTheme } from "@/components/ui";
import { useAlarms } from "@/context/AlarmContext";
import { CompanionScene, useCompanionName } from "@/features/companion";
import { GoalRings } from "@/features/home/GoalRings";
import { NextStepCard } from "@/features/home/NextStepCard";
import { formatAlarmTime } from "@/features/home/nextAlarm";
import { useChosenPillars } from "@/features/home/pillars";
import { useServerHome } from "@/features/home/useServerHome";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { scriptureDoneToday } from "@/lib/home/nextStep";
import { homeSceneHeight } from "@/lib/home/sceneHeight";

export default function HomeScreen() {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { height } = useWindowDimensions();
  const companionName = useCompanionName();
  const home = useServerHome();
  const name = companionName ?? t("companion.defaultName");
  const { getNextAlarm } = useAlarms();
  const nextAlarm = getNextAlarm();
  const pillars = useChosenPillars();
  // A Wake user with no alarm already sees "Set alarm" as the Next Step: offer it once (§4.1).
  const offerAlarm = !nextAlarm && pillars !== null && !pillars.includes("wake");
  const open = (screen: "tabs.alarms" | "alarms.new") => router.push(hrefForScreen(screen, {}) as Href);

  return (
    <Screen
      inTabs
      testID="home-screen"
      headerRight={
        home ? (
          <Pill
            testID="home-streak"
            tone="streak"
            icon="flame"
            label={String(home.streak.current)}
            accessibilityLabel={t("home.streak.a11y", { count: home.streak.current })}
          />
        ) : undefined
      }
    >
      <CompanionScene testID="home-scene" height={homeSceneHeight(height)} name={companionName} />

      {/* The Journey opens from Home (DESIGN_DIRECTION §3): a push, not a tab. */}
      <View style={{ alignItems: "flex-end", marginTop: -theme.space[2] }}>
        <Pill
          testID="home-open-journey"
          icon="map"
          tone="brand"
          label={t("journey.title")}
          accessibilityLabel={t("journey.open")}
          onPress={() => router.push(hrefForScreen("journey", {}) as Href)}
        />
      </View>

      <NextStepCard name={name} scriptureDoneToday={scriptureDoneToday(home?.streak)} confessedToday={home?.today?.confess ?? null} />

      <GoalRings today={home?.today} />

      {nextAlarm ? (
        <Card testID="home-next-alarm" onPress={() => open("tabs.alarms")} accessibilityLabel={t("home.nextAlarm.open")}>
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
      ) : offerAlarm ? (
        <Card testID="home-next-alarm">
          <View style={{ gap: theme.space[3] }}>
            <Text variant="footnote" color="text.secondary">
              {t("home.nextAlarm.title")}
            </Text>
            <Text variant="title.2">{t("home.nextAlarm.none")}</Text>
            <Button variant="secondary" label={t("home.nextAlarm.setOne")} icon="alarm" onPress={() => open("alarms.new")} />
          </View>
        </Card>
      ) : null}
    </Screen>
  );
}
