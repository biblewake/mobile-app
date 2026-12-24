/** A paused lesson (Figma Recovery B07): pick it up, or start again. Shows a spinner until the saved lesson is read. */
import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, Card, IconButton, LoadingState, ProgressBar, Screen, Text, useTheme } from "@/components/ui";
import { Art } from "@/features/art/Art";
import { sessionProgress, type LearningSession } from "@/lib/learn/session";

export function ResumeLesson({ reference, session, onResume, onRestart, onClose }: {
  reference: string;
  /** The paused lesson, or null while it is being read. */
  session: LearningSession | null;
  onResume: () => void;
  onRestart: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const close = <IconButton testID="lesson-close" icon="close" accessibilityLabel={t("lesson.close")} onPress={onClose} />;
  if (!session) return <Screen testID="lesson-loading">{close}<LoadingState /></Screen>;
  const total = session.plan.exercises.length;
  return (
    <Screen
      testID="lesson-resume"
      footer={
        <View style={{ gap: theme.space[2] }}>
          <Button testID="lesson-resume-start" label={t("lesson.resume.action")} onPress={onResume} />
          <Button testID="lesson-restart" variant="secondary" label={t("lesson.resume.restart")} onPress={onRestart} />
        </View>
      }
    >
      {close}
      <View style={{ alignItems: "center", gap: theme.space[3], paddingVertical: theme.space[4] }}>
        <Art name="M16-welcome-back" height={132} />
        <Text variant="title.1" align="center" accessibilityRole="header">{t("lesson.resume.title")}</Text>
        <Text color="text.secondary" align="center">{reference}</Text>
      </View>
      <Card>
        <View style={{ gap: theme.space[2] }}>
          <Text variant="headline">{t("lesson.resume.steps", { done: session.results.length, total })}</Text>
          <Text color="text.secondary">{t("lesson.resume.body")}</Text>
          <ProgressBar progress={sessionProgress(session)} fill="fill.brandBright" height={8} accessibilityLabel={t("lesson.resume.steps", { done: session.results.length, total })} />
        </View>
      </Card>
    </Screen>
  );
}
