import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, useTheme } from "@/components/ui";

import ReciteVisible from "./ReciteVisible";
import ReciteFromMemory from "./ReciteFromMemory";
import TypedRecital from "./TypedRecital";
import TryAgain from "./TryAgain";
import AlarmSuccess from "./AlarmSuccess";
import StreakCelebration from "./StreakCelebration";
import WakeUpPhraseTyping from "./WakeUpPhraseTyping";
import VerseCard from "@/components/VerseCard";
import { useAlarms } from "@/context/AlarmContext";
import { useActiveVerseBackground } from "@/hooks/useActiveVerseBackground";
import { claimCompletionOnce } from "@/lib/androidAlarmLogic";
import type { WakeUpCheckType } from "@/lib/wakeUpChecks";
import {
  alarmAttemptOutcome,
  alarmRecitalBody,
  scoreAlarmRecital,
  type AlarmOccurrence,
} from "@/lib/alarmRecital";
import type { RecitalMethod } from "@/lib/learn/recital";
import { newActivitySessionId, settle, type SettleOutcome } from "@/features/settlement";
import { alarmVerseEditionLabel } from "@/features/learn/alarmVerses";

/** The device clock, for recital timing in event handlers (never during render). */
const nowMs = () => Date.now();

type Step =
  | "reciteVisible"
  | "reciteMemory"
  | "reciteTyped"
  | "tryAgain"
  | "success"
  | "streak"
  | "verseOfDay"
  | "wakeUpPhrase";

interface RecitalFlowProps {
  alarmId: string;
  /**
   * The main alarm's own challenge type — "verse" shows the verse recital
    * flow, "normal" shows a typed wake-up phrase challenge.
   */
  alarmType: "verse" | "normal";
  verseReference?: string;
  verseText?: string;
  verseVersion?: string;
  verseMode?: "memory" | "declare";
  verseBackgroundImageId?: string | null;
  isTest?: boolean;
  onDismiss: () => void;
  onReturnToRinging: () => void;
  onAlarmStop?: () => void | Promise<void>;
  interrupted?: boolean;
  onBeforeRecording?: () => void | Promise<void>;
  completedWakeUpChecks?: WakeUpCheckType[];
  /**
   * The ring's occurrence, when it carried one: each scored attempt is settled against it
   * (scores only). Null: the recital still runs, it just isn't settled.
   */
  occurrence?: AlarmOccurrence | null;
}

export default function RecitalFlow({
  alarmId,
  alarmType,
  verseReference = "",
  verseText = "",
  verseVersion = alarmVerseEditionLabel(),
  verseMode,
  verseBackgroundImageId,
  isTest = false,
  onDismiss,
  onReturnToRinging,
  onAlarmStop,
  interrupted = false,
  onBeforeRecording,
  completedWakeUpChecks = [],
  occurrence = null,
}: RecitalFlowProps) {
  const { alarms } = useAlarms();
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [reading, setReading] = useState(false);
  const [result, setResult] = useState<SettleOutcome | null>(null);
  const [step, setStep] = useState<Step>(
    alarmType === "normal" ? "wakeUpPhrase" : "reciteVisible"
  );
  // The streak the server settled for this recital (QA-03): the celebration shows
  // only a settled number, never a local count.
  const [settledStreak, setSettledStreak] = useState<number | null>(null);
  const passedSettleRef = useRef<Promise<SettleOutcome> | null>(null);
  const [lastAccuracy, setLastAccuracy] = useState<number | null>(null);

  const recitalStartRef = useRef<number | null>(null);
  const recitalResultRef = useRef<{
    accuracy: number;
    durationSeconds: number;
    success: boolean;
  } | null>(null);

  const wakeUpAttemptsRef = useRef(0);
  const attemptsRef = useRef(0);
  const typedOfflineRef = useRef(false);
  const completionHandledRef = useRef(false);
  // The wait for the server's streak (STREAK_WAIT_MS): cleared on unmount, and a late answer
  // after unmount changes nothing.
  const streakWaitRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (streakWaitRef.current) clearTimeout(streakWaitRef.current);
      streakWaitRef.current = null;
    };
  }, []);

  // The recital's clock starts when its first screen shows (for the duration and startedAtUtc).
  useEffect(() => {
    if (recitalStartRef.current === null && (step === "reciteVisible" || step === "reciteMemory" || step === "reciteTyped")) {
      recitalStartRef.current = nowMs();
    }
  }, [step]);

  // Unmount only the recorder on a second ring. Require another explicit Start,
  // retaining every other step (including already submitted attempts).
  useEffect(() => {
    if (interrupted && step === "reciteMemory") setStep("reciteVisible");
  }, [interrupted, step]);

  const alarm = alarms.find((a) => a.id === alarmId);
  const effectiveVerseMode = reading ? "declare" : (verseMode ?? alarm?.verseMode ?? "memory");
  const { data: activeBackgroundUrl } = useActiveVerseBackground();

  /**
   * One spoken or typed attempt, scored on the device by the word-order-aware scorer (memory:
   * the alarm mark; declare: the reading mark). Each scored attempt is settled in the background
   * and never awaited: the alarm has already stopped, and nothing here can hold the user up.
   */
  const handleAttempt = (text: string, method: RecitalMethod, scoredOffline: boolean) => {
    const startedAt = recitalStartRef.current ?? nowMs();
    const result = scoreAlarmRecital(verseText, text, effectiveVerseMode, method);
    setLastAccuracy(result.score);
    if (!result.heard) {
      // Nothing to score (silence, only "um"): not an attempt.
      setStep("tryAgain");
      return;
    }
    attemptsRef.current += 1;
    const passed = result.passed;
    recitalResultRef.current = {
      accuracy: result.score ?? 0,
      durationSeconds: Math.round((nowMs() - startedAt) / 1000),
      success: passed,
    };
    const outcome = alarmAttemptOutcome(effectiveVerseMode, result);
    if (!isTest && occurrence?.kind === "scheduled" && outcome) {
      const body = alarmRecitalBody({
        occurrence,
        verseMode: effectiveVerseMode,
        outcome,
        result,
        attempt: attemptsRef.current,
        scoredOffline,
        activitySessionId: newActivitySessionId(),
        startedAtUtc: new Date(startedAt).toISOString(),
        completedAtUtc: new Date(nowMs()).toISOString(),
      });
      const pending = settle("alarm_recital", body);
      pending.catch(() => {
        // The queue keeps it and retries; nothing to show here.
      });
      if (passed) {
        passedSettleRef.current = pending;
        void pending.then((delivery) => {
          if (mountedRef.current) setResult(delivery);
        }, () => {});
      }
    }
    setStep(passed ? "success" : "tryAgain");
  };

  const handleSuccessContinue = () => {
    if (!claimCompletionOnce(completionHandledRef)) return;

    // Settlement is the only streak writer (streak contract rule 1, QA-03). Show
    // the celebration with the streak the server settled for this recital, if it
    // answers quickly; offline or slow, skip it rather than show a guess. A test
    // ring never counts, and neither does a settled recital that wasn't rewarded
    // (capped, an already rewarded occurrence, outside the alarm window).
    const pending = isTest ? null : passedSettleRef.current;
    if (!pending) {
      handleStreakContinue();
      return;
    }
    void Promise.race([
      pending.catch(() => null),
      new Promise<null>((resolve) => {
        streakWaitRef.current = setTimeout(() => resolve(null), STREAK_WAIT_MS);
      }),
    ]).then((outcome) => {
      if (streakWaitRef.current) clearTimeout(streakWaitRef.current);
      streakWaitRef.current = null;
      if (!mountedRef.current) return;
      if (outcome && outcome.status === "settled" && outcome.response.rewarded) {
        const current = outcome.response.streak.current;
        setSettledStreak(current);
        setStep("streak");
      } else {
        handleStreakContinue();
      }
    });
  };

  const handleStreakContinue = () => {
    if (isTest) { onDismiss(); return; }
    // Normal (non-verse) alarms have no verse to show — dismiss straight
    // from the streak celebration instead of routing through VerseCard.
    if (alarmType === "normal") {
      if (!completionHandledRef.current) {
        completionHandledRef.current = true;
        onAlarmStop?.();
      }
      onDismiss();
      return;
    }
    setStep("verseOfDay");
  };

  const handleWakeUpSuccess = () => {
    wakeUpAttemptsRef.current += 1;
    onAlarmStop?.();
    setStep("success");
  };

  const renderStep = () => {
    switch (step) {
      case "reciteVisible":
        return (
          <ReciteVisible
            reference={verseReference}
            text={verseText}
            verseMode={effectiveVerseMode}
            onDeclare={() => setReading(true)}
            onType={() => { typedOfflineRef.current = false; setStep("reciteTyped"); }}
            onContinue={() => {
              recitalStartRef.current = Date.now();
              setStep("reciteMemory");
            }}
          />
        );
      case "reciteMemory":
        if (interrupted) return null;
        return (
          <ReciteFromMemory
            reference={verseReference}
            text={verseText}
            verseMode={effectiveVerseMode}
            onTranscript={(text) => handleAttempt(text, "speech", false)}
            onTypeInstead={(scoredOffline) => {
              typedOfflineRef.current = scoredOffline;
              setStep("reciteTyped");
            }}
            onBeforeRecording={onBeforeRecording ?? onAlarmStop}
          />
        );
      case "reciteTyped":
        return (
          <TypedRecital
            reference={verseReference}
            text={verseText}
            verseMode={effectiveVerseMode}
            onSubmit={(text) => handleAttempt(text, "typed", typedOfflineRef.current)}
          />
        );
      case "tryAgain":
        return (
          <TryAgain
            onType={() => { typedOfflineRef.current = false; setStep("reciteTyped"); }}
            onDeclare={() => { setReading(true); setStep("reciteVisible"); }}
            accuracy={lastAccuracy}
            verseMode={effectiveVerseMode}
            onTryAgain={() => {
              recitalStartRef.current = Date.now();
              setStep("reciteVisible");
            }}
          />
        );
      case "success":
        return (
          <AlarmSuccess
            result={result}
            isTest={isTest}
            pending={!!passedSettleRef.current}
            accuracy={lastAccuracy}
            onContinue={handleSuccessContinue}
          />
        );
      case "streak":
        return (
          <StreakCelebration
            streak={settledStreak ?? 0}
            onContinue={handleStreakContinue}
          />
        );
      case "verseOfDay":
        return (
          <VerseCard
            reference={verseReference}
            text={verseText}
            version={verseVersion}
            backgroundImageUrl={activeBackgroundUrl ?? null}
            showShare
            isFinalStep
            onContinue={onDismiss}
          />
        );
      case "wakeUpPhrase":
        return (
          <WakeUpPhraseTyping
            onSuccess={handleWakeUpSuccess}
            onClose={onReturnToRinging}
          />
        );
      default:
        return null;
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors["bg.canvas"] }}>
      {renderStep()}
      {(step === "reciteVisible" || step === "reciteMemory" || step === "reciteTyped" || step === "tryAgain") && (
        <View style={{ paddingHorizontal: 20, paddingBottom: Math.max(insets.bottom, 8) }}>
          <Button haptic="none" fullWidth variant="ghost" size="md" label={t("wakeFlow.leave")} onPress={onDismiss} />
        </View>
      )}
    </View>
  );
}

/** How long the success screen waits for the server's streak before moving on without it. */
const STREAK_WAIT_MS = 1500;
