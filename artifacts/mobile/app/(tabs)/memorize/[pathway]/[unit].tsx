/** One branch of the Scripture tree (`memorize.unit`): the whole pathway the linked unit belongs to. */
import { useLocalSearchParams } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";

import { refreshLearnProgress } from "@/features/learn/progress";
import { BranchView } from "@/features/memorize/BranchView";
import { useMemorize } from "@/features/memorize/useMemorize";
import { useMemorizeNav } from "@/features/memorize/useMemorizeNav";
import { PlaceholderScreen } from "@/features/shell/PlaceholderScreen";
import { branchRows } from "@/lib/learn/branches";

export default function BranchScreen() {
  const { t } = useTranslation();
  const { pathway } = useLocalSearchParams<{ pathway: string; unit: string }>();
  const { source, known, syncing, plan, view, today } = useMemorize();
  const nav = useMemorizeNav();
  const summary = plan.branches.find((b) => b.branch.slug === pathway);
  if (!summary) {
    // A link to a branch that isn't available: its empty state with a way back (navigation contract §5).
    return (
      <PlaceholderScreen
        title={t("nav.memorize.unit")}
        icon="map"
        heading={t("learn.path.unitNotFound")}
        body={t("learn.placeholder.body")}
        next={{ screen: "tabs.memorize", label: t("learn.unit.backToLearn") }}
      />
    );
  }
  return (
    <BranchView
      source={source}
      known={known}
      syncing={syncing}
      summary={summary}
      rows={branchRows(summary.branch, view, today)}
      pause={known ? plan.pause : null}
      onBack={nav.back}
      onRetry={() => void refreshLearnProgress()}
      onLearn={nav.learn}
      onReview={nav.review}
      onConfess={nav.confess}
    />
  );
}
