/**
 * `onboarding.alarm` (§4.2 step 10): a morning alarm, offered after the
 * first discovery. Nothing is scheduled here: the draft keeps the time and
 * days, and the finish creates the alarm once (features/onboarding/finish.ts).
 * "Not now" skips the alarm and its permission; the user still progresses.
 */
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import { Card, Chip, Text, useTheme } from "@/components/ui";
import { trackStepCompleted } from "@/features/onboarding/analytics";
import { DEFAULT_ALARM, updateOnboardingDraft, useOnboardingDraft, type AlarmDraft } from "@/features/onboarding/draft";
import { StepFrame, stepPath, useGoNext } from "@/features/onboarding/StepFrame";
import { shiftAlarmTime, formatAlarmTime } from "@/lib/onboarding/alarmTime";

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

export default function AlarmStep() {
  const theme = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const next = useGoNext("onboarding.alarm");
  const draft = useOnboardingDraft();
  const alarm: AlarmDraft = draft.alarm ?? DEFAULT_ALARM;
  const set = (patch: Partial<AlarmDraft>) => updateOnboardingDraft({ alarm: { ...alarm, ...patch } });
  const shift = (minutes: number) => set(shiftAlarmTime(alarm, minutes));

  const stepper = (icon: "remove" | "add", label: string, minutes: number, testID: string) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => shift(minutes)}
      hitSlop={6}
      style={{
        width: theme.touchTarget.min,
        height: theme.touchTarget.min,
        borderRadius: theme.radius.pill,
        backgroundColor: theme.colors["bg.surface"],
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Ionicons name={icon} size={24} color={theme.colors["fill.brand"]} />
    </Pressable>
  );

  const row = (label: string, less: React.ReactNode, more: React.ReactNode) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[3] }}>
      {less}
      <Text variant="callout" color="text.secondary" align="center" style={{ minWidth: 88 }}>
        {label}
      </Text>
      {more}
    </View>
  );

  return (
    <StepFrame
      step="onboarding.alarm"
      title={t("onboarding.alarm.title")}
      subtitle={t("onboarding.alarm.subtitle")}
      primary={{
        label: t("onboarding.alarm.set"),
        onPress: () => {
          set({});
          next();
        },
        disabled: !alarm.days.some(Boolean),
        testID: "onboarding-alarm-set",
      }}
      secondary={{
        label: t("onboarding.alarm.notNow"),
        onPress: () => {
          updateOnboardingDraft({ alarm: null });
          trackStepCompleted("onboarding.alarm", { skipped: true });
          router.push(stepPath("onboarding.notifications"));
        },
        testID: "onboarding-alarm-not-now",
      }}
    >
      <Card>
        <View style={{ gap: theme.space[3], alignItems: "center" }}>
          <Text variant="footnote" color="text.secondary">
            {t("onboarding.alarm.time")}
          </Text>
          <Text variant="title.1" accessibilityLiveRegion="polite" testID="onboarding-alarm-time">
            {formatAlarmTime(alarm)}
          </Text>
          {row(t("onboarding.alarm.hour"), stepper("remove", t("onboarding.alarm.hourEarlier"), -60, "alarm-hour-earlier"), stepper("add", t("onboarding.alarm.hourLater"), 60, "alarm-hour-later"))}
          {row(t("onboarding.alarm.minutes"), stepper("remove", t("onboarding.alarm.minuteEarlier"), -5, "alarm-minute-earlier"), stepper("add", t("onboarding.alarm.minuteLater"), 5, "alarm-minute-later"))}
        </View>
      </Card>
      <View style={{ gap: theme.space[2] }}>
        <Text variant="headline">{t("onboarding.alarm.days")}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
          {WEEKDAYS.map((day, i) => (
            <Chip
              key={day}
              testID={`alarm-day-${day}`}
              label={t(`onboarding.alarm.weekdays.${day}`)}
              selected={alarm.days[i]}
              onPress={() => set({ days: alarm.days.map((on, j) => (j === i ? !on : on)) })}
            />
          ))}
        </View>
      </View>
    </StepFrame>
  );
}
