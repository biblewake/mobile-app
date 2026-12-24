/**
 * Celebration events for the milestones a settled activity reached, with ids that stay the same
 * wherever the milestone came from. A passage is mastered once, so its event is named after the
 * passage: a review and an alarm recital that both report it can only celebrate it once.
 */
import type { SettledResponse } from "../contracts/reward-settlement.ts";
import type { CelebrationEvent } from "./celebration.ts";

export const masteryEventId = (passagePath: string) => `verse_mastered:${passagePath}`;
export const retentionEventId = (passagePath: string) => `retention_confirmed:${passagePath}`;
export const pathwayEventId = (pathway: string) => `pathway_completed:${pathway}`;

/** Streak and level belong to the session that reached them (a streak can reach 7 more than once). */
export function milestoneEvents(response: Pick<SettledResponse, "activitySessionId" | "milestones">): CelebrationEvent[] {
  return response.milestones.flatMap((m): CelebrationEvent[] => {
    const value = String(m.value);
    switch (m.kind) {
      case "verse_mastered":
        return [{ eventId: masteryEventId(value), milestone: "mastery" }];
      case "retention_confirmed":
        return [{ eventId: retentionEventId(value), milestone: "retention" }];
      case "pathway_completed":
        return [{ eventId: pathwayEventId(value), milestone: "pathway" }];
      case "streak_milestone":
      case "level_up":
        return [{ eventId: `${response.activitySessionId}:${m.kind}`, milestone: m.kind, value }];
      default:
        return [];
    }
  });
}
