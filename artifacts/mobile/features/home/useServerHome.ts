/** Account-scoped Home progress. Only display server-settled data. */
import { useFocusEffect } from "expo-router";
import { useCallback, useReducer, useState } from "react";
import { AppState } from "react-native";

import { useAuth } from "@/context/AuthContext";
import { loadCompanionName } from "@/features/companion/sources";
import { fetchHomeState, subscribeSettlement } from "@/features/settlement";
import type { HomeState } from "@/lib/contracts/reward-settlement";
import { homeWeekDates } from "@/lib/home/homeV2";
import { supabase } from "@/lib/supabase";

export type ServerHomeStatus = "loading" | "ready" | "signedOut" | "unavailable";

export interface ServerHomeState {
  home: HomeState | null;
  companionName: string | null;
  /** Scripture-active local dates in this Monday-first week, or null when unknown. */
  weekActive: ReadonlySet<string> | null;
  status: ServerHomeStatus;
  retry: () => void;
}

type Snapshot = Omit<ServerHomeState, "retry"> & { userId: string | null };

const INITIAL: Snapshot = { userId: null, home: null, companionName: null, weekActive: null, status: "loading" };

export function useServerHomeState(): ServerHomeState {
  const { user, isLoading } = useAuth();
  const userId = user?.id;
  const [snap, setSnap] = useState(INITIAL);
  const [refresh, retry] = useReducer((n: number) => n + 1, 0);

  useFocusEffect(useCallback(() => {
    if (!userId || isLoading) {
      setSnap(INITIAL);
      return;
    }
    let active = true;
    const failed = () => {
      if (active) setSnap({ ...INITIAL, userId, status: "unavailable" });
    };
    setSnap(prev => prev.userId === userId && prev.home ? prev : INITIAL);
    void (async () => {
      const home = await fetchHomeState();
      if (!active) return;
      if (!home) return failed();
      setSnap({ userId, home, companionName: null, weekActive: null, status: "ready" });
      // The shared display-name cache is device-wide. Scope the deck label
      // to the current session just like the streak and goals.
      void loadCompanionName().then(name => {
        if (active && name) setSnap(prev => prev.userId === userId ? { ...prev, companionName: name } : prev);
      }).catch(() => undefined);

      // Use the server's local day for the week boundary, including when travelling.
      const week = homeWeekDates(new Date(home.today.localDate + "T12:00:00"));
      const { data, error } = await supabase
        .from("user_daily_activity")
        .select("local_date")
        .eq("user_id", userId)
        .gte("local_date", week[0])
        .lte("local_date", week[6]);
      if (active && !error && data) {
        const weekActive = new Set<string>(data.map(row => row.local_date));
        setSnap(prev => prev.userId === userId ? { ...prev, weekActive } : prev);
      }
    })().catch(failed);
    const unsubscribe = subscribeSettlement(event => {
      if (event.type === "settled") retry();
    });
    const listener = AppState.addEventListener("change", state => {
      if (state === "active") retry();
    });
    return () => {
      active = false;
      unsubscribe();
      listener.remove();
    };
  }, [isLoading, userId, refresh]));

  // Hide the previous account immediately, before effects have run.
  if (isLoading) return { ...INITIAL, retry };
  if (!userId) return { ...INITIAL, status: "signedOut", retry };
  return { ...(snap.userId === userId ? snap : INITIAL), retry };
}

export function useServerHome(): HomeState | null {
  return useServerHomeState().home;
}
