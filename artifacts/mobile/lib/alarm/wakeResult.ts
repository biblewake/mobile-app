/**
 * What the wake-up result screen may say (V3, Figma D01, D02, D04, D06), from the settled answer only.
 *
 * - A celebration needs a settled, rewarded result that hasn't been celebrated on this phone.
 * - Waiting, offline and signed out are the calm "saved" state: no XP, streak or praise.
 * - Everything new arrives on one screen: the biggest milestone leads, the rest are facts under it.
 *
 * Pure, so node --test covers it.
 */
import { planCelebration, type CelebrationEvent, type CelebrationPlan } from "../celebration/celebration.ts";
import type { PendingSettlement, RejectedResponse, SettledResponse } from "../contracts/reward-settlement.ts";

export type WakeOutcome =
  | { status: "settled"; response: SettledResponse; firstDelivery: boolean }
  | { status: "rejected"; response: RejectedResponse }
  | PendingSettlement;

export interface WakeResult {
  /** The settled session's id. Null when this ring couldn't be settled (no occurrence id). */
  activitySessionId: string | null;
  /** The account the recital belongs to; null when signed out. */
  owner: string | null;
  mode: "memory" | "declare";
  reference: string;
  /** 0 to 1, the attempt that passed. */
  accuracy: number | null;
  /** Null until settlement answers. */
  outcome: WakeOutcome | null;
}

export type WakeResultView =
  /** The first moment, before the answer. */
  | { kind: "saving" }
  /** Kept on the phone and sent later. */
  | { kind: "pending" }
  /** Finished, with nothing to claim: `reason` picks the sentence. */
  | { kind: "done"; reason: "plain" | "already" | "late" | "limit" }
  | { kind: "celebrate"; plan: CelebrationPlan; xp: number; streak: number | null };

/** How long the screen waits for the server before it shows the calm saved state. */
export const RESULT_WAIT_MS = 1500;

function doneReason(response: SettledResponse): "plain" | "already" | "late" | "limit" {
  switch (response.notRewardedReason) {
    case "already_rewarded_occurrence":
      return "already";
    case "outside_alarm_window":
    case "outside_offline_window":
      return "late";
    case "daily_cap_reached":
      return "limit";
    default:
      return "plain";
  }
}

/** Rounded down, so a near miss never reads as the pass mark itself. */
export function percentShown(score: number): number {
  return Math.floor(score * 100 + 1e-6);
}

/** Everything this result may celebrate. Ids are stable, so a replay is recognised. */
export function wakeEvents(result: WakeResult, response: SettledResponse): CelebrationEvent[] {
  const id = response.activitySessionId;
  const events: CelebrationEvent[] = [
    result.mode === "memory"
      ? { eventId: id, milestone: "wake_recited", value: result.accuracy === null ? undefined : `${percentShown(result.accuracy)}%` }
      : { eventId: id, milestone: "wake_declared" },
  ];
  for (const m of response.milestones) {
    // Mastered on its second day, by definition (MASTERY_RULES).
    if (m.kind === "verse_mastered") events.push({ eventId: `${id}:${m.kind}`, milestone: "mastery", value: "2/2", previousValue: "1/2" });
    if (m.kind === "retention_confirmed") events.push({ eventId: `${id}:${m.kind}`, milestone: "retention" });
    if (m.kind === "streak_milestone" || m.kind === "level_up") {
      events.push({ eventId: `${id}:${m.kind}`, milestone: m.kind, value: String(m.value) });
    }
  }
  return events;
}

export function wakeResultView(
  result: WakeResult,
  { waited, seen, quiet }: { waited: boolean; seen: ReadonlySet<string>; quiet: boolean },
): WakeResultView {
  const { outcome } = result;
  if (!result.activitySessionId) return { kind: "done", reason: "plain" };
  if (!outcome) return waited ? { kind: "pending" } : { kind: "saving" };
  if (outcome.status === "pending") return { kind: "pending" };
  if (outcome.status === "rejected") return { kind: "done", reason: "plain" };
  const { response } = outcome;
  if (!response.rewarded) return { kind: "done", reason: doneReason(response) };
  // An alarm session is still open: a celebration mounted now would stay silent for good.
  if (!quiet) return { kind: "saving" };
  const plan = planCelebration(wakeEvents(result, response), seen);
  if (!plan) return { kind: "done", reason: "already" };
  const streak = response.streak;
  return {
    kind: "celebrate",
    plan,
    xp: response.award.reduce((sum, line) => sum + line.xp, 0),
    // An older day synced late says nothing about today's streak.
    streak: streak.status === "active_today" && response.localDate === streak.asOfLocalDate ? streak.current : null,
  };
}
