/**
 * Settles one confession (BW-G2-08): durably queued first, so it counts offline and before
 * sign-in; never scored; no text sent. Shared by `activity.confession` and onboarding's first
 * confession.
 */
import type { ContentBundle, Passage } from "@/lib/contracts/content-schema";
import { confessionBody, type ConfessionMode } from "@/lib/learn/confession";
import { newActivitySessionId, pendingRequests, pendingSettlements, settle, type SettleOutcome } from "@/features/settlement";

export interface ConfessionStart {
  activitySessionId: string;
  startedAtMs: number;
}

/** Call when the confession appears on screen, so the settlement carries its real start time. */
export function beginConfession(): ConfessionStart {
  return { activitySessionId: newActivitySessionId(), startedAtMs: Date.now() };
}

export interface ConfessionInput {
  start: ConfessionStart;
  bundle: ContentBundle;
  passage: Passage;
  language: string;
  mode: ConfessionMode;
}

export function settleConfession(input: ConfessionInput): Promise<SettleOutcome> {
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

/** How long a slow connection may hold the screen before the result is shown as waiting. */
const PATIENCE_MS = 6000;

function holdFor(settling: Promise<SettleOutcome>, activitySessionId: string): Promise<SettleOutcome> {
  let timer: ReturnType<typeof setTimeout>;
  const patience = new Promise<SettleOutcome>((resolve) => {
    timer = setTimeout(() => resolve({
      status: "pending",
      activitySessionId: activitySessionId as Extract<SettleOutcome, { status: "pending" }>["activitySessionId"],
      activityType: "confession",
      queuedAtUtc: new Date().toISOString(),
      attempts: 0,
    }), PATIENCE_MS);
  });
  return Promise.race([settling, patience]).finally(() => clearTimeout(timer));
}

/**
 * Settles, but never holds the screen on a slow connection: the request is already stored, so
 * after a few seconds it is "waiting to sync" and the result arrives through subscribeSettlement.
 */
export function settleOrWait(input: ConfessionInput): Promise<SettleOutcome> {
  return holdFor(settleConfession(input), input.start.activitySessionId);
}

/**
 * Tries every queued confession again now, including ones from an earlier visit. The queue keeps
 * each original body and ignores the one passed here, so nothing settles twice.
 */
export async function retryConfessions(): Promise<void> {
  for (const request of await pendingRequests()) {
    if (request.activityType !== "confession") continue;
    // Only while it is still queued: settling a finished session again would be a different request.
    const queued = (await pendingSettlements()).some((p) => p.activitySessionId === request.activitySessionId);
    if (queued) await holdFor(settle("confession", request), request.activitySessionId).catch(() => {});
  }
}
