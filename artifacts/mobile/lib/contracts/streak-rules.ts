/**
 * Streak rules contract, v1.0.1 (draft). Human-readable version: docs/contracts/streak-rules.md.
 *
 * Types, constants and a dependency-free REFERENCE implementation of the
 * streak walk. The reference exists so the server's SQL port and the tests
 * agree on every edge case. App code must never use it to show a streak: the
 * streak the user sees always comes from the server (rule 6).
 */

export const STREAK_RULES_CONTRACT_VERSION = "1.0.1";

/** IANA time zone name, e.g. `America/Chicago`. */
export type IanaTimeZone = string;
/** `YYYY-MM-DD`, a calendar date in some time zone. */
export type LocalDate = string;

/** One Scripture-active local day (table `user_daily_activity`, unique per user and local date). */
export interface ActiveDay {
  localDate: LocalDate;
  /** The time zone the first qualifying activity of that day was attributed in. */
  timeZone: IanaTimeZone;
}

export const STREAK_STATUSES = ["none", "active_today", "at_risk", "grace_pending", "broken"] as const;
export type StreakStatus = (typeof STREAK_STATUSES)[number];

/** Returned by every settlement and by the read-only `get_streak` RPC. */
export interface StreakState {
  /** Current streak in Scripture-active days (grace days bridge a gap but are not counted). 0 when broken. */
  current: number;
  longest: number;
  /** Cumulative distinct Scripture-active local days. Never decreases. */
  activeDaysTotal: number;
  lastActiveLocalDate: LocalDate | null;
  status: StreakStatus;
  /** Grace days still available in the current local month. */
  graceAvailable: number;
  /** The local date the state was computed for, in the user's current time zone. */
  asOfLocalDate: LocalDate;
}

/**
 * PROVISIONAL, pending founder design question 9 (earned rest day, weekly
 * Sabbath allowance, or no grace). Default follows the playbook's proposal:
 * one free grace day per local calendar month, bridging a single missed day.
 */
export interface GraceConfig {
  mode: "none" | "monthly_allowance";
  perMonth: number;
}
export const DEFAULT_GRACE_CONFIG: GraceConfig = { mode: "monthly_allowance", perMonth: 1 };

/** Read and time-zone RPCs. Both owned by the settlement layer; neither changes active days. */
export const STREAK_FUNCTIONS = {
  /** No arguments. Returns StreakState as of now in the stored time zone. Read-only. */
  getStreak: "get_streak",
  /** SetTimeZoneRequest. Returns StreakState. Updates users.time_zone only if observedAtUtc is newer. */
  setTimeZone: "set_time_zone",
} as const;

export interface SetTimeZoneRequest {
  timeZone: IanaTimeZone;
  /** Device clock when the zone was observed (app foregrounded after a change). */
  observedAtUtc: string;
}

/** Streak lengths that produce a `streak_milestone` in the settlement response. */
export const STREAK_MILESTONES = [7, 30, 100, 365] as const;

// ---------------------------------------------------------------------------
// Reference implementation
// ---------------------------------------------------------------------------

const DAY_MS = 24 * 60 * 60 * 1000;

function parts(epochMs: number, timeZone: IanaTimeZone): Record<string, number> {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const out: Record<string, number> = {};
  for (const p of fmt.formatToParts(new Date(epochMs))) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return out;
}

/** Offset of `timeZone` from UTC at `epochMs`, in ms (positive east of UTC). */
function offsetMs(epochMs: number, timeZone: IanaTimeZone): number {
  const p = parts(epochMs, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(epochMs / 1000) * 1000;
}

/** The local calendar date of an instant in a time zone. Never `toISOString().split("T")[0]` (a UTC date). */
export function localDateOf(instant: string | number, timeZone: IanaTimeZone): LocalDate {
  const p = parts(typeof instant === "number" ? instant : Date.parse(instant), timeZone);
  return `${String(p.year).padStart(4, "0")}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

export function addDays(date: LocalDate, days: number): LocalDate {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) + days * DAY_MS).toISOString().slice(0, 10);
}

/** The first instant of a local date in a time zone (handles DST: days can be 23 or 25 hours). */
export function startOfLocalDay(date: LocalDate, timeZone: IanaTimeZone): number {
  const [y, m, d] = date.split("-").map(Number);
  const wall = Date.UTC(y, m - 1, d);
  let guess = wall - offsetMs(wall, timeZone);
  guess = wall - offsetMs(guess, timeZone);
  // If midnight doesn't exist (a DST jump at 00:00), the day starts at the first instant whose local date is `date`.
  while (localDateOf(guess, timeZone) < date) guess += 15 * 60 * 1000;
  while (localDateOf(guess - 1, timeZone) === date) guess -= 15 * 60 * 1000;
  return guess;
}

/**
 * Full local calendar days, in `next`'s time zone, that lie entirely after the
 * end of `prev` and before `next`. 0 means `next` continues the streak.
 * Same zone: plain calendar arithmetic, so DST never breaks a streak.
 * Different zones (travel): only a whole day in the zone the user is now in
 * counts as missed, so crossing the date line never breaks a streak.
 */
export function missedDaysBetween(prev: ActiveDay, next: ActiveDay): number {
  const endOfPrev = startOfLocalDay(addDays(prev.localDate, 1), prev.timeZone);
  let missed = 0;
  let day = addDays(next.localDate, -1);
  while (missed < 400 && startOfLocalDay(day, next.timeZone) >= endOfPrev) {
    missed += 1;
    day = addDays(day, -1);
  }
  return missed;
}

/**
 * Walks the user's active days in time order and returns the streak as of
 * `asOf` (an instant and the user's current time zone). Deterministic: the
 * same days always give the same state, so late offline syncs simply re-run it.
 */
export function computeStreak(
  days: readonly ActiveDay[],
  asOf: { instant: string | number; timeZone: IanaTimeZone },
  grace: GraceConfig = DEFAULT_GRACE_CONFIG,
): StreakState {
  const asOfLocalDate = localDateOf(asOf.instant, asOf.timeZone);
  const perMonth = grace.mode === "monthly_allowance" ? grace.perMonth : 0;
  const graceUsed = new Map<string, number>();
  const canUseGrace = (missedDay: LocalDate) => (graceUsed.get(missedDay.slice(0, 7)) ?? 0) < perMonth;
  const spendGrace = (missedDay: LocalDate) => graceUsed.set(missedDay.slice(0, 7), (graceUsed.get(missedDay.slice(0, 7)) ?? 0) + 1);

  // One row per local date (the first attribution wins), ordered by when that day began.
  const unique = new Map<LocalDate, ActiveDay>();
  for (const d of days) if (!unique.has(d.localDate)) unique.set(d.localDate, d);
  const ordered = [...unique.values()].sort(
    (a, b) => startOfLocalDay(a.localDate, a.timeZone) - startOfLocalDay(b.localDate, b.timeZone),
  );

  let current = 0;
  let longest = 0;
  let prev: ActiveDay | null = null;
  for (const day of ordered) {
    if (prev === null) {
      current = 1;
    } else {
      const missed = missedDaysBetween(prev, day);
      const missedDay = addDays(day.localDate, -1);
      if (missed === 0) current += 1;
      else if (missed === 1 && canUseGrace(missedDay)) {
        spendGrace(missedDay);
        current += 1;
      } else current = 1;
    }
    longest = Math.max(longest, current);
    prev = day;
  }

  const graceAvailable = Math.max(0, perMonth - (graceUsed.get(asOfLocalDate.slice(0, 7)) ?? 0));
  if (prev === null) {
    return { current: 0, longest: 0, activeDaysTotal: 0, lastActiveLocalDate: null, status: "none", graceAvailable, asOfLocalDate };
  }

  const today: ActiveDay = { localDate: asOfLocalDate, timeZone: asOf.timeZone };
  let status: StreakStatus;
  if (prev.localDate >= asOfLocalDate || startOfLocalDay(prev.localDate, prev.timeZone) >= startOfLocalDay(asOfLocalDate, asOf.timeZone)) {
    status = "active_today";
  } else {
    const missed = missedDaysBetween(prev, today);
    if (missed === 0) status = "at_risk";
    else if (missed === 1 && canUseGrace(addDays(asOfLocalDate, -1))) status = "grace_pending";
    else status = "broken";
  }

  return {
    current: status === "broken" ? 0 : current,
    longest,
    activeDaysTotal: ordered.length,
    lastActiveLocalDate: prev.localDate,
    status,
    graceAvailable,
    asOfLocalDate,
  };
}
