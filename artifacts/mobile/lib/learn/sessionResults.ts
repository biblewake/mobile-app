import type { WordResult } from "./recital.ts";
import type { SettledResponse } from "../contracts/reward-settlement.ts";
import type { OutcomeLike } from "./results.ts";

/** Local feedback for the final unaided recital. Only expected passage words, never the answer. */
export interface RecallFeedback {
  score: number | null;
  words?: readonly WordResult[];
}

export function recallFeedback(score: number | null, words?: readonly WordResult[]): RecallFeedback {
  return {
    score,
    words: score === null ? undefined : words?.map(({ index, text, status }) => ({ index, text, status })),
  };
}

/** Reviews can cover several passages. Give each attempt equal weight, excluding aided work. */
export function recallSummary(items: readonly RecallFeedback[]) {
  const scored = items.filter((item): item is RecallFeedback & { score: number } => item.score !== null);
  if (!scored.length) return null;
  const average = scored.reduce((sum, item) => sum + item.score, 0) / scored.length;
  const words = scored.flatMap(item => item.words ?? []);
  return {
    percent: Math.round(100 * average),
    strong: scored.length === items.length && scored.every(item => item.score >= 0.9),
    exact: words.filter(w => w.status === "correct").length,
    total: scored.every(item => item.words?.length) ? words.length : null,
    hasDetails: words.length > 0,
  };
}

type Delivery = OutcomeLike & { firstDelivery?: boolean };

/** A replay or a previous day's offline sync must not trigger today's streak screen. */
export function streakForActivity(
  responses: readonly Delivery[],
  rows: readonly { local_date: string; first_activity_session_id: string }[],
): SettledResponse["streak"] | null {
  for (const item of responses) {
    if (item.status !== "settled" || !item.firstDelivery) continue;
    const { activitySessionId, localDate, streak, replayed } = item.response;
    if (replayed || streak.current <= 0 || localDate !== streak.asOfLocalDate || localDate !== streak.lastActiveLocalDate) continue;
    if (rows.some(row => row.local_date === localDate && row.first_activity_session_id === activitySessionId)) return streak;
  }
  return null;
}

export function newestResult(items: readonly OutcomeLike[]): SettledResponse | null {
  let latest: SettledResponse | null = null;
  for (const outcome of items) {
    if (outcome.status !== "settled") continue;
    if (!latest || outcome.response.serverNowUtc > latest.serverNowUtc) latest = outcome.response;
  }
  return latest;
}
