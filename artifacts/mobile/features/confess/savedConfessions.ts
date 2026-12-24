/**
 * Saved confessions: a private bookmark list on the server (migration 029), with the last copy kept
 * per account for reading offline. Saving and removing need a connection, so nothing looks saved
 * when it isn't. If the server doesn't have the table, the whole feature stays hidden (`missing`).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "expo-router";
import { useCallback, useReducer, useState } from "react";

import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/lib/supabase";

const key = (userId: string) => `@bible_wake_saved_confessions_v1:${userId}`;
/** Postgres "undefined table" and PostgREST "not in the schema cache". */
const NO_TABLE = ["42P01", "PGRST205"];

type Status = "loading" | "guest" | "missing" | "unavailable" | "ready";

async function keep(userId: string, paths: readonly string[]) {
  await AsyncStorage.setItem(key(userId), JSON.stringify(paths)).catch(() => {});
}

async function kept(userId: string): Promise<string[] | null> {
  try {
    const value: unknown = JSON.parse((await AsyncStorage.getItem(key(userId))) ?? "null");
    return Array.isArray(value) ? value.filter((p): p is string => typeof p === "string") : null;
  } catch {
    return null;
  }
}

export function useSavedConfessions() {
  const { isLoading, user } = useAuth();
  const id = user?.id;
  const [refresh, retry] = useReducer((n: number) => n + 1, 0);
  const [snapshot, setSnapshot] = useState<{ owner: string | undefined; status: Status; paths: string[] } | null>(null);

  useFocusEffect(useCallback(() => {
    if (isLoading) return;
    let active = true;
    const show = (status: Status, paths: string[] = []) => { if (active) setSnapshot({ owner: id, status, paths }); };
    void (async () => {
      if (!id) return show("guest");
      const copy = await kept(id);
      if (copy) show("ready", copy);
      const { data, error } = await supabase.from("saved_confessions")
        .select("passage_path").eq("user_id", id).order("saved_at", { ascending: false });
      if (error && NO_TABLE.includes(error.code)) return show("missing");
      if (error || !data) return copy ? undefined : show("unavailable");
      const paths = data.map((row) => row.passage_path as string);
      if (active) await keep(id, paths);
      show("ready", paths);
    })().catch(() => show("unavailable"));
    return () => { active = false; };
    // `refresh` re-runs the effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isLoading, refresh]));

  const current = !isLoading && snapshot && snapshot.owner === id ? snapshot : null;

  /** Resolves true once the server has it. */
  const setSaved = async (path: string, saved: boolean): Promise<boolean> => {
    if (!id) return false;
    try {
      const table = supabase.from("saved_confessions");
      const { error } = saved
        ? await table.upsert({ user_id: id, passage_path: path }, { onConflict: "user_id,passage_path", ignoreDuplicates: true })
        : await table.delete().eq("user_id", id).eq("passage_path", path);
      if (error) return false;
      const rest = ((await kept(id)) ?? current?.paths ?? []).filter((p) => p !== path);
      const paths = saved ? [path, ...rest] : rest;
      await keep(id, paths);
      setSnapshot((s) => (s && s.owner === id ? { ...s, status: "ready", paths } : s));
      return true;
    } catch {
      return false;
    }
  };

  return { status: current?.status ?? ("loading" as Status), paths: current?.paths ?? [], setSaved, retry };
}
