import { Image } from "expo-image";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View, useWindowDimensions } from "react-native";

import { AnswerFeedbackSheet, ConfirmDialog, IconButton, ProgressBar, Screen, SegmentedProgress, Text, useTheme } from "@/components/ui";
import { ILLUSTRATIONS } from "@/features/companion/illustrations";
import { stillFor } from "@/lib/art/artRegistry";
import { Haptics } from "@/lib/haptics";
import type { LessonStage } from "@/lib/learn/exercises";
import { lessonStageNumber } from "@/lib/learn/lessonPresentation";

/** The review, confession and unavailable-content screens still use continuous progress. */
export function LessonHeader({ progress, onClose, closeLabel }: { progress: number; onClose: () => void; closeLabel: string }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[3] }}>
      <IconButton testID="lesson-close" icon="close" accessibilityLabel={closeLabel} onPress={onClose} />
      <View style={{ flex: 1 }}>
        <ProgressBar progress={progress} />
      </View>
    </View>
  );
}

/** One segment per teaching stage. A long passage may have many exercises within one stage. */
export function StageHeader({ stage, pathway, onClose }: { stage: LessonStage; pathway: string; onClose: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const { t } = useTranslation();
  const { space } = useTheme();
  const number = lessonStageNumber(stage);
  const label = t("lesson.progress", { number });
  return (
    <View style={{ gap: space[5] }}>
      <View style={{ flexDirection: "row", gap: space[3], alignItems: "center" }}>
        <IconButton testID="lesson-close" icon="close" variant="outlined" accessibilityLabel={t("lesson.close")} onPress={() => setConfirm(true)} />
        <View style={{ flex: 1, gap: space[1] }}>
          <SegmentedProgress count={4} done={number - 1} showCurrent label={label} accessibilityLabel={label} />
          <Text variant="eyebrow" color="text.secondary">{pathway}</Text>
        </View>
      </View>
      <Text variant="eyebrow" color="text.link">{t("lesson.step", { number, stage: t(`lesson.stages.${stage}`) })}</Text>
      <ConfirmDialog visible={confirm} title={t("lesson.exitTitle")} message={t("lesson.exitMessage")}
        confirmLabel={t("lesson.leave")} cancelLabel={t("lesson.stay")} onConfirm={onClose}
        onCancel={() => setConfirm(false)} testID="lesson-exit" />
    </View>
  );
}

export function LessonTip({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <View style={{ backgroundColor: theme.colors["bg.info"], borderRadius: theme.radius.md, padding: theme.space[3],
      gap: theme.space[3], flexDirection: "row", alignItems: "center" }}>
      <View style={{ backgroundColor: theme.colors["bg.surface"], borderRadius: 28, padding: 4 }}>
        <Image source={ILLUSTRATIONS[stillFor("M03-wave")]} style={{ width: 48, height: 48 }} contentFit="contain" accessible={false} />
      </View>
      <Text variant="callout" style={{ flex: 1 }}>{text}</Text>
    </View>
  );
}

export interface ExerciseFrameProps {
  header: React.ReactNode;
  prompt: string;
  children: React.ReactNode;
  footer: React.ReactNode;
  testID?: string;
}

export function ExerciseFrame({ header, prompt, children, footer, testID }: ExerciseFrameProps) {
  return (
    <Screen testID={testID} footer={footer}>
      {header}
      <Text variant="title.1" accessibilityRole="header">{prompt}</Text>
      {children}
    </Screen>
  );
}

export type FeedbackTone = "success" | "close" | "retry";

/** Bound the feedback height so a long correction never pushes the action off the screen. */
export function FeedbackPanel({ tone, title, children, actionLabel, onAction }: {
  tone: FeedbackTone;
  title: string;
  children?: React.ReactNode;
  actionLabel: string;
  onAction: () => void;
}) {
  const theme = useTheme();
  const { height } = useWindowDimensions();
  React.useEffect(() => {
    if (tone === "success") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, [tone]);
  return (
    <View style={{ gap: theme.space[2] }}>
      {children ? (
        <ScrollView style={{ maxHeight: height * 0.2 }} contentContainerStyle={{ gap: theme.space[2] }}>
          {children}
        </ScrollView>
      ) : null}
      <ScrollView style={{ maxHeight: height * 0.42 }} scrollEnabled>
        <AnswerFeedbackSheet
          testID={`lesson-feedback-${tone}`}
          state={tone === "success" ? "correct" : tone === "close" ? "close" : "tryAgain"}
          message={title}
          art={<Image source={ILLUSTRATIONS[stillFor(tone === "success" ? "M07-correct" : "M08-try-again")]} style={{ width: 48, height: 48 }} contentFit="contain" accessible={false} />}
          actionLabel={actionLabel}
          onAction={onAction}
          style={{ paddingBottom: theme.space[3] }}
        />
      </ScrollView>
    </View>
  );
}
