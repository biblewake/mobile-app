/**
 * Home's daily goal rings (DESIGN_DIRECTION §4.1: "today's Scripture goals:
 * one compact row with the three pillars, each a small ring that fills when
 * done. A pillar the user didn't choose in onboarding is hidden, not shown
 * as missed.")
 *
 * Done comes only from the server: `HomeState.today` (settlement 1.7.0),
 * which uses the streak's own qualifying decision. With no server state
 * (before the first load, signed out, offline from launch) there is no row
 * at all: never a guessed ring. Pure; tested in goals.test.mjs.
 */

export type GoalPillar = "wake" | "memorize" | "confess";

/** Always this order, the pillars' order everywhere in the app. */
export const GOAL_PILLARS: readonly GoalPillar[] = ["wake", "memorize", "confess"];

export interface GoalRing {
  pillar: GoalPillar;
  done: boolean;
}

export interface TodayPillars {
  wake: boolean;
  memorize: boolean;
  confess: boolean;
}

/**
 * The rings to draw, or null to draw no row.
 * `chosen` is the onboarding choice; null (never chosen, e.g. a returning
 * user) or an empty list shows all three.
 */
export function goalRings(
  today: TodayPillars | null | undefined,
  chosen: readonly string[] | null,
): GoalRing[] | null {
  if (!today) return null;
  const shown =
    chosen && chosen.some((p) => GOAL_PILLARS.includes(p as GoalPillar))
      ? GOAL_PILLARS.filter((p) => chosen.includes(p))
      : GOAL_PILLARS;
  return shown.map((pillar) => ({ pillar, done: today[pillar] === true }));
}

export function toggleGoal(chosen: readonly GoalPillar[], pillar: GoalPillar) {
  return GOAL_PILLARS.filter((p) => (p === pillar ? !chosen.includes(p) : chosen.includes(p)));
}
export function safeStreak(date: string, streak: { current: number; lastActiveLocalDate: string | null }) {
  return streak.lastActiveLocalDate === date && streak.current > 0 ? streak.current : null;
}
