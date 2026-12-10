import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, Card, Text, useTheme } from "@/components/ui";
import type { ChunkRevealExercise, ReadAloudExercise } from "@/lib/learn/exercises";

import { localized } from "../content";
import { ExerciseFrame } from "./frame";
import type { StepProps } from "./types";

/** The passage with its reference, as live text (never an image). */
export function VerseCard({ text, reference }: { text: string; reference: string }) {
  const theme = useTheme();
  return (
    <Card>
      <View style={{ gap: theme.space[3] }}>
        <Text variant="scripture.lg">{text}</Text>
        <Text variant="scripture.ref" color="text.accent">
          {reference}
        </Text>
      </View>
    </Card>
  );
}

/** Discover: read the passage, with its words to know and optional background. Never scored. */
export function ReadStep({ exercise, material, header, reference, onDone }: StepProps<ReadAloudExercise>) {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const explanations = material.passage.explanations[i18n.language] ?? material.passage.explanations.en ?? [];
  const context = material.passage.context ? localized(material.passage.context, i18n.language) : "";
  return (
    <ExerciseFrame
      testID="lesson-step-read"
      header={header}
      prompt={t("lesson.prompt.read")}
      footer={<Button testID="lesson-read-done" label={t("lesson.readDone")} onPress={() => onDone({ score: null, passed: true })} />}
    >
      <Text variant="body" color="text.secondary">
        {t("lesson.prompt.readBody")}
      </Text>
      <VerseCard text={exercise.text} reference={reference} />
      {explanations.length > 0 ? (
        <Card tone="bg.sunken">
          <View style={{ gap: theme.space[2] }}>
            <Text variant="headline">{t("lesson.explanations")}</Text>
            {explanations.map((e) => (
              <Text key={e.term} variant="body">
                <Text variant="body" style={{ fontWeight: "700" }}>
                  {e.term}
                </Text>
                {" — "}
                {e.meaning}
              </Text>
            ))}
          </View>
        </Card>
      ) : null}
      {context ? (
        <Card tone="bg.info">
          <View style={{ gap: theme.space[2] }}>
            <Text variant="headline">{t("lesson.context")}</Text>
            <Text variant="body">{context}</Text>
          </View>
        </Card>
      ) : null}
    </ExerciseFrame>
  );
}

/** Learn: the passage a phrase at a time, each new phrase added under the last. Never scored. */
export function ChunksStep({ exercise, header, reference, onDone }: StepProps<ChunkRevealExercise>) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [shown, setShown] = useState(1);
  const all = shown >= exercise.chunks.length;
  return (
    <ExerciseFrame
      testID="lesson-step-chunks"
      header={header}
      prompt={t("lesson.prompt.chunks")}
      footer={
        all ? (
          <Button testID="lesson-chunks-done" label={t("lesson.continue")} onPress={() => onDone({ score: null, passed: true })} />
        ) : (
          <Button testID="lesson-chunks-next" label={t("lesson.nextPhrase")} variant="secondary" haptic="selection" onPress={() => setShown((n) => n + 1)} />
        )
      }
    >
      <Card>
        <View style={{ gap: theme.space[3] }} accessibilityLiveRegion="polite">
          {exercise.chunks.slice(0, shown).map((chunk, i) => (
            <Text key={i} variant="scripture.lg" color={i === shown - 1 ? "text.primary" : "text.secondary"}>
              {chunk}
            </Text>
          ))}
          <Text variant="scripture.ref" color="text.accent">
            {reference}
          </Text>
        </View>
      </Card>
    </ExerciseFrame>
  );
}
