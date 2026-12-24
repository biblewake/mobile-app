import { Image } from "expo-image";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View, useWindowDimensions } from "react-native";

import { AnswerFeedbackSheet, Button, Card, IconButton, ProgressBar, Screen, Sheet, Text, useTheme, type CardTone } from "@/components/ui";
import { Art } from "@/features/art/Art";
import { ILLUSTRATIONS } from "@/features/companion/illustrations";
import { stillFor } from "@/lib/art/artRegistry";
import { Haptics } from "@/lib/haptics";

/** Close and progress, for the confession and unavailable-content screens. */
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

/**
 * The top of a lesson (Figma Memorize B01 to B09): close, progress over every step, and the
 * passage being learned. Closing asks first: a saved lesson can be picked up later, a brief or
 * just-opened one can't.
 */
export function LessonChrome({ progress, step, total, caption, saved, onClose }: {
  progress: number; step: number; total: number; caption: string;
  /** Something is saved, so leaving keeps the user's place. */
  saved: boolean;
  onClose: () => void;
}) {
  const [leaving, setLeaving] = useState(false);
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[1] }}>
      <View style={{ flexDirection: "row", gap: theme.space[3], alignItems: "center" }}>
        <IconButton testID="lesson-close" icon="close" accessibilityLabel={t("lesson.close")} onPress={() => setLeaving(true)} />
        <View style={{ flex: 1 }}>
          <ProgressBar progress={progress} fill="fill.brandBright" height={10} accessibilityLabel={t("lesson.stepOf", { step, total })} />
        </View>
      </View>
      <Text variant="caption" color="text.secondary" align="center">{caption}</Text>
      <Sheet visible={leaving} onClose={() => setLeaving(false)} title={t(saved ? "lesson.pause.title" : "lesson.exitTitle")} closeLabel={t("lesson.pause.keep")} testID="lesson-pause">
        <Text color="text.secondary">{t(saved ? "lesson.pause.body" : "lesson.exitMessage")}</Text>
        <View style={{ gap: theme.space[2] }}>
          <Button testID="lesson-stay" label={t("lesson.pause.keep")} onPress={() => setLeaving(false)} />
          <Button testID="lesson-leave" variant="secondary" label={t(saved ? "lesson.pause.leave" : "lesson.leave")} onPress={onClose} />
        </View>
      </Sheet>
    </View>
  );
}

export function LessonTip({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <View style={{ backgroundColor: theme.colors["bg.info"], borderRadius: theme.radius.lg, padding: theme.space[3],
      gap: theme.space[3], flexDirection: "row", alignItems: "center" }}>
      <Art name="M03-wave" height={56} />
      <Text variant="callout" style={{ flex: 1 }}>{text}</Text>
    </View>
  );
}

export interface ExerciseFrameProps {
  header: React.ReactNode;
  prompt: string;
  /** One line under the title. */
  subtitle?: string;
  children: React.ReactNode;
  footer: React.ReactNode;
  testID?: string;
}

export function ExerciseFrame({ header, prompt, subtitle, children, footer, testID }: ExerciseFrameProps) {
  return (
    <Screen testID={testID} footer={footer}>
      {header}
      <View style={{ gap: 2 }}>
        <Text variant="title.1" accessibilityRole="header">{prompt}</Text>
        {subtitle ? <Text color="text.secondary">{subtitle}</Text> : null}
      </View>
      {children}
    </Screen>
  );
}

export type FeedbackTone = "success" | "close" | "retry";

/** A verse, or part of one, on a tinted card. */
export function VerseCard({ eyebrow, note, tone = "bg.info", children }: { eyebrow?: string; note?: string; tone?: CardTone; children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <Card tone={tone}>
      <View style={{ gap: theme.space[2] }}>
        {eyebrow ? <Text variant="eyebrow">{eyebrow}</Text> : null}
        {children}
        {note ? <Text variant="callout" color="text.secondary">{note}</Text> : null}
      </View>
    </Card>
  );
}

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
