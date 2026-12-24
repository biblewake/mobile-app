/** One passage (`memorize.passage`): its text, progress and what to do with it. */
import { useLocalSearchParams } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";

import { RELEASE_EDITION } from "@/features/learn/content";
import { refreshLearnProgress, useSettledHistory } from "@/features/learn/progress";
import { PassageDetailView } from "@/features/memorize/PassageDetailView";
import { useMemorize } from "@/features/memorize/useMemorize";
import { useMemorizeNav } from "@/features/memorize/useMemorizeNav";
import { PlaceholderScreen } from "@/features/shell/PlaceholderScreen";
import { branchRows } from "@/lib/learn/branches";
import { recallHistory } from "@/lib/learn/scriptureLibrary";

export default function PassageScreen() {
  const { t } = useTranslation();
  const { pathway, unit, passage } = useLocalSearchParams<{ pathway: string; unit: string; passage: string }>();
  const { source, known, plan, view, today } = useMemorize();
  const history = useSettledHistory();
  const nav = useMemorizeNav();
  const path = `${pathway}/${unit}/${passage}`;
  const branch = plan.branches.find((b) => b.branch.slug === pathway)?.branch;
  const row = branch ? branchRows(branch, view, today).find((r) => r.passage.path === path) : undefined;
  if (!row) {
    // A link to content that isn't available: its empty state with a way back (navigation contract §5).
    return (
      <PlaceholderScreen title={t("nav.memorize.passage")} icon="map" heading={t("passageDetail.notFound")} body={t("learn.placeholder.body")}
        next={{ screen: "tabs.memorize", label: t("learn.unit.backToLearn") }} />
    );
  }
  return (
    <PassageDetailView
      source={source}
      known={known}
      row={row}
      progress={known ? (view.byPath.get(path) ?? null) : null}
      history={known ? recallHistory(history, path, RELEASE_EDITION) : []}
      pause={known ? plan.pause : null}
      onBack={nav.back}
      onRetry={() => void refreshLearnProgress()}
      onLearn={nav.learn}
      onReview={nav.review}
      onAlarm={nav.alarm}
      onConfess={nav.confess}
    />
  );
}
