import { randomUUID } from "expo-crypto";
import { useFocusEffect } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BackHandler } from "react-native";

import { Button, Card, LoadingState, Screen, Text } from "@/components/ui";
import { useAlarms } from "@/context/AlarmContext";
import { useAuth } from "@/context/AuthContext";
import { getAlarmSession, useAlarmSession } from "@/features/shell/alarmSession";
import {
  differentOwner,
  recoverRegistration,
  alarmAction,
  advance,
  nextSub,
  previous,
  resumeJourney,
  PRACTICE_PAGE,
  type Journey,
} from "@/lib/onboarding/journey";
import { previousIntroStep, type IntroAnswers, type IntroStep } from "@/lib/onboarding/intro";
import { guestSession, isSupabaseConfigured } from "@/lib/supabase";
import { AlarmChapter } from "./AlarmChapter";
import { PracticeChapter } from "./PracticeChapter";
import { IntroChapter } from "./intro/IntroChapter";
import { Commitment, Plan, Reminders } from "./FinalPages";
import { SaveProgress } from "./SaveProgress";
import { trackIntroStep, trackPage } from "./analytics";
import { alarmVerse, useFinishOnboarding } from "./finish";
import {
  clearOnboardingDraft,
  getOnboardingDraft,
  loadOnboardingDraft,
  onboardingAlarmSettings,
  updateOnboardingDraft,
  useOnboardingDraft,
} from "./draft";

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
  return ready ? (
    <Host />
  ) : (
    <Screen>
      <LoadingState />
    </Screen>
  );
}

type Problem = "failed" | "alarmFailed" | "sessionChanged";
function Host() {
  const { t } = useTranslation();
  const draft = useOnboardingDraft();
  const state = draft.journey ?? resumeJourney(null);
  const { page, intro } = state;
  const { user, isLoading, isGuest, signInAnonymously } = useAuth();
  const { isLoaded, alarmsFetchError, addAlarm, retryLoadAlarms } = useAlarms();
  const owner = user?.id ?? (isGuest ? "local" : null);
  const { flow } = useAlarmSession();
  const { finish, status } = useFinishOnboarding();
  const [login, setLogin] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const saving = useRef(false);
  const finishing = useRef(false);
  const active = useRef(true);
  const locked = preparing || status === "signingIn" || status === "running";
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
    save(advance(current, target, skip));
  };
  const nextScreen = () => {
    const current = getOnboardingDraft().journey;
    if (!canAct() || locked || !current || current.page !== page || current.sub !== state.sub) return;
    const to = nextSub(current);
    if (to) void save(to);
  };
  const back = useCallback(() => {
    if (locked || differentOwner(state, owner) || state.savingAlarm || getAlarmSession().flow !== "none")
      return;
    if (login) {
      setLogin(false);
      return;
    }
    const current = getOnboardingDraft().journey;
    if (!current || current.page !== page) return;
    const step = page === 1 ? previousIntroStep(current.intro.step) : null;
    updateOnboardingDraft({ journey: step ? { ...current, intro: { ...current.intro, step } } : previous(current) });
  }, [page, login, locked, state, owner]);

  useFocusEffect(
    useCallback(() => {
      active.current = true;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        if (getAlarmSession().flow !== "none" || (!login && page === 1 && intro.step === "welcome")) return false;
        back();
        return true;
      });
      return () => {
        active.current = false;
        sub.remove();
      };
    }, [back, login, page, intro.step]),
  );

  // Only begin a guest session for actual practice. Explicit sign-in remains optional.
  useEffect(() => {
    if ((page === 10 || page === 13) && flow === "none" && !isLoading && !owner && isSupabaseConfigured)
      void guestSession.ensure();
  }, [page, flow, owner, isLoading]);

  const prepare = (returning: boolean) => {
    if (!canAct() || saving.current || preparing || getOnboardingDraft().journey?.page !== page) return;
    setLogin(false);
    setProblem(null);
    const current = getOnboardingDraft();
    updateOnboardingDraft({
      returning,
      alarm: returning ? null : current.alarm,
      journey: { ...state, page: 27, history: login ? [1] : state.history },
    });
    setPreparing(true);
    if (!returning && !owner && !isLoading) {
      if (isSupabaseConfigured)
        void guestSession.ensure().then((ok) => {
          if (!ok && active.current) {
            setPreparing(false);
            setProblem("failed");
          }
        });
      else void signInAnonymously();
    }
  };

  useEffect(() => {
    if (!preparing || saving.current) return;
    const timer = setTimeout(() => {
      if (!saving.current) {
        setPreparing(false);
        setProblem("failed");
      }
    }, 15000);
    return () => clearTimeout(timer);
  }, [preparing]);

  // Wait for the account-specific alarm store. Never schedule from a previous
  // account's closure or while another alarm is on screen.
  useEffect(() => {
    if (!preparing || isLoading || !owner || saving.current || flow !== "none") return;
    if (draft.returning && (!user || user.is_anonymous)) return;
    const selected = draft.returning ? null : draft.alarm;
    if (differentOwner(state, owner)) return;
    if (selected && !isLoaded) return;
    saving.current = true;
    const complete = async () => {
      try {
        if (selected && alarmsFetchError) throw new Error();
        let alarmId = draft.returning ? undefined : (state.alarmId ?? recoverRegistration(state, owner));
        const action = alarmAction(state, !!selected, draft.returning);
        if (selected && action !== "skip") {
          const options = onboardingAlarmSettings(selected);
          const verse = alarmVerse();
          // A restart may have happened between native registration and saving its id.
          // Never issue a second add for an unresolved attempt.
          if (action === "reconcile") {
            alarmId = recoverRegistration(state, owner);
            if (!alarmId) throw new Error();
          } else {
            const registration = { id: randomUUID(), owner };
            if (
              !(await save({
                ...state,
                savingAlarm: true,
                registrationId: registration.id,
                registrationOwner: owner,
              })) ||
              !canAct()
            ) {
              save({ ...state, registrationOwner: owner, savingAlarm: false });
              throw new Error();
            }
            const result = await addAlarm(
              {
                ...options,
                enabled: true,
                name: t("makeYours.morning"),
                verseRef: verse.ref,
                verseText: verse.text,
              },
              registration,
            );
            if (!result.success) {
              save({ ...state, registrationOwner: owner, savingAlarm: false });
              throw new Error();
            }
            alarmId = result.alarmId;
          }
        }
        const current = getOnboardingDraft().journey;
        if (!current || current.page !== 27) return;
        trackPage(27, !draft.returning && !!user?.is_anonymous);
        save({ ...advance(current, 28), savingAlarm: false, preparedFor: owner, alarmId });
      } catch {
        setProblem(selected ? "alarmFailed" : "failed");
      } finally {
        saving.current = false;
        setPreparing(false);
      }
    };
    void complete();
  }, [preparing, isLoading, owner, flow, draft, alarmsFetchError, isLoaded, user, addAlarm, state, t]);

  const mismatch = differentOwner(state, owner);
  if (isLoading || preparing)
    return (
      <Screen>
        <LoadingState label={t("makeYours.loading")} />
      </Screen>
    );
  if (problem || mismatch)
    return (
      <Screen testID="onboarding-setup-error">
        <Card tone="bg.retry">
          <Text accessibilityLiveRegion="polite">
            {t(
              mismatch
                ? "makeYours.sessionChanged"
                : problem === "alarmFailed"
                  ? "makeYours.alarmFailed"
                  : "makeYours.failed",
            )}
          </Text>
        </Card>
        {mismatch ? (
          <Button
            label={t("makeYours.startOver")}
            onPress={() => {
              clearOnboardingDraft();
              updateOnboardingDraft({ journey: resumeJourney(null) });
              setProblem(null);
            }}
          />
        ) : (
          <>
            <Button
              label={t("actions.tryAgain")}
              onPress={() => {
                if (alarmsFetchError) retryLoadAlarms();
                prepare(draft.returning);
              }}
            />
            {problem === "alarmFailed" && (
              <Button
                label={t("makeYours.without")}
                variant="secondary"
                onPress={() => {
                  updateOnboardingDraft({ alarm: null });
                  prepare(false);
                }}
              />
            )}
            <Button haptic="none" label={t("actions.cancel")} variant="ghost" onPress={() => setProblem(null)} />
          </>
        )}
      </Screen>
    );
  if (login || page === 27)
    return <SaveProgress fromWelcome={login} back={back} disabled={locked} proceed={prepare} />;
  if (page < PRACTICE_PAGE)
    return (
      <IntroChapter
        intro={intro}
        answer={answer}
        go={goIntro}
        finish={() => next(PRACTICE_PAGE)}
        signIn={() => setLogin(true)}
      />
    );
  if (page <= 17) return <PracticeChapter journey={state} next={next} nextScreen={nextScreen} back={back} answer={answer} />;
  if (page <= 24) return <AlarmChapter journey={state} next={next} back={back} />;
  if (page === 25) return <Commitment next={next} back={back} />;
  if (page === 26) return <Reminders next={next} back={back} />;
  return (
    <Plan
      journey={state}
      preview={() => next(29)}
      busy={locked}
      failed={status === "failed"}
      returning={draft.returning}
      open={() => {
        if (canAct() && !locked && !finishing.current) {
          finishing.current = true;
          trackPage(page, false);
          void finish().finally(() => {
            finishing.current = false;
          });
        }
      }}
    />
  );
}
