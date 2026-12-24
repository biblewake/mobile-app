/**
 * Alarms home (V3, frames A01 to A04): which state the screen shows, from real data only.
 *
 * Reliability rules:
 * - An alarm is shown as armed only when the native schedule (`nativeAlarm.list()`) has it, never
 *   from the saved alarm alone. "Switched on" and "confirmed by the OS" are kept apart, and an
 *   alarm that is on but not confirmed always needs attention.
 * - A permission problem sits above the alarm details (frame 04).
 * - Scheduling failed, iOS below 26 (D-016), fetch failed and loading are states of their own.
 *
 * Pure, so the Node tests cover it; the screen only renders what this returns.
 */
import type { ScheduledOccurrence } from "../contracts/alarm.ts";

/** The fields of a saved alarm this screen reads (context/AlarmContext `Alarm`). */
export interface HomeAlarm {
  id: string;
  hour: number;
  minute: number;
  isPM: boolean;
  days: readonly boolean[];
  scheduleType?: "scheduled" | "one-time";
  name: string;
  verseRef: string;
  enabled: boolean;
  alarmType?: "verse" | "normal";
  verseMode?: "memory" | "declare";
  wakeUpCheckTypes?: readonly string[];
}

/** Per alarm: off, on and confirmed by the native schedule, on but not confirmed, or unknown (no native list). */
export type AlarmConfirmation = "off" | "confirmed" | "notConfirmed" | "unknown" | "undeleted";

export interface AlarmRow {
  alarm: HomeAlarm;
  status: AlarmConfirmation;
}

export type AlarmsHero =
  /** The user deleted it, but the phone did not confirm: it may still ring. Before anything else. */
  | { kind: "undeleted"; alarm: HomeAlarm }
  /** The OS would stop alarms from ringing: the warning comes first, above any details. */
  | { kind: "permission"; alarm: HomeAlarm | null }
  /** An alarm is on but the native schedule doesn't have it (or AlarmKit couldn't configure). */
  | { kind: "schedulingIssue"; alarm: HomeAlarm | null }
  /** The phone's schedule can't be read, so nothing can be promised about the alarms that are on. */
  | { kind: "unverified"; alarm: HomeAlarm }
  /** The next wake-up. Only the native schedule can produce one, so it is always confirmed. */
  | { kind: "next"; alarm: HomeAlarm; atMs: number; confirmed: true }
  /** Every alarm is off. */
  | { kind: "allOff" };

export type AlarmsHomeView =
  | { kind: "loading" }
  /** iOS below 26, or AlarmKit missing from the build (D-016): an explanation instead of the list. */
  | { kind: "unsupported" }
  /** The alarms couldn't be loaded and none are in memory: retry. */
  | { kind: "fetchError" }
  /** No alarms yet: the first-alarm hero (frame 02). */
  | { kind: "empty" }
  | {
      kind: "list";
      hero: AlarmsHero;
      /** Every alarm the hero doesn't show, by time of day. */
      rows: AlarmRow[];
      /** The list is from before a failed reload: say so, with retry. */
      staleBanner: boolean;
    };

export interface AlarmsHomeInput {
  platform: "ios" | "android" | "web";
  /** The native engine: "unavailable" on iOS means below 26 or no AlarmKit; "pending" until known. */
  engine: "available" | "unavailable" | "pending";
  loaded: boolean;
  fetchError: boolean;
  alarms: readonly HomeAlarm[];
  /** The native schedule; null when it can't be read (no engine, web, or not read yet). */
  scheduled: readonly ScheduledOccurrence[] | null;
  permissionIssue: boolean;
  /** Deleted alarms the phone may still ring (AlarmContext). */
  undeleted?: ReadonlySet<string>;
  /** iOS AlarmKit couldn't configure (App Group) or the module is missing from the build. */
  configureError: boolean;
  now: number;
}

/** The native alarm id for a saved alarm (features/alarm/legacyAlarm.ts lowercases it). */
export function nativeAlarmId(alarm: Pick<HomeAlarm, "id">): string {
  return alarm.id.toLowerCase();
}

/** When an occurrence rings next: the re-ring of a snooze, else its planned time. */
function ringsAtMs(o: ScheduledOccurrence): number {
  return Date.parse(o.reringAtUtc ?? o.scheduledForUtc);
}

function liveOccurrences(scheduled: readonly ScheduledOccurrence[], now: number): ScheduledOccurrence[] {
  return scheduled.filter(
    (o) => o.kind === "scheduled" && (o.state === "pending" || o.state === "snoozed") && ringsAtMs(o) > now,
  );
}

export function alarmConfirmation(alarm: HomeAlarm, scheduled: readonly ScheduledOccurrence[] | null, now: number): AlarmConfirmation {
  if (!alarm.enabled) return "off";
  if (!scheduled) return "unknown";
  const id = nativeAlarmId(alarm);
  return liveOccurrences(scheduled, now).some((o) => o.alarmId === id) ? "confirmed" : "notConfirmed";
}

/** 24-hour minutes since midnight for a saved alarm (hour is 1–12 with isPM). */
export function alarmMinutes(alarm: Pick<HomeAlarm, "hour" | "minute" | "isPM">): number {
  const h = alarm.hour % 12 + (alarm.isPM ? 12 : 0);
  return h * 60 + alarm.minute;
}

/**
 * The next time a saved alarm would ring, from its own settings in the device's local time.
 * It says when the alarm is meant to ring, never that it will.
 */
export function nextLocalRingMs(alarm: HomeAlarm, now: number): number | null {
  if (!alarm.enabled) return null;
  const start = new Date(now);
  const minutes = alarmMinutes(alarm);
  const anyDay = alarm.scheduleType === "one-time" || !alarm.days.some(Boolean);
  for (let d = 0; d < 8; d++) {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + d, Math.floor(minutes / 60), minutes % 60);
    if (day.getTime() <= now) continue;
    if (anyDay || alarm.days[day.getDay()]) return day.getTime();
  }
  return null;
}

const byTimeOfDay = (a: HomeAlarm, b: HomeAlarm) => alarmMinutes(a) - alarmMinutes(b) || a.id.localeCompare(b.id);

export function alarmsHomeView(input: AlarmsHomeInput): AlarmsHomeView {
  const { alarms, scheduled, now } = input;
  if (input.platform === "ios" && input.engine === "unavailable") return { kind: "unsupported" };
  if (!input.loaded || input.engine === "pending") return { kind: "loading" };
  if (alarms.length === 0) return input.fetchError ? { kind: "fetchError" } : { kind: "empty" };

  const status = new Map(alarms.map((a) => [a.id, alarmConfirmation(a, scheduled, now)] as const));
  const enabled = alarms.filter((a) => a.enabled);

  // The next wake-up: the native schedule's earliest live occurrence of a saved, enabled alarm.
  let next: { alarm: HomeAlarm; atMs: number } | null = null;
  if (scheduled) {
    const byNativeId = new Map(enabled.map((a) => [nativeAlarmId(a), a] as const));
    for (const o of liveOccurrences(scheduled, now)) {
      const alarm = byNativeId.get(o.alarmId);
      if (!alarm) continue;
      const at = ringsAtMs(o);
      if (!next || at < next.atMs) next = { alarm, atMs: at };
    }
  }
  /** The alarm meant to ring soonest, to name in a warning. */
  const soonest = [...enabled].sort((a, b) => (nextLocalRingMs(a, now) ?? Infinity) - (nextLocalRingMs(b, now) ?? Infinity))[0] ?? null;

  const unconfirmed = enabled.filter((a) => status.get(a.id) === "notConfirmed");
  const undeleted = alarms.find((a) => input.undeleted?.has(a.id));
  let hero: AlarmsHero;
  if (undeleted) {
    hero = { kind: "undeleted", alarm: undeleted };
  } else if (input.permissionIssue && enabled.length > 0) {
    hero = { kind: "permission", alarm: next?.alarm ?? soonest };
  } else if ((input.configureError && enabled.length > 0) || unconfirmed.length > 0) {
    hero = { kind: "schedulingIssue", alarm: [...unconfirmed].sort(byTimeOfDay)[0] ?? null };
  } else if (!scheduled && soonest) {
    hero = { kind: "unverified", alarm: soonest };
  } else if (next) {
    hero = { kind: "next", ...next, confirmed: true };
  } else {
    hero = { kind: "allOff" };
  }

  // Only the next card has edit and toggle controls. Warnings must leave every row accessible.
  const shown = hero.kind === "next" ? hero.alarm.id : undefined;
  const rows = [...alarms]
    .filter((a) => a.id !== shown)
    .sort(byTimeOfDay)
    .map((alarm): AlarmRow => ({
      alarm,
      status: input.undeleted?.has(alarm.id) ? "undeleted" : alarm.enabled && input.permissionIssue ? "notConfirmed" : status.get(alarm.id) ?? "unknown",
    }));
  return { kind: "list", hero, rows, staleBanner: input.fetchError };
}

/** Retry missing schedules and unverified AlarmKit failures. Never replace a confirmed snooze.
 * A read-only refresh or an empty selection is not a successful repair. */
export async function retryMissingSchedules(
  rows: readonly AlarmRow[],
  configureError: boolean,
  schedule: (id: string) => Promise<boolean>,
): Promise<boolean> {
  const targets = rows.filter(({ alarm, status }) =>
    alarm.enabled && (status === "notConfirmed" || (configureError && status === "unknown")),
  );
  if (!targets.length) return false;
  let succeeded = true;
  for (const { alarm } of targets) {
    try {
      if (!(await schedule(alarm.id))) succeeded = false;
    } catch {
      succeeded = false;
    }
  }
  return succeeded;
}

/** The next card shows the actual occurrence, including snoozes, not the original alarm time. */
export function occurrenceClock(atMs: number) {
  const date = new Date(atMs);
  return { hour: date.getHours() % 12 || 12, minute: date.getMinutes(), isPM: date.getHours() >= 12 };
}

/** Which repeat summary a card shows ("Every day", "Mon–Fri", "Sat, Sun", one-time, or the days). */
export type RepeatSummary =
  | { kind: "everyDay" }
  | { kind: "weekdays" }
  | { kind: "weekends" }
  | { kind: "once" }
  | { kind: "days"; days: number[] };

export function repeatSummary(days: readonly boolean[]): RepeatSummary {
  const on = days.map((d, i) => (d ? i : -1)).filter((i) => i >= 0);
  if (on.length === 0) return { kind: "once" };
  if (on.length === 7) return { kind: "everyDay" };
  if (on.length === 5 && on.every((d) => d >= 1 && d <= 5)) return { kind: "weekdays" };
  if (on.length === 2 && on[0] === 0 && on[1] === 6) return { kind: "weekends" };
  return { kind: "days", days: on };
}

/** "In 7h 00m": hours and minutes until a time, never negative. */
export function untilParts(atMs: number, now: number): { hours: number; minutes: number } {
  const total = Math.max(0, Math.round((atMs - now) / 60_000));
  return { hours: Math.floor(total / 60), minutes: total % 60 };
}

/** Whether a time is later today, tomorrow, or another day (local calendar). */
export function dayRelation(atMs: number, now: number): "today" | "tomorrow" | "later" {
  const a = new Date(atMs);
  const n = new Date(now);
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(a) - startOf(n)) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "tomorrow" : "later";
}
