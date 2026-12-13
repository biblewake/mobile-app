import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Keyboard, View, useWindowDimensions } from "react-native";

import { Button, ScriptureCard, Text, TextField, useTheme } from "@/components/ui";
import { blankFeedback } from "@/lib/learn/lessonPresentation";
import { gradeMissingWords, type MissingWordSegment, type MissingWordsExercise } from "@/lib/learn/exercises";

import { usePassageRef } from "../content";
import { ExerciseFrame, FeedbackPanel, LessonTip } from "./frame";
import { WordTile } from "./WordTile";
import type { StepProps } from "./types";

type Blank = Extract<MissingWordSegment, { kind: "blank" }>;

/**
 * Reconstruct: fill the gaps. With choices, tap a gap and pick a word (every option is a word
 * from the unit's Scripture text). Typed, each gap gets its own labelled field. Near spellings
 * count, and the feedback shows the passage as written.
 */
export function MissingWordsStep({ exercise, material, header, reference, onDone }: StepProps<MissingWordsExercise>) {
  const theme = useTheme();
  const refOf = usePassageRef();
  const { width, fontScale } = useWindowDimensions();
  const { t } = useTranslation();
  const blanks = useMemo(() => exercise.segments.filter((s): s is Blank => s.kind === "blank"), [exercise]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [active, setActive] = useState<string | null>(blanks[0]?.blankId ?? null);
  const [grade, setGrade] = useState<ReturnType<typeof gradeMissingWords> | null>(null);
  const numberOf = (id: string) => blanks.findIndex((b) => b.blankId === id) + 1;
  const complete = blanks.every((b) => (answers[b.blankId] ?? "").trim() !== "");
  const choice = exercise.input === "choice";

  const pick = (blankId: string, word: string) => {
    setAnswers((a) => ({ ...a, [blankId]: word }));
    const next = blanks.find((b) => b.blankId !== blankId && !(answers[b.blankId] ?? "").trim());
    setActive(next?.blankId ?? blankId);
  };

  const check = () => {
    Keyboard.dismiss();
    setGrade(gradeMissingWords(exercise, answers, material.rules, material.locale));
  };

  const footer =
    grade === null ? (
      <Button testID="lesson-check" label={t("lesson.check")} disabled={!complete} onPress={check} />
    ) : (
      <FeedbackPanel
        tone={blankFeedback(grade)}
        title={!grade.correct ? t("lesson.feedback.miss") : blankFeedback(grade) === "close" ? t("lesson.nearSpelling") : t("lesson.feedback.correct")}
        actionLabel={grade.correct ? t("lesson.continue") : t("lesson.gotIt")}
        onAction={() => onDone({ score: null, passed: grade.correct })}
      >
        {grade.correct && !grade.blanks.some((b) => b.close) ? null : (
          <Text variant="scripture.md">
            {material.text} <Text variant="scripture.ref">{reference}</Text>
          </Text>
        )}
      </FeedbackPanel>
    );

  const activeBlank = blanks.find((b) => b.blankId === active);

  return (
    <ExerciseFrame
      testID="lesson-step-missing"
      header={header}
      prompt={choice ? t("lesson.prompt.missing") : t("lesson.prompt.missingTyped")}
      footer={footer}
    >
      <Text color="text.secondary">{choice ? t("lesson.choosePrompt") : t("lesson.typePrompt")}</Text>
      <ScriptureCard reference={refOf(exercise.ref)}>
        <Text variant="scripture.lg">
          {exercise.segments.map((s, i) => {
            if (s.kind === "text") return <Text key={i} variant="scripture.lg">{s.text}</Text>;
            const n = numberOf(s.blankId);
            const word = answers[s.blankId];
            const result = grade?.blanks.find((b) => b.blankId === s.blankId);
            const color = result ? (result.correct ? "text.success" : "text.retry") : active === s.blankId ? "text.link" : "text.primary";
            return (
              <Text
                key={i}
                testID={`lesson-blank-${s.blankId}`}
                variant="scripture.lg"
                color={color}
                accessibilityRole={choice && !grade ? "button" : undefined}
                accessibilityLabel={word ? t("lesson.blankFilled", { number: n, word }) : t("lesson.blankEmpty", { number: n })}
                onPress={choice && !grade ? () => setActive(s.blankId) : undefined}
                style={{ textDecorationLine: "underline", fontWeight: "700",
                  backgroundColor: active === s.blankId && !grade ? theme.colors["bg.info"] : undefined }}
              >
                {word ? word : "_____"}
              </Text>
            );
          })}
        </Text>
      </ScriptureCard>
      {choice && activeBlank && !grade ? (
        <View style={{ gap: theme.space[2] }}>
          <Text variant="footnote" color="text.secondary">
            {t("lesson.chooseFor", { number: numberOf(activeBlank.blankId) })}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: theme.space[2] }}>
            {activeBlank.options.map((option) => (
              <View key={option} style={{ width: width < 340 || fontScale > 1.25 ? "100%" : "48%" }}>
                <WordTile
                  testID={`lesson-option-${option}`}
                  label={option}
                  accessibilityLabel={option}
                  selected={answers[activeBlank.blankId] === option}
                  onPress={() => pick(activeBlank.blankId, option)}
                />
              </View>
            ))}
          </View>
          <LessonTip text={t("lesson.wordTip")} />
        </View>
      ) : null}
      {!choice
        ? blanks.map((b) => (
            <TextField
              key={b.blankId}
              testID={`lesson-input-${b.blankId}`}
              label={t("lesson.blankLabel", { number: numberOf(b.blankId) })}
              value={answers[b.blankId] ?? ""}
              editable={!grade}
              autoCapitalize="none"
              autoCorrect={false}
              onChangeText={(text) => setAnswers((a) => ({ ...a, [b.blankId]: text }))}
            />
          ))
        : null}
    </ExerciseFrame>
  );
}
