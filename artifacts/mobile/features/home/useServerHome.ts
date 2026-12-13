/**
 * The server's Home state (BW-G2-07, G3.5 Home V2). Read through the
 * settlement client's `fetchHomeState()`: the server clock, streak, today's
 * pillars and the Journey, never a local guess (reward settlement contract
 * rule 6). Plus this week's Scripture-active dates for the week tracker.
 *
 * Loads when Home gains focus, whenever a settlement lands, and when the
 * signed-in user changes. A failed refresh keeps the last good state for the
 * same user only (sign-out or an account switch clears it). `status` tells
 * loading, signed out and "signed in but unavailable" apart, so Home can
 * show the right state rather than a made-up number.
 */
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";

import { fetchHomeState, subscribeSettlement } from "@/features/settlement";
import type { HomeState } from "@/lib/contracts/reward-settlement";
import { homeWeekDates } from "@/lib/home/homeV2";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

export type ServerHomeStatus = "loading" | "ready" | "signedOut" | "unavailable";

export interface ServerHomeState {
  home: HomeState | null;
  /** Scripture-active local dates in this Monday-first week, or null when unknown. */
  weekActive: ReadonlySet<string> | null;
  status: ServerHomeStatus;
  retry: () => void;
}

/** This week's Scripture-active dates from `user_daily_activity` (RLS: own rows), or null. */
async function fetchWeekActive(week: readonly string[]): Promise<Set<string> | null> {
  try {
    const { data, error } = await supabase
      .from("user_daily_activity")
      .select("local_date")
      .gte("local_date", week[0])
      .lte("local_date", week[6]);
    if (error || !data) return null;
    return new Set(data.map((row) => row.local_date));
  } catch {
    return null;
  }
}

interface Snapshot {
  userId: string | null;
  home: HomeState | null;
  weekActive: ReadonlySet<string> | null;
  status: ServerHomeStatus;
}

const INITIAL: Snapshot = { userId: null, home: null, weekActive: null, status: "loading" };

export function useServerHomeState(): ServerHomeState {
  const [snap, setSnap] = useState<Snapshot>(INITIAL);

  const load = useCallback(() => {
    let active = true;
    (async () => {
      const { data } = isSupabaseConfigured ? await supabase.auth.getSession() : { data: { session: null } };
      const userId = data.session?.user.id ?? null;
      if (!userId) {
        if (active) setSnap({ userId: null, home: null, weekActive: null, status: "signedOut" });
        return;
      }
      const [home, weekActive] = await Promise.all([fetchHomeState(), fetchWeekActive(homeWeekDates(new Date()))]);
      if (!active) return;
      setSnap((prev) => {
        const same = prev.userId === userId;
        const nextHome = home ?? (same ? prev.home : null);
        return {
          userId,
          home: nextHome,
          weekActive: weekActive ?? (same ? prev.weekActive : null),
          status: nextHome ? "ready" : "unavailable",
        };
      });
    })().catch(() => {
      if (active) setSnap((prev) => (prev.home ? prev : { ...prev, status: "unavailable" }));
    });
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

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") setSnap({ userId: null, home: null, weekActive: null, status: "signedOut" });
      else if (event === "SIGNED_IN" || event === "USER_UPDATED") load();
    });
    return () => data.subscription.unsubscribe();
  }, [load]);

  return { home: snap.home, weekActive: snap.weekActive, status: snap.status, retry: () => void load() };
}

/** The Home state alone, or null (the Journey pathway reads this). */
export function useServerHome(): HomeState | null {
  return useServerHomeState().home;
}
