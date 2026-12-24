/** Home (V3, Figma 316:5): the woodland, whether today counts, and today's practice. */
import { useFocusEffect, useRouter, type Href } from "expo-router";
import React, { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, ErrorState, LoadingState, TAB_BAR_CLEARANCE, Text, useTheme } from "@/components/ui";
import { useAlarms } from "@/context/AlarmContext";
import { useAuth } from "@/context/AuthContext";
import { CurvedPanel, HeroPill, WoodlandHero } from "@/features/art/WoodlandHero";
import { HomeHeader, NextAlarmTile, TodayCounts, TodayInTheWord } from "@/features/home/HomeV2Parts";
import { useChosenPillars } from "@/features/home/pillars";
import { useServerHomeState } from "@/features/home/useServerHome";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { timeOfDayForHour } from "@/lib/companion/companionMachine";
import { hasScriptureAlarmToday, homeWeekDates, nextHomeAlarm, todayRows } from "@/lib/home/homeV2";

/** The scene under the header: the birds, the branch and the name labels. */
const SCENE_BELOW_HEADER = 252;

export default function HomeScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();
  const { alarms, isLoaded, alarmsFetchError, retryLoadAlarms } = useAlarms();
  const { home, weekActive, status, retry } = useServerHomeState();
  const pillars = useChosenPillars();
  const rows = todayRows(home?.today, pillars,
    isLoaded && !alarmsFetchError && hasScriptureAlarmToday(alarms, home?.today.localDate),
  );
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(useCallback(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []));
  const timeOfDay = timeOfDayForHour(now.getHours());
  const alarm = isLoaded && !alarmsFetchError ? nextHomeAlarm(alarms, now) : undefined;
  const today = home?.today.localDate;
  const week = homeWeekDates(today ? new Date(today + "T12:00:00") : now);
  const top = Math.max(12, insets.top);
  const [headerHeight, setHeaderHeight] = useState(114);
  const name = user && profile?.id === user.id ? (profile.display_name?.trim() ?? "") : "";
  const go = (href: string) => router.push(href as Href);

  return (
    <ScrollView
      testID="home-screen"
      style={{ flex: 1, backgroundColor: theme.colors["bg.canvas"] }}
      contentContainerStyle={{ paddingBottom: TAB_BAR_CLEARANCE + insets.bottom }}
      showsVerticalScrollIndicator={false}
    >
      <WoodlandHero
        testID="home-scene"
        timeOfDay={timeOfDay}
        height={top + Math.max(headerHeight, 114) + SCENE_BELOW_HEADER}
        birds={[{ id: "me", label: t("flock.you"), me: true }]}
        action={<HeroPill testID="home-flock" label={t("nav.tabs.flock")} onPress={() => go(hrefForScreen("tabs.flock", {}))} />}
      >
        <View style={{ marginTop: top, marginHorizontal: theme.layout.screenPadding }} onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}>
          <HomeHeader timeOfDay={timeOfDay} streak={home?.streak.current ?? null} week={week} weekActive={weekActive} today={today ?? ""}
            name={name}
            onStreak={() => go(hrefForScreen("me.progress", {}))}
            onProfile={() => go(hrefForScreen("me.hub", {}))} />
        </View>
      </WoodlandHero>
      <CurvedPanel>
        {status === "loading" || !isLoaded ? <LoadingState /> : null}
        {status === "signedOut" ? (
          <>
            <Text variant="callout">{t("home.v2.signedOut")}</Text>
            <Button variant="secondary" label={t("home.v2.account")} onPress={() => go(hrefForScreen("me.hub", {}))} />
          </>
        ) : null}
        {status === "unavailable" ? <ErrorState body={t("home.v2.unavailable")} onRetry={retry} /> : null}
        {home ? <TodayCounts active={home.streak.status === "active_today"} /> : null}
        {rows ? <TodayInTheWord today={rows} nextAlarm={isLoaded && !alarmsFetchError ? nextHomeAlarm(alarms.filter((a) => a.alarmType !== "normal"), now) : undefined} /> : null}
        {alarmsFetchError ? <ErrorState body={t("home.v2.alarm.unavailable")} onRetry={retryLoadAlarms} /> : null}
        {alarm !== undefined ? <NextAlarmTile alarm={alarm} /> : null}
      </CurvedPanel>
    </ScrollView>
  );
}
