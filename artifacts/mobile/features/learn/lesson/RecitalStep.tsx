import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, Card, Text, useTheme } from "@/components/ui";
import { gradeRecital, type FirstLettersExercise, type RecallExercise } from "@/lib/learn/exercises";
import type { RecitalScore, WordResult } from "@/lib/learn/recital";

import { ExerciseFrame, FeedbackPanel } from "./frame";
import { RecitalInput, type RecitalAttempt } from "./RecitalInput";
import type { StepProps } from "./types";

/** At most this many words in the "words to practise" line. */
const PRACTISE_WORDS_MAX = 6;

const missedWord = (w: WordResult) => w.status === "wrong" || w.status === "missed";

/** The passage as written, with the words to practise marked in clay (no red, no score shown). */
function MarkedVerse({ words, reference }: { words: WordResult[]; reference: string }) {
  return (
    <Text variant="scripture.md">
      {words.map((w, i) => (
        <Text
          key={w.index}
          variant="scripture.md"
          color={missedWord(w) ? "text.retry" : "text.primary"}
          style={missedWord(w) ? { textDecorationLine: "underline", fontWeight: "700" } : undefined}
        >
          {i > 0 ? " " : ""}
          {w.text}
        </Text>
      ))}{" "}
      <Text variant="scripture.ref">{reference}</Text>
    </Text>
  );
}

/**
 * Recall with first letters as cues (practice) or from memory (the lesson's one unaided step, or
 * a review). Spoken or typed; scored on the device by the word-order-aware scorer with the
 * step's own pass rule. In recall, "Peek at the verse" is a hint: it makes the recall hinted, so
 * it isn't mastery evidence (lib/learn/exercises.ts `summarizeLesson`).
 */
export function RecitalStep({ exercise, material, header, reference, hints, onHint, onDone }: StepProps<FirstLettersExercise | RecallExercise>) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [attempt, setAttempt] = useState<RecitalAttempt | null>(null);
  const [result, setResult] = useState<RecitalScore | null>(null);
  const [peeking, setPeeking] = useState(false);
  const [heardNothing, setHeardNothing] = useState(false);
  const [inputKey, setInputKey] = useState(0);

  const check = () => {
    if (!attempt) return;
    const scored = gradeRecital(material, exercise.expectedText, attempt.text, exercise.mode, attempt.method);
    if (!scored.heard) {
      // Nothing to score (only "um", or punctuation): not an attempt. Clear it and ask again.
      setHeardNothing(true);
      setAttempt(null);
      setInputKey((k) => k + 1);
      return;
    }
    setPeeking(false);
    setResult(scored);
  };

  const peek = () => {
    if (!peeking) onHint();
    setPeeking((p) => !p);
  };

  const prompt =
    exercise.kind === "first_letters" ? t("lesson.prompt.firstLetters") : exercise.mode === "review" ? t("lesson.prompt.review") : t("lesson.prompt.recall");

  let footer: React.ReactNode;
  if (!result) {
    footer = <Button testID="lesson-check" label={t("lesson.check")} disabled={!attempt} onPress={check} />;
  } else {
    const slips = result.words.filter((w) => w.status !== "correct").length;
    const practise = [...new Set(result.words.filter(missedWord).map((w) => w.text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")))]
      .filter(Boolean)
      .slice(0, PRACTISE_WORDS_MAX);
    footer = (
      <FeedbackPanel
        tone={!result.passed ? "retry" : slips > 0 ? "close" : "success"}
        title={result.passed ? (slips === 0 ? t("lesson.feedback.correct") : t("lesson.feedback.passedWithSlips")) : t("lesson.feedback.miss")}
        actionLabel={result.passed ? t("lesson.continue") : t("lesson.gotIt")}
        onAction={() => onDone({ score: result.score, passed: result.passed })}
      >
        {result.counts.near_miss > 0 ? (
          <Text variant="callout" color="text.secondary">
            {t("lesson.feedback.nearMiss")}
          </Text>
        ) : null}
        {slips > 0 ? <MarkedVerse words={result.words} reference={reference} /> : null}
        {practise.length > 0 ? (
          <Text variant="callout">{t("lesson.feedback.practiseWords", { words: practise.join(", ") })}</Text>
        ) : null}
      </FeedbackPanel>
    );
  }

  return (
    <ExerciseFrame testID={`lesson-step-${exercise.kind}`} header={header} prompt={prompt} footer={footer}>
      {exercise.kind === "first_letters" ? (
        <Card>
          <View style={{ gap: theme.space[3] }}>
            <Text variant="scripture.lg" accessibilityHint={reference}>
              {exercise.cues.join(" ")}
            </Text>
            <Text variant="scripture.ref" color="text.accent">
              {reference}
            </Text>
          </View>
        </Card>
      ) : (
        <Card tone={peeking ? "bg.surface" : "bg.info"}>
          <View style={{ gap: theme.space[3], alignItems: peeking ? "flex-start" : "center" }}>
            {peeking ? <Text variant="scripture.md">{exercise.expectedText}</Text> : null}
            <Text variant={peeking ? "scripture.ref" : "title.2"} color={peeking ? "text.accent" : "text.primary"}>
              {reference}
            </Text>
          </View>
        </Card>
      )}
      {exercise.kind === "recall" && !result ? (
        <Button
          testID="lesson-peek"
          label={hints > 0 ? t("lesson.hint.peekUsed", { count: hints }) : t("lesson.hint.peek")}
          variant="ghost"
          size="md"
          icon={peeking ? "eye-off-outline" : "eye-outline"}
          onPress={peek}
        />
      ) : null}
      {heardNothing && !attempt ? (
        <Text variant="callout" color="text.secondary">
          {t("lesson.recital.heardNothing")}
        </Text>
      ) : null}
      <RecitalInput key={inputKey} locked={result !== null} onChange={(a) => {
        setAttempt(a);
        if (a) setHeardNothing(false);
      }} />
    </ExerciseFrame>
  );
}
