/**
 * The pieces of Home V2 (G3.5, Figma `29:3` "Home V2 — Immersive Ark"):
 * the header over the scene, the companion status row, "Today in the Word",
 * and the Journey and Next alarm tiles. Real data only: every number comes
 * from the server's Home state or the user's own alarms.
 */
import { Ionicons } from "@expo/vector-icons";
import { useRouter, type Href } from "expo-router";
import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import { ActivityRow, Card, ProgressBar, SegmentedProgress, StreakPill, Text, WeekDots, useTheme } from "@/components/ui";
import type { Alarm } from "@/context/AlarmContext";
import { currentBundle, localized, orderedPassages, usePassageRef } from "@/features/learn/content";
import { useLearnProgress } from "@/features/learn/progress";
import { hrefForScreen } from "@/features/shell/deepLinks";
import type { CompanionTimeOfDay } from "@/lib/contracts/companion";
import { REGIONS, type RegionKey } from "@/lib/contracts/flight";
import type { JourneySummary } from "@/lib/contracts/reward-settlement";
import type { GoalPillar } from "@/lib/home/goals";
import { nextAlarmDay, type TodayRows } from "@/lib/home/homeV2";

import { formatAlarmTime } from "./nextAlarm";

const GLASS = "rgba(255, 255, 255, 0.96)";

/** "Bible Wake", the greeting for the time of day, the streak pill and this week's Scripture days. */
export function HomeHeader({
  timeOfDay,
  streak,
  week,
  weekActive,
  today,
}: {
  timeOfDay: CompanionTimeOfDay;
  /** The server's streak; null hides the pill (never a made-up number). */
  streak: number | null;
  week: readonly string[];
  /** Null while unknown: the tracker isn't drawn rather than drawn empty. */
  weekActive: ReadonlySet<string> | null;
  today: string;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <View style={{ gap: theme.space[3] }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: theme.space[3] }}>
        <View style={{ flex: 1 }}>
          <Text variant="title.1" accessibilityRole="header">
            {t("home.v2.appTitle")}
          </Text>
          <Text variant="callout">{t(`home.v2.greeting.${timeOfDay}`)}</Text>
        </View>
        {streak !== null ? <StreakPill testID="home-streak" days={streak} /> : null}
      </View>
      {weekActive ? (
        <WeekDots testID="home-week" dates={week} activeDates={weekActive} today={today} style={{ backgroundColor: GLASS }} />
      ) : null}
    </View>
  );
}

/** The glass pills on the deck: the companion (opens Dove Profile) and where it is (opens the Journey). */
export function CompanionStatusRow({ name, level, chapter }: { name: string; level: number | null; chapter: RegionKey }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const place = t(REGIONS[chapter].titleKey as "story.region.ark.title");
  const pill = (label: string, a11y: string, onPress: () => void, testID: string) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: theme.space[2],
        height: 32,
        flexShrink: 1,
        paddingHorizontal: theme.space[3],
        borderRadius: theme.radius.pill,
        backgroundColor: GLASS,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Text variant="label" color="text.link" numberOfLines={1} style={{ flexShrink: 1 }}>
        {label}
      </Text>
      <Ionicons name="chevron-forward" size={14} color={theme.colors["text.link"]} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: theme.space[3] }}>
      {pill(
        level !== null ? t("home.v2.companion.status", { name, level }) : name,
        t("home.v2.companion.open", { name }),
        () => router.push(hrefForScreen("me.companion", {}) as Href),
        "home-companion-status",
      )}
      {pill(place, t("home.v2.location.open", { place }), () => router.push(hrefForScreen("journey", {}) as Href), "home-location")}
    </View>
  );
}

const PILLAR_ICON: Record<GoalPillar, React.ComponentProps<typeof Ionicons>["name"]> = {
  wake: "alarm-outline",
  memorize: "book-outline",
  confess: "mic-outline",
};

/** "Today in the Word": n of m, the segmented bar, and one row per chosen pillar. */
export function TodayInTheWord({ today, nextAlarm, detail = false }: {
  detail?: boolean;
  today: TodayRows;
  nextAlarm: Alarm | null | undefined;
}) {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const refOf = usePassageRef();
  const bundle = currentBundle();
  const finished = useLearnProgress(bundle.unit.path);
  const passages = useMemo(() => orderedPassages(bundle), [bundle]);
  // Today's passage: the first one not finished on the path.
  const passage = useMemo(() => passages.find((p) => !finished.has(p.slug)) ?? passages[0], [passages, finished]);
  // The verse to confess: the furthest one learned (the path has moved on once today's lesson is done), else today's.
  const confessPassage = useMemo(() => [...passages].reverse().find((p) => finished.has(p.slug)) ?? passage, [passages, finished, passage]);
  const go = (href: string) => router.push(href as Href);

  const row = (pillar: GoalPillar, state: "done" | "next" | "pending") => {
    if (pillar === "wake") {
      return (
        <ActivityRow
          key={pillar}
          testID="home-row-wake"
          state={state}
          icon={PILLAR_ICON.wake}
          title={t(today.wakeOptional && nextAlarm !== undefined ? "dailyGoals.wakeTitle" : "home.v2.rows.wake.title")}
          subtitle={
            nextAlarm
              ? t(nextAlarm.alarmType === "normal" ? "home.v2.rows.wake.normal" : "home.v2.rows.wake.subtitle", { time: formatAlarmTime(nextAlarm, i18n.language) })
              : nextAlarm === null ? t("home.v2.rows.wake.subtitleNone") : t("home.v2.alarm.open")
          }
          onPress={() => go(hrefForScreen(nextAlarm === null ? "alarms.new" : "tabs.alarms", {}))}
        />
      );
    }
    if (pillar === "memorize") {
      return (
        <ActivityRow
          key={pillar}
          testID="home-row-memorize"
          state={state}
          icon={PILLAR_ICON.memorize}
          title={t("home.v2.rows.memorize.title")}
          subtitle={t("home.v2.rows.memorize.subtitle", { ref: refOf(passage.ref), pathway: localized(bundle.pathway.title, i18n.language) })}
          meta={t("home.v2.rows.memorize.meta")}
          onPress={() => go(hrefForScreen("activity.lesson", { pathway: bundle.pathway.slug, unit: bundle.unit.slug, passage: passage.slug }))}
        />
      );
    }
    return (
      <ActivityRow
        key={pillar}
        testID="home-row-confess"
        state={state}
        icon={PILLAR_ICON.confess}
        title={t("home.v2.rows.confess.title")}
        // A confession is a paraphrase, never Scripture text (plan rule 3).
        subtitle={t("home.v2.rows.confess.subtitle", { ref: refOf(confessPassage.ref) })}
        meta={t("home.v2.rows.confess.meta")}
        onPress={() => go(hrefForScreen("activity.confession", { confession: confessPassage.slug }))}
      />
    );
  };

  const countLabel = !today.count ? t("dailyGoals.title") : t("home.v2.today.count", { done: today.done, count: today.count });
  return (
    <View testID="home-today" style={{ gap: theme.space[3] }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between" }}>
        <Text variant="title.2" accessibilityRole="header">
          {t(detail ? "dailyGoals.routine" : "home.v2.today.title")}
        </Text>
        {detail ? (
          <Text variant="callout" color="text.success">{countLabel}</Text>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={[t("dailyGoals.title"), countLabel].join(", ")}
            hitSlop={12}
            onPress={() => go(hrefForScreen("me.goals", {}))}
            style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
          >
            <Text variant="callout" color="text.success">{countLabel}</Text>
            <Ionicons name="chevron-forward" size={18} color={theme.colors["text.success"]} />
          </Pressable>
        )}
      </View>
      {!detail && today.count>0 && <SegmentedProgress
        count={today.count}
        done={today.done}
        accessibilityLabel={t("home.v2.today.progressA11y", { done: today.done, count: today.count })}
      />}
      <View style={{ gap: theme.layout.cardGap }}>{today.rows.map((r) => row(r.pillar, r.state))}</View>
    </View>
  );
}

/** The next Journey milestone by Scripture-active days (D-031). */
export function JourneyTile({ journey }: { journey: JourneySummary }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const done = Math.max(0, Math.min(journey.daysDone, journey.daysRequired));
  const title = journey.allReached || !journey.titleKey ? t("home.v2.journey.allReached") : t(journey.titleKey as "home.v2.journey.label");
  const detail = journey.allReached
    ? t("home.v2.journey.allReachedBody")
    : t("home.v2.journey.days", { done, required: journey.daysRequired });
  return (
    <Card
      testID="home-journey"
      tone="bg.success"
      padding={theme.space[3]}
      onPress={() => router.push(hrefForScreen("journey", {}) as Href)}
      accessibilityLabel={`${t("home.v2.journey.label")}: ${title}. ${detail}`}
      style={{ flex: 1 }}
    >
      <View style={{ gap: theme.space[2] }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2] }}>
          <Ionicons name="leaf-outline" size={18} color={theme.colors["text.success"]} />
          <Text variant="label" color="text.success" style={{ flex: 1 }}>
            {t("home.v2.journey.label")}
          </Text>
          <Ionicons name="chevron-forward" size={15} color={theme.colors["text.success"]} />
        </View>
        <Text variant="headline">
          {title}
        </Text>
        <Text variant="footnote" color="text.secondary">
          {detail}
        </Text>
        {!journey.allReached && journey.daysRequired > 0 ? (
          <ProgressBar progress={done / journey.daysRequired} height={4} track="fill.successTrack" />
        ) : null}
      </View>
    </Card>
  );
}

/** The next alarm (real alarms only), or the way to set one. */
export function NextAlarmTile({ alarm }: { alarm: Alarm | null }) {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  if (!alarm) {
    return (
      <Card
        testID="home-next-alarm"
        padding={theme.space[3]}
        onPress={() => router.push(hrefForScreen("alarms.new", {}) as Href)}
        accessibilityLabel={`${t("home.v2.alarm.none")}. ${t("home.v2.alarm.set")}`}
        style={{ flex: 1 }}
      >
        <View style={{ gap: theme.space[2] }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2] }}>
            <Ionicons name="alarm-outline" size={18} color={theme.colors["text.link"]} />
            <Text variant="label" color="text.link">
              {t("home.v2.alarm.label")}
            </Text>
          </View>
          <Text variant="headline">{t("home.v2.alarm.none")}</Text>
          <Text variant="footnote" color="text.link">
            {t("home.v2.alarm.set")}
          </Text>
        </View>
      </Card>
    );
  }
  const date = new Date();
  const days = nextAlarmDay(alarm, date);
  date.setDate(date.getDate() + days);
  const when =
    days === 0
      ? t("home.v2.alarm.today")
      : days === 1
        ? t("home.v2.alarm.tomorrow")
        : t("home.v2.alarm.onDay", {
            day: new Intl.DateTimeFormat(i18n.language, { weekday: "long" }).format(date),
          });
  const time = formatAlarmTime(alarm, i18n.language);
  return (
    <Card
      testID="home-next-alarm"
      padding={theme.space[3]}
      onPress={() => router.push(hrefForScreen("tabs.alarms", {}) as Href)}
      accessibilityLabel={`${t("home.v2.alarm.label")}: ${time}, ${when}`}
      style={{ flex: 1 }}
    >
      <View style={{ gap: theme.space[2] }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2] }}>
          <Ionicons name="alarm-outline" size={18} color={theme.colors["text.link"]} />
          <Text variant="label" color="text.link">
            {t("home.v2.alarm.label")}
          </Text>
        </View>
        <Text variant="title.3">{time}</Text>
        <Text variant="footnote" color="text.secondary">
          {when}
        </Text>
      </View>
    </Card>
  );
}
