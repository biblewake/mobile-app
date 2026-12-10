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
 * Pure, so the Node tests cover it. The attempt record lives in memory per check run
 * (`checkProgressKey`), so going back to the ringing screen and starting again keeps the clock,
 * the failures and any switch to math. An app restart starts a new record; the clock only
 * matters while the app is open.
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

/** Milliseconds until the 2-minute Stop shows (0 when it already does), for a timer. */
export function msUntilTimedStop(attempts: CheckAttempts, now: number): number {
  return Math.max(0, attempts.startedAt + STOP_AFTER_MS - now);
}

const runs = new Map<string, CheckAttempts>();

/** The attempt record for a run of checks, started now if it is new. */
export function checkAttemptsFor(progressKey: string, now: number = Date.now()): CheckAttempts {
  let attempts = runs.get(progressKey);
  if (!attempts) {
    attempts = { startedAt: now, failures: 0, switchedToMath: [] };
    runs.set(progressKey, attempts);
  }
  return attempts;
}

export function saveCheckAttempts(progressKey: string, attempts: CheckAttempts): void {
  runs.set(progressKey, attempts);
}

/** Tests only. */
export function resetCheckAttemptsForTests(): void {
  runs.clear();
}
