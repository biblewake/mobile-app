import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, useTheme } from "@/components/ui";

import ReciteVisible from "./ReciteVisible";
import ReciteFromMemory from "./ReciteFromMemory";
import TypedRecital from "./TypedRecital";
import TryAgain from "./TryAgain";
import RecitalFinished from "./RecitalFinished";
import WakeUpPhraseTyping from "./WakeUpPhraseTyping";
import { useAlarms } from "@/context/AlarmContext";
import { useAuth } from "@/context/AuthContext";
import { alarmScripture } from "@/features/learn/alarmVerses";
import { setWakeResult } from "@/features/alarms/wakeResultStore";
import {
  alarmAttemptOutcome,
  alarmRecitalBody,
  scoreAlarmRecital,
  type AlarmOccurrence,
} from "@/lib/alarmRecital";
import type { WakeUpCheckType } from "@/lib/wakeUpChecks";
import type { RecitalMethod } from "@/lib/learn/recital";
import { newActivitySessionId, settle, type SettleOutcome } from "@/features/settlement";

/** The device clock, for recital timing in event handlers (never during render). */
const nowMs = () => Date.now();

type Step =
  | "reciteVisible"
  | "reciteMemory"
  | "reciteTyped"
  | "tryAgain"
  | "finished"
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
  verseMode?: "memory" | "declare";
  isTest?: boolean;
  /** The microphone was already tapped on the ringing verse, so listening starts at once (D-046). */
  startNow?: boolean;
  onDismiss: () => void;
  /** The recital passed: leave the alarm screen for the result. */
  onFinished: () => void;
  onReturnToRinging: () => void;
  onAlarmStop?: () => void | Promise<void>;
  interrupted?: boolean;
  onBeforeRecording?: () => void | Promise<void>;
  /** The checks done before the recital, in order. */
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
  verseMode,
  isTest = false,
  startNow = false,
  onDismiss,
  onFinished,
  onReturnToRinging,
  onAlarmStop,
  interrupted = false,
  onBeforeRecording,
  occurrence = null,
}: RecitalFlowProps) {
  const { alarms } = useAlarms();
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [reading, setReading] = useState(false);
  const { user } = useAuth();
  const [step, setStep] = useState<Step>(
    alarmType === "normal" ? "wakeUpPhrase" : startNow ? "reciteMemory" : "reciteVisible"
  );
  const [lastAccuracy, setLastAccuracy] = useState<number | null>(null);
  const [lastPassMark, setLastPassMark] = useState<number | null>(null);

  const recitalStartRef = useRef<number | null>(null);
  const attemptsRef = useRef(0);
  const typedOfflineRef = useRef(false);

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

  /**
   * One spoken or typed attempt, scored on the device by the word-order-aware scorer (memory:
   * the alarm mark; declare: the reading mark). Each scored attempt is settled in the background
   * and never awaited: the alarm has already stopped, and nothing here can hold the user up.
   */
  const handleAttempt = (text: string, method: RecitalMethod, scoredOffline: boolean) => {
    const startedAt = recitalStartRef.current ?? nowMs();
    const result = scoreAlarmRecital(verseText, text, effectiveVerseMode, method);
    setLastAccuracy(result.score);
    setLastPassMark(result.passMark);
    if (!result.heard) {
      // Nothing to score (silence, only "um"): not an attempt.
      setStep("tryAgain");
      return;
    }
    attemptsRef.current += 1;
    const passed = result.passed;
    let settlement: Promise<SettleOutcome> | null = null;
    let activitySessionId: string | null = null;
    const outcome = alarmAttemptOutcome(effectiveVerseMode, result);
    if (!isTest && occurrence?.kind === "scheduled" && outcome) {
      activitySessionId = newActivitySessionId();
      const body = alarmRecitalBody({
        occurrence,
        verseMode: effectiveVerseMode,
        outcome,
        scripture: alarmScripture(verseReference, verseText),
        result,
        attempt: attemptsRef.current,
        scoredOffline,
        activitySessionId,
        startedAtUtc: new Date(startedAt).toISOString(),
        completedAtUtc: new Date(nowMs()).toISOString(),
      });
      const pending = settle("alarm_recital", body);
      pending.catch(() => {
        // The queue keeps it and retries; nothing to show here.
      });
      settlement = pending;
    }
    if (passed && !isTest) {
      setWakeResult(
        { activitySessionId, owner: user?.id ?? null, mode: effectiveVerseMode, reference: verseReference, accuracy: result.score, outcome: null },
        settlement,
      );
    }
    setStep(passed ? "finished" : "tryAgain");
  };

  // Passed: hand over to the result screen, which opens once the alarm screen has closed. A second
  // ring holds it back until that alarm is stopped too.
  const finishedRef = useRef(onFinished);
  useEffect(() => {
    finishedRef.current = onFinished;
  }, [onFinished]);
  useEffect(() => {
    if (step === "finished" && !isTest && !interrupted) finishedRef.current();
  }, [step, isTest, interrupted]);

  const renderStep = () => {
    switch (step) {
      case "reciteVisible":
        return (
          <ReciteVisible
            reference={verseReference}
            text={verseText}
            verseMode={effectiveVerseMode}
            onDeclare={() => setReading(true)}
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
            onLeave={onDismiss}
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
            passMark={lastPassMark}
            verseMode={effectiveVerseMode}
            onTryAgain={() => {
              recitalStartRef.current = Date.now();
              setStep("reciteVisible");
            }}
          />
        );
      case "finished":
        return <RecitalFinished isTest={isTest} onContinue={isTest ? onDismiss : onFinished} />;
      case "wakeUpPhrase":
        return (
          <WakeUpPhraseTyping
            onSuccess={onDismiss}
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
      {/* Not on the verse or while reciting (D-046): the retry page and a failed recording keep the way out. */}
      {(step === "reciteTyped" || step === "tryAgain") && (
        <View style={{ paddingHorizontal: 20, paddingBottom: Math.max(insets.bottom, 8) }}>
          <Button haptic="none" fullWidth variant="ghost" size="md" label={t("wakeFlow.leave")} onPress={onDismiss} />
        </View>
      )}
    </View>
  );
}
