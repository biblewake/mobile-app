/**
 * Where today's confession session stands (Confess V3), from two sources that are never mixed up:
 * `confirmed`, passages the server settled today, and `waiting`, passages finished on this device
 * that haven't synced. Waiting items are never asked for again, but never counted as progress.
 * Pure, so the tests run it in Node.
 */
import type { SettledResponse } from "../contracts/reward-settlement.ts";
import { dailyPlan } from "./dailyConfessions.ts";

export interface ConfessDay {
  /** The local date these results count for, `YYYY-MM-DD`. */
  date: string;
  paths: string[];
  /** The server has a Scripture activity for this date, from any activity. */
  dayActive: boolean;
}

/** The last server-confirmed day kept on the device, so an offline restart resumes at the right item. */
export function parseConfessDay(raw: string | null, date: string): ConfessDay | null {
  if (!raw) return null;
  try {
    const day = JSON.parse(raw) as Partial<ConfessDay> | null;
    if (day?.date !== date || !Array.isArray(day.paths)) return null;
    return { date, paths: day.paths.filter((p): p is string => typeof p === "string"), dayActive: day.dayActive === true };
  } catch {
    return null;
  }
}

/** Adds one settled confession to the kept day. A newer date replaces an older one. */
export function addConfirmed(day: ConfessDay | null, settled: { localDate: string; path: string; dayActive: boolean }): ConfessDay {
  if (day && day.date > settled.localDate) return day;
  const same = day?.date === settled.localDate ? day : null;
  return {
    date: settled.localDate,
    paths: [...new Set([...(same?.paths ?? []), settled.path])],
    dayActive: settled.dayActive || same?.dayActive === true,
  };
}

/** `YYYY-MM-DD` on this device. */
export function deviceDate(at: Date): string {
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
}

interface QueuedRequest {
  activityType: string;
  completedAtUtc: string;
  passagePath?: unknown;
  completed?: unknown;
}

/** Passages of the confessions finished on `date` that are still queued on this device. */
export function waitingConfessions(requests: readonly QueuedRequest[], date: string): Set<string> {
  const paths = requests
    .filter((r) => r.activityType === "confession" && r.completed === true && deviceDate(new Date(r.completedAtUtc)) === date)
    .map((r) => r.passagePath);
  return new Set(paths.filter((p): p is string => typeof p === "string"));
}

/**
 * What the Confess home shows. `done` is null when the server's answer isn't known; it is never
 * filled in from the device.
 */
export function confessHome<T extends { path: string }>(
  items: readonly T[], confirmed: ReadonlySet<string> | null, waiting: ReadonlySet<string>,
) {
  const finished = new Set([...(confirmed ?? []), ...waiting]);
  const { session, complete } = dailyPlan(items, finished);
  return {
    done: dailyPlan(items, confirmed).done,
    waiting: items.filter((p) => waiting.has(p.path) && !confirmed?.has(p.path)).length,
    /** The items to practise now: what is left, or all of them again. */
    session,
    /** Items already finished today, for "2 of 3". Empty when practising again. */
    before: complete ? [] : items.filter((p) => finished.has(p.path)),
    state: complete ? ("complete" as const) : finished.size && session.length < items.length ? ("resume" as const) : ("start" as const),
  };
}

/** Items finished before this visit, from the session link. Anything inconsistent is dropped. */
export function sessionBefore<T extends { slug: string }>(session: readonly T[], bundle: readonly T[], before?: string): T[] {
  if (!before || typeof before !== "string") return [];
  const slugs = before.split(",");
  const all = [...slugs, ...session.map((p) => p.slug)];
  if (all.length > 3 || new Set(all).size !== all.length) return [];
  const items = slugs.map((slug) => bundle.find((p) => p.slug === slug));
  return items.every((p): p is T => !!p) ? items : [];
}

/**
 * What a finished confession may say about the day:
 * - `earned`: the server counts today, and nothing before it was known to.
 * - `already`: today counted before this confession.
 * - `recorded`: settled, but not for a day that is active now (it finished on an earlier day).
 * - `waiting`, `failed`: no claim about the day.
 */
export type DayCredit = "earned" | "already" | "recorded" | "waiting" | "failed";

export function dayCredit(
  outcome: { status: "settled"; response: Pick<SettledResponse, "localDate" | "streak"> } | { status: "pending" } | { status: "rejected" },
  activeBefore: boolean,
): DayCredit {
  if (outcome.status === "pending") return "waiting";
  if (outcome.status === "rejected") return "failed";
  const { localDate, streak } = outcome.response;
  if (streak.lastActiveLocalDate !== localDate || streak.asOfLocalDate !== localDate) return "recorded";
  return activeBefore ? "already" : "earned";
}

/**
 * The day's line for a finished session. `resumed`: earlier items may be what made today count, so
 * that isn't "already active"; it is this session's own work.
 */
export function sessionDay(entries: readonly { outcome: Parameters<typeof dayCredit>[0]; activeBefore: boolean }[], resumed: boolean): "earned" | "already" | "recorded" {
  const credits = entries.map((e) => dayCredit(e.outcome, e.activeBefore));
  if (credits.includes("earned")) return "earned";
  if (!credits.includes("already")) return "recorded";
  return resumed ? "earned" : "already";
}
