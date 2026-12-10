/**
 * The dove reacts to settled activities (QA-12): listens to the settlement
 * queue and sends the companion events `lib/companion/settlementReactions.ts`
 * plans. Started once from the root layout, next to useSettlementSync().
 *
 * Off the alarm's critical path: it only subscribes, and a reaction is a
 * state update on the companion store (the ringing screen draws a still
 * image and never waits on the companion).
 */
import { useEffect } from "react";

import { subscribeSettlement } from "@/features/settlement";
import { pendingReactions, settledReactions, type CompanionReaction } from "@/lib/companion/settlementReactions";

import { sendCompanionEvent } from "./companionStore";

/** Sessions already given a "saved, syncing" reaction this launch. */
const notifiedPending = new Set<string>();
let stop: (() => void) | null = null;

function send(reactions: readonly CompanionReaction[]) {
  for (const [event, payload] of reactions) {
    try {
      sendCompanionEvent(event, payload as never);
    } catch {
      // A reaction is decoration: never let it break the app.
    }
  }
}

/** Idempotent; returns a stop function. */
export function startSettlementReactions(): () => void {
  if (stop) return stop;
  const unsubscribe = subscribeSettlement((event) => {
    if (event.type === "settled") {
      send(settledReactions(event));
    } else if (event.type === "pending") {
      const { reactions, newlyNotified } = pendingReactions(event.pending, notifiedPending);
      for (const id of newlyNotified) notifiedPending.add(id);
      send(reactions);
    }
  });
  stop = () => {
    unsubscribe();
    stop = null;
  };
  return stop;
}

/** Mount once near the root. */
export function useSettlementReactions(): void {
  useEffect(() => startSettlementReactions(), []);
}
