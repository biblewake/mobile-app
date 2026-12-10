import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { useRatingRequest } from "@/hooks/useRatingRequest";
import ReciteVisible from "./ReciteVisible";
import ReciteFromMemory from "./ReciteFromMemory";
import TypedRecital from "./TypedRecital";
import TryAgain from "./TryAgain";
import AlarmSuccess from "./AlarmSuccess";
import StreakCelebration from "./StreakCelebration";
import WakeUpPhraseTyping from "./WakeUpPhraseTyping";
import VerseCard from "@/components/VerseCard";
import { useAlarms } from "@/context/AlarmContext";
import { supabase } from "@/lib/supabase";
import { recordWakeEvent } from "@/lib/wakeHistory";
import { useActiveVerseBackground } from "@/hooks/useActiveVerseBackground";
import { claimCompletionOnce } from "@/lib/androidAlarmLogic";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { WakeUpCheckType } from "@/lib/wakeUpChecks";
import {
  alarmAttemptOutcome,
  alarmRecitalBody,
  scoreAlarmRecital,
  type AlarmOccurrence,
} from "@/lib/alarmRecital";
import type { RecitalMethod } from "@/lib/learn/recital";
import { newActivitySessionId, settle } from "@/features/settlement";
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
  onBeforeRecording,
  completedWakeUpChecks = [],
  occurrence = null,
}: RecitalFlowProps) {
  const { streak, incrementStreak, alarms } = useAlarms();
  const { promptOnFirstAlarmDismissal, promptOnStreakMilestone } = useRatingRequest();
  const [step, setStep] = useState<Step>(
    alarmType === "normal" ? "wakeUpPhrase" : "reciteVisible"
  );
  const [streakJustIncremented, setStreakJustIncremented] = useState(false);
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

  // The recital's clock starts when its first screen shows (for the duration and startedAtUtc).
  useEffect(() => {
    if (recitalStartRef.current === null && (step === "reciteVisible" || step === "reciteMemory" || step === "reciteTyped")) {
      recitalStartRef.current = nowMs();
    }
  }, [step]);

  const alarm = alarms.find((a) => a.id === alarmId);
  const effectiveVerseMode = verseMode ?? alarm?.verseMode ?? "memory";
  const { data: activeBackgroundUrl } = useActiveVerseBackground();

  const persistWakeEvent = async (opts: {
    recitalSuccess?: boolean;
    wakeUpCheckCompleted?: boolean;
  }) => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) {
      try {
        const key = "@bible_wake_guest_check_history";
        const old = JSON.parse(await AsyncStorage.getItem(key) ?? "[]");
        await AsyncStorage.setItem(key, JSON.stringify([
          { alarmId, dismissedAt: new Date().toISOString(), completedWakeUpChecks, recitalSuccess: opts.recitalSuccess ?? null },
          ...(Array.isArray(old) ? old : []),
        ].slice(0, 100)));
      } catch {
        console.warn("[BibleWake] Could not save local wake-up check history");
      }
      return;
    }

    await recordWakeEvent({
      userId: session.user.id,
      alarmId: alarmId || null,
      alarmName: alarm?.name ?? null,
      verseRef: verseReference || null,
      verseText: verseText || null,
      verseMode: effectiveVerseMode,
      wakeUpCheckRequired: completedWakeUpChecks.length > 0,
      wakeUpCheckCompleted: opts.wakeUpCheckCompleted ?? completedWakeUpChecks.length > 0,
      wakeUpCheckTypes: completedWakeUpChecks,
      completedWakeUpChecks,
      wakeUpPhraseAttempts: wakeUpAttemptsRef.current,
      // Never the transcript (rule 7; settlement evidence is scores only).
      recitalTranscript: null,
      recitalAccuracy: recitalResultRef.current?.accuracy ?? null,
      recitalDurationSeconds: recitalResultRef.current?.durationSeconds ?? null,
      recitalSuccess: recitalResultRef.current?.success ?? opts.recitalSuccess ?? null,
      verseBackgroundImageId:
        alarm?.verseBackgroundImageId ?? verseBackgroundImageId ?? null,
    });
  };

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
    if (occurrence && outcome) {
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
      void settle("alarm_recital", body).catch(() => {
        // The queue keeps it and retries; nothing to show here.
      });
    }
    setStep(passed ? "success" : "tryAgain");
  };

  const handleSuccessContinue = () => {
    if (!claimCompletionOnce(completionHandledRef)) return;

    const recitalPassed = recitalResultRef.current?.success ?? true;
    persistWakeEvent({ recitalSuccess: recitalPassed });
    if (!isTest) {
      incrementStreak(recitalPassed, (newStreak) => {
        void promptOnStreakMilestone(newStreak);
      });
      setStreakJustIncremented(true);
    }
    setStep("streak");
  };

  const handleStreakContinue = () => {
    void promptOnFirstAlarmDismissal();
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
            onContinue={() => {
              recitalStartRef.current = Date.now();
              setStep("reciteMemory");
            }}
          />
        );
      case "reciteMemory":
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
            accuracy={lastAccuracy}
            onContinue={handleSuccessContinue}
          />
        );
      case "streak":
        return (
          <StreakCelebration
            streak={streak + (streakJustIncremented ? 0 : 1)}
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
    <View style={styles.container}>
      {renderStep()}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
});
