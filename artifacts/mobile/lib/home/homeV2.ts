/**
 * Home V2 (G3.5, Figma `29:3`) decisions, pure and tested in homeV2.test.mjs.
 *
 * - `todayRows`: "Today in the Word". One row per chosen pillar (hidden, not
 *   missed), done only from the server's `HomeState.today`, and exactly one
 *   emphasized next action: the first undone pillar the user can start now
 *   (Memorize, then Confess). Wake is done by the alarm, so it is never the
 *   on-demand "next" row.
 * - `homeWeekDates`: the week tracker, Monday to Sunday (Figma "M T W T F S S").
 * - `nextAlarmDay`: "Today" or "Tomorrow" (or a weekday) for the next-alarm tile.
 */
import { goalRings, type GoalPillar, type TodayPillars } from "./goals.ts";

export type TodayRowState = "done" | "next" | "pending";

export interface TodayRow {
  pillar: GoalPillar;
  state: TodayRowState;
}

export interface TodayRows {
  rows: TodayRow[];
  done: number;
  count: number;
  wakeOptional: boolean;
}

/** Pillars that can be started from Home right now, in the order they are suggested. */
const ON_DEMAND: readonly GoalPillar[] = ["memorize", "confess"];

/** The rows, or null with no server state (render a loading or offline state, never a guess). */
export function todayRows(today: TodayPillars | null | undefined, chosen: readonly string[] | null, wakeScheduled = true): TodayRows | null {
  const rings = goalRings(today, chosen);
  if (!rings) return null;
  const next = ON_DEMAND.find((p) => rings.some((r) => r.pillar === p && !r.done));
  const rows = rings.map(({ pillar, done }): TodayRow => ({ pillar, state: done ? "done" : pillar === next ? "next" : "pending" }));
  // Keep the setup shortcut visible even on days without a Scripture alarm.
  // A settled wake always counts, including a consumed one-time alarm.
  const wakeOptional = !wakeScheduled && rings.some(r => r.pillar === "wake" && !r.done);
  return { rows, done: rings.filter(r => r.done).length, count: rings.length - Number(wakeOptional), wakeOptional };
}

/** `YYYY-MM-DD` for a local date. */
function localDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** This week's local dates, Monday first. */
export function homeWeekDates(today: Date): string[] {
  const offset = (today.getDay() + 6) % 7; // Monday = 0
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
  return Array.from({ length: 7 }, (_, i) => localDate(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i)));
}

export interface AlarmSchedule {
  hour: number;
  minute: number;
  isPM: boolean;
  /** Sunday first. All false: one-time (or every day), the next time it comes round. */
  days: readonly boolean[];
}

/** Days from `now` until the alarm next rings: 0 today, 1 tomorrow, up to 7. */
export function nextAlarmDay(alarm: AlarmSchedule, now: Date): number {
  const h = (alarm.hour % 12) + (alarm.isPM ? 12 : 0);
  const at = h * 60 + alarm.minute;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const anyDay = !alarm.days.some(Boolean);
  for (let d = 0; d <= 7; d += 1) {
    const day = (now.getDay() + d) % 7;
    if (!anyDay && !alarm.days[day]) continue;
    if (d === 0 && at <= nowMin) continue;
    return d;
  }
  return 7;
}

/** Includes an enabled weekly alarm which next rings seven days from now. */
export function nextHomeAlarm<T extends AlarmSchedule & { enabled: boolean }>(alarms: readonly T[], now: Date): T | null {
  let first: T | null = null;
  let earliest = Infinity;
  for (const alarm of alarms) {
    if (!alarm.enabled) continue;
    const minutes = nextAlarmDay(alarm, now) * 1440 + ((alarm.hour % 12) + (alarm.isPM ? 12 : 0)) * 60 + alarm.minute;
    if (minutes < earliest) {
      first = alarm;
      earliest = minutes;
    }
  }
  return first;
}

export function hasScriptureAlarmToday(
  alarms: readonly (AlarmSchedule & { enabled: boolean; alarmType?: "verse" | "normal" })[],
  localDate: string | undefined,
) {
  if (!localDate) return false;
  const weekday = new Date(localDate + "T12:00:00").getDay();
  return alarms.some(a => a.enabled && a.alarmType !== "normal" && (!a.days.some(Boolean) || a.days[weekday]));
}
