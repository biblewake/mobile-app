/**
 * `activity.lesson` (navigation contract §3.2): a whole lesson on one passage (BW-G2-08), from
 * the exercise engine. When it ends, the lesson is settled and the results screen replaces it.
 */
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";

import { EmptyState, Screen } from "@/components/ui";
import { orderedPassages, useBundle } from "@/features/learn/content";
import { LessonHeader } from "@/features/learn/lesson/frame";
import { LessonFlow } from "@/features/learn/lesson/LessonFlow";
import { hrefForScreen } from "@/features/shell/deepLinks";

export default function LessonScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ pathway: string; unit: string; passage: string }>();
  const bundle = useBundle(params.pathway ?? "", params.unit ?? "");
  const passage = bundle ? orderedPassages(bundle).find((p) => p.slug === params.passage) : undefined;

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace(hrefForScreen("tabs.memorize", {}) as Href);
  };

  if (!bundle || !passage) {
    // Content that no longer exists: its empty state with a way to Learn (navigation contract §5).
    return (
      <Screen testID="lesson-screen">
        <LessonHeader progress={0} onClose={close} closeLabel={t("lesson.close")} />
        <EmptyState icon="book-outline" title={t("lesson.notFound")} actionLabel={t("lesson.backToLearn")} onAction={close} />
      </Screen>
    );
  }

  return (
    <LessonFlow
      bundle={bundle}
      passage={passage}
      onClose={close}
      onFinished={() => router.replace(hrefForScreen("activity.results", {}) as Href)}
    />
  );
}
