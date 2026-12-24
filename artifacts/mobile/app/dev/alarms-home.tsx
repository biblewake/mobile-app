/**
 * Development-only gallery of the Alarms home states (V3 A01 to A04), for review screenshots:
 * /dev/alarms-home?state=next|empty|all-off|permission|scheduling|unverified|unsupported|fetch-error|stale|loading.
 * Release builds redirect to Home. Sample alarms only: nothing here schedules, rings or
 * plays sound, and no button leads to the ringing screen. Labels are sample text, not product copy.
 */
import { Redirect, useLocalSearchParams } from "expo-router";
import React from "react";
import { View } from "react-native";

import { AlarmsHomeView } from "@/features/alarms/AlarmsHomeView";
import { alarmsHomeView, nativeAlarmId, type AlarmsHomeInput, type HomeAlarm } from "@/lib/alarm/alarmsHome";
import type { ScheduledOccurrence } from "@/lib/contracts/alarm";

const NOW = new Date(2026, 11, 10, 22, 30).getTime();
const days = (...on: number[]) => [0, 1, 2, 3, 4, 5, 6].map((d) => on.includes(d));
const MORNING: HomeAlarm = { id: "morning", hour: 6, minute: 30, isPM: false, days: days(1, 2, 3, 4, 5), name: "Morning wake", verseRef: "Romans 8:1", enabled: true, alarmType: "verse", verseMode: "memory", wakeUpCheckTypes: ["typing"] };
const WEEKEND: HomeAlarm = { id: "weekend", hour: 7, minute: 45, isPM: false, days: days(0, 6), name: "Weekend wake", verseRef: "Psalm 23:1", enabled: true, alarmType: "verse", verseMode: "declare", wakeUpCheckTypes: ["math"] };
const BACKUP: HomeAlarm = { id: "backup", hour: 8, minute: 30, isPM: false, days: days(0, 1, 2, 3, 4, 5, 6), name: "Backup alarm", verseRef: "", enabled: false, alarmType: "normal" };
const occ = (alarm: HomeAlarm, d: number, h: number, m: number): ScheduledOccurrence =>
  ({
    occurrenceId: `${alarm.id}-${d}`,
    alarmId: nativeAlarmId(alarm),
    scheduledForUtc: new Date(2026, 11, d, h, m).toISOString(),
    scheduledLocal: { date: "2026-12-11", time: "06:30", timeZone: "UTC" },
    state: "pending",
    snoozeCount: 0,
    reringAtUtc: null,
    kind: "scheduled",
  }) as unknown as ScheduledOccurrence;

const base: AlarmsHomeInput = {
  platform: "android",
  engine: "available",
  loaded: true,
  fetchError: false,
  alarms: [MORNING, WEEKEND, BACKUP],
  scheduled: [occ(MORNING, 11, 6, 30), occ(WEEKEND, 12, 7, 45)],
  permissionIssue: false,
  configureError: false,
  now: NOW,
};

const STATES: Record<string, Partial<AlarmsHomeInput>> = {
  next: {},
  empty: { alarms: [] },
  "all-off": { alarms: [{ ...MORNING, enabled: false }, { ...WEEKEND, enabled: false }, BACKUP], scheduled: [] },
  permission: { permissionIssue: true },
  scheduling: { scheduled: [occ(WEEKEND, 12, 7, 45)] },
  undeleted: { undeleted: new Set(["morning"]) },
  unverified: { scheduled: null },
  unsupported: { platform: "ios", engine: "unavailable" },
  "fetch-error": { alarms: [], fetchError: true },
  stale: { fetchError: true },
  loading: { loaded: false },
  missed: {},
};

const noop = () => {};

export default function AlarmsHomeGallery() {
  const { state = "next" } = useLocalSearchParams<{ state?: string }>();
  if (!__DEV__) return <Redirect href="/" />;
  const view = alarmsHomeView({ ...base, ...(STATES[state] ?? {}) });
  return (
    <View style={{ flex: 1 }}>
      <AlarmsHomeView
        view={view}
        now={NOW}
        onAdd={noop}
        onAddType={noop}
        onEdit={noop}
        onToggle={noop}
        onFixPermission={noop}
        onRetrySchedule={noop}
        onDeleteAgain={noop}
        onRetryLoad={noop}
        onHelp={noop}
        onMissed={state === "missed" ? noop : undefined}
        onTest={noop}
      />
    </View>
  );
}
