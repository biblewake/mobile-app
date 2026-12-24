/**
 * Hands a finished alarm recital to the result screen, which opens after the alarm screen has
 * closed. In memory only, because session ids stay out of URLs. A late answer from the server or
 * the sync queue replaces the pending one, so the screen moves on by itself.
 */
import { useSyncExternalStore } from "react";

import { subscribeSettlement, type SettleOutcome } from "@/features/settlement";
import type { WakeResult } from "@/lib/alarm/wakeResult";

let current: WakeResult | null = null;
let listening = false;
const listeners = new Set<() => void>();

function publish(next: WakeResult | null) {
  current = next;
  for (const listener of listeners) listener();
}

function setOutcome(activitySessionId: string, outcome: SettleOutcome) {
  if (!current || current.activitySessionId !== activitySessionId) return;
  // Never back from the server's answer to "waiting".
  if (outcome.status === "pending" && current.outcome && current.outcome.status !== "pending") return;
  publish({ ...current, outcome });
}

/** Keeps the result and follows its settlement. Never throws and never waits. */
export function setWakeResult(result: WakeResult, settlement: Promise<SettleOutcome> | null) {
  if (!listening) {
    listening = true;
    subscribeSettlement((event) => {
      if (event.type === "settled") setOutcome(event.response.activitySessionId, { status: "settled", response: event.response, firstDelivery: event.firstDelivery });
      if (event.type === "rejected") setOutcome(event.response.activitySessionId, { status: "rejected", response: event.response });
    });
  }
  publish(result);
  const id = result.activitySessionId;
  if (id) settlement?.then((outcome) => setOutcome(id, outcome), () => {}); // The queue keeps it and retries.
}

export function clearWakeResult() {
  publish(null);
}

export function useWakeResult(): WakeResult | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => current,
    () => current,
  );
}
