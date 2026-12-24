import { useFocusEffect } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler } from "react-native";

import { LoadingState, Screen } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";
import { getAlarmSession, useAlarmSession } from "@/features/shell/alarmSession";
import { previousIntroStep, type IntroAnswers, type IntroStep } from "@/lib/onboarding/intro";
import { advance, canGoBack, nextSub, onboardingProgress, PRACTICE_PAGE, previous, resumeJourney, type Journey } from "@/lib/onboarding/journey";
import { guestSession, isSupabaseConfigured } from "@/lib/supabase";

import { AccountStep } from "./account/AccountStep";
import { AlarmChapter } from "./AlarmChapter";
import { trackIntroStep, trackPage } from "./analytics";
import { CommitStep } from "./CommitStep";
import { getOnboardingDraft, loadOnboardingDraft, updateOnboardingDraft, useOnboardingDraft } from "./draft";
import { useFinishOnboarding } from "./finish";
import { IntroChapter } from "./intro/IntroChapter";
import { PracticeChapter } from "./PracticeChapter";
import { PrepareStep } from "./PrepareStep";

export function Onboarding() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let mounted = true;
    void loadOnboardingDraft().then((draft) => {
      if (!mounted) return;
      if (!draft.journey) updateOnboardingDraft({ journey: resumeJourney(null, draft.lastStep) });
      setReady(true);
    });
    return () => {
      mounted = false;
    };
  }, []);
  return ready ? <Host /> : <Screen><LoadingState /></Screen>;
}

/** Every page writes its place to the draft, so closing the app at any moment loses nothing. */
function Host() {
  const draft = useOnboardingDraft();
  const state = draft.journey ?? resumeJourney(null);
  const { page, intro } = state;
  const { user, isLoading, isGuest } = useAuth();
  const { flow } = useAlarmSession();
  const { finish, status } = useFinishOnboarding();
  const [signingIn, setSigningIn] = useState(false);
  const active = useRef(true);
  const locked = status === "signingIn" || status === "running";
  const canAct = () => active.current && getAlarmSession().flow === "none";
  const save = (journey: Journey) => updateOnboardingDraft({ journey });

  // Read the stored draft, not this render's: an answer and a move can come from the same tap.
  const answer = (patch: IntroAnswers) => {
    const current = getOnboardingDraft().journey;
    if (current && current.page === page)
      void save({ ...current, intro: { ...current.intro, answers: { ...current.intro.answers, ...patch } } });
  };
  const goIntro = (step: IntroStep, skip = false) => {
    const current = getOnboardingDraft().journey;
    if (!canAct() || locked || !current || current.page !== 1 || current.intro.step !== intro.step) return;
    trackIntroStep(intro.step, skip);
    void save({ ...current, intro: { ...current.intro, step } });
  };
  const next = (target: number, skip = false) => {
    const current = getOnboardingDraft().journey;
    if (!canAct() || !current || current.page !== page || locked) return;
    if (target > page) trackPage(page, skip);
    if (target === 25 && skip && page >= 18 && page < 24) updateOnboardingDraft({ alarm: null });
    void save(advance(current, target, skip));
  };
  const nextScreen = () => {
    const current = getOnboardingDraft().journey;
    if (!canAct() || locked || !current || current.page !== page || current.sub !== state.sub) return;
    const to = nextSub(current);
    if (to) void save(to);
  };
  const back = useCallback(() => {
    if (locked || getAlarmSession().flow !== "none") return;
    if (signingIn) {
      setSigningIn(false);
      return;
    }
    const current = getOnboardingDraft().journey;
    if (!current || current.page !== page) return;
    const step = page === 1 ? previousIntroStep(current.intro.step) : null;
    updateOnboardingDraft({ journey: step ? { ...current, intro: { ...current.intro, step } } : previous(current) });
  }, [page, signingIn, locked]);

  useFocusEffect(
    useCallback(() => {
      active.current = true;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        if (getAlarmSession().flow !== "none" || (!signingIn && page === 1 && intro.step === "welcome")) return false;
        back();
        return true;
      });
      return () => {
        active.current = false;
        sub.remove();
      };
    }, [back, signingIn, page, intro.step]),
  );

  // Only begin a guest session for actual practice. Signing in stays optional.
  const nobody = !user && !isGuest;
  useEffect(() => {
    if ((page === 10 || page === 13) && flow === "none" && !isLoading && nobody && isSupabaseConfigured) void guestSession.ensure();
  }, [page, flow, nobody, isLoading]);

  const accountDone = (result: "kept" | "existing" | "new") => {
    if (locked) return;
    if (result === "new") {
      // The login had no account until now: this is a new person, so carry on from the start.
      setSigningIn(false);
      return goIntro("guide");
    }
    updateOnboardingDraft({ returning: result === "existing" });
    trackPage(27, result === "kept" && user?.is_anonymous !== false);
    void finish();
  };

  if (isLoading) return <Screen><LoadingState /></Screen>;
  const progress = onboardingProgress(state);
  const onBack = canGoBack(state) ? back : undefined;
  if (signingIn || page >= 27) {
    return (
      <AccountStep key={signingIn ? "sign-in" : "save"} signingIn={signingIn} hasAlarm={!!state.alarmId} progress={signingIn ? null : progress}
        onBack={signingIn ? back : undefined} onDone={accountDone} busy={locked} failed={status === "failed"} />
    );
  }
  if (page < PRACTICE_PAGE)
    return <IntroChapter intro={intro} answer={answer} go={goIntro} finish={() => next(PRACTICE_PAGE)} signIn={() => setSigningIn(true)} />;
  if (page <= 17) return <PracticeChapter journey={state} next={next} nextScreen={nextScreen} back={back} answer={answer} />;
  if (page <= 24) return <AlarmChapter journey={state} next={next} back={back} />;
  if (page === 25) return <CommitStep progress={progress} onBack={onBack} onDone={(skipped) => next(26, skipped)} />;
  return <PrepareStep progress={progress} onBack={onBack} onDone={() => next(27)} />;
}
