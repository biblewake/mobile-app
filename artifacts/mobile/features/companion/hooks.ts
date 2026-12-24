import { useMemo, useSyncExternalStore } from "react";

import type { CompanionValues } from "@/lib/contracts/companion";

import { companionStore, sendCompanionEvent, waitForCompanionOutput } from "./companionStore";

/** The companion's current view model values (what the dove shows). */
export function useCompanionValues(): CompanionValues {
  return useSyncExternalStore(companionStore.subscribe, () => companionStore.getState().machine.values);
}

/** For screens (recital, results, alarm): send the contract's app events. */
export function useCompanionEvents() {
  return useMemo(() => ({ send: sendCompanionEvent, waitFor: waitForCompanionOutput }), []);
}
