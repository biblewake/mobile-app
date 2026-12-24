/**
 * What Home shows (V3, Figma 316:5 to 316:727). Pure; tested in homeV3.test.mjs.
 *
 * One primary card, chosen in this order:
 *   before today counts   a Scripture alarm about to ring → (evening: a short confession) → due
 *                         reviews → a new lesson → a confession
 *   once today counts     first day without an alarm: set one → evening: rest → due reviews →
 *                         (afternoon: a confession) → "you've made today count"
 *
 * - One activity makes the day count, and only the server says so.
 * - The time of day changes the mood and what is suggested. It is never a task: from the evening
 *   on, a day that counts is finished, whatever is left undone.
 * - Activities the person chose come first. The others are used only when no chosen one is
 *   available and the day doesn't count yet, so there is always one thing to do.
 */
import { GOAL_PILLARS, type GoalPillar, type TodayPillars } from "./goals.ts";
import { nextAlarmDay, type AlarmSchedule } from "./homeV2.ts";

export type HomePrimary = "alarm" | "setAlarm" | "review" | "lesson" | "confess" | "success";

export type HomeTitle =
  | "start" // H01
  | "today" // H02
  | "makeTime" // H03
  | "speak" // H04
  | "counted" // H05
  | "stillTime" // H06
  | "rest" // H07
  | "build"; // H08

export type HomeTile = "setAlarm" | "nextAlarm" | "weeklyGoal" | "library";

export type DayPart = "morning" | "afternoon" | "evening";

export interface HomeInput {
  /** The server's answer for today's local date. */
  active: boolean;
  done: TodayPillars;
  /** The activities chosen for Home; null when the person never chose. */
  chosen: readonly GoalPillar[] | null;
  /** Reviews due now, or null while unknown. */
  due: number | null;
  /** A new passage may be started: at most one a day, and none with eight or more reviews due. */
  lessonAllowed: boolean;
  /** Minutes until the next Scripture alarm; null: none is set; undefined: alarms not loaded. */
  alarmInMinutes: number | null | undefined;
  /** Scripture-active days, all time (server). */
  activeDays: number;
  /** Local hour, 0 to 23. */
  hour: number;
  /** The weekly goal, or null when not chosen or the server doesn't have it. */
  weekly: { goal: number; mastered: number } | null;
  /** Passages mastered so far, or null while unknown. */
  mastered: number | null;
}

export interface HomePlan {
  title: HomeTitle;
  primary: HomePrimary;
  /** The other activities, as rows. */
  rows: GoalPillar[];
  /** Only for someone who chose all three. Never "one third done" by default. */
  tracker: { done: number; count: number } | null;
  /** The card under the rows, or null. */
  tile: HomeTile | null;
  /** The one-line next alarm under a finished day. */
  alarmLine: boolean;
}

/** "View alarm" leads only when it is about to ring; earlier in the day, practice is more useful. */
export const ALARM_SOON_MINUTES = 180;

/** Night hours before five belong to the day that is starting, not to an evening. */
export function dayPart(hour: number): DayPart {
  return hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
}

const PILLAR_OF: Record<Exclude<HomePrimary, "success">, GoalPillar> = {
  alarm: "wake",
  setAlarm: "wake",
  review: "memorize",
  lesson: "memorize",
  confess: "confess",
};

function choosePrimary(input: HomeInput, chosen: readonly GoalPillar[], part: DayPart): HomePrimary {
  const { active, done, due, lessonAllowed, alarmInMinutes } = input;
  const wants = (p: GoalPillar) => chosen.includes(p);
  if (!active) {
    if (wants("wake") && typeof alarmInMinutes === "number" && alarmInMinutes <= ALARM_SOON_MINUTES) return "alarm";
    const memorize: HomePrimary | null = due ? "review" : lessonAllowed ? "lesson" : null;
    const order: (HomePrimary | null)[] = part === "evening" ? ["confess", memorize] : [memorize, "confess"];
    const available = order.filter((p): p is "review" | "lesson" | "confess" => p !== null);
    return available.find((p) => wants(PILLAR_OF[p])) ?? available[0];
  }
  if (input.activeDays <= 1 && alarmInMinutes === null && wants("wake")) return "setAlarm";
  if (part === "evening") return "success";
  if (due && wants("memorize") && !done.memorize) return "review";
  if (part === "afternoon" && wants("confess") && !done.confess) return "confess";
  return "success";
}

function titleFor(primary: HomePrimary, active: boolean, part: DayPart): HomeTitle {
  if (primary === "setAlarm") return "build";
  if (!active) return primary === "alarm" ? "start" : part === "evening" ? "stillTime" : "makeTime";
  if (primary === "success") return part === "evening" ? "rest" : "counted";
  return primary === "confess" ? "speak" : "today";
}

function tileFor(input: HomeInput, primary: HomePrimary, wantsWake: boolean, part: DayPart): HomeTile | null {
  const { alarmInMinutes, weekly, mastered } = input;
  if (alarmInMinutes === null && wantsWake && primary !== "setAlarm") return "setAlarm";
  const alarm = typeof alarmInMinutes === "number" && primary !== "alarm";
  // A finished day ends with one quiet line about the next alarm (H05, H07).
  if (alarm && primary === "success") return null;
  // Later in the day the next alarm is what matters.
  if (alarm && part !== "morning") return "nextAlarm";
  if (weekly) return "weeklyGoal";
  if (mastered) return "library";
  return alarm ? "nextAlarm" : null;
}

export function planHome(input: HomeInput): HomePlan {
  const picked = GOAL_PILLARS.filter((p) => input.chosen?.includes(p));
  const chosen = picked.length ? picked : GOAL_PILLARS;
  const part = dayPart(input.hour);
  const primary = choosePrimary(input, chosen, part);
  const lead = primary === "success" ? null : PILLAR_OF[primary];
  return {
    title: titleFor(primary, input.active, part),
    primary,
    rows: chosen.filter((p) => p !== lead),
    tracker:
      picked.length === GOAL_PILLARS.length
        ? { done: picked.filter((p) => input.done[p]).length, count: picked.length }
        : null,
    tile: tileFor(input, primary, chosen.includes("wake"), part),
    alarmLine: primary === "success" && typeof input.alarmInMinutes === "number",
  };
}

/**
 * True when the server recorded that today's Scripture alarm rang and wasn't completed. With no
 * record there is nothing to say: an alarm set after its time today was not missed.
 */
export function alarmMissed(
  occurrences: readonly { scheduled_for: string; outcome: string }[],
  localDate: string,
  dateOf: (instant: Date) => string,
): boolean {
  const today = occurrences.filter((o) => dateOf(new Date(o.scheduled_for)) === localDate);
  return today.length > 0 && !today.some((o) => o.outcome === "recited_passed" || o.outcome === "declared");
}

export interface DoneToday {
  lessons: number;
  reviews: number;
  /** Different passages confessed. */
  confessions: number;
}

/** What the server settled as completed today, for the rows' second line. */
export function countDone(rows: readonly { activity_type: string; passage_path: string | null }[]): DoneToday {
  return {
    lessons: rows.filter((r) => r.activity_type === "lesson").length,
    reviews: rows.filter((r) => r.activity_type === "review").length,
    confessions: new Set(rows.filter((r) => r.activity_type === "confession").map((r) => r.passage_path)).size,
  };
}

/** Minutes until the alarm next rings, for ordering what Home suggests (not for scheduling). */
export function minutesUntil(alarm: AlarmSchedule, now: Date): number {
  const at = ((alarm.hour % 12) + (alarm.isPM ? 12 : 0)) * 60 + alarm.minute;
  return nextAlarmDay(alarm, now) * 1440 + at - (now.getHours() * 60 + now.getMinutes());
}
