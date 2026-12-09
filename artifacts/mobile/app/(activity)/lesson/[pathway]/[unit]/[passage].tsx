/**
 * `activity.lesson` (navigation contract §3.2). A placeholder until A2's
 * lesson engine (BW-G2-05) and the lesson flow (BW-G2-08) land: the lesson
 * chrome (close ✕, progress bar) around the passage, with one way back.
 */
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";

import { Button, Card, EmptyState, Pill, ProgressBar, Screen, Text, useTheme } from "@/components/ui";
import { findBundle, orderedPassages, passageText, RELEASE_EDITION, usePassageRef } from "@/features/learn/content";
import { hrefForScreen } from "@/features/shell/deepLinks";

export default function LessonScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const refOf = usePassageRef();
  const params = useLocalSearchParams<{ pathway: string; unit: string; passage: string }>();
  const bundle = findBundle(params.pathway ?? "", params.unit ?? "");
  const passage = bundle ? orderedPassages(bundle).find((p) => p.slug === params.passage) : undefined;

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace(hrefForScreen("tabs.learn", {}) as Href);
  };

  const header = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[3] }}>
      <Pressable
        testID="lesson-close"
        accessibilityRole="button"
        accessibilityLabel={t("lesson.close")}
        onPress={close}
        hitSlop={12}
        style={{ minWidth: theme.touchTarget.min, minHeight: theme.touchTarget.min, justifyContent: "center" }}
      >
        <Ionicons name="close" size={30} color={theme.colors["text.secondary"]} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <ProgressBar progress={0} />
      </View>
    </View>
  );

  if (!bundle || !passage) {
    // Content that no longer exists: its empty state with a way to Learn (navigation contract §5).
    return (
      <Screen testID="lesson-screen">
        {header}
        <EmptyState icon="book-outline" title={t("learn.path.unitNotFound")} actionLabel={t("lesson.placeholder.done")} onAction={close} />
      </Screen>
    );
  }

  const ref = refOf(passage.ref);
  return (
    <Screen
      testID="lesson-screen"
      footer={<Button testID="lesson-done" label={t("lesson.placeholder.done")} onPress={close} />}
    >
      {header}
      <Card>
        <View style={{ gap: theme.space[3] }}>
          <Text variant="scripture.lg">{passageText(bundle, passage)}</Text>
          <Text variant="scripture.ref" color="text.accent">
            {t("bible.withEdition", { ref, edition: t(`bible.editionShort.${RELEASE_EDITION}` as "bible.editionShort.engwebp") })}
          </Text>
        </View>
      </Card>
      <Card tone="bg.sunken">
        <View style={{ gap: theme.space[2] }}>
          <Pill icon="construct-outline" tone="milestone" label={t("placeholder.badge")} />
          <Text variant="headline">{t("lesson.placeholder.title")}</Text>
          <Text variant="body" color="text.secondary">
            {t("lesson.placeholder.body")}
          </Text>
        </View>
      </Card>
    </Screen>
  );
}
