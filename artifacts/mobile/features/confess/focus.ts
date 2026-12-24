/** The daily focus. Kept on this device only, per account: it changes suggestions, nothing else. */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

import { useAuth } from "@/context/AuthContext";
import { chooseFocus, focusOn, parseFocus, type ConfessionTheme, type Focus } from "@/lib/learn/confessionThemes";

const key = (owner: string) => `@bible_wake_confess_focus_v1:${owner}`;

export function useConfessFocus() {
  const { isLoading, user } = useAuth();
  const owner = user?.id ?? "guest";
  const [state, setState] = useState<{ owner: string; focus: Focus | null } | null>(null);
  useFocusEffect(useCallback(() => {
    if (isLoading) return;
    let active = true;
    void AsyncStorage.getItem(key(owner)).catch(() => null).then((raw) => {
      if (active) setState({ owner, focus: parseFocus(raw) });
    });
    return () => { active = false; };
  }, [owner, isLoading]));
  const loaded = state?.owner === owner;
  const focus = loaded ? state.focus : null;
  return {
    loaded,
    /** The focus for a date's suggested session. */
    on: (date: string) => focusOn(focus, date),
    /** The latest choice, which may start tomorrow. */
    planned: focus?.theme ?? null,
    choose: async (theme: ConfessionTheme | null, date: string, started: boolean) => {
      const next = chooseFocus(focus, theme, date, started);
      setState({ owner, focus: next });
      await AsyncStorage.setItem(key(owner), JSON.stringify(next)).catch(() => {});
    },
  };
}
