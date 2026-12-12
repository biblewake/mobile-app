/**
 * The user's Journey from the server (`get_journey()`, settlement 1.8.0, D-031).
 *
 * Progress comes only from the server (redesign rule 4). The last good answer is
 * kept on the device, per user, so the Journey still shows offline, marked as
 * possibly out of date; with nothing saved, the screen says it's offline. Reloads
 * when the screen gains focus and whenever a settlement lands.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

import { subscribeSettlement } from "@/features/settlement";
import { JOURNEY_FUNCTIONS, type JourneyState } from "@/lib/contracts/reward-settlement";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

const CACHE_KEY = "journey.lastState.v1";

export type JourneyStatus = "loading" | "ready" | "offline" | "signedOut" | "error";

export interface JourneyResult {
  status: JourneyStatus;
  /** The server's Journey, or the last saved one while offline. */
  journey: JourneyState | null;
  /** True when `journey` is the saved copy (the latest read failed). */
  stale: boolean;
  reload: () => void;
}

type Fetched = { kind: "ok"; userId: string; journey: JourneyState } | { kind: "signedOut" } | { kind: "offline"; userId: string | null } | { kind: "error"; userId: string | null };

async function fetchFromServer(): Promise<Fetched> {
  if (!isSupabaseConfigured) return { kind: "signedOut" };
  let userId: string | null = null;
  try {
    const { data } = await supabase.auth.getSession();
    userId = data.session?.user.id ?? null;
    if (!userId) return { kind: "signedOut" };
    const { data: journey, error } = await supabase.rpc(JOURNEY_FUNCTIONS.getJourney);
    if (error) {
      // PostgREST answered: a server-side problem. No code: the request never got there.
      return error.code ? { kind: "error", userId } : { kind: "offline", userId };
    }
    if (!journey) return { kind: "error", userId };
    return { kind: "ok", userId, journey: journey as JourneyState };
  } catch {
    return { kind: "offline", userId };
  }
}

let source: () => Promise<Fetched> = fetchFromServer;

/** Development only: answer with a fake (the /dev/journey states); no argument restores the server. */
export function setJourneySource(fake?: () => Promise<Fetched>): void {
  source = fake ?? fetchFromServer;
}
export type JourneyFetch = Fetched;

async function readCache(userId: string | null): Promise<JourneyState | null> {
  if (!userId) return null;
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { userId?: string; journey?: JourneyState };
    return saved.userId === userId && saved.journey ? saved.journey : null;
  } catch {
    return null;
  }
}

export function useJourney(): JourneyResult {
  const [result, setResult] = useState<Omit<JourneyResult, "reload">>({ status: "loading", journey: null, stale: false });
  const generation = useRef(0);

  const load = useCallback(() => {
    const mine = ++generation.current;
    void (async () => {
      const fetched = await source();
      if (mine !== generation.current) return;
      if (fetched.kind === "ok") {
        setResult({ status: "ready", journey: fetched.journey, stale: false });
        void AsyncStorage.setItem(CACHE_KEY, JSON.stringify({ userId: fetched.userId, journey: fetched.journey })).catch(() => {});
        return;
      }
      if (fetched.kind === "signedOut") {
        setResult({ status: "signedOut", journey: null, stale: false });
        return;
      }
      const saved = await readCache(fetched.userId);
      if (mine !== generation.current) return;
      setResult((prev) => {
        const journey = prev.journey ?? saved;
        return journey ? { status: "ready", journey, stale: true } : { status: fetched.kind, journey: null, stale: false };
      });
    })();
  }, []);

  useFocusEffect(load);
  useEffect(() => subscribeSettlement((e) => e.type === "settled" && load()), [load]);

  const reload = useCallback(() => {
    setResult((prev) => (prev.journey ? prev : { status: "loading", journey: null, stale: false }));
    load();
  }, [load]);

  return { ...result, reload };
}
