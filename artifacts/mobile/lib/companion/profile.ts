import { COMPANION_GROWTH_STAGE_MIN_ACTIVE_DAYS, levelForXp, xpForLevel } from "../contracts/reward-settlement.ts";
import type { JourneyState } from "../contracts/reward-settlement.ts";

export function portraitStats(xp: number, days: number) {
  const level = levelForXp(xp);
  const ceiling = xpForLevel(level + 1);
  const stage = ([3, 2, 1, 0] as const).find(i => days >= COMPANION_GROWTH_STAGE_MIN_ACTIVE_DAYS[i]) ?? 0;
  // The label and Me both show lifetime XP against the next threshold.
  return { stage, level, target: ceiling > xp ? ceiling : null,
    progress: ceiling > xp ? xp / ceiling : 1 };
}

/** Thresholds are cumulative. Each individual server row carries only that step's cost. */
export function discoveries(state: JourneyState) {
  let total = 0;
  return state.chapters.flatMap(chapter => chapter.milestones).filter(m => m.released).map(m => {
    total += m.daysRequired;
    const item = m.rewardItemId?.replace(/^collectible\./, "");
    return {
      id: m.milestone,
      title: m.titleKey,
      days: total,
      reached: !!m.reachedAtUtc,
      item: item === "leaf" || item === "white-feather" || item === "golden-drop" ? item : null,
    } as const;
  });
}

export type Discovery = ReturnType<typeof discoveries>[number];
