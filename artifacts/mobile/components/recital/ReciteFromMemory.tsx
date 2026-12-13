import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { Haptics } from "@/lib/haptics";
import { Button, ScriptureCard, useTheme } from "@/components/ui";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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
}

export default function ReciteFromMemory({
  reference,
  text = "",
  verseMode = "memory",
  onTranscript,
  onTypeInstead,
  onBeforeRecording,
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
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      const transcript = await stop();
      if (mountedRef.current && transcript !== null) onTranscript(transcript);
    } finally {
      submittingRef.current = false;
    }
  };

  const handleManualStart = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    await start();
  };

  const isDeclare = verseMode === "declare";
  const isRecording = state === "recording";
  const busy = state === "transcribing";
  const status = isRecording ? "listening" : busy ? "processing" : "starting";
  return (
    <View style={{ flex: 1, paddingTop: insets.top + 16, paddingHorizontal: 20, gap: 14 }}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={{ gap: 18 }}>
        <Text accessibilityRole="header" style={styles.title}>{t("wakeFlow.silent")}</Text>
        <ScriptureCard reference={reference} style={{ backgroundColor: theme.colors[isDeclare ? "bg.info" : "bg.sunken"] }}>
          {isDeclare ? <Text style={styles.declareVerseText}>{text}</Text> :
            <Text style={styles.message}>{t("alarmEditor.hidden")}</Text>}
        </ScriptureCard>
        <Text accessibilityLiveRegion="polite" style={styles.message}>
          {state === "error" ? t(needsSettings ? "wakeFlow.denied" : "wakeFlow.unavailable") : t(`wakeFlow.${status}`)}
        </Text>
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
          <Text style={{ color: theme.colors["bg.surface"], fontSize: 18, fontWeight: "700" }}>{t("actions.done")}</Text>
        </Pressable>
      )}
      {onTypeInstead && <Button label={t("alarmRecital.typeInstead")} variant={typingFirst ? "primary" : "secondary"}
        onPress={() => onTypeInstead(typingFirst && plan.scoredOffline)}
        testID={typingFirst ? "type-verse-fallback" : "type-verse-instead"} />}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 20, fontFamily: "Inter_700Bold", color: "#19384B" },
  declareVerseText: { fontSize: 24, lineHeight: 34, fontFamily: "Inter_700Bold", color: "#19384B" },
  message: { fontSize: 18, fontFamily: "Inter_600SemiBold", color: "#19384B", textAlign: "center" },
  finish: { alignItems: "center", justifyContent: "center", borderRadius: 18, minHeight: 56 },
});
