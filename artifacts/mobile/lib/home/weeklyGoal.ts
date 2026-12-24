/** The weekly verse goal as the server reports it (settlement 1.9.0). Never a local guess. */
import { WEEKLY_VERSE_GOALS, type WeeklyGoal, type WeeklyVerseGoal } from "../contracts/reward-settlement.ts";

export function isWeeklyVerseGoal(value: unknown): value is WeeklyVerseGoal {
  return (WEEKLY_VERSE_GOALS as readonly unknown[]).includes(value);
}

/**
 * `HomeState.weeklyGoal`, or null when the server didn't send a usable one (it doesn't have
 * migration 028 yet, or the shape is unknown). Null means "hide the weekly goal", which is
 * different from `goal: null`, "not chosen yet".
 */
export function readWeeklyGoal(value: unknown): WeeklyGoal | null {
  if (typeof value !== "object" || value === null) return null;
  const { goal, masteredThisWeek, weekStart } = value as Record<string, unknown>;
  if (goal !== null && !isWeeklyVerseGoal(goal)) return null;
  if (typeof masteredThisWeek !== "number" || !Number.isInteger(masteredThisWeek) || masteredThisWeek < 0) return null;
  if (typeof weekStart !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) return null;
  return { goal, masteredThisWeek, weekStart };
}

/**
 * What to do with a goal kept on the device since onboarding: save it, wait (the server doesn't send
 * goals yet), or drop it (another account's, already set, or unreadable). A goal chosen before any
 * account existed (`userId` null) goes to the first account that opens Home.
 */
export function goalToRestore(kept: unknown, userId: string, server: WeeklyGoal | null): WeeklyVerseGoal | "wait" | "drop" {
  const { goal, userId: owner } = (kept && typeof kept === "object" ? kept : {}) as Record<string, unknown>;
  if (!isWeeklyVerseGoal(goal) || (owner !== null && owner !== userId)) return "drop";
  if (!server) return "wait";
  return server.goal === null ? goal : "drop";
}
