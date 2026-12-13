import { Ionicons } from "@expo/vector-icons";
import { getRecordingPermissionsAsync } from "expo-audio";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Keyboard, Linking, Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Button, Card, ConfirmDialog, Screen, Text, TextField, useTheme } from "@/components/ui";
import { useVoiceRecorder } from "@/hooks/useVoiceRecorder";
import { firstLetters, type FirstLettersExercise, type RecallExercise } from "@/lib/learn/exercises";
import { planRecitalInput, type RecitalMethod, type TranscriptionFailure } from "@/lib/learn/recital";
import { elapsedTime, METER_BARS, nextLevels } from "@/lib/learn/recitalDisplay";

import { LessonTip } from "./frame";
import type { StepProps } from "./types";

export interface RecitalAttempt {
  text: string;
  method: RecitalMethod;
  scoredOffline: boolean;
}

/** Sample real recorder levels, including silence. Never save or send the meter history. */
function Listening({ level }: { level: number }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const current = useRef(level);
  useEffect(() => { current.current = level; }, [level]);
  const [samples, setSamples] = useState<number[]>(() => Array(METER_BARS).fill(0));
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => {
      const sample = current.current;
      setSamples(previous => nextLevels(previous, sample));
      setElapsed(Date.now() - start);
    }, 100);
    return () => clearInterval(timer);
  }, []);
  return (
    <View style={{ alignItems: "center", gap: theme.space[2] }}>
      <Card padding={theme.space[2]}>
        <Text variant="label">{t("lesson.recital.timer", { time: elapsedTime(elapsed) })}</Text>
      </Card>
      <View accessible={false} style={{ height: 56, flexDirection: "row", alignItems: "center", gap: 4 }}>
        {samples.map((value, index) => (
          <View key={index} style={{ height: 4 + 52 * value, width: 4, borderRadius: 2, backgroundColor: theme.colors["fill.brandBright"] }} />
        ))}
      </View>
      <Text align="center" variant="footnote" color="text.secondary">{t("lesson.recital.levels")}</Text>
    </View>
  );
}

type Props = Pick<StepProps<FirstLettersExercise | RecallExercise>, "exercise" | "material" | "header" | "reference" | "hints" | "onHint"> & {
  /** Return false when there is no usable speech or typed response. */
  onCheck: (attempt: RecitalAttempt) => boolean;
};

export function RecitalInput({ exercise, material, header, reference, hints, onHint, onCheck }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { colors, space } = theme;
  const [failures, setFailures] = useState<TranscriptionFailure[]>([]);
  const [prefersTyping, setPrefersTyping] = useState(false);
  const [micDenied, setMicDenied] = useState(false);
  const [explain, setExplain] = useState(false);
  const [typed, setTyped] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [help, setHelp] = useState(false);
  const [hint, setHint] = useState<"letters" | "verse" | null>(null);
  const operation = useRef(0);
  const busy = useRef(false);
  const lastFailure = useRef<TranscriptionFailure | null>(null);
  const recorder = useVoiceRecorder({ onFailure: kind => { lastFailure.current = kind; } });
  const plan = planRecitalInput({ online: true, microphone: micDenied ? "denied" : "undetermined", prefersTyping, failures });
  const typing = plan.method === "typed";
  const recording = recorder.state === "recording";
  const starting = recorder.state === "starting";
  const checking = recorder.state === "transcribing";
  const active = recording || starting || checking;
  const retry = !active && !typing && (plan.reason === "retry_speech" || recorder.state === "error");
  const serviceRetry = retry && (failures.at(-1) === "timeout" || failures.at(-1) === "server");
  const practice = exercise.kind === "first_letters";
  const cues = practice ? exercise.cues : hint === "letters" ? firstLetters(material, 1).cues : null;

  useEffect(() => () => { operation.current++; }, []);

  // An interrupted capture is discarded locally. Never submit it on the user's behalf.
  const reset = recorder.reset;
  useEffect(() => {
    if (!recording && !starting) return;
    const listener = AppState.addEventListener("change", state => {
      if (state !== "background") return;
      operation.current++;
      busy.current = false;
      reset();
    });
    return () => listener.remove();
  }, [recording, starting, reset]);

  // Returning from Settings must never start the microphone or erase a typed response.
  useEffect(() => {
    if (!micDenied) return;
    let alive = true;
    const listener = AppState.addEventListener("change", state => {
      if (state !== "active") return;
      void getRecordingPermissionsAsync().then(permission => {
        if (alive && permission.granted) {
          setPrefersTyping(true);
          setMicDenied(false);
        }
      }).catch(() => {});
    });
    return () => { alive = false; listener.remove(); };
  }, [micDenied]);

  function discard() {
    operation.current++;
    busy.current = false;
    recorder.reset();
  }

  function fail(kind: TranscriptionFailure) {
    recorder.reset();
    setFailures(previous => [...previous, kind]);
  }

  async function mic(confirmed = false) {
    if (busy.current || starting || checking) return;
    const id = ++operation.current;
    busy.current = true;
    try {
      if (recording) {
        lastFailure.current = null;
        const transcript = await recorder.stop();
        if (operation.current !== id) return;
        if (transcript === null) fail(lastFailure.current ?? "bad_audio");
        else if (!transcript.trim() || !onCheck({ text: transcript, method: "speech", scoredOffline: false })) fail("empty_transcript");
        return;
      }
      if (!confirmed) {
        const permission = await getRecordingPermissionsAsync().catch(() => null);
        if (operation.current !== id) return;
        if (!permission?.granted) {
          if (permission?.canAskAgain === false) setMicDenied(true);
          else setExplain(true);
          return;
        }
      }
      setHint(null);
      const started = await recorder.start();
      if (operation.current !== id || started.ok || started.reason === "cancelled") return;
      if (started.reason === "permission" || started.needsSettings) setMicDenied(true);
      else fail("bad_audio");
    } catch {
      if (operation.current === id) fail("bad_audio");
    } finally {
      if (operation.current === id) busy.current = false;
    }
  }

  function showHint(next: "letters" | "verse") {
    onHint();
    setHint(next);
    setHelp(false);
  }

  const title = help ? t("lesson.recital.help") : typing ? t("lesson.recital.typedTitle")
    : recording ? t("lesson.recital.listening") : checking ? t("lesson.recital.transcribing")
    : starting ? t("lesson.recital.starting") : serviceRetry ? t("lesson.recital.serviceRetry") : retry ? t("lesson.recital.unclear")
    : practice ? t("lesson.prompt.firstLetters") : t("lesson.recital.ready");
  const micLabel = recording ? t("lesson.recital.finish") : retry ? t("lesson.recital.retry") : t("lesson.recital.start");
  const fallback = plan.reason === "offline" || plan.reason === "no_microphone" || plan.reason === "too_many_tries" || plan.reason === "transcription_unavailable" ? plan.reason : null;
  const allowHelp = !practice && !checking && !starting && !help;
  const footer = (
    <View style={{ gap: space[1] }}>
      {help ? (
        <Button label={t("lesson.recital.resume")} onPress={() => { setHint(null); setHelp(false); }} />
      ) : typing ? (
        <Button testID="lesson-check" label={t("lesson.recital.checkTyped")} disabled={!typed.trim()} onPress={() => {
          setInvalid(!onCheck({ text: typed, method: "typed", scoredOffline: plan.scoredOffline }));
        }} />
      ) : (
        <Button testID="lesson-check" disabled={starting || checking} label={starting || checking ? title : micLabel} onPress={() => void mic()} />
      )}
      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" }}>
        {!typing ? (
          <Button testID="lesson-cant-speak" variant="ghost" size="md" fullWidth={false}
            label={recording ? t("lesson.recital.discard") : t("lesson.recital.typeInstead")}
            onPress={() => { discard(); setHelp(false); if (!recording) setPrefersTyping(true); }} />
        ) : plan.speechAvailable ? (
          <Button testID="lesson-speak-instead" label={t("lesson.recital.speakInstead")} variant="ghost" size="md" fullWidth={false}
            onPress={() => { Keyboard.dismiss(); setHelp(false); setPrefersTyping(false); }} />
        ) : null}
        {allowHelp ? (
          <Button variant="ghost" size="md" fullWidth={false} label={recording ? t("lesson.recital.stopHelp") : t("lesson.recital.hint")}
            onPress={() => { Keyboard.dismiss(); discard(); setHelp(true); }} />
        ) : null}
      </View>
    </View>
  );
  return (
    <Screen testID={`lesson-step-${exercise.kind}`} footer={footer}>
      {header}
      <Text variant="title.1" accessibilityRole="header" align="center" accessibilityLiveRegion="polite">{title}</Text>
      <Text variant="headline" align="center">{reference}</Text>
      {help ? (
        <>
          <Card>
            <Button variant="secondary" icon="book-outline" label={t("lesson.recital.letters")} onPress={() => showHint("letters")} />
            <Button testID="lesson-peek" variant="ghost" icon="eye-outline" label={t("lesson.hint.peek")} onPress={() => showHint("verse")} />
          </Card>
          <LessonTip text={t("lesson.recital.assisted")} />
        </>
      ) : (
        <>
          {(!active || practice) && (hint || practice) ? (
            <Card tone="bg.info">
              <Text variant="scripture.md">{cues ? cues.join(" ") : exercise.expectedText}</Text>
            </Card>
          ) : null}
          {hints > 0 && !active ? <Text align="center" variant="footnote" color="text.secondary">{t("lesson.recital.assisted")}</Text> : null}
          {typing ? (
            <>
              {fallback ? (
                <Card tone="bg.info">
                  <Text>{t(`lesson.recital.reason.${fallback}`)}</Text>
                  {micDenied ? <Button label={t("lesson.recital.settings")} variant="ghost" onPress={() => void Linking.openSettings().catch(() => {})} /> : null}
                </Card>
              ) : null}
              <TextField testID="lesson-recital-text" label={t("lesson.recital.typeLabel")} multiline
                numberOfLines={5} textAlignVertical="top" placeholder={t("lesson.recital.typeHint")}
                autoCapitalize="none" autoCorrect={false} spellCheck={false} autoComplete="off"
                value={typed} error={invalid ? t("lesson.recital.heardNothing") : null}
                onChangeText={text => { setTyped(text); setInvalid(false); }} />
              <LessonTip text={t("lesson.recital.typeTip")} />
            </>
          ) : (
            <>
              {retry ? <Text align="center" color="text.secondary">{serviceRetry ? t("lesson.recital.serviceTip") : t("lesson.recital.reason.retry_speech")}</Text> : null}
              <View style={{ alignItems: "center", gap: space[3] }}>
                <View style={{ padding: 18, borderRadius: 120, backgroundColor: colors["bg.info"] }}>
                  <View style={{ padding: 18, borderRadius: 96, backgroundColor: colors["border.brand"] }}>
                    <Pressable testID="lesson-mic" accessibilityRole="button" accessibilityLabel={starting || checking ? title : micLabel}
                      accessibilityState={{ busy: starting || checking, disabled: starting || checking }}
                      disabled={starting || checking} onPress={() => void mic()}
                      style={{ width: 108, height: 108, borderRadius: 54, justifyContent: "center", alignItems: "center", backgroundColor: colors["fill.brand"] }}>
                      {starting || checking ? <ActivityIndicator color={colors["text.onBrand"]} /> :
                        <Ionicons name={recording ? "stop" : "mic-outline"} size={48} color={colors["text.onBrand"]} />}
                    </Pressable>
                  </View>
                </View>
                {recording ? <Listening level={recorder.metering} /> : !starting && !checking ? (
                  <Text variant="callout" color="text.secondary">{t("lesson.recital.micOff")}</Text>
                ) : null}
              </View>
              {!active ? <LessonTip text={t("lesson.recital.takeTime")} /> : null}
            </>
          )}
        </>
      )}
      <ConfirmDialog visible={explain} title={t("lesson.recital.permissionTitle")} message={t("lesson.recital.permissionBody")}
        confirmLabel={t("lesson.continue")} cancelLabel={t("lesson.recital.typeInstead")}
        onConfirm={() => { setExplain(false); void mic(true); }}
        onCancel={() => { setExplain(false); setPrefersTyping(true); }} />
    </Screen>
  );
}
