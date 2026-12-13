/**
 * The activity the results screen shows (`activity.results`, navigation contract §3.2): session
 * ids never go in URLs (ids contract), so the finished activity is handed over here.
 *
 * Holds the last finished lesson or review and its settlement outcome. A pending outcome is
 * replaced when the queue settles it, so the results screen updates from "saved, syncing" to
 * the server's numbers without a guess in between (rule 6). In memory only: after a restart the
 * results screen has nothing to show and says so.
 */
import { useSyncExternalStore } from "react";

import type { ActivitySessionId, PassageRef } from "@/lib/contracts/ids";
import type { RecallFeedback } from "@/lib/learn/sessionResults";
import type { PendingSettlement } from "@/lib/contracts/reward-settlement";
import type { SettleOutcome } from "@/features/settlement";
import { subscribeSettlement } from "@/features/settlement";

export interface FinishedActivity {
  owner: string | null;
  activitySessionId: string;
  kind: "lesson" | "review";
  /** One entry per passage practised (a review session can cover several). */
  passages: ({ passagePath: string; ref: PassageRef } & RecallFeedback)[];
  durationMs: number;
  /** One outcome per settled activity session, in the order they finished. */
  outcomes: { activitySessionId: string; outcome: SettleOutcome }[];
}

let current: FinishedActivity | null = null;
let version = 0;
const listeners = new Set<() => void>();
let listening = false;

function publish(next: FinishedActivity | null) {
  current = next;
  version += 1;
  for (const l of listeners) l();
}

function listen() {
  if (listening) return;
  listening = true;
  subscribeSettlement((event) => {
    if (!current || (event.type !== "settled" && event.type !== "rejected")) return;
    const id = event.response.activitySessionId;
    if (!current.outcomes.some((o) => o.activitySessionId === id)) return;
    const outcome: SettleOutcome =
      event.type === "settled"
        ? { status: "settled", response: event.response, firstDelivery: event.firstDelivery }
        : { status: "rejected", response: event.response };
    publish({ ...current, outcomes: current.outcomes.map((o) => (o.activitySessionId === id ? { activitySessionId: id, outcome } : o)) });
  });
}

/** The outcome a just-finished activity starts with, until `settle()` answers. */
export function pendingOutcome(activitySessionId: string, activityType: "lesson" | "review", queuedAtUtc: string): PendingSettlement {
  return { status: "pending", activitySessionId: activitySessionId as ActivitySessionId, activityType, queuedAtUtc, attempts: 0 };
}

export function setFinishedActivity(activity: FinishedActivity) {
  listen();
  publish(activity);
}

/** Records the outcome `settle()` returned for one session of the current activity. */
export function setActivityOutcome(activitySessionId: string, outcome: SettleOutcome) {
  if (!current || !current.outcomes.some((o) => o.activitySessionId === activitySessionId)) return;
  // A later event may already have settled it; never go back to pending.
  const before = current.outcomes.find((o) => o.activitySessionId === activitySessionId)?.outcome;
  if (before && before.status !== "pending" && outcome.status === "pending") return;
  publish({
    ...current,
    outcomes: current.outcomes.map((o) => (o.activitySessionId === activitySessionId ? { activitySessionId, outcome } : o)),
  });
}

export function clearFinishedActivity() {
  publish(null);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function useFinishedActivity(): FinishedActivity | null {
  useSyncExternalStore(subscribe, () => version, () => version);
  return current;
}
