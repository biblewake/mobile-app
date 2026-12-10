/**
 * The onboarding intro flight (design direction v2 §4.2 step 9, flight contract §7).
 *
 * Pure and dependency-free (contract imports only), so node --test covers it.
 *
 * The intro's outcome is fixed (one template, one keepsake, no choice, no XP), so
 * the screen plays its beats from the fixture while the start and the claim settle
 * in the background, offline included. Only the milestone celebration waits for
 * settlement (rule 6). The intro never makes the user wait (invariant 7): the
 * "away" beat is a short scene, never a countdown to the server's `returnsAt`.
 */
import type { UtcInstant } from "../contracts/flight.ts";
import type { SettledResponse } from "../contracts/reward-settlement.ts";

/** The screen's beats, in order. */
export const INTRO_BEATS = ["ready", "takingOff", "away", "landing", "keepsake", "done"] as const;
export type IntroBeat = (typeof INTRO_BEATS)[number];

export type IntroEvent =
  /** "Let Pip fly" was tapped. */
  | { type: "fly" }
  /** The take-off finished (reactionDone, or the output timeout). */
  | { type: "tookOff" }
  /** The away beat's time passed. */
  | { type: "awayElapsed" }
  /** The landing finished (reactionDone, or the output timeout). */
  | { type: "landed" }
  /** "Done" on the keepsake card. */
  | { type: "done" };

/** Which event moves each beat on; any other event is ignored (a double tap, a late timer). */
const NEXT: Readonly<Record<IntroBeat, { on: IntroEvent["type"]; to: IntroBeat } | null>> = {
  ready: { on: "fly", to: "takingOff" },
  takingOff: { on: "tookOff", to: "away" },
  away: { on: "awayElapsed", to: "landing" },
  landing: { on: "landed", to: "keepsake" },
  keepsake: { on: "done", to: "done" },
  done: null,
};

export function nextIntroBeat(beat: IntroBeat, event: IntroEvent): IntroBeat {
  const step = NEXT[beat];
  return step && step.on === event.type ? step.to : beat;
}

/** How long the dove stays out of frame: long enough to read, never a wait. */
export const INTRO_AWAY_MS = 2600;
/** With reduced motion the beats are fades, so the away beat is shorter. */
export const INTRO_AWAY_REDUCED_MS = 1400;

export function introAwayMs(reducedMotion: boolean): number {
  return reducedMotion ? INTRO_AWAY_REDUCED_MS : INTRO_AWAY_MS;
}

/** Longest the client waits before claiming after the start settled (intro class: 0–1 min). */
export const INTRO_CLAIM_MAX_DELAY_MS = 60_000;

/**
 * When to send the claim after the start settled: at the run's `returnsAtUtc` by server
 * time (the start response's `serverNowUtc`), so the claim isn't refused as
 * `not_returned_yet`. Clamped to 0..INTRO_CLAIM_MAX_DELAY_MS, plus a small margin.
 */
export function introClaimDelayMs(start: Pick<SettledResponse, "serverNowUtc" | "adventure">, marginMs = 500): number {
  const run = start.adventure?.run;
  if (!run) return 0;
  const wait = Date.parse(run.returnsAtUtc) - Date.parse(start.serverNowUtc as UtcInstant);
  if (!Number.isFinite(wait) || wait <= 0) return 0;
  return Math.min(INTRO_CLAIM_MAX_DELAY_MS, wait + marginMs);
}

/**
 * Whether a settled claim should celebrate: the first delivery of a response that
 * claimed `intro_claimed`. A replay (storyMilestones empty, or not the first delivery)
 * never celebrates again.
 */
export function introCelebrates(
  outcome: { response: Pick<SettledResponse, "adventure">; firstDelivery: boolean },
): boolean {
  return outcome.firstDelivery && (outcome.response.adventure?.storyMilestones ?? []).includes("intro_claimed");
}
