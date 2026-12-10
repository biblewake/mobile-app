/**
 * What the results screen shows after a lesson or review (BW-G2-08, DESIGN_DIRECTION §4.3), from
 * settlement outcomes only: XP from the server's award lines, readiness from its balances,
 * milestones as first reached. While anything is still pending the numbers wait ("saved,
 * syncing"); the screen never shows a local guess (rule 6).
 */
import type { Milestone, NotRewardedReason, RejectedResponse, SettledResponse } from "../contracts/reward-settlement.ts";

/** The shapes of `SettleOutcome` the screen reads (features/settlement/queue.ts). */
export type OutcomeLike =
  | { status: "settled"; response: SettledResponse }
  | { status: "rejected"; response: RejectedResponse }
  | { status: "pending" };

export interface ResultsView {
  /** `pending` while any outcome is; `settled` when at least one settled and none is pending. */
  state: "pending" | "settled" | "rejected";
  /** XP the settled sessions earned (awards as first settled). Null until settled. */
  xp: number | null;
  /** Readiness after the activity, from the newest settled response. */
  energy: { value: number; cap: number } | null;
  milestones: Milestone[];
  /** Why nothing was earned, when every settled session was recorded only. */
  notRewardedReason: NotRewardedReason | null;
}

export function resultsView(outcomes: readonly OutcomeLike[]): ResultsView {
  const settled = outcomes.flatMap((o) => (o.status === "settled" ? [o.response] : []));
  const pending = outcomes.some((o) => o.status === "pending");
  if (pending || outcomes.length === 0) return { state: "pending", xp: null, energy: null, milestones: [], notRewardedReason: null };
  if (settled.length === 0) return { state: "rejected", xp: null, energy: null, milestones: [], notRewardedReason: null };
  const xp = settled.reduce((sum, r) => sum + r.award.reduce((s, line) => s + Math.max(0, line.xp), 0), 0);
  const newest = settled.reduce((a, b) => (b.serverNowUtc && a.serverNowUtc && b.serverNowUtc > a.serverNowUtc ? b : a));
  const milestones = settled.flatMap((r) => r.milestones);
  const unrewarded = settled.every((r) => !r.rewarded) ? (settled.find((r) => r.notRewardedReason)?.notRewardedReason ?? null) : null;
  return {
    state: "settled",
    xp,
    energy: { value: newest.balances.energy, cap: newest.balances.energyCap },
    milestones,
    notRewardedReason: unrewarded,
  };
}

/** Whole minutes and remaining seconds, for the time tile. */
export function durationParts(ms: number): { minutes: number; seconds: number } {
  const total = Math.max(0, Math.round(ms / 1000));
  return { minutes: Math.floor(total / 60), seconds: total % 60 };
}
