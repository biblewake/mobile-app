/**
 * The companion's name for any screen (Home, the flight return, onboarding):
 * `useCompanionName()` returns the name, or null before one is known, which
 * screens show as the default ("Dove").
 *
 * Read from `get_companion()` once per app run, cached on the device so it
 * shows at once and offline. A screen that saves a new name (A5's name step)
 * calls `setCompanionNameCache(name)` so every screen updates without a read.
 * The name is personal content: it is never logged or sent to analytics.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useSyncExternalStore } from "react";

import { resolveCompanionName } from "@/lib/companion/companionName";

import { loadCompanionName } from "./sources";

const NAME_KEY = "companion.name";

let name: string | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function set(next: string | null) {
  if (next === name) return;
  name = next;
  listeners.forEach((l) => l());
}

/** Update the name everywhere (after the name step saves it), and cache it. */
export function setCompanionNameCache(next: string | null): void {
  set(next);
  void (next ? AsyncStorage.setItem(NAME_KEY, next) : AsyncStorage.removeItem(NAME_KEY)).catch(() => undefined);
}

/** Read the cache, then the server. Safe to call often: one read per app run unless `force`. */
export function refreshCompanionName({ force = false } = {}): Promise<void> {
  if (loading && !force) return loading;
  loading = (async () => {
    try {
      const cached = await AsyncStorage.getItem(NAME_KEY);
      if (cached && name === null) set(cached);
    } catch {
      // No cache: keep what we have.
    }
    const server = await loadCompanionName();
    if (server !== undefined) setCompanionNameCache(resolveCompanionName(name, server));
  })();
  return loading;
}

/** The companion's name, or null (show the default). */
export function useCompanionName(): string | null {
  const value = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => name,
  );
  useEffect(() => {
    void refreshCompanionName();
  }, []);
  return value;
}
