import { getRecordingPermissionsAsync } from "expo-audio";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Keyboard, Linking, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Button, Card, ConfirmDialog, SelectionCard, Sheet, Text, TextField, useTheme } from "@/components/ui";
import { Art } from "@/features/art/Art";
import { useVoiceRecorder } from "@/hooks/useVoiceRecorder";
import { firstLetters, type FirstLettersExercise, type RecallExercise } from "@/lib/learn/exercises";
import { planRecitalInput, type RecitalMethod, type TranscriptionFailure } from "@/lib/learn/recital";
import { elapsedTime, METER_BARS, nextLevels } from "@/lib/learn/recitalDisplay";

import { ExerciseFrame, LessonTip, VerseCard } from "./frame";
import type { StepProps } from "./types";

export interface RecitalAttempt {
  text: string;
  method: RecitalMethod;
  scoredOffline: boolean;
}

/** The recorder at work (Figma Memorize B08): real levels, including silence. Never saved or sent. */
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
    <>
      <View accessible={false} style={{ height: 56, flexDirection: "row", alignItems: "center", gap: 4 }}>
        {samples.map((value, index) => (
          <View key={index} style={{ height: 4 + 52 * value, width: 4, borderRadius: 2, backgroundColor: theme.colors["fill.brandBright"] }} />
        ))}
      </View>
      <Text variant="title.2" accessibilityLabel={t("lesson.recital.timer", { time: elapsedTime(elapsed) })}>{elapsedTime(elapsed)}</Text>
    </>
  );
}

type Props = Pick<StepProps<FirstLettersExercise | RecallExercise>, "exercise" | "material" | "header" | "reference" | "hints" | "onHint"> & {
  /** Return false when there is no usable speech or typed response. */
  onCheck: (attempt: RecitalAttempt) => boolean;
};

export function RecitalInput({ exercise, material, header, reference, hints, onHint, onCheck }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { space } = theme;
  const [failures, setFailures] = useState<TranscriptionFailure[]>([]);
  const [prefersTyping, setPrefersTyping] = useState(false);
  // The choice on the ready screen. Nothing starts until the button is pressed.
  const [method, setMethod] = useState<RecitalMethod>("speech");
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

  const title = typing ? t("lesson.recital.typedTitle") : active ? t("lesson.recital.speakTitle")
    : retry ? (serviceRetry ? t("lesson.recital.serviceRetry") : t("lesson.recital.unclear"))
    : practice ? t("lesson.prompt.firstLetters") : t("lesson.prompt.recall");
  const status = recording ? t("lesson.recital.listening") : starting ? t("lesson.recital.starting") : t("lesson.recital.transcribing");
  const fallback = plan.reason === "prefers_typing" || plan.reason === "speech" || plan.reason === "retry_speech" ? null : plan.reason;
  const switchToTyping = () => { discard(); setPrefersTyping(true); };
  const switchToSpeech = () => { Keyboard.dismiss(); setMethod("speech"); setPrefersTyping(false); };
  const openHelp = () => { Keyboard.dismiss(); discard(); setHelp(true); };

  const helpButton = !practice && !starting && !checking ? (
    <Button testID="lesson-help" variant="ghost" size="md" style={{ alignSelf: "center" }} label={t("lesson.recital.hint")} onPress={openHelp} />
  ) : null;
  const footer = (
    <View style={{ gap: space[2] }}>
      {typing ? (
        <Button testID="lesson-check" label={t("lesson.recital.checkTyped")} disabled={!typed.trim()} onPress={() => {
          setInvalid(!onCheck({ text: typed, method: "typed", scoredOffline: plan.scoredOffline }));
        }} />
      ) : active ? (
        <>
          <Button testID="lesson-check" disabled={!recording} label={recording ? t("lesson.recital.finish") : status} onPress={() => void mic()} />
          {recording ? <Button testID="lesson-discard" variant="ghost" label={t("lesson.recital.discard")} onPress={discard} /> : null}
        </>
      ) : retry ? (
        <>
          <Button testID="lesson-check" label={t("lesson.recital.retry")} onPress={() => void mic()} />
          <Button testID="lesson-cant-speak" variant="secondary" label={t("lesson.recital.typeInstead")} onPress={switchToTyping} />
        </>
      ) : (
        <Button testID="lesson-check" label={t("lesson.recital.start")} onPress={() => (method === "typed" ? setPrefersTyping(true) : void mic())} />
      )}
      {helpButton}
    </View>
  );

  const shownText = cues ? cues.join(" ") : hint === "verse" ? exercise.expectedText : null;
  const cueCard = shownText && (!active || practice) ? (
    <VerseCard eyebrow={practice ? t("lesson.recital.cues") : t("lesson.recital.hintShown")}>
      <Text variant="scripture.md">{shownText}</Text>
    </VerseCard>
  ) : null;

  return (
    <ExerciseFrame testID={`lesson-step-${exercise.kind}`} header={header} prompt={title} subtitle={reference} footer={footer}>
      {cueCard}
      {hints > 0 && !active ? <Text variant="footnote" color="text.secondary">{t("lesson.recital.assisted")}</Text> : null}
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
          <Text variant="footnote" color="text.secondary">{t("lesson.recital.typeTip")}</Text>
          {plan.speechAvailable ? (
            <Button testID="lesson-speak-instead" variant="secondary" label={t("lesson.recital.speakInstead")} onPress={switchToSpeech} />
          ) : null}
        </>
      ) : active ? (
        <>
          <Card tone="bg.info">
            <View accessibilityLiveRegion="polite" style={{ alignItems: "center", justifyContent: "center", gap: space[3], minHeight: 150 }}>
              <Text variant="label" color="text.link">{status}</Text>
              {recording ? <Listening level={recorder.metering} /> : <ActivityIndicator color={theme.colors["fill.brandBright"]} />}
            </View>
          </Card>
          <Text variant="title.3" accessibilityRole="header">{t("lesson.recital.sayWhole")}</Text>
          <Text color="text.secondary">{t("lesson.recital.sayBody")}</Text>
          {recording ? <Button testID="lesson-cant-speak" variant="secondary" label={t("lesson.recital.typeInstead")} onPress={switchToTyping} /> : null}
        </>
      ) : retry ? (
        <>
          <View style={{ alignItems: "center", paddingVertical: space[3] }}><Art name="M04-listening" height={132} /></View>
          <Text align="center" color="text.secondary">{serviceRetry ? t("lesson.recital.serviceTip") : t("lesson.recital.unclearBody")}</Text>
          {serviceRetry ? null : (
            <Card tone="bg.info">
              <Text variant="headline">{t("lesson.recital.quieter")}</Text>
              <Text color="text.secondary">{t("lesson.recital.quieterBody")}</Text>
            </Card>
          )}
        </>
      ) : (
        <>
          <LessonTip text={t(practice ? "lesson.recital.practiceTip" : "lesson.recital.readyTip")} />
          <SelectionCard testID="lesson-method-speech" icon="mic-outline" title={t("lesson.recital.speak")} selected={method === "speech"} onPress={() => setMethod("speech")} />
          <SelectionCard testID="lesson-method-typed" icon="create-outline" title={t("lesson.recital.type")} selected={method === "typed"} onPress={() => setMethod("typed")} />
        </>
      )}
      <Sheet visible={help} onClose={() => setHelp(false)} title={t("lesson.recital.help")} closeLabel={t("lesson.recital.resume")} testID="lesson-help-sheet">
        <Text color="text.secondary">{t("lesson.recital.helpBody")}</Text>
        <View style={{ gap: space[2] }}>
          <Button testID="lesson-letters" label={t("lesson.recital.letters")} onPress={() => showHint("letters")} />
          <Button testID="lesson-peek" variant="secondary" label={t("lesson.hint.peek")} onPress={() => showHint("verse")} />
          <Button testID="lesson-keep-recalling" variant="ghost" label={t("lesson.recital.resume")} onPress={() => setHelp(false)} />
        </View>
      </Sheet>
      <ConfirmDialog visible={explain} title={t("lesson.recital.permissionTitle")} message={t("lesson.recital.permissionBody")}
        confirmLabel={t("lesson.continue")} cancelLabel={t("lesson.recital.typeInstead")}
        onConfirm={() => { setExplain(false); void mic(true); }}
        onCancel={() => { setExplain(false); setPrefersTyping(true); }} />
    </ExerciseFrame>
  );
}
