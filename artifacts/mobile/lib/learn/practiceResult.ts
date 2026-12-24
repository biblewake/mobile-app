/**
 * What the lesson and review result screen may say (V3, Figma Memorize B10, C05, D02 to D04,
 * Recovery B02 and B03, Celebrations 7A and 7C), from the server's answers only.
 *
 * - Waiting, offline and signed out are the calm "saved" state: no XP, streak, score or praise.
 * - Everything confirmed arrives on one screen: the biggest milestone leads, the rest are facts.
 * - A review where nothing was recalled well is never celebrated. It says what comes next, and that
 *   a passage already mastered stays mastered.
 *
 * Pure, so node --test covers it.
 */
import { planCelebration, type CelebrationEvent, type CelebrationPlan } from "../celebration/celebration.ts";
import { milestoneEvents, pathwayEventId } from "../celebration/milestoneEvents.ts";
import type { ContentBundle } from "../contracts/content-schema.ts";
import type { NotRewardedReason, SettledResponse } from "../contracts/reward-settlement.ts";
import type { LearnProgressView } from "./progressView.ts";
import { resultsView, type OutcomeLike } from "./results.ts";
import { MASTERY_RULES } from "./scheduler.ts";

export interface PracticedPassage {
  passagePath: string;
  /** The unaided recall score, 0 to 1. Null when a hint was used or nothing was recalled. */
  score: number | null;
}

export interface PracticeResult {
  kind: "lesson" | "review";
  /** One per passage, in the same order as `outcomes`. */
  passages: readonly PracticedPassage[];
  outcomes: readonly { activitySessionId: string; outcome: OutcomeLike }[];
}

export type PracticeResultView =
  /** The first moment, before the answer. */
  | { kind: "saving" }
  /** Kept on the phone and sent later. */
  | { kind: "pending" }
  /** Counted, with nothing new to claim. */
  | { kind: "done"; reason: "plain" | "already" | "guided" | "failed" | NotRewardedReason }
  /** A review that needs more practice: the passage to work on, and how far it slipped. */
  | { kind: "strengthen"; passagePath: string; score: number; relearn: boolean; mastered: boolean; todayCounts: boolean }
  | { kind: "celebrate"; plan: CelebrationPlan; xp: number; streak: number | null; percent: number | null };

export interface PracticeContext {
  waited: boolean;
  seen: ReadonlySet<string>;
  /** No alarm session is open: a celebration mounted during one would stay silent for good. */
  quiet: boolean;
  /** The learning history includes this activity, so mastery days and pathways can be read from it. */
  historyReady: boolean;
  view: LearnProgressView;
  bundles: readonly ContentBundle[];
}

/** How long the screen waits for the server before it shows the calm saved state. */
export const PRACTICE_WAIT_MS = 2000;

/** Rounded down, so a near miss never reads as the pass mark itself. */
export const percentOf = (score: number) => Math.floor(score * 100 + 1e-6);

/** Equal weight for each scored passage; null when none was recalled unaided. */
export function averagePercent(passages: readonly PracticedPassage[]): number | null {
  const scores = passages.flatMap((p) => (p.score === null ? [] : [p.score]));
  return scores.length ? percentOf(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
}

const settledResponses = (result: PracticeResult): SettledResponse[] =>
  result.outcomes.flatMap(({ outcome }) => (outcome.status === "settled" ? [outcome.response] : []));

/** Every settled session of this activity is in the learning history. */
export function historyIncludes(result: PracticeResult, view: LearnProgressView): boolean {
  return result.passages.every(({ passagePath }, i) => {
    const item = result.outcomes[i];
    return !item || item.outcome.status !== "settled" || !!view.byPath.get(passagePath)?.appliedSessions.includes(item.activitySessionId);
  });
}

/** Pathways whose last passage was mastered by this activity: every passage of every unit is mastered. */
export function pathwaysCompleted(newlyMastered: readonly string[], view: LearnProgressView, bundles: readonly ContentBundle[]): string[] {
  const fresh = new Set(newlyMastered);
  const slugs = new Set(bundles.filter((b) => b.passages.some((p) => fresh.has(p.path))).map((b) => b.pathway.slug));
  return [...slugs].filter((slug) =>
    bundles.filter((b) => b.pathway.slug === slug).every((b) => b.passages.every((p) => fresh.has(p.path) || !!view.byPath.get(p.path)?.masteredOn)),
  );
}

export function practiceEvents(result: PracticeResult, responses: readonly SettledResponse[], context: Pick<PracticeContext, "view" | "bundles">): CelebrationEvent[] {
  const percent = averagePercent(result.passages);
  const count = result.passages.length;
  const events: CelebrationEvent[] = [{
    eventId: result.outcomes[0].activitySessionId,
    milestone: result.kind,
    value: result.kind === "review" ? (count > 1 ? String(count) : percent === null ? undefined : `${percent}%`) : undefined,
  }];
  for (const response of responses) events.push(...milestoneEvents(response));
  const mastered = responses.flatMap((r) => r.milestones.flatMap((m) => (m.kind === "verse_mastered" ? [String(m.value)] : [])));
  for (const slug of pathwaysCompleted(mastered, context.view, context.bundles)) events.push({ eventId: pathwayEventId(slug), milestone: "pathway" });
  return events;
}

export function practiceResultView(result: PracticeResult, context: PracticeContext): PracticeResultView {
  const { waited, seen, quiet, historyReady, view } = context;
  const summary = resultsView(result.outcomes.map((o) => o.outcome));
  if (summary.state === "pending") return waited ? { kind: "pending" } : { kind: "saving" };
  if (summary.state === "rejected") return { kind: "done", reason: "failed" };
  // Mastery days and a finished pathway come from the history: give it a moment, never forever.
  if (!historyReady && !waited) return { kind: "saving" };

  const responses = settledResponses(result);
  const newest = responses.reduce((a, b) => (b.serverNowUtc > a.serverNowUtc ? b : a));
  const { streak } = newest;
  // An older day synced late says nothing about today's streak.
  const today = streak.status === "active_today" && newest.localDate === streak.asOfLocalDate;

  if (result.kind === "review" && summary.milestones.length === 0) {
    const scored = result.passages.filter((p): p is PracticedPassage & { score: number } => p.score !== null);
    if (!scored.length) return { kind: "done", reason: "guided" };
    if (!scored.some((p) => p.score >= MASTERY_RULES.successScore)) {
      const { passagePath, score } = scored.reduce((a, b) => (b.score < a.score ? b : a));
      return { kind: "strengthen", passagePath, score, relearn: score < MASTERY_RULES.relearnBelow, mastered: !!view.byPath.get(passagePath)?.masteredOn, todayCounts: today };
    }
  }
  if (responses.every((r) => !r.rewarded) && summary.milestones.length === 0) return { kind: "done", reason: summary.notRewardedReason ?? "plain" };
  if (!quiet) return { kind: "saving" };
  const plan = planCelebration(practiceEvents(result, responses, context), seen);
  if (!plan) return { kind: "done", reason: "already" };
  return { kind: "celebrate", plan, xp: summary.xp ?? 0, streak: today ? streak.current : null, percent: averagePercent(result.passages) };
}
