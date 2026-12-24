/** Account-scoped Home progress. Only display server-settled data. */
import { useFocusEffect } from "expo-router";
import { useCallback, useReducer, useState } from "react";
import { AppState } from "react-native";

import { useAuth } from "@/context/AuthContext";
import { loadCompanionName } from "@/features/companion/sources";
import { fetchHomeState, pendingSettlements, subscribeSettlement } from "@/features/settlement";
import type { HomeState } from "@/lib/contracts/reward-settlement";
import { homeWeekDates } from "@/lib/home/homeV2";
import { alarmMissed, countDone, type DoneToday } from "@/lib/home/homeV3";
import { localDateOf } from "@/lib/learn/reviewQueue";
import { supabase } from "@/lib/supabase";

import { restoreWeeklyGoal } from "./weeklyGoal";

export type ServerHomeStatus = "loading" | "ready" | "signedOut" | "unavailable";

export interface ServerHomeState {
  home: HomeState | null;
  companionName: string | null;
  /** Scripture-active local dates in this Monday-first week, or null when unknown. */
  weekActive: ReadonlySet<string> | null;
  /** What was completed today and whether today's Scripture alarm was missed; null while unknown. */
  detail: { done: DoneToday; missed: boolean } | null;
  /** Finished on this device and still waiting for the server. */
  syncing: boolean;
  status: ServerHomeStatus;
  retry: () => void;
}

type Snapshot = Omit<ServerHomeState, "retry"> & { userId: string | null };

const INITIAL: Snapshot = { userId: null, home: null, companionName: null, weekActive: null, detail: null, syncing: false, status: "loading" };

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
      const syncing = (await pendingSettlements().catch(() => [])).length > 0;
      if (!active) return;
      setSnap({ ...INITIAL, userId, home, syncing, status: "ready" });
      // A goal chosen in onboarding that couldn't be saved then.
      void restoreWeeklyGoal(userId, home.weeklyGoal).then(changed => { if (active && changed) retry(); });
      // The shared display-name cache is device-wide. Scope the deck label
      // to the current session just like the streak and goals.
      void loadCompanionName().then(name => {
        if (active && name) setSnap(prev => prev.userId === userId ? { ...prev, companionName: name } : prev);
      }).catch(() => undefined);

      // Use the server's local day for the week boundary, including when travelling.
      const week = homeWeekDates(new Date(home.today.localDate + "T12:00:00"));
      const noon = new Date(home.today.localDate + "T12:00:00").getTime();
      const [{ data, error }, settled, occurrences] = await Promise.all([
        supabase
          .from("user_daily_activity")
          .select("local_date")
          .eq("user_id", userId)
          .gte("local_date", week[0])
          .lte("local_date", week[6]),
        supabase
          .from("activity_settlements")
          .select("activity_type,passage_path")
          .eq("user_id", userId)
          .eq("local_date", home.today.localDate)
          .eq("request->>completed", "true"),
        supabase
          .from("alarm_occurrences")
          .select("scheduled_for,outcome")
          .eq("user_id", userId)
          .gte("scheduled_for", new Date(noon - 86_400_000).toISOString())
          .lte("scheduled_for", new Date(noon + 86_400_000).toISOString()),
      ]);
      if (active && !settled.error && settled.data && !occurrences.error && occurrences.data) {
        const detail = {
          done: countDone(settled.data),
          missed: alarmMissed(occurrences.data, home.today.localDate, localDateOf),
        };
        setSnap(prev => prev.userId === userId ? { ...prev, detail } : prev);
      }
      if (active && !error && data) {
        const weekActive = new Set<string>(data.map(row => row.local_date));
        setSnap(prev => prev.userId === userId ? { ...prev, weekActive } : prev);
      }
    })().catch(failed);
    const unsubscribe = subscribeSettlement(event => {
      if (event.type === "settled") retry();
      else if (event.type === "pending") {
        const syncing = event.pending.length > 0;
        setSnap(prev => prev.userId === userId ? { ...prev, syncing } : prev);
      }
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
