/**
 * Setting onboarding's alarm exactly once (P14.02), before the account step. Pure; tested in
 * prepare.test.mjs together with lib/alarm/moveAlarms.ts.
 *
 * The alarm gets its id before anything is scheduled, and the id is saved first. Trying again, after
 * an error or a restart, uses the same id: the phone replaces an alarm with the same id, and the
 * account refuses a second row. So there is never a second alarm.
 */
export type AlarmPlan =
  /** No alarm was chosen. */
  | { kind: "none" }
  /** Set and confirmed before. */
  | { kind: "done"; id: string }
  /** In the list, but the app closed before the phone confirmed it: set it again under the same id. */
  | { kind: "rearm"; id: string }
  | { kind: "add"; id: string };

export function planAlarm(
  saved: { registrationId?: string; alarmId?: string },
  chosen: boolean,
  listed: readonly { id: string }[],
  newId: () => string,
): AlarmPlan {
  if (saved.alarmId) return { kind: "done", id: saved.alarmId };
  const id = saved.registrationId;
  const known = id && listed.find((a) => a.id.toLowerCase() === id.toLowerCase());
  if (known) return { kind: "rearm", id: known.id };
  if (!chosen) return { kind: "none" };
  return { kind: "add", id: id ?? newId() };
}

/**
 * Whose list the alarm goes into: the session's user, or the phone alone. Null: not known yet.
 * `guest` is the answer to "could a guest session be started?", null while asking.
 */
export function alarmOwner(userId: string | null, guest: boolean | null, configured: boolean): string | null {
  if (userId) return userId;
  return guest === false || !configured ? "local" : null;
}
