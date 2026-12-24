/** Home (V3, Figma H01 to H08): the woodland, whether today counts, and one clear next step. */
import { useFocusEffect, useRouter, type Href } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, ErrorState, LoadingState, TAB_BAR_CLEARANCE, Text, useTheme } from "@/components/ui";
import { useAlarms } from "@/context/AlarmContext";
import { useAuth } from "@/context/AuthContext";
import { CurvedPanel, HeroPill, WoodlandHero } from "@/features/art/WoodlandHero";
import { AlarmPermissionBanner } from "@/features/home/AlarmPermissionBanner";
import { HomePractice, HomeToday, type HomeAlarm, type HomeTarget } from "@/features/home/HomeToday";
import { HomeHeader } from "@/features/home/HomeV2Parts";
import { formatAlarmTime } from "@/features/home/nextAlarm";
import { useChosenPillars } from "@/features/home/pillars";
import { useHomePractice } from "@/features/home/useHomePractice";
import { useServerHomeState } from "@/features/home/useServerHome";
import { orderedPassages, useCurrentBundle, usePassageRef } from "@/features/learn/content";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { timeOfDayForHour } from "@/lib/companion/companionMachine";
import { GOAL_PILLARS } from "@/lib/home/goals";
import { homeWeekDates, nextAlarmDay, nextHomeAlarm } from "@/lib/home/homeV2";
import { dayPart, minutesUntil, planHome } from "@/lib/home/homeV3";
import { readWeeklyGoal } from "@/lib/home/weeklyGoal";
import { dailySet } from "@/lib/learn/dailyConfessions";
import { localDateOf } from "@/lib/learn/reviewQueue";

/** The scene under the header: the bird, the branch and the name label. */
const SCENE_BELOW_HEADER = 232;

export default function HomeScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const refOf = usePassageRef();
  const { user, profile } = useAuth();
  const { alarms, isLoaded, alarmsFetchError, retryLoadAlarms } = useAlarms();
  const { home, weekActive, detail, syncing, status, retry } = useServerHomeState();
  const pillars = useChosenPillars();
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(useCallback(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []));
  // A new local day while Home stays open: ask the server again instead of showing yesterday.
  const deviceDay = localDateOf(now);
  const askedOn = useRef(deviceDay);
  useEffect(() => {
    if (askedOn.current === deviceDay) return;
    askedOn.current = deviceDay;
    retry();
  }, [deviceDay, retry]);

  const today = home?.today.localDate ?? deviceDay;
  const practice = useHomePractice(today);
  const bundle = useCurrentBundle();
  const alarmsKnown = isLoaded && !alarmsFetchError;
  const next = alarmsKnown ? nextHomeAlarm(alarms.filter((a) => a.alarmType !== "normal"), now) : undefined;
  const alarm = next && describeAlarm(next, now, i18n.language);
  const chosen = GOAL_PILLARS.filter((p) => pillars?.includes(p));
  const firstDay = home !== null && home.streak.activeDaysTotal <= 1;
  const timeOfDay = timeOfDayForHour(now.getHours());
  const top = Math.max(12, insets.top);
  const [headerHeight, setHeaderHeight] = useState(114);
  const name = user && profile?.id === user.id ? (profile.display_name?.trim() ?? "") : "";
  const go = (href: string) => router.push(href as Href);

  const open = (target: HomeTarget) => {
    const { lesson } = practice;
    switch (target) {
      case "alarm":
        return go(next ? `${hrefForScreen("tabs.alarms", {})}?open=${encodeURIComponent(next.id)}` : hrefForScreen("tabs.alarms", {}));
      case "newAlarm":
        return go(hrefForScreen("alarms.new", {}));
      case "alarms":
        return go(hrefForScreen("tabs.alarms", {}));
      case "review":
        return go(hrefForScreen("activity.review", {}));
      case "lesson":
        return go(lesson ? hrefForScreen("activity.lesson", { pathway: lesson.bundle.pathway.slug, unit: lesson.bundle.unit.slug, passage: lesson.passage.slug }) : hrefForScreen("tabs.memorize", {}));
      case "memorize":
        return go(hrefForScreen("tabs.memorize", {}));
      case "library":
        return go(`${hrefForScreen("tabs.memorize", {})}?library=1`);
      case "confession":
        return go(hrefForScreen("activity.confession", { confession: "today" })); // Starts or resumes it, with the chosen focus.
      case "confess":
        return go(hrefForScreen("tabs.confess", {}));
      case "goals":
        return go(`${hrefForScreen("me.goals", {})}?panel=weekly`);
    }
  };

  const active = home?.streak.status === "active_today";
  const ready = home && isLoaded && practice.loaded;
  const mastered = practice.mastered;
  const goal = readWeeklyGoal(home?.weeklyGoal);
  const weekly = goal?.goal ? { goal: goal.goal, mastered: goal.masteredThisWeek } : null;
  const plan = ready
    ? planHome({
        active,
        done: home.today,
        chosen: pillars && chosen,
        due: practice.due,
        lessonAllowed: practice.lesson !== null,
        alarmInMinutes: next ? minutesUntil(next, now) : next,
        activeDays: home.streak.activeDaysTotal,
        hour: now.getHours(),
        weekly,
        mastered,
      })
    : null;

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
          <HomeHeader timeOfDay={timeOfDay} streak={home?.streak.current ?? null} week={homeWeekDates(new Date(today + "T12:00:00"))} weekActive={weekActive} today={today}
            name={name} part={dayPart(now.getHours())} firstDay={firstDay}
            onStreak={() => go(hrefForScreen("me.progress", {}))}
            onProfile={() => go(hrefForScreen("me.hub", {}))} />
        </View>
      </WoodlandHero>
      <CurvedPanel>
        {alarms.some((a) => a.enabled) ? <AlarmPermissionBanner /> : null}
        {status === "loading" || (home && !ready) ? <LoadingState /> : null}
        {status === "signedOut" ? (
          <>
            <Text variant="callout">{t("home.v2.signedOut")}</Text>
            <Button variant="secondary" label={t("home.v2.account")} onPress={() => go(hrefForScreen("me.hub", {}))} />
          </>
        ) : null}
        {status === "unavailable" ? <ErrorState body={t("home.v2.unavailable")} onRetry={retry} /> : null}
        {status === "signedOut" || status === "unavailable" ? <HomePractice chosen={chosen.length ? chosen : GOAL_PILLARS} onOpen={open} /> : null}
        {ready && plan ? (
          <HomeToday
            plan={plan}
            part={dayPart(now.getHours())}
            active={active}
            done={home.today}
            streak={home.streak.current}
            syncing={syncing}
            due={practice.due}
            lessonRef={practice.lesson ? refOf(practice.lesson.passage.ref) : null}
            doneToday={detail?.done ?? null}
            sessionSize={dailySet(orderedPassages(bundle).filter((p) => p.confession), today).length}
            alarm={alarm}
            missed={detail?.missed ?? false}
            weekly={weekly}
            mastered={mastered}
            onOpen={open}
          />
        ) : null}
        {alarmsFetchError ? <ErrorState body={t("home.v2.alarm.unavailable")} onRetry={retryLoadAlarms} /> : null}
      </CurvedPanel>
    </ScrollView>
  );
}

function describeAlarm(alarm: Parameters<typeof nextAlarmDay>[0] & { verseRef: string }, now: Date, language: string): HomeAlarm {
  const inDays = nextAlarmDay(alarm, now);
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + inDays);
  return {
    time: formatAlarmTime(alarm, language),
    inDays,
    weekday: new Intl.DateTimeFormat(language, { weekday: "long" }).format(date),
    verse: alarm.verseRef.trim(),
  };
}
