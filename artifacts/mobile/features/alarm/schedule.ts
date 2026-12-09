// Wall-clock alarm planning in JS (BW-G2-02), docs/contracts/native-alarm.md §6.
//
// Android plans natively (Kotlin AlarmMath, same rules) so reboots and
// time-zone changes work with JS dead. This module is the JS reference for
// those rules. The iOS layer uses it to derive which occurrence AlarmKit is
// ringing (AlarmKit only reports the alarm id), and the transitional Android
// layer uses it on builds that predate the contract module.
//
// Rules:
//   - timeZonePolicy "device": 06:30 rings at 06:30 in whatever zone the phone is in.
//   - spring-forward gap: a wall time that doesn't exist moves forward by the gap (02:30 → 03:30).
//   - fall-back overlap: a wall time that happens twice rings once, at the earlier instant.
//   - scheduledForUtc is the planned instant at minute precision ("2026-12-08T11:30:00Z").
import { occurrenceIdFor } from "./occurrenceId.ts";
import type {
  AlarmSchedule,
  AlarmSpec,
  IsoWeekday,
  LocalDate,
  LocalTime,
  ScheduledOccurrence,
  TimeZoneId,
} from "../../lib/contracts/alarm.ts";
import type { ScheduledForUtc } from "../../lib/contracts/ids.ts";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const ISO_WEEKDAY: Record<string, IsoWeekday> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

export interface LocalParts {
  date: LocalDate;
  time: LocalTime;
  weekday: IsoWeekday;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** Wall-clock date, time and ISO weekday of an instant in an IANA zone. */
export function localParts(ms: number, timeZone: TimeZoneId): LocalParts {
  const parts: Record<string, string> = {};
  for (const p of formatterFor(timeZone).formatToParts(new Date(ms))) parts[p.type] = p.value;
  // Some ICU builds print midnight as "24" even with hourCycle h23.
  const hour = parts.hour === "24" ? "00" : parts.hour;
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${hour}:${parts.minute}`,
    weekday: ISO_WEEKDAY[parts.weekday],
  };
}

function offsetAt(ms: number, timeZone: TimeZoneId): number {
  const p = localParts(ms, timeZone);
  const [y, mo, d] = p.date.split("-").map(Number);
  const [h, mi] = p.time.split(":").map(Number);
  return Date.UTC(y, mo - 1, d, h, mi) - Math.floor(ms / MINUTE) * MINUTE;
}

/**
 * UTC instant for a wall-clock time in a zone, with the DST rules above.
 * Candidates use the zone's offsets a day before and a day after; a valid one
 * maps back to the same wall time. None valid = the gap: use the offset from
 * before the transition, which lands later by the gap length.
 */
export function wallClockToUtc(date: LocalDate, time: LocalTime, timeZone: TimeZoneId): number {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const before = offsetAt(guess - DAY, timeZone);
  const after = offsetAt(guess + DAY, timeZone);
  const valid = [...new Set([before, after])]
    .map((offset) => guess - offset)
    .filter((t) => {
      const p = localParts(t, timeZone);
      return p.date === date && p.time === time;
    })
    .sort((a, b) => a - b);
  if (valid.length > 0) return valid[0];
  return guess - before;
}

/** ScheduledForUtc for an instant: minute precision, "YYYY-MM-DDTHH:MM:00Z". */
export function scheduledIso(ms: number): ScheduledForUtc {
  return (new Date(ms).toISOString().slice(0, 16) + ":00Z") as ScheduledForUtc;
}

export function addDays(date: LocalDate, days: number): LocalDate {
  const [y, mo, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1, d + days)).toISOString().slice(0, 10);
}

function weekdayOf(date: LocalDate): IsoWeekday {
  const [y, mo, d] = date.split("-").map(Number);
  const js = new Date(Date.UTC(y, mo - 1, d)).getUTCDay(); // 0 = Sunday
  return (js === 0 ? 7 : js) as IsoWeekday;
}

/** One pending occurrence of an alarm on a local date. */
export function occurrenceOn(spec: AlarmSpec, date: LocalDate, timeZone: TimeZoneId): ScheduledOccurrence {
  const at = wallClockToUtc(date, spec.schedule.localTime, timeZone);
  const local = localParts(at, timeZone);
  const scheduledForUtc = scheduledIso(at);
  return {
    occurrenceId: occurrenceIdFor(spec.alarmId, scheduledForUtc),
    alarmId: spec.alarmId,
    scheduledForUtc,
    scheduledLocal: { date: local.date, time: local.time, timeZone },
    state: "pending",
    snoozeCount: 0,
    reringAtUtc: null,
    kind: "scheduled",
  };
}

/** Whether a schedule is well formed (weekly needs 1–7 distinct weekdays, times are HH:MM). */
export function isValidSchedule(schedule: AlarmSchedule): boolean {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(schedule.localTime)) return false;
  if (schedule.kind === "once") return /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(schedule.localDate);
  const days = schedule.weekdays;
  return days.length > 0 && days.every((d) => Number.isInteger(d) && d >= 1 && d <= 7) && new Set(days).size === days.length;
}

/**
 * The next occurrence of each schedule slot strictly after `afterMs`: one for
 * a one-time alarm (none if it is in the past), one per weekday for a weekly
 * alarm. Sorted by time. Disabled alarms have none.
 */
export function nextOccurrences(spec: AlarmSpec, afterMs: number, timeZone: TimeZoneId): ScheduledOccurrence[] {
  if (!spec.enabled || !isValidSchedule(spec.schedule)) return [];
  const s = spec.schedule;
  if (s.kind === "once") {
    const occ = occurrenceOn(spec, s.localDate, timeZone);
    return Date.parse(occ.scheduledForUtc) > afterMs ? [occ] : [];
  }
  const today = localParts(afterMs, timeZone).date;
  const out: ScheduledOccurrence[] = [];
  for (const weekday of s.weekdays) {
    for (let i = 0; i <= 8; i++) {
      const date = addDays(today, i);
      if (weekdayOf(date) !== weekday) continue;
      const occ = occurrenceOn(spec, date, timeZone);
      if (Date.parse(occ.scheduledForUtc) > afterMs) {
        out.push(occ);
        break;
      }
    }
  }
  return out.sort((a, b) => Date.parse(a.scheduledForUtc) - Date.parse(b.scheduledForUtc));
}

/**
 * The scheduled slot an alarm that is ringing at `atMs` belongs to: the slot
 * nearest to `atMs` that is not more than `earlyToleranceMs` in the future.
 * Used on iOS, where AlarmKit reports only the alarm id. Null if the alarm
 * has no slot in the week before `atMs`.
 */
export function slotForRing(
  spec: AlarmSpec,
  atMs: number,
  timeZone: TimeZoneId,
  earlyToleranceMs = 60 * MINUTE,
): ScheduledOccurrence | null {
  if (!isValidSchedule(spec.schedule)) return null;
  const s = spec.schedule;
  const today = localParts(atMs, timeZone).date;
  const dates =
    s.kind === "once"
      ? [s.localDate]
      : Array.from({ length: 9 }, (_, i) => addDays(today, 1 - i)).filter((d) => s.weekdays.includes(weekdayOf(d)));
  let best: ScheduledOccurrence | null = null;
  let bestDistance = Infinity;
  for (const date of dates) {
    const occ = occurrenceOn(spec, date, timeZone);
    const at = Date.parse(occ.scheduledForUtc);
    if (at - atMs > earlyToleranceMs || atMs - at > 7 * DAY) continue;
    const distance = Math.abs(atMs - at);
    if (distance < bestDistance) {
      best = occ;
      bestDistance = distance;
    }
  }
  return best;
}
