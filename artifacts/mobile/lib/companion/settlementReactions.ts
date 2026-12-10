/**
 * How the dove reacts to a settled activity (QA-12; companion contract §5–6,
 * settlement contract "What the client shows before settlement"). Pure,
 * tested in settlementReactions.test.mjs. It follows `reactionPlan()` in
 * supabase/tests/loop-integration.mjs (PR #83):
 * - only on the queue's first delivery of a settlement, never before it;
 *   the machine also remembers sessions, so a re-render never replays one
 * - a streak, level or other milestone celebrates; anything else that
 *   counted cheers; a confession only ever cheers (a quiet nod, never a
 *   celebration, DESIGN_DIRECTION §4.9)
 * - a growth stage reached makes the dove grow
 * - an activity that earned nothing (a test ring, a repeat past the daily cap)
 *   gets no reaction
 * Flights (adventure steps) are left to the flight code, which already sends
 * their events.
 */
import type { CompanionAppEvent, CompanionGrowthStage } from "../contracts/companion.ts";
import type { ActivityType, PendingSettlement, SettledResponse } from "../contracts/reward-settlement.ts";

export type CompanionReaction =
  | ["activity_settled" | "activity_settled_milestone", { activitySessionId: string; milestone: boolean }]
  | ["growth_stage_changed", { growthStage: CompanionGrowthStage }]
  | ["activity_settlement_pending", undefined];

export interface SettledEvent {
  type: "settled";
  response: SettledResponse;
  firstDelivery: boolean;
  activityType: ActivityType;
}

/** The companion events for one settled activity, in order. */
export function settledReactions(event: SettledEvent): CompanionReaction[] {
  if (!event.firstDelivery) return [];
  if (event.activityType === "adventure_step") return [];
  const r = event.response;
  const key = { activitySessionId: r.activitySessionId };
  const growth = r.milestones.find((m) => m.kind === "growth_stage_up");
  const celebrate = event.activityType !== "confession" && r.milestones.some((m) => m.kind !== "growth_stage_up");
  const counted = r.rewarded || r.milestones.length > 0;
  const out: CompanionReaction[] = [];
  if (celebrate) out.push(["activity_settled_milestone", { ...key, milestone: true }]);
  else if (counted) out.push(["activity_settled", { ...key, milestone: false }]);
  if (growth) out.push(["growth_stage_changed", { growthStage: r.companion.growthStage as CompanionGrowthStage }]);
  return out;
}

/**
 * "Saved, syncing": one pending reaction per activity that newly joined the
 * queue (never for a flight). `notified` is the set of sessions already
 * reacted to; the caller keeps it.
 */
export function pendingReactions(pending: readonly PendingSettlement[], notified: ReadonlySet<string>): {
  reactions: CompanionReaction[];
  newlyNotified: string[];
} {
  const fresh = pending.filter((p) => p.activityType !== "adventure_step" && !notified.has(p.activitySessionId));
  return {
    reactions: fresh.length > 0 ? [["activity_settlement_pending", undefined]] : [],
    newlyNotified: fresh.map((p) => p.activitySessionId),
  };
}

/** For tests: the event names a reaction list sends. */
export function reactionNames(reactions: readonly CompanionReaction[]): CompanionAppEvent[] {
  return reactions.map(([name]) => name);
}
