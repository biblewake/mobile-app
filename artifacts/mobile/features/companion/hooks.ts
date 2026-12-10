import { useEffect, useMemo, useReducer, useSyncExternalStore } from "react";

import type { CompanionValues } from "@/lib/contracts/companion";
import type { FlightChip } from "@/lib/flight/homeFlight";

import {
  claimFlight,
  companionStore,
  currentFlightChip,
  refreshHomeState,
  sendCompanionEvent,
  startFlight,
  waitForCompanionOutput,
} from "./companionStore";

/** The companion's current view model values (what the dove shows). */
export function useCompanionValues(): CompanionValues {
  return useSyncExternalStore(companionStore.subscribe, () => companionStore.getState().machine.values);
}

export interface UseFlightResult {
  /** Null until the server's Home state has loaded (then Home shows no chip). */
  chip: FlightChip | null;
  energy: number | null;
  energyCap: number | null;
  returnsAtUtc: string | null;
  isPending: boolean;
  start: typeof startFlight;
  claim: typeof claimFlight;
  refresh: typeof refreshHomeState;
}

/**
 * The flight state for Home (the chip and the Next Step card). While the dove
 * is away, it re-renders when the flight comes back by server time.
 */
export function useFlight(): UseFlightResult {
  const snapshot = useSyncExternalStore(companionStore.subscribe, () => companionStore.getState().snapshot);
  const isPending = useSyncExternalStore(companionStore.subscribe, () => companionStore.getState().flightPending);
  const [tick, bump] = useReducer((n: number) => n + 1, 0);
  // Recomputed each render, and on the landing tick below; derived only from the store.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `tick` forces a fresh server-time read
  const chip = useMemo(() => currentFlightChip(), [snapshot, tick]);

  useEffect(() => {
    if (!snapshot || chip?.kind !== "inFlight") return;
    const serverNow = Date.parse(snapshot.home.serverNowUtc) + (Date.now() - snapshot.receivedAtDeviceMs);
    const wait = Math.max(0, Date.parse(chip.returnsAtUtc) - serverNow) + 250;
    const timer = setTimeout(bump, Math.min(wait, 2 ** 31 - 1));
    return () => clearTimeout(timer);
  }, [snapshot, chip]);

  return {
    chip,
    energy: snapshot?.home.energy ?? null,
    energyCap: snapshot?.home.energyCap ?? null,
    returnsAtUtc: chip?.kind === "inFlight" ? chip.returnsAtUtc : null,
    isPending,
    start: startFlight,
    claim: claimFlight,
    refresh: refreshHomeState,
  };
}

/** For screens outside Home (recital, results, alarm): send the contract's app events. */
export function useCompanionEvents() {
  return useMemo(() => ({ send: sendCompanionEvent, waitFor: waitForCompanionOutput }), []);
}
