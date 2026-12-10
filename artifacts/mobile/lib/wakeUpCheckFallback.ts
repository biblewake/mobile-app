/**
 * D-027 (closes audit QA-01): wake-up checks that can't run fall back, then offer Stop.
 *
 * - A photo check that can't run (camera denied or unavailable, camera failing, verification
 *   unavailable: offline, signed out, server down) switches to the math check, which needs
 *   nothing but the screen.
 * - After 3 failed tries (a wrong answer, a rejected photo) or 2 minutes in the checks, an
 *   in-app Stop appears. Once shown it stays.
 * - The system Stop (Android notification, iOS AlarmKit) works throughout; this is the in-app one.
 *
 * Pure, so the Node tests cover it. The attempt record lives in memory per check run: one ring
 * on one ringing screen (the screen fixes a run key when the checks first start, and clears the
 * record when it goes away). Going back to the ringing screen and in again keeps the clock, the
 * failures and any switch to math; a snoozed or repeated ring is a new screen, so a new run. An
 * app restart starts a new record too.
 *
 * Times are from `monotonicNow()`, which a wall-clock change can't move; the timer is clamped to
 * 2 minutes as well, so a Stop is never more than 2 minutes away.
 */
import type { WakeUpCheckType } from "./wakeUpChecks.ts";

/** Failed tries in the checks before the in-app Stop shows (D-027). */
export const STOP_AFTER_FAILURES = 3;
/** Time in the checks before the in-app Stop shows (D-027). */
export const STOP_AFTER_MS = 2 * 60 * 1000;

/** Why a check couldn't run. */
export type CheckUnavailableReason =
  | "camera-denied"
  | "camera-failed"
  | "verification-unavailable";

export interface CheckAttempts {
  /** When this run of checks first started (ms since epoch). */
  startedAt: number;
  /** Failed tries so far, across all the checks of this run. */
  failures: number;
  /** Indexes of the configured checks that run as math instead. */
  switchedToMath: readonly number[];
}

/** The check that actually runs at `index`: math when that check was switched. */
export function effectiveCheck(
  checks: readonly WakeUpCheckType[],
  index: number,
  attempts: CheckAttempts,
): WakeUpCheckType {
  return attempts.switchedToMath.includes(index) ? "math" : checks[index];
}

/** A check that can't run switches to math. Math and typing run on the device and never switch. */
export function switchUnavailableCheck(
  attempts: CheckAttempts,
  checks: readonly WakeUpCheckType[],
  index: number,
): CheckAttempts {
  if (effectiveCheck(checks, index, attempts) !== "devotional") return attempts;
  return { ...attempts, switchedToMath: [...attempts.switchedToMath, index] };
}

export function recordFailure(attempts: CheckAttempts): CheckAttempts {
  return { ...attempts, failures: attempts.failures + 1 };
}

/** Whether the failed tries alone bring the in-app Stop (3 or more). */
export function failedTooOften(attempts: CheckAttempts): boolean {
  return attempts.failures >= STOP_AFTER_FAILURES;
}

/** Whether the in-app Stop shows: 3 failed tries, or 2 minutes since the checks started. */
export function checkStopOffered(attempts: CheckAttempts, now: number): boolean {
  return failedTooOften(attempts) || now - attempts.startedAt >= STOP_AFTER_MS;
}

/**
 * Milliseconds until the 2-minute Stop shows (0 when it already does), for a timer. Never more
 * than 2 minutes, even if `now` is earlier than the start (a clock that moved backward).
 */
export function msUntilTimedStop(attempts: CheckAttempts, now: number): number {
  return Math.min(STOP_AFTER_MS, Math.max(0, attempts.startedAt + STOP_AFTER_MS - now));
}

/**
 * A clock that only moves forward while the app runs (`performance.now()`), so changing the
 * phone's time can't delay the Stop. Falls back to `Date.now()` where there is none.
 */
export function monotonicNow(): number {
  const perf = (globalThis as { performance?: { now?: () => number } }).performance;
  return typeof perf?.now === "function" ? perf.now() : Date.now();
}

const runs = new Map<string, CheckAttempts>();

/** The attempt record for a run of checks, started now if it is new. */
export function checkAttemptsFor(runKey: string, now: number = monotonicNow()): CheckAttempts {
  let attempts = runs.get(runKey);
  if (!attempts) {
    attempts = { startedAt: now, failures: 0, switchedToMath: [] };
    runs.set(runKey, attempts);
  }
  return attempts;
}

export function saveCheckAttempts(runKey: string, attempts: CheckAttempts): void {
  runs.set(runKey, attempts);
}

/** Forgets a run (the ringing screen went away). */
export function clearCheckAttempts(runKey: string): void {
  runs.delete(runKey);
}

/**
 * The run key for one ringing screen's checks: the progress key (alarm, account, day) plus the
 * moment the screen opened, so the next ring of the same alarm that day starts fresh.
 */
export function checkRunKey(progressKey: string, openedAtMs: number): string {
  return `${progressKey}#${openedAtMs}`;
}

/** Tests only. */
export function resetCheckAttemptsForTests(): void {
  runs.clear();
}
