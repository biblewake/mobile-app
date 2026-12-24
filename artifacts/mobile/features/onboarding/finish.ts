/**
 * Finishing onboarding: an identity (the account, or a guest session made now), then the access gate
 * opens Home. The alarm was already set by the preparing screen (usePrepare.ts); nothing here can
 * set another.
 */
import { useCallback, useEffect, useState } from "react";

import { useAuth } from "@/context/AuthContext";
import { currentBundle, orderedPassages, passageText } from "@/features/learn/content";
import i18n from "@/lib/i18n";
import { passageRefMessage } from "@/lib/learn/path";
import { canStartOnboardingCompletion } from "@/lib/accessGate";

import { saveChosenPillars } from "@/features/home/pillars";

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
  const { user, isGuest, signInAnonymously, startFreeTrial, completeOnboarding } = useAuth();
  const [status, setStatus] = useState<FinishStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const hasIdentity = !!user || isGuest;

  const complete = useCallback(async () => {
    const draft = getOnboardingDraft();
    try {
      await startFreeTrial();
      // V2 doesn't ask which activities to show. Home treats "never chose" as all three, without the
      // three-part tracker; only a narrower choice from an old draft is kept.
      if (!draft.returning && draft.pillars.length < PILLARS.length) saveChosenPillars(draft.pillars);
      await completeOnboarding();
      trackOnboardingCompleted();
      clearOnboardingDraft();
      // The root gate now opens Home.
    } catch (e) {
      setError(e instanceof Error ? e.message : null);
      setStatus("failed");
    }
  }, [startFreeTrial, completeOnboarding]);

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
      // Usually a new guest; just after signing in, the account itself can arrive here.
      if (user?.is_anonymous) trackAnonymousSignUp();
      setStatus("running");
      void complete();
    }
  }, [status, hasIdentity, complete, user]);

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
