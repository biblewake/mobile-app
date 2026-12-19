import { Ionicons } from "@expo/vector-icons";
import { useCalendars } from "expo-localization";
import React from "react";
import { useTranslation } from "react-i18next";
import { Platform, ScrollView, StyleSheet, View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, Text, useTheme } from "@/components/ui";
import { repeatText } from "@/features/alarms/format";
import { Companion } from "@/features/companion";
import { orderedPassages, useCurrentBundle, usePassageRef } from "@/features/learn/content";
import { nextLocalRingMs } from "@/lib/alarm/alarmsHome";
import { dayOrder } from "@/lib/alarm/onboarding";
import { shiftAlarmTime } from "@/lib/onboarding/alarmTime";

import { ChoiceRow } from "./ChoiceRow";
import { DEFAULT_ALARM, updateOnboardingDraft, useOnboardingDraft, type AlarmDraft } from "./draft";
import { useAlarmSetup } from "./useAlarmSetup";

interface ChapterProps {
  page: number;
  next: (page: number, skipped?: boolean) => void;
  back: () => void;
}

const checkIcons = { typing: "book-outline", math: "flame-outline", devotional: "leaf-outline" } as const;

function Clock({ size }: { size: number }) {
  const c = useTheme().colors;
  return (
    <View style={[styles.center, { width: size, height: size }]}>
      <Ionicons name="sunny" size={size * 0.48} color={c["fill.streak"]} style={styles.sun} />
      <View style={[styles.dial, { backgroundColor: c["bg.surface"] }]} />
      <Ionicons name="alarm" size={size} color={c["fill.brand"]} />
    </View>
  );
}

function clockPart(alarm: AlarmDraft, military: boolean, part?: "hour" | "minute" | "dayPeriod") {
  const date = new Date(2026, 0, 1, alarm.hour % 12 + (alarm.isPM ? 12 : 0), alarm.minute);
  const format = new Intl.DateTimeFormat(undefined, {
    hourCycle: military ? "h23" : "h12", hour: "numeric", minute: "2-digit",
  });
  return part ? format.formatToParts(date).find(p => p.type === part)?.value : format.format(date);
}

function TimeColumn({ alarm, military, part, select }: {
  alarm: AlarmDraft; military: boolean; part: "hour" | "minute" | "dayPeriod";
  select: (patch: Partial<AlarmDraft>) => void;
}) {
  const { t } = useTranslation();
  const c = useTheme().colors;
  const label = t(part === "hour" ? "alarmChapter.hour" : part === "minute" ? "alarmChapter.minute" : "alarmChapter.period");
  const step = part === "hour" ? 60 : part === "minute" ? 5 : 720;
  const adjacent = (delta: number) => {
    const value = shiftAlarmTime(alarm, delta);
    return part === "minute" ? { ...alarm, minute: value.minute } : { ...alarm, ...value };
  };
  return (
    <View style={{ flex: 1 }}>
      {[-step, 0, step].map(delta => {
        const value = adjacent(delta);
        const text = clockPart(value, military, part);
        return delta === 0 ? (
          <View key={delta} style={[styles.slot, { backgroundColor: c["bg.info"] }]}>
            <Text variant="title.1" color="text.link" accessibilityLabel={label}>{text}</Text>
          </View>
        ) : (
          <Pressable key={delta} style={styles.slot} accessibilityRole="button"
            accessibilityLabel={t(delta < 0 ? "alarmChapter.earlier" : "alarmChapter.laterValue", { label })}
            onPress={() => select(value)}>
            <Text variant="title.2" color="text.tertiary">{text}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Pages 18–24 collect a draft. Only onboarding finish schedules the real alarm. */
export function AlarmChapter({ page, next, back }: ChapterProps) {
  const { t } = useTranslation();
  const c = useTheme().colors;
  const insets = useSafeAreaInsets();
  const calendar = useCalendars()[0];
  const military = calendar?.uses24hourClock ?? Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12 === false;
  const draft = useOnboardingDraft();
  const alarm = draft.alarm ?? DEFAULT_ALARM;
  const set = (patch: Partial<AlarmDraft>) => updateOnboardingDraft({ alarm: { ...alarm, ...patch, testAt: undefined } });
  const setup = useAlarmSetup(page, alarm);
  const time = clockPart(alarm, military)!;
  const passage = orderedPassages(useCurrentBundle())[0];
  const refOf = usePassageRef();
  const planned = nextLocalRingMs({ ...alarm, id: "", name: "", verseRef: "", enabled: true }, setup.now);
  const estimate = planned && t("alarmChapter.estimate", {
    date: new Date(planned).toLocaleString(undefined, {
      weekday: "long", hour: "numeric", minute: "2-digit", hourCycle: military ? "h23" : "h12",
    }),
  });
  const checks = alarm.wakeUpCheckTypes ?? [];
  const card = [styles.panel, { backgroundColor: c["bg.surface"], borderColor: c["border.subtle"] }];
  const hero = (dove = false, happy = false) => (
    <View style={[styles.hero, { backgroundColor: c[happy ? "bg.success" : dove ? "bg.streak" : "bg.info"] }]}>
      {dove ? <Companion pose={happy ? "wingsOpen" : "standing"} expression={happy ? "happy" : "curious"} size={165} /> : <Clock size={158} />}
    </View>
  );
  const bubble = (body: string) => (
    <View style={[styles.row, { flexDirection: page === 19 ? "row-reverse" : "row" }]}>
      <Companion pose={page === 19 ? "facingLeft" : "facingRight"} expression="curious" size={90} />
      <View style={[styles.bubble, { backgroundColor: c[page === 22 ? "bg.streak" : "bg.info"] }]}>
        <Text variant="headline">{body}</Text>
      </View>
    </View>
  );
  const heading = (title: string, body: string) => (
    <View style={{ gap: 7 }}>
      <Text accessibilityRole="header" variant="title.1" align={page >= 23 ? "center" : "left"}>{title}</Text>
      <Text color="text.secondary" align={page >= 23 ? "center" : "left"}>{body}</Text>
    </View>
  );
  const skipAlarm = () => {
    updateOnboardingDraft({ alarm: null });
    next(25, true);
  };
  const advance = (patch: Partial<AlarmDraft> = {}) => {
    set(patch);
    next(page + 1);
  };
  const finishTest = (skipped: boolean) => {
    set({});
    next(25, skipped);
  };
  let content: React.ReactNode;
  let primary = t("alarmChapter.continue");
  let action: () => void = () => advance();
  let secondary = t("alarmChapter.without");
  let alternative: () => void = skipAlarm;
  let third: React.ReactNode;
  let disabled = false;

  if (setup.access === "unsupported") {
    const older = Platform.OS === "ios" && parseInt(String(Platform.Version), 10) < 26;
    content = <>{hero(true)}{heading(t("alarmChapter.unsupported"), t(older ? "alarmChapter.older" : "alarmChapter.unavailable"))}</>;
    primary = t("alarmChapter.without");
    action = skipAlarm;
    secondary = "";
  } else if (page === 18) {
    content = <>
      {bubble(t("alarmChapter.wakeBubble"))}
      <View style={[styles.center, styles.intro, { backgroundColor: c["bg.info"] }]}>
        <Clock size={158} />
        <Text variant="title.1" color="text.link">{time}</Text>
        <Text variant="headline" color="text.link">{t("alarmChapter.scripture")}</Text>
      </View>
      {heading(t("alarmChapter.intro"), t("alarmChapter.introText"))}
    </>;
    primary = t("alarmChapter.start");
    secondary = t("alarmChapter.later");
    disabled = setup.access === "checking";
  } else if (page === 19) {
    content = <>
      {bubble(t("alarmChapter.timeBubble"))}
      {heading(t("alarmChapter.time"), t("alarmChapter.timeText"))}
      <View style={card}>
        <View style={{ flexDirection: "row" }}>
          {(["hour", "minute", "dayPeriod"] as const).map(part => military && part === "dayPeriod" ? null :
            <TimeColumn key={part} alarm={alarm} military={military} part={part} select={set} />)}
        </View>
        <Text align="center" variant="caption" color="text.secondary">{t("alarmChapter.local")}</Text>
      </View>
      <Text variant="headline" color="text.link" align="center">{estimate}</Text>
    </>;
    primary = t("alarmChapter.useTime", { time });
    secondary = t("alarmChapter.skipAlarm");
  } else if (page === 20) {
    content = <>
      {bubble(t("alarmChapter.daysBubble"))}
      {heading(t("alarmChapter.days"), t("alarmChapter.daysText"))}
      <View style={[styles.panel, { backgroundColor: c["bg.info"], borderColor: c["bg.info"], paddingHorizontal: 8 }]}>
        <Text variant="caption" color="text.link">{t("alarmChapter.weekly")}</Text>
        <View style={styles.days}>
          {dayOrder(calendar?.firstWeekday ?? 1).map(i => {
            const selected = alarm.days[i];
            const date = new Date(2026, 0, 4 + i);
            return (
              <Pressable key={i} accessibilityRole="checkbox" accessibilityState={{ checked: selected }}
                accessibilityLabel={date.toLocaleDateString(undefined, { weekday: "long" })}
                style={[styles.day, { backgroundColor: c[selected ? "fill.brand" : "bg.surface"] }]}
                onPress={() => set({ days: alarm.days.map((on, j) => j === i ? !on : on) })}>
                <Text variant="headline" color={selected ? "text.onBrand" : "text.primary"}>
                  {date.toLocaleDateString(undefined, { weekday: "narrow" })}
                </Text>
                <Text variant="caption" color={selected ? "text.onBrand" : "text.secondary"} adjustsFontSizeToFit numberOfLines={1}>
                  {date.toLocaleDateString(undefined, { weekday: "short" })}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={[card, styles.row]}>
        <Clock size={68} />
        <View style={{ flex: 1, gap: 5 }}>
          <Text variant="headline">{t("alarmChapter.summary", { time, repeat: repeatText(alarm.days, t) })}</Text>
          <Text variant="footnote" color="text.secondary">{estimate}</Text>
        </View>
      </View>
      <Button variant="secondary" label={t("alarmChapter.once")} onPress={() => set({ days: alarm.days.map(() => false) })} />
    </>;
    secondary = t("alarmChapter.every");
    alternative = () => advance({ days: alarm.days.map(() => true) });
  } else if (page === 21) {
    const mode = alarm.verseMode ?? "declare";
    content = <>
      {heading(t("alarmChapter.mode"), t("alarmChapter.modeText"))}
      {(["declare", "memory"] as const).map(key => (
        <ChoiceRow key={key} selected={mode === key} role="radio" onPress={() => set({ verseMode: key })}
          icon={key === "declare" ? "mic" : "book"} title={t(`alarmChapter.${key}`)}
          body={t(`alarmChapter.${key}Text`)} />
      ))}
      {passage && (
        <View style={card}>
          <Text color="text.link" variant="caption">{t("alarmChapter.passage")}</Text>
          <Text variant="title.2">{t("alarmChapter.edition", { reference: refOf(passage.ref) })}</Text>
        </View>
      )}
    </>;
    primary = t("alarmChapter.useMode", { mode: t(`alarmChapter.${mode}`) });
    secondary = t("alarmChapter.defaultMode");
    alternative = () => advance({ verseMode: "declare" });
  } else if (page === 22) {
    content = <>
      {bubble(t("alarmChapter.checksBubble"))}
      {heading(t("alarmChapter.checks"), t("alarmChapter.checksText"))}
      {(["typing", "math", "devotional"] as const).map(key => (
        <ChoiceRow key={key} selected={checks.includes(key)} icon={checkIcons[key]}
          title={t(`alarmChapter.${key}`)} body={t(`alarmChapter.${key}Text`)}
          onPress={() => set({ wakeUpCheckTypes: checks.includes(key) ? checks.filter(item => item !== key) : [...checks, key] })} />
      ))}
      <View style={[styles.bubble, { flex: undefined, backgroundColor: c["bg.streak"] }]}>
        <Text variant="footnote">{t(Platform.OS === "ios" ? "alarmChapter.ios" : "alarmChapter.android")}</Text>
        <Text variant="footnote">{t("alarmChapter.fallback")}</Text>
      </View>
    </>;
    primary = t(checks.length ? "alarmChapter.continue" : "alarmChapter.none");
    secondary = t("alarmChapter.clear");
    alternative = () => advance({ wakeUpCheckTypes: [] });
  } else if (setup.access === "checking") {
    content = <>{hero()}{heading(t("alarmChapter.checking"), t("alarmChapter.backupText"))}</>;
    disabled = true;
  } else if (setup.access === "denied" || setup.access === "error") {
    const denied = setup.access === "denied";
    content = <>
      {hero(true)}
      {heading(t("alarmChapter.unsupported"), t(denied ? "alarmChapter.denied" : "alarmChapter.error"))}
      <View style={[card, styles.row, { backgroundColor: c["bg.streak"] }]}>
        <Clock size={70} />
        <View style={{ flex: 1 }}>
          <Text variant="headline">{t("alarmChapter.backup")}</Text>
          <Text variant="footnote">{t("alarmChapter.backupText")}</Text>
        </View>
      </View>
    </>;
    primary = t(denied ? "alarmChapter.settings" : "alarmChapter.retry");
    action = denied ? setup.settings : () => void setup.inspect();
  } else if (page === 23 || setup.access !== "ready" || !draft.alarm) {
    const allowed = setup.access === "ready";
    content = <>
      {hero()}
      {heading(t("alarmChapter.enableTitle"), t(allowed ? "alarmChapter.granted" : "alarmChapter.enableText"))}
      <View style={card}>
        <Text variant="caption" color="text.link">{t("alarmChapter.why")}</Text>
        <Text>{t(Platform.OS === "ios" ? "alarmChapter.iosPermission" : "alarmChapter.androidPermission")}</Text>
      </View>
    </>;
    primary = t(allowed ? "alarmChapter.continue" : "alarmChapter.enable");
    action = allowed ? () => { set({}); next(24); } : () => void setup.enable();
    if (!draft.alarm && page === 24) {
      primary = t("alarmChapter.start");
      action = () => next(18);
    }
  } else {
    secondary = t("alarmChapter.skipTest");
    alternative = () => finishTest(true);
    if (!setup.canTest) {
      content = <>{hero(true)}{heading(t("alarmChapter.granted"), t("alarmChapter.legacy"))}</>;
      action = alternative;
      secondary = "";
    } else if (setup.trouble) {
      content = <>
        {hero(true)}
        {heading(t("alarmChapter.trouble"), t("alarmChapter.troubleText"))}
        <Text align="center">{t("alarmChapter.backupText")}</Text>
      </>;
      primary = t("alarmChapter.settings");
      action = setup.settings;
      third = <Button variant="secondary" label={t("alarmChapter.retry")} onPress={() => { set({}); setup.setTrouble(false); }} />;
    } else if (setup.phase === "confirm") {
      content = <>{hero(true, true)}{heading(t("alarmChapter.heard"), t("alarmChapter.confirm"))}</>;
      primary = t("alarmChapter.yes");
      action = () => finishTest(false);
      secondary = t("alarmChapter.skipConfirm");
      third = <Button variant="secondary" label={t("alarmChapter.no")} onPress={() => setup.setTrouble(true)} />;
    } else {
      const waiting = setup.phase === "waiting";
      content = <>
        {hero()}
        {heading(t(waiting ? "alarmChapter.waiting" : "alarmChapter.test"), t("alarmChapter.testText"))}
        <View style={[card, { backgroundColor: c["bg.success"] }]}>
          <Text variant="headline" color="text.success">{t("alarmChapter.testInfo")}</Text>
          <Text>{t("alarmChapter.testDetail")}</Text>
        </View>
      </>;
      primary = t("alarmChapter.run");
      action = () => void setup.test();
      disabled = waiting;
      if (waiting || setup.busy) secondary = "";
    }
  }

  return (
    <View style={{ flex: 1, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 6, backgroundColor: c["bg.canvas"] }}>
      <View style={[styles.row, { paddingHorizontal: 18 }]}>
        <Pressable haptic="none" disabled={setup.busy || (page === 24 && setup.phase === "waiting")} onPress={back} accessibilityRole="button" accessibilityLabel={t("onboarding.back")}
          style={[styles.back, { backgroundColor: c["bg.surface"] }]}>
          <Ionicons name="chevron-back" size={23} color={c["text.primary"]} />
        </Pressable>
        <View style={{ flex: 1, gap: 5 }}>
          <View style={styles.days}>
            {[1, 2, 3, 4, 5, 6].map(i =>
              <View key={i} style={[styles.segment, { backgroundColor: c[i <= 5 ? "fill.brand" : "fill.track"] }]} />)}
          </View>
          <Text variant="caption">{t("alarmChapter.chapter")}</Text>
        </View>
      </View>
      <ScrollView key={page} contentContainerStyle={styles.content}>
        {content}
      </ScrollView>
      <View style={styles.footer}>
        <Button testID={`alarm-chapter-${page}-primary`} label={primary} onPress={action} disabled={disabled || setup.busy} loading={setup.busy} />
        {third}
        {secondary ? <Button variant="ghost" size="md" label={secondary} onPress={alternative} testID={`alarm-chapter-${page}-alternative`} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, padding: 22, gap: 17, justifyContent: "center" },
  footer: { paddingHorizontal: 22, paddingTop: 8, gap: 5 },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 14 },
  segment: { flex: 1, height: 7, borderRadius: 5 },
  center: { alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", gap: 14, alignItems: "center" },
  intro: { borderRadius: 24, gap: 6, paddingVertical: 20 },
  dial: { width: "66%", height: "66%", position: "absolute", borderRadius: 100 },
  sun: { position: "absolute", top: -6, right: -12 },
  hero: { alignSelf: "center", alignItems: "center", justifyContent: "center", width: 216, height: 216, borderRadius: 108 },
  bubble: { flex: 1, padding: 15, borderRadius: 18, gap: 6 },
  panel: { padding: 17, borderRadius: 20, borderWidth: 1, gap: 10 },
  slot: { alignItems: "center", justifyContent: "center", minHeight: 56 },
  days: { flexDirection: "row", gap: 4, flexWrap: "wrap" },
  day: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 70, minWidth: 36, gap: 6, borderRadius: 13 },
});
