import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Linking, Platform, ScrollView, StyleSheet, View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { Button, Card, Text as UiText, useTheme } from "@/components/ui";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import RevealedVerse from "./RevealedVerse";
import { useVoiceRecorder } from "@/hooks/useVoiceRecorder";
import { planRecitalInput, type TranscriptionFailure } from "@/lib/learn/recital";

interface ReciteFromMemoryProps {
  reference: string;
  text?: string;
  verseMode?: "memory" | "declare";
  onTranscript: (text: string) => void;
  /**
   * Type the verse instead (accessibility, or the offline fallback, BW-G2-08). `scoredOffline` is
   * true when typing is the fallback because transcription couldn't run.
   */
  onTypeInstead?: (scoredOffline: boolean) => void;
  onBeforeRecording?: () => void | Promise<void>;
  /** Leave without reciting. Offered only when the recording can't go on (D-003: never enforced). */
  onLeave?: () => void;
}

const SLOW_MS = 8000;

export default function ReciteFromMemory({
  reference,
  text = "",
  verseMode = "memory",
  onTranscript,
  onTypeInstead,
  onBeforeRecording,
  onLeave,
}: ReciteFromMemoryProps) {
  const { t } = useTranslation();
  const [failures, setFailures] = useState<TranscriptionFailure[]>([]);
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const { state, hasCapturedAudio, needsSettings, start, stop } = useVoiceRecorder({
    beforeStart: onBeforeRecording,
    onFailure: (kind) => setFailures((f) => [...f, kind]),
  });
  // The offline fallback (lib/learn/recital.ts): offline, transcription down or two failed tries
  // means typing comes first; scoring is the same either way.
  const plan = planRecitalInput({ online: true, microphone: needsSettings ? "denied" : "undetermined", prefersTyping: false, failures });
  const typingFirst = plan.method === "typed";
  const submittingRef = useRef(false);
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    // Cancellable timer also survives React's development effect replay:
    // don't mark the start as consumed before the timer actually runs.
    const timer = setTimeout(() => { void start(); }, 400);
    return () => {
      mountedRef.current = false;
      clearTimeout(timer);
    };
  }, [start]);

  const handleDone = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    try {
      const transcript = await stop();
      if (mountedRef.current && transcript !== null) onTranscript(transcript);
    } finally {
      submittingRef.current = false;
    }
  };

  const handleManualStart = async () => {
    await start();
  };

  const isDeclare = verseMode === "declare";
  const isRecording = state === "recording";
  const busy = state === "transcribing";
  // How long this recording has run, for the "Listening" line.
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!isRecording) return;
    setSeconds(0);
    const timer = setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [isRecording]);
  const clock = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  const failed = state === "error";
  // A microphone or a check that takes too long gets the same way out as one that failed.
  const waiting = !isRecording && !failed;
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!waiting) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [waiting]);
  const wayOut = failed || slow;
  const status = isRecording ? "listening" : busy ? "processing" : "starting";
  return (
    <View style={{ flex: 1, paddingTop: insets.top + 16, paddingBottom: Math.max(insets.bottom, 8) + 8, paddingHorizontal: 20, gap: 14 }}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={{ gap: 18 }}>
        <UiText variant="title.1" align="center" accessibilityRole="header">
          {t(failed ? "wakeFlow.notHeard" : isDeclare ? "wakeFlow.read" : "wakeFlow.keepGoing")}
        </UiText>
        <UiText variant="callout" color="text.secondary" align="center">
          {t("ui.scripture.reference", { reference, edition: t("bible.editionShort.engwebp") })}
        </UiText>
        {isDeclare ? <RevealedVerse text={text} reading={isRecording} showAll={failed} /> : null}
        {failed ? (
          <Card tone="bg.streak">
            <UiText variant="title.3">{t(needsSettings ? "wakeFlow.micOff" : "wakeFlow.stillOpen")}</UiText>
            <UiText variant="callout" color="text.secondary" accessibilityLiveRegion="polite" style={{ marginTop: 4 }}>
              {t(needsSettings ? "wakeFlow.denied" : "wakeFlow.unavailable")}
            </UiText>
          </Card>
        ) : (
          <View style={{ alignItems: "center", gap: 12 }}>
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
              style={[styles.mic, { backgroundColor: theme.colors[isRecording ? "text.primary" : "fill.track"] }]}>
              <Ionicons name="mic" size={34} color={theme.colors[isRecording ? "text.onBrand" : "text.secondary"]} />
            </View>
            <View style={{ flexDirection: "row", gap: 6 }}>
              <UiText variant="callout" color="text.success" accessibilityLiveRegion="polite">{t(`wakeFlow.${status}`)}</UiText>
              {isRecording ? <UiText variant="callout" color="text.success">{clock}</UiText> : null}
            </View>
          </View>
        )}
        {!failed && !isDeclare ? (
          <Card tone="bg.info">
            <UiText variant="title.3">{t("wakeFlow.speak")}</UiText>
            <UiText variant="callout" color="text.secondary" style={{ marginTop: 4 }}>{t("wakeFlow.speakBody")}</UiText>
          </Card>
        ) : null}
      </ScrollView>
      {state === "error" ? <>
        {needsSettings && Platform.OS !== "web" && (
          <Button label={t("wakeFlow.settings")} variant="secondary" onPress={() => void Linking.openSettings().catch(() => {})} />
        )}
        <Button label={t("actions.tryAgain")} variant={typingFirst ? "secondary" : "primary"}
          onPress={hasCapturedAudio ? handleDone : handleManualStart} testID="retry-verse-recording" />
      </> : (
        <Pressable accessibilityRole="button" onPress={handleDone} disabled={!isRecording}
          testID="finish-verse-recording" style={[styles.finish, { backgroundColor: theme.colors["fill.brand"], opacity: isRecording ? 1 : 0.55 }]}>
          <UiText variant="button" color="text.onBrand">{t(isDeclare ? "wakeFlow.finishDeclare" : "wakeFlow.finish")}</UiText>
        </Pressable>
      )}
      {/* Typing and leaving are for when speaking can't work, so the page stays quiet while reciting (D-046). */}
      {wayOut && onTypeInstead && <Button label={t("alarmRecital.typeInstead")} variant={typingFirst ? "primary" : "secondary"}
        onPress={() => onTypeInstead(typingFirst && plan.scoredOffline)}
        testID={typingFirst ? "type-verse-fallback" : "type-verse-instead"} />}
      {wayOut && onLeave && <Button label={t("wakeFlow.leave")} variant="ghost" size="md" haptic="none" onPress={onLeave} testID="leave-verse-recital" />}
    </View>
  );
}

const styles = StyleSheet.create({
  mic: { width: 80, height: 80, borderRadius: 40, alignItems: "center", justifyContent: "center" },
  finish: { alignItems: "center", justifyContent: "center", borderRadius: 18, minHeight: 56 },
});
