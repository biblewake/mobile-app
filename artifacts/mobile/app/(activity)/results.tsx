/**
 * `activity.results` (navigation contract §3.2): shown after a lesson or review settles. It reads
 * the finished activity from the activity store, because session ids never go in URLs.
 */
import { useRouter, type Href } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";

import { Button, EmptyState, Screen } from "@/components/ui";
import { useFinishedActivity } from "@/features/learn/activityStore";
import { ResultsBody } from "@/features/learn/ResultsBody";
import { hrefForScreen } from "@/features/shell/deepLinks";

export default function ResultsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const activity = useFinishedActivity();

  const done = () => {
    if (router.canGoBack()) router.back();
    else router.replace(hrefForScreen("tabs.memorize", {}) as Href);
  };

  return (
    <Screen testID="results-screen" footer={<Button testID="results-continue" label={t("results.continue")} onPress={done} />}>
      {activity ? <ResultsBody activity={activity} /> : <EmptyState icon="book-outline" title={t("results.nothing")} />}
    </Screen>
  );
}
