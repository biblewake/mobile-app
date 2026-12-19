/**
 * What the user has chosen so far in onboarding (BW-G2-07). Kept on the
 * device so a user who leaves mid-way resumes where they were. The server
 * gets the parts it owns at the finish: the dove's name through
 * `set_companion_name`, the alarm through the alarm store.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

import { resumeJourney, type Journey } from "@/lib/onboarding/journey";
import { validAlarm, type AlarmDraft } from "@/lib/alarm/onboarding";

export type Pillar = "wake" | "memorize" | "confess";
export const PILLARS: readonly Pillar[] = ["wake", "memorize", "confess"];

export { DEFAULT_ALARM, onboardingAlarmSettings, type AlarmDraft } from "@/lib/alarm/onboarding";

export interface OnboardingDraft {
  journey?: Journey;
  /** Resume a guest upgrade without storing any credentials. */
  pendingUpgrade?: string;
  pillars: Pillar[];
  companionName: string | null;
  /** Device clock when the name was chosen (set_companion_name's chosenAtUtc). */
  companionNameChosenAtUtc: string | null;
  /** Optional; null when skipped. */
  userName: string | null;
  /** The alarm to create at the finish; null when the user chose "Not now". */
  alarm: AlarmDraft | null;
  /** Signed in with an existing account: the short version, and alarms are never reset. */
  returning: boolean;
  /** The step the user last saw, so a relaunch resumes there (a screen id from ONBOARDING_STEPS). */
  lastStep: string | null;
  /** Steps already sent as `onboarding_step_completed` (each once). */
  completedSteps: string[];
  /** Steps the user chose to skip, for `onboarding_completed`'s `skipped_steps`. */
  skippedSteps: string[];
}

const KEY = "@bible_wake_onboarding_v2";
const EMPTY: OnboardingDraft = { pillars: [...PILLARS], companionName: null, companionNameChosenAtUtc: null, userName: null, alarm: null, returning: false, lastStep: null, completedSteps: [], skippedSteps: [] };

let draft: OnboardingDraft = EMPTY;
let loaded = false;
let loading: Promise<OnboardingDraft> | undefined;
let writes = Promise.resolve();
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

/** Reads the saved draft once per launch. Never throws: a broken draft starts over. */
export function loadOnboardingDraft(): Promise<OnboardingDraft> {
  if (loaded) return Promise.resolve(draft);
  loading ??= readDraft().finally(() => { loaded = true; loading = undefined; });
  return loading;
}

async function readDraft(): Promise<OnboardingDraft> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<OnboardingDraft>;
      draft = {
        pendingUpgrade: typeof parsed.pendingUpgrade === 'string' ? parsed.pendingUpgrade : undefined,
        journey: resumeJourney(parsed.journey, parsed.lastStep ?? null),
        pillars: Array.isArray(parsed.pillars) ? parsed.pillars.filter((p): p is Pillar => PILLARS.includes(p as Pillar)) : EMPTY.pillars,
        companionName: typeof parsed.companionName === "string" ? parsed.companionName : null,
        companionNameChosenAtUtc: typeof parsed.companionNameChosenAtUtc === "string" ? parsed.companionNameChosenAtUtc : null,
        userName: typeof parsed.userName === "string" ? parsed.userName : null,
        alarm: validAlarm(parsed.alarm),
        returning: parsed.returning === true,
        lastStep: typeof parsed.lastStep === "string" ? parsed.lastStep : null,
        completedSteps: stringList(parsed.completedSteps),
        skippedSteps: stringList(parsed.skippedSteps),
      };
      emit();
    }
  } catch {
    draft = EMPTY;
  }
  return draft;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

export function getOnboardingDraft(): OnboardingDraft {
  return draft;
}

export function updateOnboardingDraft(patch: Partial<OnboardingDraft>) {
  draft = { ...draft, ...patch };
  emit();
  const snapshot = JSON.stringify(draft);
  const write = writes.then(() => AsyncStorage.setItem(KEY, snapshot));
  writes = write.catch(() => {});
  return write.then(() => true, () => false);
}

/** Clears the draft once onboarding is finished. */
export function clearOnboardingDraft() {
  draft = EMPTY;
  emit();
  writes = writes.then(() => AsyncStorage.removeItem(KEY)).catch(() => {});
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
