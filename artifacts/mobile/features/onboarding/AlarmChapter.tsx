/**
 * Tomorrow's alarm (Figma P13): why, when, and how to recite. It collects a draft; the alarm itself
 * is scheduled once, in Onboarding.tsx. The phone's permission is asked for only on "Set my alarm",
 * and nothing here can block: every screen can be left without an alarm.
 */
import { Ionicons } from "@expo/vector-icons";
import { useCalendars } from "expo-localization";
import React, { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Platform, View } from "react-native";

import { Text, Toggle } from "@/components/ui";
import { Pressable } from "@/components/ui/TapTarget";
import { Art } from "@/features/art/Art";
import { useFinishedActivity } from "@/features/learn/activityStore";
import { orderedPassages, useCurrentBundle } from "@/features/learn/content";
import { nextLocalRingMs } from "@/lib/alarm/alarmsHome";
import { shiftAlarmTime } from "@/lib/onboarding/alarmTime";
import { canGoBack, onboardingProgress, type Journey } from "@/lib/onboarding/journey";

import { DEFAULT_ALARM, getOnboardingDraft, updateOnboardingDraft, useOnboardingDraft, type AlarmDraft } from "./draft";
import { Heading, Verse } from "./intro/IntroChapter";
import { AnswerRow, IntroFrame, TINT, type IntroAction } from "./intro/IntroFrame";
import { useAlarmSetup } from "./useAlarmSetup";

/** V2 starts with every day (P13.02). */
const START: AlarmDraft = { ...DEFAULT_ALARM, days: Array(7).fill(true) };

interface AlarmProps {
  journey: Journey;
  next: (page: number, skipped?: boolean) => void;
  back: () => void;
}
/** What the phone says about alarms, and the two ways to change it. */
export type AlarmAccess = Pick<ReturnType<typeof useAlarmSetup>, "access" | "busy" | "now" | "enable" | "settings" | "inspect">;

export function AlarmChapter(props: AlarmProps) {
  const draft = useOnboardingDraft();
  return <AlarmScreens {...props} setup={useAlarmSetup(props.journey.page, draft.alarm ?? START)} />;
}

/** The screens alone, so /dev/onboarding can draw them where there is no alarm engine. */
export function AlarmScreens({ journey, next, back, setup }: AlarmProps & { setup: AlarmAccess }) {
  const { page } = journey;
  const { t } = useTranslation();
  const calendar = useCalendars()[0];
  const military = calendar?.uses24hourClock ?? Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12 === false;
  const draft = useOnboardingDraft();
  const passage = orderedPassages(useCurrentBundle())[0];
  const activity = useFinishedActivity();
  // Memorize is suggested only after recalling the verse unaided just now; the person decides.
  const recalled = activity?.kind === "lesson" && (activity.passages[0]?.score ?? 0) >= 0.9;
  const alarm: AlarmDraft = draft.alarm ?? { ...START, verseMode: recalled ? "memory" : "declare" };
  const set = (patch: Partial<AlarmDraft>) => updateOnboardingDraft({ alarm: { ...alarm, ...patch, testAt: undefined } });

  // "Set my alarm" asks for permission first; the page moves on only when the phone allows alarms.
  const wanted = useRef(false);
  const { access, busy } = setup;
  useEffect(() => {
    if (page !== 21 || !wanted.current || busy || access !== "ready" || !getOnboardingDraft().alarm) return;
    wanted.current = false;
    next(25);
  }, [page, access, busy, next]);

  const skip = () => {
    updateOnboardingDraft({ alarm: null });
    next(25, true);
  };
  const frame = { testID: `alarm-${page}`, progress: onboardingProgress(journey), onBack: canGoBack(journey) && !busy ? back : undefined };

  if (access === "unsupported") {
    const older = Platform.OS === "ios" && parseInt(String(Platform.Version), 10) < 26;
    return (
      <IntroFrame {...frame} center action={{ label: t("actions.continue"), onPress: skip }}>
        <View style={{ alignItems: "center" }}><Art name="M03-wave" height={190} /></View>
        <Heading text={t("onboardingPractice.alarm.unsupported")} center />
        <Text variant="button" align="center">{t(older ? "onboardingPractice.alarm.older" : "onboardingPractice.alarm.unsupportedBody")}</Text>
      </IntroFrame>
    );
  }

  if (page === 18) {
    return (
      <IntroFrame {...frame} center
        action={{ label: t("onboardingPractice.alarm.action"), onPress: () => { set({}); next(19); } }}
        secondary={{ label: t("onboardingPractice.notNow"), onPress: skip }}>
        <Heading text={t("onboardingPractice.alarm.title")} center />
        <View style={{ alignSelf: "center", width: 290, height: 290, alignItems: "center", justifyContent: "center" }}>
          <View style={{ position: "absolute", width: 284, height: 284, borderRadius: 142, backgroundColor: "#E6F4FC" }} />
          <View style={{ position: "absolute", width: 226, height: 226, borderRadius: 113, backgroundColor: "#F3FAFE" }} />
          <Art name="M10-clock" height={236} />
          <Badge icon="alarm-outline" color="#1688C7" side="left" />
          <Badge icon="book-outline" color="#5A6A75" side="right" />
        </View>
        <Text variant="button" align="center">{t("onboardingPractice.alarm.body")}</Text>
      </IntroFrame>
    );
  }

  if (page === 19) {
    const at = nextLocalRingMs({ ...alarm, id: "", name: "", verseRef: "", enabled: true }, setup.now);
    return (
      <IntroFrame {...frame} center action={{ label: t("actions.continue"), onPress: () => { set({}); next(21); } }}
        secondary={{ label: t("onboardingPractice.alarm.without"), onPress: skip }}>
        <Heading text={t("onboardingPractice.alarm.time")} center />
        <TimePicker alarm={alarm} military={military} onChange={set} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: "#D9E2E4" }}>
          <Text variant="title.3" style={{ flex: 1 }}>{t("onboardingPractice.alarm.daily")}</Text>
          <Toggle testID="alarm-daily" accessibilityLabel={t("onboardingPractice.alarm.daily")} value={alarm.days.every(Boolean)} onValueChange={(on) => void set({ days: Array(7).fill(on) })} />
        </View>
        {at ? (
          <Text variant="button" align="center" color="text.secondary" accessibilityLiveRegion="polite">
            {t("onboardingPractice.alarm.next", { date: new Date(at).toLocaleString(undefined, { weekday: "long", hour: "numeric", minute: "2-digit", hourCycle: military ? "h23" : "h12" }) })}
          </Text>
        ) : null}
      </IntroFrame>
    );
  }

  const mode = alarm.verseMode ?? "declare";
  const blocked = access === "denied" || access === "error";
  const setAlarm: IntroAction = {
    label: t("onboardingPractice.alarm.set"),
    loading: busy || access === "checking",
    onPress: () => {
      set({});
      if (access === "ready") return next(25);
      wanted.current = true;
      void setup.enable();
    },
  };
  const fix: IntroAction = access === "denied"
    ? { label: t("onboardingPractice.alarm.settings"), onPress: () => { wanted.current = true; setup.settings(); } }
    : { label: t("onboardingPractice.alarm.retry"), onPress: () => void setup.inspect() };
  return (
    <IntroFrame {...frame} center action={blocked ? fix : setAlarm} secondary={{ label: t("onboardingPractice.alarm.without"), onPress: skip, disabled: busy }}>
      <Heading text={t("onboardingPractice.alarm.mode")} center />
      <View accessibilityRole="radiogroup" style={{ gap: 12 }}>
        {(["memory", "declare"] as const).map((key) => (
          <AnswerRow key={key} testID={`mode-${key}`} multiple={false} selected={mode === key} onPress={() => void set({ verseMode: key })}
            label={t(`onboardingPractice.alarm.${key}`)} note={t(`onboardingPractice.alarm.${key}Body`)} />
        ))}
      </View>
      {passage ? (
        <View style={{ padding: 16, gap: 8, borderRadius: 14, backgroundColor: TINT.sky }}>
          <Text variant="footnote" color="text.secondary">{t("onboardingPractice.alarm.verse")}</Text>
          <Verse slug={passage.slug} />
        </View>
      ) : null}
      {blocked ? <Text align="center" color="text.retry" accessibilityLiveRegion="polite">{t(access === "denied" ? "onboardingPractice.alarm.denied" : "onboardingPractice.alarm.error")}</Text> : null}
    </IntroFrame>
  );
}

function Badge({ icon, color, side }: { icon: "alarm-outline" | "book-outline"; color: string; side: "left" | "right" }) {
  return (
    <View style={{ position: "absolute", bottom: 34, [side]: -8, width: 68, height: 68, borderRadius: 34, borderWidth: 1.5, borderColor: "#D9E2E4", alignItems: "center", justifyContent: "center", backgroundColor: TINT.white }}>
      <Ionicons name={icon} size={38} color={color} />
    </View>
  );
}

type Part = "hour" | "minute" | "dayPeriod";
const STEP: Record<Part, number> = { hour: 60, minute: 5, dayPeriod: 720 };

function part(alarm: AlarmDraft, military: boolean, type: Part): string {
  const date = new Date(2026, 0, 1, (alarm.hour % 12) + (alarm.isPM ? 12 : 0), alarm.minute);
  return new Intl.DateTimeFormat(undefined, { hourCycle: military ? "h23" : "h12", hour: "numeric", minute: "2-digit" }).formatToParts(date).find((p) => p.type === type)?.value ?? "";
}

/** The chosen time in the middle, with the values around it as buttons (minutes in steps of five). */
export function TimePicker({ alarm, military, onChange }: { alarm: AlarmDraft; military: boolean; onChange: (patch: Partial<AlarmDraft>) => void }) {
  const { t } = useTranslation();
  const parts: Part[] = military ? ["hour", "minute"] : ["hour", "minute", "dayPeriod"];
  const moved = (type: Part, delta: number): AlarmDraft => {
    const time = shiftAlarmTime(alarm, delta);
    // Minutes turn over without changing the hour, like a wheel.
    return type === "minute" ? { ...alarm, minute: time.minute } : { ...alarm, ...time };
  };
  return (
    <View style={{ padding: 14, borderRadius: 18, backgroundColor: "#DDF3FF" }}>
      <View style={{ position: "absolute", left: 14, right: 14, top: 62, height: 60, borderRadius: 12, backgroundColor: TINT.white }} />
      <View style={{ flexDirection: "row" }}>
        {parts.map((type) => (
          <View key={type} style={{ flex: 1 }}>
            {[-STEP[type], 0, STEP[type]].map((delta) => {
              const value = part(moved(type, delta), military, type);
              // AM and PM are only two: the other one goes under the chosen one.
              if (type === "dayPeriod" && delta < 0) return <View key={delta} style={{ height: 48 }} />;
              if (delta === 0) {
                return (
                  <View key={delta} style={{ height: 60, alignItems: "center", justifyContent: "center" }}>
                    <Text variant="stat" color={type === "dayPeriod" ? "text.link" : "text.primary"} accessibilityLabel={`${t(`onboardingPractice.alarm.${type === "dayPeriod" ? "period" : type}`)}: ${value}`} maxFontSizeMultiplier={1.3}>{value}</Text>
                  </View>
                );
              }
              return (
                <Pressable key={delta} testID={`time-${type}-${delta < 0 ? "earlier" : "later"}`} accessibilityRole="button"
                  accessibilityLabel={t(delta < 0 ? "onboardingPractice.alarm.earlier" : "onboardingPractice.alarm.later", { value })}
                  onPress={() => onChange(moved(type, delta))} style={{ height: 48, alignItems: "center", justifyContent: "center" }}>
                  <Text variant="button" color="text.secondary" maxFontSizeMultiplier={1.3}>{value}</Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}
