/** Today's confessions for the Confess tab and session: the server's rows, the kept copy and the queue. */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "expo-router";
import { useCallback, useReducer, useState } from "react";
import { AppState } from "react-native";

import { useAuth } from "@/context/AuthContext";
import { fetchHomeState, pendingRequests, subscribeSettlement } from "@/features/settlement";
import type { SettledResponse } from "@/lib/contracts/reward-settlement";
import { addConfirmed, deviceDate, parseConfessDay, waitingConfessions, type ConfessDay } from "@/lib/learn/confessionDay";
import { settledConfessions } from "@/lib/learn/dailyConfessions";
import { supabase } from "@/lib/supabase";

const key = (userId: string) => `@bible_wake_confess_day_v1:${userId}`;

/** Keeps a settled confession, so the tab shows it at once and an offline restart remembers it. */
export async function rememberConfirmed(userId: string, path: string, response: SettledResponse): Promise<void> {
  try {
    const day = parseConfessDay(await AsyncStorage.getItem(key(userId)), response.localDate);
    const dayActive = response.streak.lastActiveLocalDate === response.localDate;
    await AsyncStorage.setItem(key(userId), JSON.stringify(addConfirmed(day, { localDate: response.localDate, path, dayActive })));
  } catch {
    // Only a copy: the server still has it.
  }
}

/** Passages finished today and still queued on this device. */
export async function loadWaiting(date = deviceDate(new Date())): Promise<Set<string>> {
  return waitingConfessions(await pendingRequests().catch(() => []), date);
}

/** get_learning_history excludes confessions. Read only our own settled passage paths for today. */
async function readServerDay(userId: string): Promise<ConfessDay | null> {
  const home = await fetchHomeState();
  if (!home) return null;
  const date = home.today.localDate;
  const { data, error, count } = await supabase.from("activity_settlements")
    .select("local_date,passage_path", { count: "exact" })
    .eq("user_id", userId)
    .eq("activity_type", "confession")
    .eq("request->>completed", "true")
    .eq("local_date", date);
  // Never count a partial page as the whole day.
  if (error || !data || count !== data.length) return null;
  const day = { date, paths: [...settledConfessions(data, date).paths], dayActive: home.streak.lastActiveLocalDate === date };
  await AsyncStorage.setItem(key(userId), JSON.stringify(day)).catch(() => {});
  return day;
}

type Status = "loading" | "guest" | "ready" | "unavailable";
interface Snapshot { owner: string; status: Status; day: ConfessDay | null; date: string; waiting: ReadonlySet<string> }

/** Refreshes on focus, foreground, midnight and every settlement. Keeps what it has while it does. */
export function useConfessDay() {
  const { isLoading, user } = useAuth();
  const id = user?.id;
  const owner = id ?? "guest";
  const [refresh, retry] = useReducer((n: number) => n + 1, 0);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  useFocusEffect(useCallback(() => {
    if (isLoading) return;
    let active = true;
    const now = new Date();
    const today = deviceDate(now);
    const show = (next: Omit<Snapshot, "owner">) => { if (active) setSnapshot({ owner, ...next }); };
    void (async () => {
      const waiting = await loadWaiting(today);
      if (!id) return show({ status: "guest", day: null, date: today, waiting });
      const kept = parseConfessDay(await AsyncStorage.getItem(key(id)).catch(() => null), today);
      if (kept) show({ status: "ready", day: kept, date: today, waiting });
      const day = await readServerDay(id).catch(() => null);
      if (day) show({ status: "ready", day, date: day.date, waiting: day.date === today ? waiting : await loadWaiting(day.date) });
      else if (!kept) show({ status: "unavailable", day: null, date: today, waiting });
    })();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const clock = setTimeout(retry, midnight.getTime() - now.getTime() + 1000);
    const foreground = AppState.addEventListener("change", (state) => { if (state === "active") retry(); });
    const unsubscribe = subscribeSettlement((event) => { if (event.type !== "pending") retry(); });
    return () => {
      active = false;
      clearTimeout(clock);
      foreground.remove();
      unsubscribe();
    };
    // `refresh` re-runs the effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, owner, isLoading, refresh]));

  const current = !isLoading && snapshot?.owner === owner ? snapshot : null;
  return {
    status: current?.status ?? ("loading" as Status),
    date: current?.date ?? deviceDate(new Date()),
    confirmed: current?.day ? new Set(current.day.paths) : null,
    dayActive: current?.day?.dayActive === true,
    waiting: current?.waiting ?? (new Set<string>() as ReadonlySet<string>),
    retry,
  };
}
