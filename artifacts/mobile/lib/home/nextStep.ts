/**
 * Home's one Next Step card (DESIGN_DIRECTION §4.1), chosen by the
 * deterministic Home priority (playbook, unchanged by the dove addendum):
 *
 *   safety/status issue → (onboarding unfinished: never on Home) → alarm
 *   setup if requested → uncompleted daily Scripture goal (today's passage,
 *   then today's confession for users who chose Confess) → (overdue review:
 *   P1, no data yet) → flight back or ready → evening preparation → optional
 *
 * Scripture actions are never hidden behind a pending dove event: the flight
 * comes after today's Scripture. Pure, no live data; tested in
 * nextStep.test.mjs.
 */

export type NextStep =
  /** The OS would stop alarms ringing (notifications, full-screen, AlarmKit). */
  | { kind: "fixAlarmPermission" }
  /** The user chose Wake in onboarding and has no alarm. */
  | { kind: "setAlarm" }
  /** No Scripture activity today: the next passage on the path. */
  | { kind: "todayPassage" }
  /** Scripture done today, but the user chose Confess and hasn't confessed yet: today's verse. */
  | { kind: "confessToday" }
  /** The dove is back with something (claim on the return screen). */
  | { kind: "flightBack" }
  /** A flight can start now. */
  | { kind: "flightReady" }
  /** From the evening on, with Scripture done: check tomorrow's alarm. */
  | { kind: "eveningCheck" }
  /** Everything done: keep going on the path (optional practice). */
  | { kind: "keepGoing" };

export interface NextStepInput {
  alarmPermissionIssue: boolean;
  /** The user picked Wake in onboarding (unknown pillars count as picked). */
  wantsWake: boolean;
  /** The user picked Confess in onboarding (unknown pillars count as picked). */
  wantsConfess: boolean;
  hasAlarm: boolean;
  /**
   * Any Scripture activity settled today (streak `lastActiveLocalDate ===
   * asOfLocalDate`). Null when the server state isn't known yet: treated as
   * not done, so the card still points to Scripture first.
   */
  scriptureDoneToday: boolean | null;
  /**
   * The server's `HomeState.today.confess` (settlement 1.7.0). Only an explicit
   * `false` suggests a confession; null (not loaded) never does.
   */
  confessedToday: boolean | null;
  /** The flight chip's kind, or null before the server state loads. */
  flight: "building" | "ready" | "inFlight" | "back" | "flownToday" | null;
  /** The device's local hour, 0–23. */
  localHour: number;
}

/** From this hour, a user with Scripture done is pointed at tomorrow's alarm. */
export const EVENING_START_HOUR = 18;

export function chooseNextStep(input: NextStepInput): NextStep {
  if (input.alarmPermissionIssue && input.hasAlarm) return { kind: "fixAlarmPermission" };
  if (input.wantsWake && !input.hasAlarm) return { kind: "setAlarm" };
  if (input.scriptureDoneToday !== true) return { kind: "todayPassage" };
  if (input.wantsConfess && input.confessedToday === false) return { kind: "confessToday" };
  if (input.flight === "back") return { kind: "flightBack" };
  if (input.flight === "ready") return { kind: "flightReady" };
  if (input.localHour >= EVENING_START_HOUR && input.hasAlarm) return { kind: "eveningCheck" };
  return { kind: "keepGoing" };
}

/** "Scripture done today" from the server's streak, or null when it isn't loaded. */
export function scriptureDoneToday(
  streak: { lastActiveLocalDate: string | null; asOfLocalDate: string } | null | undefined,
): boolean | null {
  if (!streak) return null;
  return streak.lastActiveLocalDate !== null && streak.lastActiveLocalDate === streak.asOfLocalDate;
}
