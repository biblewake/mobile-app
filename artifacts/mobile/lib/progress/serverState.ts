/**
 * Me → Progress's server state across refreshes (QA-03 follow-up). Pure;
 * tested in serverState.test.mjs.
 *
 * - A refresh that fails offline keeps the last good values, but only for the
 *   same user: a sign-out or an account switch never shows the previous
 *   person's streak or Insights.
 * - `status` lets the screen tell a signed-in user who is offline on first
 *   load ("unavailable": offer a retry) from a signed-out one ("signedOut").
 *   A signed-in user with no activity yet still gets a streak from
 *   `get_streak()` (current 0), so "unavailable" never means "new user".
 */

export type ProgressStatus = "loading" | "ready" | "signedOut" | "unavailable";

export interface ProgressValues<S, W, I> {
  streak: S | null;
  weekActiveDays: W | null;
  insights: I | null;
}

export interface ProgressState<S, W, I> extends ProgressValues<S, W, I> {
  /** Whose values these are; null when signed out. */
  userId: string | null;
  status: ProgressStatus;
}

export function initialProgressState<S, W, I>(): ProgressState<S, W, I> {
  return { userId: null, streak: null, weekActiveDays: null, insights: null, status: "loading" };
}

/** The state after a refresh for `userId` (null: no session) that read `next` (null fields: failed). */
export function nextProgressState<S, W, I>(
  prev: ProgressState<S, W, I>,
  userId: string | null,
  next: ProgressValues<S, W, I>,
): ProgressState<S, W, I> {
  if (userId === null) return { userId: null, streak: null, weekActiveDays: null, insights: null, status: "signedOut" };
  const same = prev.userId === userId;
  const streak = next.streak ?? (same ? prev.streak : null);
  return {
    userId,
    streak,
    weekActiveDays: next.weekActiveDays ?? (same ? prev.weekActiveDays : null),
    insights: next.insights ?? (same ? prev.insights : null),
    status: streak === null ? "unavailable" : "ready",
  };
}
