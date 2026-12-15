/**
 * The pillars the user chose in onboarding (Wake, Memorize, Confess), kept
 * after the onboarding draft is cleared so Home can follow them: alarm setup
 * is suggested only to users who asked for Wake (Home priority), and later a
 * pillar they didn't choose is hidden, not shown as missed (§4.1).
 * Null until read, or for users who never chose (returning users): Home
 * treats that as all three.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useSyncExternalStore } from "react";

import { PILLARS, type Pillar } from "@/features/onboarding/draft";

const KEY = "@bible_wake_pillars";

let pillars: Pillar[] | null = null;
let loaded = false;
const listeners = new Set<() => void>();

function set(next: Pillar[] | null) {
  pillars = next;
  listeners.forEach((l) => l());
}

/** Saves the choice (onboarding's finish). */
export function saveChosenPillars(next: readonly Pillar[]): void {
  set([...next]);
  AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
}

/** Apply an edit only after storage accepts it. An older initial read cannot undo it. */
export async function editChosenPillars(next: readonly Pillar[]) {
  if (!next.length) return false;
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(next));
    set([...next]);
    return true;
  } catch {
    return false;
  }
}

async function load() {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (pillars === null && Array.isArray(parsed))
      set(parsed.filter((p): p is Pillar => PILLARS.includes(p as Pillar)));
  } catch {
    // Unknown: Home treats it as all three.
  }
}

export function useChosenPillars(): Pillar[] | null {
  const value = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => pillars,
    () => pillars,
  );
  useEffect(() => {
    void load();
  }, []);
  return value;
}
