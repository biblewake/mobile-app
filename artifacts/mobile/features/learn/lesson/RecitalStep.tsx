import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Keyboard } from "react-native";

import { Text } from "@/components/ui";
import { gradeRecital, type FirstLettersExercise, type RecallExercise } from "@/lib/learn/exercises";
import type { RecitalScore, WordResult } from "@/lib/learn/recital";
import { markedScripture } from "@/lib/learn/recitalDisplay";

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
  const { t } = useTranslation();
  const [result, setResult] = useState<RecitalScore | null>(null);
  const check = (attempt: RecitalAttempt) => {
    Keyboard.dismiss();
    const scored = gradeRecital(material, exercise.expectedText, attempt.text, exercise.mode, attempt.method);
    if (!scored.heard) return false;
    setResult(scored);
    return true;
  };

  if (!result) {
    return <RecitalInput exercise={exercise} material={material} header={header} reference={reference}
      hints={hints} onHint={onHint} onCheck={check} />;
  }
  const slips = result.words.filter((w) => w.status !== "correct").length;
  const practise = [...new Set(result.words.filter(missedWord).map((w) => w.text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")))]
    .filter(Boolean)
    .slice(0, PRACTISE_WORDS_MAX);
  const footer = (
    <FeedbackPanel
      tone={!result.passed ? "retry" : slips > 0 ? "close" : "success"}
      title={result.passed ? (slips === 0 ? t("lesson.feedback.correct") : t("lesson.feedback.passedWithSlips")) : t("lesson.feedback.miss")}
      actionLabel={result.passed ? t("lesson.continue") : t("lesson.gotIt")}
      onAction={() => onDone({ score: result.score, passed: result.passed }, markedScripture(result.words))}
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
  return (
    <ExerciseFrame testID={`lesson-step-${exercise.kind}`} header={header} prompt={t("lesson.recital.checked")} footer={footer}>
      <Text variant="title.2" align="center">{reference}</Text>
    </ExerciseFrame>
  );
}
