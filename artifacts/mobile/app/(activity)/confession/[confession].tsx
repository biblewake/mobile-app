/**
 * `activity.confession` (navigation contract §3.2): one confession, the quiet screen (BW-G2-08).
 * The `confession` param is the passage slug (confession ids aren't in the IDs contract yet).
 */
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";

import { EmptyState, Screen } from "@/components/ui";
import { ConfessionFlow } from "@/features/learn/confession/ConfessionFlow";
import { useCurrentBundle } from "@/features/learn/content";
import { contentStore } from "@/features/learn/contentStore";
import { LessonHeader } from "@/features/learn/lesson/frame";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { findConfession } from "@/lib/learn/confession";
import { sessionItems } from "@/lib/learn/dailyConfessions";
import { useAuth } from "@/context/AuthContext";

export default function ConfessionScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { confession, more } = useLocalSearchParams<{ confession: string; more?: string }>();
  const { user } = useAuth();
  useCurrentBundle(); // re-render when content loads
  const found = findConfession(contentStore.list(), confession ?? "");

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace(hrefForScreen("tabs.confess", {}) as Href);
  };

  if (!found) {
    return (
      <Screen testID="confession-screen">
        <LessonHeader progress={0} onClose={close} closeLabel={t("lesson.close")} />
        <EmptyState icon="book-outline" title={t("confession.notFound")} actionLabel={t("lesson.backToLearn")} onAction={close} />
      </Screen>
    );
  }
  const passages = sessionItems(found.passage, found.bundle.passages, more);
  return <ConfessionFlow key={[user?.id, confession, more].join(":")} bundle={found.bundle} passages={passages} onClose={close} />;
}
