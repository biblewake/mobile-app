/** One branch (Figma Memorize A07): its passages with their real state, and the next one to learn. */
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, LoadingState, ProgressBar, Screen, Text } from "@/components/ui";
import { localized, usePassageRef } from "@/features/learn/content";
import type { BranchPassage, BranchRow, BranchSummary, NewPassagePause } from "@/lib/learn/branches";
import { statusLabelKey } from "@/lib/learn/progressView";
import { HOLD_NEW_AT_DUE } from "@/lib/learn/scheduler";

import { ArtStrip, BackLink, Heading, Notice, RowCard } from "./parts";
import { PassageSheet } from "./PassageSheet";
import type { MemorizeSource } from "./useMemorize";

export interface BranchViewProps {
  source: MemorizeSource;
  known: boolean;
  syncing: boolean;
  summary: BranchSummary;
  rows: readonly BranchRow[];
  pause: NewPassagePause;
  onBack: () => void;
  onRetry: () => void;
  onLearn: (item: BranchPassage) => void;
  onReview: () => void;
  onConfess: (item: BranchPassage) => void;
}

export function BranchView({ source, known, syncing, summary, rows, pause, onBack, onRetry, onLearn, onReview, onConfess }: BranchViewProps) {
  const { t, i18n } = useTranslation();
  const refOf = usePassageRef();
  const [opened, open] = useState<string | null>(null);
  const title = localized(summary.branch.title, i18n.language);
  const subtitle = t("memorize.branch.passages", { count: summary.total });
  const row = rows.find((r) => r.passage.path === opened) ?? null;

  const detail = (r: BranchRow) => {
    if (r.place !== "learned") return t(`memorize.branch.state.${r.place}`);
    const when = r.due ? t("memorize.branch.state.due") : r.reviewIn ? t("memorize.branch.state.reviewIn", { count: r.reviewIn }) : null;
    return [t(statusLabelKey(r.status)), when].filter(Boolean).join(" \u00b7 ");
  };

  if (source === "loading") {
    return (
      <Screen inTabs testID="memorize-branch-screen">
        <BackLink onPress={onBack} />
        <Heading title={title} subtitle={subtitle} />
        <LoadingState />
      </Screen>
    );
  }

  const footer = pause === "backlog"
    ? <Button testID="branch-review" label={t("memorize.branch.review")} onPress={onReview} />
    : !pause && summary.next
      ? <Button testID="branch-learn" label={t("memorize.branch.learnNext")} onPress={() => summary.next && onLearn(summary.next)} />
      : undefined;

  return (
    <Screen inTabs testID="memorize-branch-screen" footer={footer}>
      <BackLink onPress={onBack} />
      <Heading title={title} subtitle={subtitle} />
      <ArtStrip name="E07-branch" height={106} focus={0.55} />
      {known ? (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
            <Text variant="callout">{t("memorize.branch.progress")}</Text>
            <Text variant="callout" color="text.success">{t("memorize.branch.ratio", { mastered: summary.mastered, total: summary.total })}</Text>
          </View>
          <ProgressBar progress={summary.total ? summary.mastered / summary.total : 0} height={8}
            accessibilityLabel={t("memorize.branch.mastered", { mastered: summary.mastered, total: summary.total })} />
        </View>
      ) : null}
      {source === "guest" ? <Notice text={t("memorize.guest")} /> : null}
      {source === "stale" ? <Notice text={t("memorize.stale")} onRetry={onRetry} /> : null}
      {source === "unavailable" ? <Notice text={t("memorize.unavailable")} onRetry={onRetry} /> : null}
      {syncing ? <Notice text={t("memorize.sync")} /> : null}
      {pause === "backlog" ? <Notice text={t("memorize.branch.pausedBacklog", { limit: HOLD_NEW_AT_DUE })} />
        : pause === "today" && summary.next ? <Notice text={t("memorize.branch.pausedToday")} /> : null}
      {rows.map((r, index) => (
        <RowCard key={r.passage.path} testID={`branch-passage-${index + 1}`} title={refOf(r.passage.ref)} subtitle={detail(r)}
          check={r.mastered && !r.due} emphasis={r.place === "next" || r.due}
          action={r.due ? t("memorize.branch.pill.review") : r.place === "next" && !pause ? t("memorize.branch.pill.start") : t("memorize.branch.pill.view")}
          onPress={() => open(r.passage.path)} />
      ))}
      <PassageSheet row={row} position={row ? rows.indexOf(row) + 1 : 0} count={rows.length} status={row ? detail(row) : ""} pause={pause}
        onClose={() => open(null)} onLearn={onLearn} onReview={onReview} onConfess={onConfess} />
    </Screen>
  );
}
