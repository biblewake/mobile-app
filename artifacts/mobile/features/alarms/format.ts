/**
 * Text for the alarm cards (Alarms Home V2), from i18n keys. Times keep the app's 12-hour
 * alarm model (hour 1–12 plus AM/PM), as the editor saves them.
 */
import type { TFunction } from "i18next";

import { dayRelation, repeatSummary, untilParts, type HomeAlarm } from "@/lib/alarm/alarmsHome";

export function alarmClock(alarm: Pick<HomeAlarm, "hour" | "minute" | "isPM">): { time: string; meridiem: string } {
  const hour = alarm.hour % 12 === 0 ? 12 : alarm.hour % 12;
  return { time: `${hour}:${String(alarm.minute).padStart(2, "0")}`, meridiem: alarm.isPM ? "PM" : "AM" };
}

export function alarmClockText(alarm: Pick<HomeAlarm, "hour" | "minute" | "isPM">): string {
  const { time, meridiem } = alarmClock(alarm);
  return `${time} ${meridiem}`;
}

export function alarmName(alarm: Pick<HomeAlarm, "name">, t: TFunction): string {
  return alarm.name.trim() || t("alarmsHome.card.untitled");
}

/** A short weekday name in the user's language (Sunday = 0). */
function weekdayShort(day: number, locale?: string): string {
  // 2026-01-04 is a Sunday.
  return new Date(2026, 0, 4 + day).toLocaleDateString(locale, { weekday: "short" });
}

export function repeatText(days: readonly boolean[], t: TFunction, locale?: string): string {
  const r = repeatSummary(days);
  if (r.kind === "days") return r.days.map((d) => weekdayShort(d, locale)).join(", ");
  return t(`alarmsHome.repeat.${r.kind}`);
}

/** "Morning wake · Mon–Fri" */
export function alarmSubtitle(alarm: HomeAlarm, t: TFunction, locale?: string): string {
  return `${alarmName(alarm, t)} · ${repeatText(alarm.scheduleType === "one-time" ? [] : alarm.days, t, locale)}`;
}

/** The card's lower row: the verse (or "Normal alarm") and its detail ("Declare · Math" or "No recital"). */
export function alarmDetail(alarm: HomeAlarm, t: TFunction): { label: string; detail: string; scripture: boolean } {
  if (alarm.alarmType === "normal") {
    return { label: t("alarmsHome.card.normal"), detail: t("alarmsHome.card.noRecital"), scripture: false };
  }
  const mode = t(alarm.verseMode === "memory" ? "alarmsHome.card.memory" : "alarmsHome.card.declare");
  const checks = (alarm.wakeUpCheckTypes ?? [])
    .filter((c): c is "typing" | "math" | "devotional" => c === "typing" || c === "math" || c === "devotional")
    .map((c) => t(`alarmsHome.card.checks.${c}`));
  return {
    label: alarm.verseRef.trim() || t("alarmsHome.card.noVerse"),
    detail: [mode, ...checks].join(" · "),
    scripture: true,
  };
}

/** "Tomorrow · Friday" and "In 7h 00m" for the next wake-up. */
export function nextWhen(atMs: number, now: number, t: TFunction, locale?: string): { day: string; until: string } {
  const weekday = new Date(atMs).toLocaleDateString(locale, { weekday: "long" });
  const { hours, minutes } = untilParts(atMs, now);
  return {
    day: t(`alarmsHome.next.${dayRelation(atMs, now)}`, { weekday }),
    until: t("alarmsHome.next.in", { hours, minutes: String(minutes).padStart(2, "0") }),
  };
}
