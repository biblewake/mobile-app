import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import { Button, Card, Text, TextField, useTheme } from "@/components/ui";
import { useVoiceRecorder } from "@/hooks/useVoiceRecorder";
import { planRecitalInput, type RecitalMethod, type TranscriptionFailure } from "@/lib/learn/recital";

export interface RecitalAttempt {
  text: string;
  method: RecitalMethod;
  /** True when typing was the fallback because transcription couldn't run. */
  scoredOffline: boolean;
}

const MIC_SIZE = 96;

/**
 * Say it or type it (DESIGN_DIRECTION §4.4). Speech goes through the `transcribe` function; when
 * that can't run (offline, server trouble, no microphone, two failed tries) the plan in
 * lib/learn/recital.ts switches to typing, which is scored the same way. "I can't speak now" is
 * always on screen. The transcript stays on the device: only scores are ever sent (rule 7).
 */
export function RecitalInput({ onChange, locked }: { onChange: (attempt: RecitalAttempt | null) => void; locked: boolean }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [failures, setFailures] = useState<TranscriptionFailure[]>([]);
  // Each failed transcription moves the fallback plan on (lib/learn/recital.ts).
  const recorder = useVoiceRecorder({ onFailure: (kind) => setFailures((f) => [...f, kind]) });
  const [prefersTyping, setPrefersTyping] = useState(false);
  const [micDenied, setMicDenied] = useState(false);
  const [typed, setTyped] = useState("");
  const [heard, setHeard] = useState<string | null>(null);
  const plan = planRecitalInput({ online: true, microphone: micDenied ? "denied" : "undetermined", prefersTyping, failures });

  const fail = (failure: TranscriptionFailure) => setFailures((f) => [...f, failure]);

  const toggleMic = async () => {
    if (recorder.state === "recording") {
      const transcript = await recorder.stop();
      if (transcript === null) return;
      if (!transcript.trim()) {
        fail("empty_transcript");
        return;
      }
      setHeard(transcript);
      onChange({ text: transcript, method: "speech", scoredOffline: false });
      return;
    }
    setHeard(null);
    onChange(null);
    const started = await recorder.start();
    if (!started.ok && started.reason !== "cancelled") {
      if (started.reason === "permission" || started.needsSettings) setMicDenied(true);
      else fail("bad_audio");
    }
  };

  const switchToTyping = () => {
    recorder.reset();
    setHeard(null);
    setPrefersTyping(true);
    onChange(typed.trim() ? { text: typed, method: "typed", scoredOffline: false } : null);
  };

  if (plan.method === "typed") {
    const reasonKey = plan.reason === "prefers_typing" || plan.reason === "speech" || plan.reason === "retry_speech" ? null : plan.reason;
    return (
      <View style={{ gap: theme.space[3] }}>
        {reasonKey ? (
          <Card tone="bg.info">
            <Text variant="callout">{t(`lesson.recital.reason.${reasonKey}`)}</Text>
          </Card>
        ) : null}
        <TextField
          testID="lesson-recital-text"
          label={t("lesson.recital.typeLabel")}
          hint={t("lesson.recital.typeHint")}
          value={typed}
          editable={!locked}
          multiline
          autoCapitalize="sentences"
          autoCorrect={false}
          onChangeText={(text) => {
            setTyped(text);
            onChange(text.trim() ? { text, method: "typed", scoredOffline: plan.scoredOffline } : null);
          }}
        />
        {plan.speechAvailable && !locked ? (
          <Button
            testID="lesson-speak-instead"
            label={t("lesson.recital.speakInstead")}
            variant="ghost"
            icon="mic-outline"
            onPress={() => {
              setPrefersTyping(false);
              onChange(null);
            }}
          />
        ) : null}
      </View>
    );
  }

  const busy = recorder.state === "starting" || recorder.state === "transcribing";
  const recording = recorder.state === "recording";
  const label = recorder.state === "transcribing" ? t("lesson.recital.transcribing") : recording ? t("lesson.recital.stop") : t("lesson.recital.speak");
  return (
    <View style={{ alignItems: "center", gap: theme.space[3] }}>
      {plan.reason === "retry_speech" ? (
        <Text variant="callout" color="text.secondary" align="center">
          {failures[failures.length - 1] === "empty_transcript" ? t("lesson.recital.heardNothing") : t("lesson.recital.reason.retry_speech")}
        </Text>
      ) : null}
      {heard ? (
        <Card style={{ alignSelf: "stretch" }}>
          <Text variant="scripture.md">{heard}</Text>
        </Card>
      ) : null}
      <Pressable
        testID="lesson-mic"
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ busy, disabled: busy || locked }}
        disabled={busy || locked}
        onPress={() => void toggleMic()}
        style={{
          width: MIC_SIZE,
          height: MIC_SIZE,
          borderRadius: MIC_SIZE / 2,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: theme.colors[recording ? "fill.streak" : "fill.brand"],
          borderBottomWidth: 4,
          borderBottomColor: theme.colors["fill.brandLip"],
          opacity: locked ? 0.5 : 1,
        }}
      >
        {busy ? (
          <ActivityIndicator color={theme.colors["text.onBrand"]} />
        ) : (
          <Ionicons name={recording ? "stop" : "mic"} size={40} color={theme.colors["text.onBrand"]} />
        )}
      </Pressable>
      <Text variant="callout" color="text.secondary" align="center">
        {label}
      </Text>
      {!locked ? <Button testID="lesson-cant-speak" label={t("lesson.recital.cantSpeak")} variant="ghost" onPress={switchToTyping} /> : null}
    </View>
  );
}
