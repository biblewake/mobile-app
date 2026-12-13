import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, ScriptureCard, Text, useTheme } from "@/components/ui";
import { usePassageRef } from "../content";
import { gradeArrange, type ArrangePhrasesExercise } from "@/lib/learn/exercises";

import { ExerciseFrame, FeedbackPanel } from "./frame";
import type { StepProps } from "./types";
import { WordTile } from "./WordTile";

/**
 * Reconstruct: tap the phrases in order (§4.3 word tiles). A chosen tile moves to the answer
 * line and greys out in the bank; tapping it on the answer line puts it back. Check turns olive
 * when every tile is placed.
 */
export function ArrangeStep({ exercise, material, header, reference, onDone }: StepProps<ArrangePhrasesExercise>) {
  const theme = useTheme();
  const refOf = usePassageRef();
  const { t } = useTranslation();
  const [order, setOrder] = useState<string[]>([]);
  const [checked, setChecked] = useState<boolean | null>(null);
  const textOf = new Map(exercise.tiles.map((tile) => [tile.id, tile.text]));
  const complete = order.length === exercise.tiles.length;

  const check = () => setChecked(gradeArrange(exercise, order).correct);

  const footer =
    checked === null ? (
      <Button testID="lesson-check" label={t("lesson.check")} disabled={!complete} onPress={check} />
    ) : (
      <FeedbackPanel
        tone={checked ? "success" : "retry"}
        title={checked ? t("lesson.feedback.correct") : t("lesson.feedback.miss")}
        actionLabel={checked ? t("lesson.continue") : t("lesson.gotIt")}
        onAction={() => onDone({ score: null, passed: checked })}
      >
        {checked ? null : (
          <Text variant="scripture.md">
            {material.text} <Text variant="scripture.ref">{reference}</Text>
          </Text>
        )}
      </FeedbackPanel>
    );

  return (
    <ExerciseFrame testID="lesson-step-arrange" header={header} prompt={t("lesson.prompt.arrange")} footer={footer}>
      <ScriptureCard reference={refOf(exercise.ref)} aside={t("lesson.phraseCount", { shown: order.length, total: exercise.tiles.length })}>
        <View accessibilityLabel={t("lesson.arrangeAnswer")} style={{ minHeight: 120, gap: theme.space[2] }}>
          {order.length === 0 ? (
            <Text variant="body" color="text.secondary">
              {t("lesson.arrangeEmpty")}
            </Text>
          ) : (
            order.map((id) => (
              <WordTile
                key={id}
                testID={`lesson-answer-${id}`}
                label={textOf.get(id) ?? ""}
                accessibilityLabel={t("lesson.tileLabel", { text: textOf.get(id) ?? "" })}
                used={checked !== null}
                onPress={() => setOrder((o) => o.filter((x) => x !== id))}
              />
            ))
          )}
        </View>
      </ScriptureCard>
      <View style={{ gap: theme.space[2] }}>
        {exercise.tiles.map((tile) => (
          <WordTile
            key={tile.id}
            testID={`lesson-tile-${tile.id}`}
            label={tile.text}
            accessibilityLabel={t("lesson.tileLabel", { text: tile.text })}
            used={order.includes(tile.id) || checked !== null}
            onPress={() => setOrder((o) => [...o, tile.id])}
          />
        ))}
      </View>
    </ExerciseFrame>
  );
}
