import React, { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { useRatingRequest } from "@/hooks/useRatingRequest";
import ReciteVisible from "./ReciteVisible";
import ReciteFromMemory from "./ReciteFromMemory";
import AnalyzingVerse from "./AnalyzingVerse";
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

type Step =
  | "reciteVisible"
  | "reciteMemory"
  | "analyzing"
  | "tryAgain"
  | "success"
  | "streak"
  | "verseOfDay"
  | "wakeUpPhrase";

interface RecitalFlowProps {
  alarmId: string;
  /**
   * The main alarm's own challenge type — "verse" shows the verse recital
   * flow, "normal" shows a typed wake-up phrase challenge. This is
   * independent of `isWakeUpFollowUp` below: a normal alarm's own ring uses
   * this to decide its challenge, while the follow-up always types a phrase
   * regardless of alarmType.
   */
  alarmType: "verse" | "normal";
  /**
   * True when this ring is the wake-up-check follow-up event that fires
   * ~10 minutes after the main alarm, rather than the main alarm itself.
   * Always shows the typed phrase challenge and skips the streak/verse-of-day
   * flow on completion.
   */
  isWakeUpFollowUp?: boolean;
  verseReference?: string;
  verseText?: string;
  verseVersion?: string;
  verseMode?: "memory" | "declare";
  verseBackgroundImageId?: string | null;
  isTest?: boolean;
  onDismiss: () => void;
  onReturnToRinging: () => void;
  onAlarmStop?: () => void;
  completedWakeUpChecks?: WakeUpCheckType[];
  keepAlarmRinging?: boolean;
}

export default function RecitalFlow({
  alarmId,
  alarmType,
  isWakeUpFollowUp = false,
  verseReference = "",
  verseText = "",
  verseVersion = "NIV",
  verseMode,
  verseBackgroundImageId,
  isTest = false,
  onDismiss,
  onReturnToRinging,
  onAlarmStop,
  completedWakeUpChecks = [],
  keepAlarmRinging = false,
}: RecitalFlowProps) {
  const { streak, incrementStreak, alarms } = useAlarms();
  const { promptOnFirstAlarmDismissal, promptOnStreakMilestone } = useRatingRequest();
  const [step, setStep] = useState<Step>(
    isWakeUpFollowUp || alarmType === "normal" ? "wakeUpPhrase" : "reciteVisible"
  );
  const [spokenText, setSpokenText] = useState("");
  const [streakJustIncremented, setStreakJustIncremented] = useState(false);
  const [lastAccuracy, setLastAccuracy] = useState<number | null>(null);

  const recitalStartRef = useRef<number | null>(null);
  const recitalResultRef = useRef<{
    transcript: string;
    accuracy: number;
    durationSeconds: number;
    success: boolean;
  } | null>(null);

  const wakeUpAttemptsRef = useRef(0);
  const completionHandledRef = useRef(false);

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
      wakeUpCheckRequired: isWakeUpFollowUp || completedWakeUpChecks.length > 0,
      wakeUpCheckCompleted: opts.wakeUpCheckCompleted ?? completedWakeUpChecks.length > 0,
      wakeUpCheckTypes: completedWakeUpChecks,
      completedWakeUpChecks,
      wakeUpPhraseAttempts: wakeUpAttemptsRef.current,
      recitalTranscript: recitalResultRef.current?.transcript ?? null,
      recitalAccuracy: recitalResultRef.current?.accuracy ?? null,
      recitalDurationSeconds: recitalResultRef.current?.durationSeconds ?? null,
      recitalSuccess: recitalResultRef.current?.success ?? opts.recitalSuccess ?? null,
      verseBackgroundImageId:
        alarm?.verseBackgroundImageId ?? verseBackgroundImageId ?? null,
    });
  };

  const handleTranscript = (text: string) => {
    setSpokenText(text);
    recitalStartRef.current = recitalStartRef.current ?? Date.now();
    setStep("analyzing");
  };

  const handleAnalysisResult = (passed: boolean, accuracy: number) => {
    setLastAccuracy(accuracy);
    if (recitalStartRef.current != null) {
      const durationSeconds = Math.round(
        (Date.now() - recitalStartRef.current) / 1000
      );
      recitalResultRef.current = {
        transcript: spokenText,
        accuracy,
        durationSeconds,
        success: passed,
      };
    }

    if (passed) {
      setStep("success");
    } else {
      setStep("tryAgain");
    }
  };

  const handleSuccessContinue = () => {
    if (!claimCompletionOnce(completionHandledRef)) return;
    if (isWakeUpFollowUp) {
      persistWakeEvent({ wakeUpCheckCompleted: true });
      onAlarmStop?.();
      onDismiss();
      return;
    }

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
              onAlarmStop?.();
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
            onTranscript={handleTranscript}
            keepAlarmRinging={keepAlarmRinging}
          />
        );
      case "analyzing":
        return (
          <AnalyzingVerse
            spoken={spokenText}
            target={verseText}
            translation={verseVersion}
            onResult={handleAnalysisResult}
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
