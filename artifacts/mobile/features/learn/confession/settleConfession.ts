/**
 * Settles one confession (BW-G2-08): durably queued first, so it counts offline and before
 * sign-in; never scored; no text sent. Shared by `activity.confession` and onboarding's first
 * confession.
 */
import type { ContentBundle, Passage } from "@/lib/contracts/content-schema";
import { confessionBody, type ConfessionMode } from "@/lib/learn/confession";
import { newActivitySessionId, settle, type SettleOutcome } from "@/features/settlement";

export interface ConfessionStart {
  activitySessionId: string;
  startedAtMs: number;
}

/** Call when the confession appears on screen, so the settlement carries its real start time. */
export function beginConfession(): ConfessionStart {
  return { activitySessionId: newActivitySessionId(), startedAtMs: Date.now() };
}

export function settleConfession(input: {
  start: ConfessionStart;
  bundle: ContentBundle;
  passage: Passage;
  language: string;
  mode: ConfessionMode;
}): Promise<SettleOutcome> {
  const body = confessionBody({
    bundle: input.bundle,
    passage: input.passage,
    language: input.language,
    mode: input.mode,
    activitySessionId: input.start.activitySessionId,
    startedAtUtc: new Date(input.start.startedAtMs).toISOString(),
    completedAtUtc: new Date().toISOString(),
  });
  return settle("confession", body);
}
