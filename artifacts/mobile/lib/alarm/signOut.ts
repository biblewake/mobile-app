/**
 * Alarms and signing out (native alarm contract §9, Q5). Signing out on purpose cancels the account's
 * alarms on this phone: nobody would be left who can see or change them. They stay saved in the
 * account and are set again when it signs back in. A session that merely expired changes nothing.
 */
import { nextLocalRingMs, type HomeAlarm } from "./alarmsHome.ts";

interface Storage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

const key = (userId: string) => `@bible_wake_signed_out_v1:${userId}`;

/** Signing out never waits longer than this for the phone. */
export const CANCEL_WAIT_MS = 5000;

/** False when the phone may still ring one of them. Never throws, and never holds signing out up. */
export async function cancelForSignOut(
  storage: Storage,
  userId: string,
  cancelAll: () => Promise<void>,
  { now = Date.now(), waitMs = CANCEL_WAIT_MS }: { now?: number; waitMs?: number } = {},
): Promise<boolean> {
  // Written first: if the app closes halfway, signing in again still sets everything.
  await storage.setItem(key(userId), String(now)).catch(() => {});
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      cancelAll().then(() => true, () => false),
      new Promise<false>((resolve) => {
        timer = setTimeout(() => resolve(false), waitMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

type Saved = HomeAlarm & {
  /** When the account last changed it, ms. */
  changedAt?: number;
};

/**
 * Sets the account's alarms again after it signed out here. Returns the one-time alarms whose moment
 * passed meanwhile: set again they would ring on another day, so the caller switches them off.
 * An alarm that can't be set is left for the Alarms tab, which says so.
 */
export async function restoreAfterSignOut<T extends Saved>(
  storage: Storage,
  userId: string,
  alarms: readonly T[],
  arm: (alarm: T) => Promise<void>,
  now = Date.now(),
): Promise<Set<string>> {
  const passed = new Set<string>();
  const signedOutAt = Number(await storage.getItem(key(userId)).catch(() => null));
  if (!signedOutAt) return passed;
  for (const alarm of alarms) {
    if (!alarm.enabled) continue;
    if (alarm.scheduleType === "one-time" || !alarm.days.some(Boolean)) {
      // It may have been set on another phone since.
      const meant = nextLocalRingMs(alarm, Math.max(signedOutAt, alarm.changedAt ?? 0));
      if (meant !== null && meant <= now) {
        passed.add(alarm.id);
        continue;
      }
    }
    await arm(alarm).catch(() => {});
  }
  await storage.removeItem(key(userId)).catch(() => {});
  return passed;
}
