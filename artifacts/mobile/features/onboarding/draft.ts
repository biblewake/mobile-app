/**
 * What the user has chosen so far in onboarding (BW-G2-07). Kept on the
 * device so a user who leaves mid-way resumes where they were. The server
 * gets the parts it owns at the finish: the dove's name through
 * `set_companion_name`, the alarm through the alarm store.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

export type Pillar = "wake" | "memorize" | "confess";
export const PILLARS: readonly Pillar[] = ["wake", "memorize", "confess"];

export interface OnboardingDraft {
  pillars: Pillar[];
  companionName: string | null;
  /** Optional; null when skipped. */
  userName: string | null;
}

const KEY = "@bible_wake_onboarding_v2";
const EMPTY: OnboardingDraft = { pillars: [...PILLARS], companionName: null, userName: null };

let draft: OnboardingDraft = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

/** Reads the saved draft once per launch. Never throws: a broken draft starts over. */
export async function loadOnboardingDraft(): Promise<OnboardingDraft> {
  if (loaded) return draft;
  loaded = true;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<OnboardingDraft>;
      draft = {
        pillars: Array.isArray(parsed.pillars) ? parsed.pillars.filter((p): p is Pillar => PILLARS.includes(p as Pillar)) : EMPTY.pillars,
        companionName: typeof parsed.companionName === "string" ? parsed.companionName : null,
        userName: typeof parsed.userName === "string" ? parsed.userName : null,
      };
      emit();
    }
  } catch {
    draft = EMPTY;
  }
  return draft;
}

export function updateOnboardingDraft(patch: Partial<OnboardingDraft>) {
  draft = { ...draft, ...patch };
  emit();
  AsyncStorage.setItem(KEY, JSON.stringify(draft)).catch(() => {});
}

/** Clears the draft once onboarding is finished. */
export function clearOnboardingDraft() {
  draft = EMPTY;
  emit();
  AsyncStorage.removeItem(KEY).catch(() => {});
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!loaded) void loadOnboardingDraft();
  return () => {
    listeners.delete(listener);
  };
}

export function useOnboardingDraft(): OnboardingDraft {
  return useSyncExternalStore(subscribe, () => draft, () => draft);
}
