import { Ionicons } from "@expo/vector-icons";
import { useRouter, type Href } from "expo-router";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View, useWindowDimensions } from "react-native";

import {
  ActivityRow,
  BottomSheet,
  Button,
  Card,
  ErrorState,
  IconButton,
  LoadingState,
  Screen,
  SegmentedProgress,
  SelectionCard,
  Text,
  useTheme,
} from "@/components/ui";
import { useAlarms } from "@/context/AlarmContext";
import { Companion } from "@/features/companion";
import { TodayInTheWord } from "@/features/home/HomeV2Parts";
import { editChosenPillars, useChosenPillars } from "@/features/home/pillars";
import { useServerHomeState } from "@/features/home/useServerHome";
import { useCurrentBundle } from "@/features/learn/content";
import { useDueReviews } from "@/features/learn/review/useDueReviews";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { GOAL_PILLARS, safeStreak, toggleGoal, type GoalPillar } from "@/lib/home/goals";
import { hasScriptureAlarmToday, nextHomeAlarm, todayRows } from "@/lib/home/homeV2";

export default function DailyGoals() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const small = width < 360 || fontScale > 1.25;
  const { home, status, retry } = useServerHomeState();
  const { alarms, isLoaded, alarmsFetchError, retryLoadAlarms } = useAlarms();
  const chosen = useChosenPillars();
  const today = todayRows(
    home?.today,
    chosen,
    isLoaded && !alarmsFetchError && hasScriptureAlarmToday(alarms, home?.today.localDate),
  );
  const streak = home ? safeStreak(home.today.localDate, home.streak) : null;
  const alarm =
    isLoaded && !alarmsFetchError
      ? nextHomeAlarm(
          alarms.filter((a) => a.alarmType !== "normal"),
          new Date(),
        )
      : undefined;
  const { loaded, due } = useDueReviews(useCurrentBundle());
  const [selection, setSelection] = useState<GoalPillar[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const close = () => {
    if (!saving) setSelection(null);
  };
  const save = async () => {
    if (saving || !selection?.length) return;
    setSaving(true);
    const ok = await editChosenPillars(selection);
    setSaving(false);
    setFailed(!ok);
    if (ok) setSelection(null);
  };
  const progress = today?.count
    ? t("dailyGoals.progress", { done: today.done, total: today.count })
    : t(alarm === undefined ? "home.v2.alarm.open" : "dailyGoals.optionalWake");
  return (
    <Screen inTabs testID="daily-goals">
      <View style={{ flexDirection: "row", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <IconButton
          variant="outlined"
          icon="chevron-back"
          accessibilityLabel={t("dailyGoals.back")}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/" as Href))}
        />
        <View style={{ flex: 1, minWidth: 130 }}>
          <Text variant="title.1" accessibilityRole="header">
            {t("dailyGoals.title")}
          </Text>
          {home && (
            <Text variant="footnote" color="text.secondary">
              {new Date(home.today.localDate + "T12:00:00").toLocaleDateString(i18n.language, {
                weekday: "long",
                month: "long",
                day: "numeric",
              })}
            </Text>
          )}
        </View>
        <Button
          label={t("dailyGoals.edit")}
          fullWidth={false}
          variant="secondary"
          size="md"
          onPress={() => {
            setFailed(false);
            setSelection(chosen?.length ? [...chosen] : [...GOAL_PILLARS]);
          }}
        />
      </View>
      {status === "loading" && <LoadingState />}
      {status === "unavailable" && <ErrorState body={t("home.v2.unavailable")} onRetry={retry} />}
      {status === "signedOut" && (
        <>
          <Text>{t("home.v2.signedOut")}</Text>
          <Button
            label={t("home.v2.account")}
            onPress={() => router.replace(hrefForScreen("tabs.me", {}) as Href)}
          />
        </>
      )}
      {today && (
        <>
          <Card tone="bg.info">
            <View style={{ flexDirection: small ? "column-reverse" : "row", gap: 8, alignItems: "center" }}>
              <View style={{ flex: small ? undefined : 1, gap: 9, alignSelf: "stretch" }}>
                <Text variant="eyebrow" color="text.link">
                  {t("home.v2.today.title")}
                </Text>
                <Text variant="title.2">
                  {t(
                    today.count > 0 &&
                      (!today.wakeOptional || alarm !== undefined) &&
                      today.done === today.count
                      ? "dailyGoals.done"
                      : today.done
                        ? "dailyGoals.started"
                        : "dailyGoals.begin",
                  )}
                </Text>
                <Text variant="headline" color="text.link">
                  {progress}
                </Text>
                {today.count > 0 && (
                  <SegmentedProgress count={today.count} done={today.done} accessibilityLabel={progress} />
                )}
                <Text variant="footnote" color="text.secondary">
                  {streak ? t("dailyGoals.safe", { count: streak }) : t("dailyGoals.note")}
                </Text>
              </View>
              <Companion pose="waving" expression="neutral" size={small ? 74 : 99} />
            </View>
          </Card>
          <TodayInTheWord today={today} nextAlarm={alarm} detail />
          {alarmsFetchError && <ErrorState body={t("home.v2.alarm.unavailable")} onRetry={retryLoadAlarms} />}
          <View style={{ gap: 4 }}>
            <Text variant="title.2" accessibilityRole="header">
              {t("dailyGoals.keep")}
            </Text>
            <Text color="text.secondary">{t("dailyGoals.optional")}</Text>
          </View>
          <ActivityRow
            state="pending"
            icon="book-outline"
            title={t("dailyGoals.review")}
            subtitle={
              loaded && due.length ? t("dailyGoals.due", { count: due.length }) : t("dailyGoals.catchup")
            }
            onPress={() => router.push(hrefForScreen("activity.review", {}) as Href)}
          />
          <Card tone="bg.success">
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <Ionicons name="leaf-outline" color={colors["text.success"]} size={23} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text variant="headline" color="text.success">
                  {t("dailyGoals.footer")}
                </Text>
                <Text variant="footnote" color="text.secondary">
                  {t("dailyGoals.pace")}
                </Text>
              </View>
            </View>
          </Card>
        </>
      )}
      <BottomSheet
        visible={selection !== null}
        onClose={close}
        closeLabel={t("dailyGoals.close")}
        title={t("dailyGoals.routine")}
      >
        <ScrollView contentContainerStyle={{ gap: 10 }}>
          <Text>{t("dailyGoals.editBody")}</Text>
          {GOAL_PILLARS.map((p) => (
            <SelectionCard
              key={p}
              title={t(`home.goals.pillar.${p}`)}
              mode="multiple"
              selected={!!selection?.includes(p)}
              onPress={() => {
                if (!saving) setSelection(toggleGoal(selection ?? [], p));
              }}
            />
          ))}
          {failed && (
            <Text accessibilityLiveRegion="polite" color="text.retry">
              {t("dailyGoals.failed")}
            </Text>
          )}
          <Button
            disabled={!selection?.length || saving}
            loading={saving}
            label={t("dailyGoals.save")}
            onPress={() => void save()}
          />
        </ScrollView>
      </BottomSheet>
    </Screen>
  );
}
