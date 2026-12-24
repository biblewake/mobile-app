import { Image } from "expo-image";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, Card, Text, useTheme } from "@/components/ui";
import { ILLUSTRATIONS } from "@/features/companion/illustrations";
import { stillFor } from "@/lib/art/artRegistry";
import type { ChunkRevealExercise, ReadAloudExercise } from "@/lib/learn/exercises";

import { localized } from "../content";
import { ExerciseFrame, LessonTip, VerseCard } from "./frame";
import type { StepProps } from "./types";

/** Meet the passage (Figma Memorize B01): read it, with its words to know and optional background. Never scored. */
export function ReadStep({ exercise, material, bundle, header, reference, onDone }: StepProps<ReadAloudExercise>) {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const explanations = material.passage.explanations[i18n.language] ?? material.passage.explanations.en ?? [];
  const context = material.passage.context ? localized(material.passage.context, i18n.language) : "";
  return (
    <ExerciseFrame
      testID="lesson-step-read"
      header={header}
      prompt={t("lesson.prompt.read")}
      subtitle={reference}
      footer={<Button testID="lesson-read-done" label={t("lesson.readDone")} onPress={() => onDone({ score: null, passed: true })} />}
    >
      <Image source={ILLUSTRATIONS[stillFor("E12-open-bible")]} contentFit="cover" contentPosition={{ top: "62%", left: "50%" }}
        style={{ height: 150, borderRadius: theme.radius.lg, backgroundColor: theme.colors["bg.streak"] }}
        accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
      <VerseCard eyebrow={localized(bundle.pathway.title, i18n.language)} note={t("bible.editions.engwebp")}>
        <Text variant="scripture.md">{exercise.text}</Text>
      </VerseCard>
      <LessonTip text={t("lesson.readTip")} />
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

/**
 * Read it a phrase at a time (Figma Memorize B02, without audio: there is none). The whole passage
 * stays in view while each phrase is highlighted in turn. Never scored.
 */
export function ChunksStep({ exercise, material, header, reference, onDone }: StepProps<ChunkRevealExercise>) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [at, setAt] = useState(0);
  const count = exercise.chunks.length;
  const last = at >= count - 1;
  return (
    <ExerciseFrame
      testID="lesson-step-chunks"
      header={header}
      prompt={t("lesson.prompt.chunks")}
      subtitle={reference}
      footer={
        last ? (
          <Button testID="lesson-chunks-done" label={t("lesson.continue")} onPress={() => onDone({ score: null, passed: true })} />
        ) : (
          <Button testID="lesson-chunks-next" label={t("lesson.nextPhrase")} onPress={() => setAt((n) => n + 1)} />
        )
      }
    >
      <VerseCard note={t("lesson.prompt.readBody")}>
        <Text variant="scripture.md">{material.text}</Text>
      </VerseCard>
      <Text variant="title.3" accessibilityRole="header">{t("lesson.phrases", { count })}</Text>
      <View style={{ gap: theme.space[2] }}>
        {exercise.chunks.map((chunk, i) => {
          const on = i === at;
          return (
            <View key={i} accessible accessibilityLabel={t("lesson.phraseOf", { number: i + 1, total: count, text: chunk })} accessibilityState={{ selected: on }}
              style={{ minHeight: 48, justifyContent: "center", padding: theme.space[3], borderRadius: theme.radius.lg, borderWidth: on ? 2 : 1,
                borderColor: theme.colors[on ? "fill.brandBright" : "border.subtle"], backgroundColor: theme.colors[on ? "bg.info" : "bg.surface"] }}>
              <Text variant="headline" color={i > at ? "text.secondary" : "text.primary"}>{chunk}</Text>
            </View>
          );
        })}
      </View>
    </ExerciseFrame>
  );
}
