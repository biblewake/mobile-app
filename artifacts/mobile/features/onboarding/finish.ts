/**
 * Finishing onboarding (BW-G2-07). The same safety steps as the legacy
 * onboarding's `finish`, in the v2 flow:
 * 1. An identity: the user's account, or an anonymous one made now (no
 *    account wall before the dove is named, DESIGN_DIRECTION §4.2). Waits
 *    for the auth state to arrive before going on.
 * 2. The morning alarm, if the user set one and isn't a returning user
 *    (whose alarms are never reset). Created once: a retry never doubles it
 *    (`alarmCreatedRef`). On Android a failed schedule stops the finish with
 *    a retry, as before.
 * 3. `await startFreeTrial(); await completeOnboarding()`, so the access gate
 *    opens Home. (Everything is free, D-011; the trial is how the legacy gate
 *    knows it.)
 * 4. Best effort: the dove's name to the server (`set_companion_name`) and
 *    the user's first name to the profile (`display_name`).
 * 5. The weekly goal: saved now, or kept on the device until Home can save it.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { useAlarms } from "@/context/AlarmContext";
import { useAuth } from "@/context/AuthContext";
import { COMPANION_FUNCTIONS, type SetCompanionNameRequest } from "@/lib/contracts/reward-settlement";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { currentBundle, orderedPassages, passageText } from "@/features/learn/content";
import i18n from "@/lib/i18n";
import { passageRefMessage } from "@/lib/learn/path";
import { canStartOnboardingCompletion, onboardingCompletionStatusAfterAttempt } from "@/lib/accessGate";

import { saveChosenPillars } from "@/features/home/pillars";
import { keepWeeklyGoal } from "@/features/home/weeklyGoal";

import { trackAnonymousSignUp, trackOnboardingCompleted } from "./analytics";
import { clearOnboardingDraft, getOnboardingDraft, PILLARS } from "./draft";

const SIGN_IN_WAIT_MS = 15_000;

export type FinishStatus = "idle" | "signingIn" | "running" | "failed";

/** The alarm verse: the first passage of Unit 1, in the WEB text (D-008, never generated text). */
export function alarmVerse(): { ref: string; text: string } {
  const bundle = currentBundle();
  const first = orderedPassages(bundle)[0];
  const book = i18n.t(`bible.books.${first.ref.book}` as "bible.books.JHN");
  const { key, values } = passageRefMessage(first.ref, book);
  return { ref: i18n.t(key, values), text: passageText(bundle, first) };
}

export function useFinishOnboarding() {
  const { user, isGuest, signInAnonymously, startFreeTrial, completeOnboarding, updateProfile } = useAuth();
  const { addAlarm } = useAlarms();
  const [status, setStatus] = useState<FinishStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const alarmCreatedRef = useRef(false);
  const hasIdentity = !!user || isGuest;

  const complete = useCallback(async () => {
    const draft = getOnboardingDraft();
    try {
      if (draft.alarm && !draft.returning && !draft.journey?.preparedFor && !alarmCreatedRef.current) {
        const verse = alarmVerse();
        const result = await addAlarm({
          hour: draft.alarm.hour,
          minute: draft.alarm.minute,
          isPM: draft.alarm.isPM,
          days: draft.alarm.days,
          name: "Morning Alarm",
          verseRef: verse.ref,
          verseText: verse.text,
          enabled: true,
          alarmType: "verse",
          scheduleType: "scheduled",
          verseMode: "memory",
        });
        if (!result.success) {
          setError(result.error ?? null);
          setStatus(onboardingCompletionStatusAfterAttempt(false));
          return;
        }
        alarmCreatedRef.current = result.success;
      }
      await startFreeTrial();
      if (!draft.returning && draft.companionName && user && isSupabaseConfigured) {
        const request: SetCompanionNameRequest = {
          name: draft.companionName,
          chosenAtUtc: draft.companionNameChosenAtUtc ?? new Date().toISOString(),
        };
        // Best effort: the server checks the name again; a miss is retried from Me later.
        void supabase.rpc(COMPANION_FUNCTIONS.setCompanionName as never, { request } as never).then(
          () => {},
          () => {},
        );
      }
      if (!draft.returning && draft.userName && user) void updateProfile({ display_name: draft.userName }).catch(() => {});
      // V2 doesn't ask which activities to show. Home treats "never chose" as all three, without the
      // three-part tracker; only a narrower choice from an old draft is kept.
      if (!draft.returning && draft.pillars.length < PILLARS.length) saveChosenPillars(draft.pillars);
      const goal = draft.journey?.intro.answers.goal;
      if (!draft.returning && goal) void keepWeeklyGoal(goal, user?.id ?? null);
      await completeOnboarding();
      trackOnboardingCompleted();
      clearOnboardingDraft();
      // The root gate now opens Home.
    } catch (e) {
      setError(e instanceof Error ? e.message : null);
      setStatus("failed");
    }
  }, [addAlarm, startFreeTrial, completeOnboarding, updateProfile, user]);

  // signInAnonymously shows its own alert and doesn't throw on failure: give up
  // waiting after a while and offer the retry instead of spinning forever.
  useEffect(() => {
    if (status !== "signingIn") return;
    const id = setTimeout(() => setStatus((s) => (s === "signingIn" ? "failed" : s)), SIGN_IN_WAIT_MS);
    return () => clearTimeout(id);
  }, [status]);

  // Step 2 onwards, once there is an identity to finish for.
  useEffect(() => {
    if (status === "signingIn" && hasIdentity) {
      // signInAnonymously ran only because there was no user and no guest: a new account.
      trackAnonymousSignUp();
      setStatus("running");
      void complete();
    }
  }, [status, hasIdentity, complete]);

  const finish = useCallback(async () => {
    if (!canStartOnboardingCompletion(status === "running" || status === "signingIn" ? "running" : "idle")) return;
    setError(null);
    if (hasIdentity) {
      setStatus("running");
      await complete();
      return;
    }
    setStatus("signingIn");
    try {
      await signInAnonymously();
    } catch {
      setStatus("failed");
    }
  }, [status, hasIdentity, complete, signInAnonymously]);

  return { finish, status, error };
}
