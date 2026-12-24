/**
 * Development only: Home's states with sample data, for review against Figma H01 to H08.
 * /dev/home?state=h01 … h08, plus tracker, weekly, syncing, no-alarm.
 * ?goals=list|weekly|routine draws the goal screens. Buttons do nothing.
 */
import { Redirect, useLocalSearchParams } from "expo-router";
import React from "react";
import { ScrollView, View } from "react-native";

import { useTheme } from "@/components/ui";
import { CurvedPanel, HeroPill, WoodlandHero } from "@/features/art/WoodlandHero";
import { GoalsList, RoutinePanel, WeeklyPanel } from "@/features/home/GoalPanels";
import { HomeToday, type HomeAlarm } from "@/features/home/HomeToday";
import { HomeHeader } from "@/features/home/HomeV2Parts";
import { timeOfDayForHour } from "@/lib/companion/companionMachine";
import { GOAL_PILLARS } from "@/lib/home/goals";
import { dayPart, planHome, type DoneToday, type HomeInput } from "@/lib/home/homeV3";

const NONE = { wake: false, memorize: false, confess: false };
const WEEK = ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"];
const ALARM: HomeAlarm = { time: "6:30 AM", inDays: 1, weekday: "Friday", verse: "Psalm 23:1" };
const BASE: HomeInput = { active: false, done: NONE, chosen: null, due: 3, lessonAllowed: true, alarmInMinutes: 1200, activeDays: 7, hour: 11, weekly: null, mastered: 12 };

interface Sample extends Partial<HomeInput> { doneToday?: DoneToday; missed?: boolean; syncing?: boolean }
const TWO = { wake: true, memorize: true, confess: false };
const STATES: Record<string, Sample> = {
  h01: { hour: 6, alarmInMinutes: 2 },
  h02: { hour: 6, active: true, done: { ...NONE, wake: true } },
  h03: { due: 0, missed: true },
  h04: { hour: 16, active: true, done: TWO, due: 0, doneToday: { lessons: 0, reviews: 3, confessions: 0 } },
  h05: { hour: 9, active: true, done: TWO, due: 0 },
  h06: { hour: 20, missed: true },
  h07: { hour: 21, active: true, done: { wake: true, memorize: true, confess: true }, due: 0 },
  h08: { hour: 8, active: true, done: { ...NONE, memorize: true }, due: 0, activeDays: 1, alarmInMinutes: null, mastered: 0, doneToday: { lessons: 1, reviews: 0, confessions: 0 } },
  tracker: { hour: 14, active: true, chosen: ["wake", "memorize", "confess"], done: { ...NONE, confess: true }, due: 0, lessonAllowed: false, doneToday: { lessons: 0, reviews: 0, confessions: 1 } },
  weekly: { weekly: { goal: 3, mastered: 1 } },
  syncing: { syncing: true },
  "no-alarm": { alarmInMinutes: null, chosen: ["wake"] },
};

const noop = () => {};

export default function HomeGallery() {
  const { state = "h01", goals } = useLocalSearchParams<{ state?: string; goals?: string }>();
  const theme = useTheme();
  if (!__DEV__) return <Redirect href="/" />;
  if (goals) {
    const server = { home: null, status: "ready", retry: noop } as const;
    const weekly = { goal: 3, masteredThisWeek: 1, weekStart: WEEK[0] } as const;
    if (goals === "weekly") return <WeeklyPanel server={server} weekly={weekly} back={noop} />;
    if (goals === "routine") return <RoutinePanel routine={GOAL_PILLARS} back={noop} />;
    return <GoalsList server={server} weekly={weekly} routine={GOAL_PILLARS} open={noop} back={noop} />;
  }
  const { doneToday = null, missed = false, syncing = false, ...over } = STATES[state] ?? {};
  const input = { ...BASE, ...over };
  const timeOfDay = timeOfDayForHour(input.hour);
  const past = input.activeDays <= 1 ? [] : WEEK.slice(0, 3);
  const streak = input.activeDays + (input.active && input.activeDays > 1 ? 1 : 0);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.colors["bg.canvas"] }} contentContainerStyle={{ paddingBottom: 24 }}>
      <WoodlandHero timeOfDay={timeOfDay} height={40 + 124 + 232} birds={[{ id: "me", label: "You", me: true }]} action={<HeroPill label="Flock" onPress={noop} />}>
        <View style={{ marginTop: 40, marginHorizontal: 20 }}>
          <HomeHeader timeOfDay={timeOfDay} streak={streak} week={WEEK} weekActive={new Set(input.active ? [...past, WEEK[3]] : past)} today={WEEK[3]} name="Sam" part={dayPart(input.hour)} firstDay={input.activeDays <= 1} onStreak={noop} onProfile={noop} />
        </View>
      </WoodlandHero>
      <CurvedPanel>
        <HomeToday plan={planHome(input)} part={dayPart(input.hour)} active={input.active} done={input.done} streak={streak} syncing={syncing}
          due={input.due} lessonRef={input.lessonAllowed ? "John 3:16" : null} doneToday={doneToday} sessionSize={3}
          alarm={input.alarmInMinutes === null ? null : { ...ALARM, inDays: input.alarmInMinutes && input.alarmInMinutes < 180 ? 0 : 1 }}
          missed={missed} weekly={input.weekly} mastered={input.mastered} onOpen={noop} />
      </CurvedPanel>
    </ScrollView>
  );
}
