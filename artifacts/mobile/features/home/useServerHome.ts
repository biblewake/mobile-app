/**
 * The server's Home state for Home's streak pill and "Scripture done today"
 * (BW-G2-07). Read through the settlement client's `fetchHomeState()`: the
 * server clock and the server's streak, never a local guess (reward
 * settlement contract rule 6).
 *
 * Loads when Home gains focus and again whenever a settlement lands, so a
 * lesson or recital finished elsewhere shows on return. Null before the first
 * load, and when signed out or offline: Home then shows nothing rather than a
 * made-up number.
 */
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";

import { fetchHomeState, subscribeSettlement } from "@/features/settlement";
import type { HomeState } from "@/lib/contracts/reward-settlement";

export function useServerHome(): HomeState | null {
  const [home, setHome] = useState<HomeState | null>(null);

  const load = useCallback(() => {
    let active = true;
    fetchHomeState()
      .then((state) => {
        // Keep the last good state if a refresh fails (offline): stale beats blank.
        if (active && state) setHome(state);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useFocusEffect(load);

  useEffect(
    () =>
      subscribeSettlement((event) => {
        if (event.type === "settled") load();
      }),
    [load],
  );

  return home;
}
