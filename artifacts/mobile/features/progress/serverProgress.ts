/**
 * The user's streak and Insights, read from the server (QA-03). Settlement is
 * the only writer of streaks and stats (streak contract rule 1); the client
 * reads:
 * - `get_streak()`: the StreakState as of now in the user's time zone
 * - `user_daily_activity`: this week's Scripture-active days, for the week row
 * - `alarm_insight_summary`: scheduled alarms, recital attempts and passes,
 *   with the rate bounded to 0..1
 * Signed out or offline, each read is null: screens show nothing rather than
 * a local guess (design principle 5).
 */
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";

import { subscribeSettlement } from "@/features/settlement";
import { STREAK_FUNCTIONS, type StreakState } from "@/lib/contracts/streak-rules";
import { initialProgressState, nextProgressState, type ProgressState, type ProgressStatus } from "@/lib/progress/serverState";
import { activeDayIndices, weekDates } from "@/lib/progress/week";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

export interface AlarmInsights {
  scheduledOccurrences: number;
  recitalAttempts: number;
  recitalsPassed: number;
  /** 0..1, or null before the first recital attempt. */
  recitalSuccessRate: number | null;
}

export interface ServerProgress {
  streak: StreakState | null;
  /** Day indices (0 = Sunday) of this week with Scripture activity. Null when unknown. */
  weekActiveDays: number[] | null;
  insights: AlarmInsights | null;
}

async function signedIn(): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  const { data } = await supabase.auth.getSession();
  return !!data.session;
}

export async function fetchStreak(): Promise<StreakState | null> {
  if (!(await signedIn())) return null;
  try {
    const { data, error } = await supabase.rpc(STREAK_FUNCTIONS.getStreak);
    return error || !data ? null : (data as unknown as StreakState);
  } catch {
    return null;
  }
}

/** This week's Scripture-active days as day indices, from the server's active-day rows. */
export async function fetchWeekActiveDays(today = new Date()): Promise<number[] | null> {
  if (!(await signedIn())) return null;
  const week = weekDates(today);
  try {
    const { data, error } = await supabase
      .from("user_daily_activity")
      .select("local_date")
      .gte("local_date", week[0])
      .lte("local_date", week[6]);
    if (error || !data) return null;
    return activeDayIndices(
      data.map((row) => row.local_date),
      today,
    );
  } catch {
    return null;
  }
}

export async function fetchAlarmInsights(): Promise<AlarmInsights | null> {
  if (!(await signedIn())) return null;
  try {
    const { data, error } = await supabase.from("alarm_insight_summary").select("*").maybeSingle();
    if (error) return null;
    // No row yet: no scheduled alarm has rung. That is zero, not unknown.
    if (!data) return { scheduledOccurrences: 0, recitalAttempts: 0, recitalsPassed: 0, recitalSuccessRate: null };
    return {
      scheduledOccurrences: data.scheduled_occurrences ?? 0,
      recitalAttempts: data.recital_attempts ?? 0,
      recitalsPassed: data.recitals_passed ?? 0,
      recitalSuccessRate: data.recital_success_rate,
    };
  } catch {
    return null;
  }
}

/**
 * The server's streak, week row and Insights for Me → Progress. Loads on focus,
 * when a settlement lands, and when the signed-in user changes. A failed
 * refresh keeps the last good values for the same user only; sign-out or an
 * account switch clears them (lib/progress/serverState.ts). `status` tells
 * "signed in but offline on first load" (offer `retry`) from "signed out".
 */
export function useServerProgress(): ServerProgress & { loaded: boolean; status: ProgressStatus; retry: () => void } {
  const [state, setState] = useState<ProgressState<StreakState, number[], AlarmInsights>>(initialProgressState);

  const load = useCallback(() => {
    let active = true;
    (async () => {
      const { data } = isSupabaseConfigured ? await supabase.auth.getSession() : { data: { session: null } };
      const userId = data.session?.user.id ?? null;
      const [streak, weekActiveDays, insights] = userId
        ? await Promise.all([fetchStreak(), fetchWeekActiveDays(), fetchAlarmInsights()])
        : [null, null, null];
      if (active) setState((prev) => nextProgressState(prev, userId, { streak, weekActiveDays, insights }));
    })().catch(() => {
      if (active) setState((prev) => (prev.status === "loading" ? { ...prev, status: "unavailable" } : prev));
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

  // Sign-out or an account switch: never show the previous person's numbers.
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") setState((prev) => nextProgressState(prev, null, { streak: null, weekActiveDays: null, insights: null }));
      else if (event === "SIGNED_IN" || event === "USER_UPDATED") load();
    });
    return () => data.subscription.unsubscribe();
  }, [load]);

  const { streak, weekActiveDays, insights, status } = state;
  return { streak, weekActiveDays, insights, status, loaded: status !== "loading", retry: () => void load() };
}
