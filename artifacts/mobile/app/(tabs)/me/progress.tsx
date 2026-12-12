/**
 * Me → Progress (`me.progress`). Everything here is the server's (QA-03):
 * settlement is the only writer of streaks and stats, so this screen reads
 * - the streak from `get_streak()`,
 * - this week's Scripture-active days from `user_daily_activity`,
 * - alarm recitals from `alarm_insight_summary` (the rate bounded to 0..1),
 * - each passage's state from the learning history (`get_learning_history`).
 * Before the first read, or signed out, it shows nothing made up: an empty
 * state with one next step.
 */
import { Ionicons } from "@expo/vector-icons";
import { useRouter, type Href } from "expo-router";
import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";

import { Card, EmptyState, Pill, Screen, Text, useTheme } from "@/components/ui";
import { orderedPassages, useCurrentBundle, usePassageRef } from "@/features/learn/content";
import { useLearnProgressView } from "@/features/learn/progress";
import { useServerProgress } from "@/features/progress/serverProgress";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { successPercent, weekDates } from "@/lib/progress/week";

export default function ProgressScreen() {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { streak, weekActiveDays, insights, loaded, status, retry } = useServerProgress();
  const bundle = useCurrentBundle();
  const learn = useLearnProgressView();
  const refOf = usePassageRef();
  const passages = useMemo(() => orderedPassages(bundle), [bundle]);

  const dayNames = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(i18n.language, { weekday: "narrow" });
    const long = new Intl.DateTimeFormat(i18n.language, { weekday: "long" });
    return weekDates(new Date()).map((d) => {
      const date = new Date(`${d}T12:00:00`);
      return { short: fmt.format(date), long: long.format(date) };
    });
  }, [i18n.language]);

  if (!loaded) {
    return (
      <Screen inTabs title={t("nav.me.progress")} testID="progress-screen">
        <ActivityIndicator color={theme.colors["fill.brand"]} accessibilityLabel={t("gate.loading")} />
      </Screen>
    );
  }

  // Signed in, but the server couldn't be read and nothing is cached (offline on first load):
  // say so and offer a retry. Never the "Learn a passage" empty state, which is for no activity.
  if (status === "unavailable") {
    return (
      <Screen inTabs title={t("nav.me.progress")} testID="progress-screen">
        <EmptyState
          testID="progress-unavailable"
          icon="cloud-offline-outline"
          title={t("progress.unavailable.title")}
          body={t("progress.unavailable.body")}
          actionLabel={t("progress.unavailable.retry")}
          onAction={retry}
        />
      </Screen>
    );
  }

  if (!streak) {
    return (
      <Screen inTabs title={t("nav.me.progress")} testID="progress-screen">
        <EmptyState
          icon="stats-chart"
          title={t("progress.empty.title")}
          body={t("progress.empty.body")}
          actionLabel={t("progress.empty.action")}
          onAction={() => router.push(hrefForScreen("tabs.memorize", {}) as Href)}
        />
      </Screen>
    );
  }

  const learnedCount = passages.filter((p) => learn.finished.has(p.path)).length;
  const rate = successPercent(insights?.recitalSuccessRate);

  const stat = (label: string, value: string, testID: string) => (
    <View style={{ flex: 1, alignItems: "center", gap: 2 }} testID={testID}>
      <Text variant="title.2">{value}</Text>
      <Text variant="footnote" color="text.secondary" align="center">
        {label}
      </Text>
    </View>
  );

  return (
    <Screen inTabs title={t("nav.me.progress")} testID="progress-screen">
      <Card testID="progress-streak">
        <View style={{ gap: theme.space[4] }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[3] }}>
            <Ionicons name="flame" size={36} color={theme.colors["fill.streak"]} />
            <View style={{ flex: 1 }}>
              <Text variant="footnote" color="text.secondary">
                {t("progress.streak.title")}
              </Text>
              <Text variant="title.1">{t("progress.streak.current", { count: streak.current })}</Text>
            </View>
          </View>
          <View style={{ flexDirection: "row" }}>
            {stat(t("progress.streak.longest"), String(streak.longest), "progress-longest")}
            {stat(t("progress.streak.totalDays"), String(streak.activeDaysTotal), "progress-total-days")}
          </View>
          {weekActiveDays ? (
            <View style={{ gap: theme.space[2] }}>
              <Text variant="footnote" color="text.secondary">
                {t("progress.streak.thisWeek")}
              </Text>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                {dayNames.map((day, i) => {
                  const done = weekActiveDays.includes(i);
                  return (
                    <View
                      key={day.long}
                      accessible
                      accessibilityLabel={done ? t("progress.streak.dayActive", { day: day.long }) : t("progress.streak.dayInactive", { day: day.long })}
                      style={{ alignItems: "center", gap: theme.space[1] }}
                    >
                      <View
                        style={{
                          width: 34,
                          height: 34,
                          borderRadius: 17,
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor: done ? theme.colors["bg.success"] : theme.colors["bg.sunken"],
                          borderWidth: 2,
                          borderColor: done ? theme.colors["fill.brand"] : theme.colors["border.subtle"],
                        }}
                      >
                        {done ? <Ionicons name="checkmark" size={18} color={theme.colors["text.success"]} /> : null}
                      </View>
                      <Text variant="caption" color="text.secondary">
                        {day.short}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </View>
          ) : null}
        </View>
      </Card>

      {insights ? (
        <Card testID="progress-alarms">
          <View style={{ gap: theme.space[3] }}>
            <Text variant="headline">{t("progress.alarms.title")}</Text>
            <View style={{ flexDirection: "row" }}>
              {stat(t("progress.alarms.rung"), String(insights.scheduledOccurrences), "progress-alarms-rung")}
              {stat(t("progress.alarms.recited"), String(insights.recitalsPassed), "progress-recitals-passed")}
              {stat(t("progress.alarms.rate"), rate === null ? "—" : `${rate}%`, "progress-recital-rate")}
            </View>
            {insights.recitalAttempts === 0 ? (
              <Text variant="footnote" color="text.secondary" align="center">
                {t("progress.alarms.noAttempts")}
              </Text>
            ) : null}
          </View>
        </Card>
      ) : null}

      <Card testID="progress-passages">
        <View style={{ gap: theme.space[3] }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: theme.space[2] }}>
            <Text variant="headline">{t("progress.passages.title")}</Text>
            <Text variant="footnote" color="text.secondary">
              {t("progress.passages.learnedOf", { count: learnedCount, total: passages.length })}
            </Text>
          </View>
          {passages.map((passage) => {
            const progress = learn.byPath.get(passage.path);
            const state = progress?.masteredOn ? "mastered" : learn.finished.has(passage.path) ? "learning" : "notStarted";
            return (
              <View key={passage.slug} style={{ flexDirection: "row", alignItems: "center", gap: theme.space[3] }}>
                <Text variant="callout" style={{ flex: 1 }}>
                  {refOf(passage.ref)}
                </Text>
                <Pill
                  icon={state === "mastered" ? "trophy" : state === "learning" ? "book" : "ellipse-outline"}
                  tone={state === "mastered" ? "milestone" : state === "learning" ? "brand" : "neutral"}
                  label={t(`progress.passages.${state}`)}
                />
              </View>
            );
          })}
        </View>
      </Card>
    </Screen>
  );
}
