/**
 * Whether the account has a missed Scripture alarm today while today is still open. Both come from
 * the server. Anything unknown (offline, signed out, still loading) says nothing.
 */
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

import { useAuth } from "@/context/AuthContext";
import { fetchHomeState, subscribeSettlement } from "@/features/settlement";
import { missedToday } from "@/lib/alarm/missedToday";
import { supabase } from "@/lib/supabase";

export type MissedToday = { status: "loading" } | { status: "none" } | { status: "missed"; at: Date };

const DAY = 86_400_000;

export function useMissedToday(): MissedToday {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [state, setState] = useState<{ userId: string | null; value: MissedToday }>({ userId: null, value: { status: "loading" } });
  useFocusEffect(
    useCallback(() => {
      let live = true;
      const load = async () => {
        let value: MissedToday = { status: "none" };
        try {
          const home = userId ? await fetchHomeState() : null;
          if (home) {
            const noon = new Date(`${home.today.localDate}T12:00:00`).getTime();
            const { data, error } = await supabase
              .from("alarm_occurrences")
              .select("scheduled_for,outcome")
              .eq("user_id", userId as string)
              .gte("scheduled_for", new Date(noon - DAY).toISOString())
              .lte("scheduled_for", new Date(noon + DAY).toISOString());
            const at = error ? null : missedToday(data ?? [], { localDate: home.today.localDate, dayCounts: home.streak.status === "active_today" });
            if (at) value = { status: "missed", at };
          }
        } catch {
          // Nothing to say.
        }
        if (live) setState({ userId, value });
      };
      void load();
      const unsubscribe = subscribeSettlement((event) => {
        if (event.type === "settled") void load();
      });
      return () => {
        live = false;
        unsubscribe();
      };
    }, [userId]),
  );
  return state.userId === userId ? state.value : { status: "loading" };
}
