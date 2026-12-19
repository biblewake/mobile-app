/** Home V2, Figma 29:3. The scene scrolls with the daily goals. */
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter, type Href } from "expo-router";
import React, { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, ErrorState, LoadingState, TAB_BAR_CLEARANCE, Text, useTheme } from "@/components/ui";
import { useAlarms } from "@/context/AlarmContext";
import { Companion, Scene } from "@/features/companion";
import { ILLUSTRATIONS } from "@/features/companion/illustrations";
import { CompanionStatusRow, HomeHeader, JourneyTile, NextAlarmTile, TodayInTheWord } from "@/features/home/HomeV2Parts";
import { useChosenPillars } from "@/features/home/pillars";
import { useServerHomeState } from "@/features/home/useServerHome";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { timeOfDayForHour } from "@/lib/companion/companionMachine";
import { hasScriptureAlarmToday, homeWeekDates, nextHomeAlarm, todayRows } from "@/lib/home/homeV2";

export default function HomeScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const { width, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { alarms, isLoaded, alarmsFetchError, retryLoadAlarms } = useAlarms();
  const { home, companionName, weekActive, status, retry } = useServerHomeState();
  const name = companionName ?? t("companion.defaultName");
  const pillars = useChosenPillars();
  const rows = todayRows(home?.today, pillars,
    isLoaded && !alarmsFetchError && hasScriptureAlarmToday(alarms, home?.today.localDate),
  );
  const chapter = home?.journey?.chapter ?? home?.story.unlockedRegions.at(-1) ?? "ark";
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
  const height = top + Math.max(headerHeight, 114) + 211;
  const canvas = theme.colors["bg.canvas"];
  const padding = theme.layout.screenPadding;

  return (
    <ScrollView
      testID="home-screen"
      style={{ flex: 1, backgroundColor: canvas }}
      contentContainerStyle={{ paddingBottom: TAB_BAR_CLEARANCE + insets.bottom }}
      showsVerticalScrollIndicator={false}
    >
      <Scene testID="home-scene" chapter={chapter} timeOfDay={timeOfDay} height={height} widthHint={width} showProps={chapter !== "ark"}>
        <LinearGradient
          colors={["rgba(241,249,255,0.98)", "rgba(220,242,255,0.9)", "rgba(220,242,255,0)"]}
          locations={[0, 0.53, 1]}
          style={{ position: "absolute", width: "100%", height: top + Math.max(headerHeight, 114) + 24 }}
        />
        <View style={{ marginTop: top, marginHorizontal: padding }} onLayout={e => setHeaderHeight(e.nativeEvent.layout.height)}>
          <HomeHeader timeOfDay={timeOfDay} streak={home?.streak.current ?? null} week={week} weekActive={weekActive} today={today ?? ""} />
        </View>
        <View style={{ position: "absolute", bottom: 70, alignSelf: "center", width: 94, height: 12, borderRadius: 47, backgroundColor: "rgba(90,51,15,0.22)" }} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("home.v2.companion.open", { name })}
          onPress={() => router.push(hrefForScreen("me.companion", {}) as Href)}
          style={{ position: "absolute", bottom: 78, alignSelf: "center" }}
        >
          <Companion pose="standing" expression="neutral" size={120} />
        </Pressable>
        {chapter === "ark" ? (
          <Image source={ILLUSTRATIONS.nest} contentFit="contain" style={{ position: "absolute", bottom: 68, left: "67%", width: 68, height: 35 }} />
        ) : null}
        <View style={{ position: "absolute", bottom: 30, left: padding, right: padding }}>
          <CompanionStatusRow chapter={chapter} name={name} level={home?.balances.level ?? null} />
        </View>
      </Scene>
      <View style={{ marginTop: -19, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: padding, paddingVertical: 16, gap: 16, backgroundColor: canvas }}>
        {status === "loading" || !isLoaded ? <LoadingState /> : null}
        {status === "signedOut" ? (
          <>
            <Text variant="callout">{t("home.v2.signedOut")}</Text>
            <Button variant="secondary" label={t("home.v2.account")} onPress={() => router.push(hrefForScreen("tabs.me", {}) as Href)} />
          </>
        ) : null}
        {status === "unavailable" ? <ErrorState body={t("home.v2.unavailable")} onRetry={retry} /> : null}
        {rows ? <TodayInTheWord today={rows} nextAlarm={isLoaded && !alarmsFetchError ? nextHomeAlarm(alarms.filter(a=>a.alarmType!=="normal"),now):undefined} /> : null}
        {alarmsFetchError ? <ErrorState body={t("home.v2.alarm.unavailable")} onRetry={retryLoadAlarms} /> : null}
        <View style={{ flexDirection: width < 355 || fontScale > 1.2 ? "column" : "row", gap: 10 }}>
          {home?.journey ? <JourneyTile journey={home.journey} /> : null}
          {alarm !== undefined ? <NextAlarmTile alarm={alarm} /> : null}
        </View>
      </View>
    </ScrollView>
  );
}
