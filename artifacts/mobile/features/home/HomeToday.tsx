/**
 * Everything on Home's panel once the server state is known: the plan (lib/home/homeV3.ts) in words
 * and cards. No data access, so /dev/home can draw every state.
 */
import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { SegmentedProgress, Text } from "@/components/ui";
import type { GoalPillar, TodayPillars } from "@/lib/home/goals";
import { CARD } from "@/lib/home/homePalette";
import type { DayPart, DoneToday, HomePlan } from "@/lib/home/homeV3";

import { ActivityLine, AlarmLine, CountsBanner, InfoTile, PrimaryCard, SuccessCard } from "./HomeCards";

export interface HomeAlarm {
  /** "6:30 AM", in the user's clock format. */
  time: string;
  /** Days until it rings: 0 today, 1 tomorrow. */
  inDays: number;
  /** "Friday", for alarms further away. */
  weekday: string;
  /** The verse it wakes with, or "" when none is set. */
  verse: string;
}

export interface HomeTodayProps {
  plan: HomePlan;
  part: DayPart;
  active: boolean;
  done: TodayPillars;
  /** The server's current streak. */
  streak: number;
  /** Something finished on this device is still waiting for the server. */
  syncing: boolean;
  /** Reviews in one session, or null while unknown. */
  due: number | null;
  /** The next passage's reference, when a lesson can start. */
  lessonRef: string | null;
  doneToday: DoneToday | null;
  /** Confessions in the daily session. */
  sessionSize: number;
  /** The next Scripture alarm; null: none; undefined: not loaded. */
  alarm: HomeAlarm | null | undefined;
  missed: boolean;
  weekly: { goal: number; mastered: number } | null;
  mastered: number | null;
  onOpen: (target: HomeTarget) => void;
}

export type HomeTarget = "alarm" | "newAlarm" | "alarms" | "review" | "lesson" | "memorize" | "confess" | "confession" | "goals" | "library";

export function HomeToday(props: HomeTodayProps) {
  const { t } = useTranslation();
  const alarmText = useAlarmText();
  const { plan, active, streak, syncing, onOpen } = props;
  const banner = active
    ? t(streak > 1 ? "homeV3.counts.kept" : "homeV3.counts.started")
    : t(syncing ? "homeV3.counts.syncing" : "homeV3.counts.notYet");
  return (
    <View testID="home-today" style={{ gap: 8 }}>
      <Text variant="title.2" accessibilityRole="header">{t(`homeV3.title.${plan.title}`)}</Text>
      <CountsBanner active={active} label={banner} />
      {plan.tracker ? (
        <View style={{ gap: 5, paddingVertical: 2 }}>
          <Text variant="footnote" color="text.secondary">{t("homeV3.tracker", plan.tracker)}</Text>
          <SegmentedProgress count={plan.tracker.count} done={plan.tracker.done} accessibilityLabel={t("homeV3.tracker", plan.tracker)} />
        </View>
      ) : null}
      <Lead {...props} />
      {plan.rows.map((pillar) => <Row key={pillar} pillar={pillar} {...props} />)}
      <Tile {...props} />
      {plan.alarmLine && props.alarm ? <AlarmLine label={t("homeV3.alarmLine", { when: alarmText.when(props.alarm) })} onPress={() => onOpen("alarms")} /> : null}
    </View>
  );
}

/** An alarm in words. */
function useAlarmText() {
  const { t } = useTranslation();
  return {
    /** "tomorrow at 6:30 AM" */
    when: ({ inDays, time, weekday }: HomeAlarm): string =>
      inDays === 0 ? t("homeV3.when.today", { time }) : inDays === 1 ? t("homeV3.when.tomorrow", { time }) : t("homeV3.when.day", { time, day: weekday }),
    /** "6:30 AM · Psalm 23:1", or the time alone when the alarm has no verse yet. */
    full: ({ time, verse }: HomeAlarm): string => (verse ? t("homeV3.alarmVerse", { time, verse }) : time),
  };
}

function Lead({ plan, part, due, lessonRef, alarm, onOpen }: HomeTodayProps) {
  const { t } = useTranslation();
  const alarmText = useAlarmText();
  switch (plan.primary) {
    case "alarm":
      return <PrimaryCard pillar="wake" colors={CARD.wake} title={t("homeV3.lead.alarm.title")} body={alarm ? alarmText.full(alarm) : ""} action={t("homeV3.lead.alarm.action")} onPress={() => onOpen("alarm")} />;
    case "setAlarm":
      return <PrimaryCard pillar="wake" colors={CARD.wake} title={t("homeV3.lead.setAlarm.title")} body={t("homeV3.lead.setAlarm.body")} action={t("homeV3.lead.setAlarm.action")} onPress={() => onOpen("newAlarm")} />;
    case "review":
      return <PrimaryCard pillar="memorize" colors={CARD.memorize} title={t("homeV3.lead.review.title")} body={t("homeV3.lead.review.body", { count: due ?? 1 })} action={t("homeV3.lead.review.action")} onPress={() => onOpen("review")} />;
    case "lesson":
      return <PrimaryCard pillar="memorize" colors={CARD.memorize} title={t("homeV3.lead.lesson.title")} body={t("homeV3.lead.lesson.body", { ref: lessonRef ?? "" })} action={t("homeV3.lead.lesson.action")} onPress={() => onOpen("lesson")} />;
    case "confess":
      return part === "evening"
        ? <PrimaryCard pillar="confess" colors={CARD.evening} title={t("homeV3.lead.evening.title")} body={t("homeV3.lead.evening.body")} action={t("homeV3.lead.evening.action")} onPress={() => onOpen("confession")} />
        : <PrimaryCard pillar="confess" colors={CARD.confess} title={t("homeV3.lead.confess.title")} body={t("homeV3.lead.confess.body")} action={t("homeV3.lead.confess.action")} onPress={() => onOpen("confession")} />;
    case "success":
      return <SuccessCard title={t(part === "evening" ? "homeV3.lead.rest.title" : "homeV3.lead.success.title")} body={t(part === "evening" ? "homeV3.lead.rest.body" : "homeV3.lead.success.body")} />;
  }
}

function Row({ pillar, done, active, due, lessonRef, doneToday, sessionSize, alarm, missed, onOpen }: HomeTodayProps & { pillar: GoalPillar }) {
  const { t } = useTranslation();
  const alarmText = useAlarmText();
  const isDone = done[pillar];
  let body: string;
  let target: HomeTarget;
  if (pillar === "wake") {
    target = alarm === null && !isDone ? "newAlarm" : "alarms";
    body = isDone ? t("homeV3.row.wake.done")
      : missed ? t("homeV3.row.wake.missed")
      : alarm ? t("homeV3.alarmLine", { when: alarmText.when(alarm) })
      : t(alarm === null ? "homeV3.row.wake.none" : "homeV3.row.wake.open");
  } else if (pillar === "memorize") {
    target = due ? "review" : lessonRef ? "lesson" : "memorize";
    body = isDone
      ? doneToday?.reviews ? t("homeV3.row.memorize.reviewed", { count: doneToday.reviews })
        : t(doneToday?.lessons ? "homeV3.row.memorize.learned" : "homeV3.row.memorize.done")
      : due ? t("homeV3.row.memorize.due", { count: due })
      : lessonRef ? t("homeV3.row.memorize.next", { ref: lessonRef })
      : t("homeV3.row.memorize.open");
  } else {
    target = "confess";
    const some = doneToday?.confessions ?? 0;
    body = isDone
      ? some > 0 && some < sessionSize ? t("homeV3.row.confess.some", { done: some, count: sessionSize }) : t("homeV3.row.confess.done")
      : t(active ? "homeV3.row.confess.optional" : "homeV3.row.confess.open");
  }
  return <ActivityLine pillar={pillar} title={t(`homeV3.row.${pillar}.title`)} body={body} done={isDone} doneLabel={t("homeV3.doneToday")} onPress={() => onOpen(target)} />;
}

function Tile({ plan, alarm, weekly, mastered, onOpen }: HomeTodayProps) {
  const { t } = useTranslation();
  const alarmText = useAlarmText();
  switch (plan.tile) {
    case "setAlarm":
      return <InfoTile label={t("homeV3.tile.setAlarm.label")} title={t("homeV3.tile.setAlarm.title")} action={t("homeV3.tile.setAlarm.action")} onPress={() => onOpen("newAlarm")} />;
    case "nextAlarm":
      return alarm ? (
        <InfoTile purple={plan.primary === "confess" && plan.title === "speak"} title={alarmText.full(alarm)} action={t("homeV3.tile.nextAlarm.action")} onPress={() => onOpen("alarm")}
          label={alarm.inDays === 0 ? t("homeV3.tile.nextAlarm.today") : alarm.inDays === 1 ? t("homeV3.tile.nextAlarm.tomorrow") : t("homeV3.tile.nextAlarm.day", { day: alarm.weekday })} />
      ) : null;
    case "weeklyGoal":
      return weekly ? <InfoTile label={t("homeV3.tile.weekly.label")} title={t("homeV3.tile.weekly.title", { done: weekly.mastered, count: weekly.goal })} action={t("homeV3.tile.view")} onPress={() => onOpen("goals")} /> : null;
    case "library":
      return mastered ? <InfoTile label={t("homeV3.tile.library.label")} title={t("homeV3.tile.library.title", { count: mastered })} action={t("homeV3.tile.view")} onPress={() => onOpen("library")} /> : null;
    default:
      return null;
  }
}

/** No server state (offline at launch): the ways to practise, without saying what is done. */
export function HomePractice({ chosen, onOpen }: { chosen: readonly GoalPillar[]; onOpen: (target: HomeTarget) => void }) {
  const { t } = useTranslation();
  const target = { wake: "alarms", memorize: "memorize", confess: "confess" } as const;
  return (
    <View style={{ gap: 8 }}>
      {chosen.map((pillar) => (
        <ActivityLine key={pillar} pillar={pillar} title={t(`homeV3.row.${pillar}.title`)} body={t(`homeV3.row.${pillar}.open`)} done={false} doneLabel="" onPress={() => onOpen(target[pillar])} />
      ))}
    </View>
  );
}
