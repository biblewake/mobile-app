/**
 * The Memorize tab (Figma Memorize A01 to A03): what the user has kept, one suggested next step,
 * and the ways into their Scriptures. The states come from the scheduler, not from this file.
 */
import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, LoadingState, Screen, Text, useTheme } from "@/components/ui";
import { localized, usePassageRef } from "@/features/learn/content";
import { HOLD_NEW_AT_DUE } from "@/lib/learn/scheduler";
import type { BranchPassage, MemorizePlan } from "@/lib/learn/branches";

import { ArtStrip, CountTiles, Heading, Notice, RowCard } from "./parts";
import type { MemorizeSource } from "./useMemorize";

export interface MemorizeHomeViewProps {
  source: MemorizeSource;
  known: boolean;
  syncing: boolean;
  plan: MemorizePlan;
  onRetry: () => void;
  onReview: () => void;
  onLearn: (item: BranchPassage) => void;
  onBranch: (slug: string) => void;
  onExplore: () => void;
  onLibrary: () => void;
}

export function MemorizeHomeView(props: MemorizeHomeViewProps) {
  const { source, known, syncing, plan, onRetry, onReview, onLearn, onBranch, onExplore, onLibrary } = props;
  const { t, i18n } = useTranslation();
  const refOf = usePassageRef();
  const { step, current } = plan;
  const reviewing = step.kind === "review" || step.kind === "backlog";
  const subtitle = !known ? "start" : step.kind === "backlog" ? "backlog" : step.kind === "review" ? "review" : plan.mastered || plan.retained || plan.branches.some((b) => b.started) ? "learn" : "start";

  if (source === "loading") {
    return (
      <Screen inTabs testID="memorize-home">
        <Heading title={t("nav.tabs.memorize")} subtitle={t("memorize.home.subtitle.start")} />
        <LoadingState />
      </Screen>
    );
  }

  const title = current ? localized(current.branch.title, i18n.language) : "";
  const branchDetail = !current ? "" : step.kind === "backlog"
    ? t("memorize.row.paused", { limit: HOLD_NEW_AT_DUE })
    : [
        known ? t("memorize.branch.mastered", { mastered: current.mastered, total: current.total }) : t("memorize.branch.passages", { count: current.total }),
        step.kind === "review" && current.next ? t("memorize.branch.nextRef", { ref: refOf(current.next.passage.ref) }) : null,
      ].filter(Boolean).join(" \u00b7 ");

  return (
    <Screen inTabs testID="memorize-home">
      <Heading title={t("nav.tabs.memorize")} subtitle={t(`memorize.home.subtitle.${subtitle}`)} />
      {known ? <CountTiles mastered={plan.mastered} retained={plan.retained} due={plan.due} /> : null}
      {source === "guest" ? <Notice text={t("memorize.guest")} /> : null}
      {source === "stale" ? <Notice text={t("memorize.stale")} onRetry={onRetry} /> : null}
      {source === "unavailable" ? <Notice text={t("memorize.unavailable")} onRetry={onRetry} /> : null}
      {syncing ? <Notice text={t("memorize.sync")} /> : null}

      <NextStepCard plan={plan} known={known} onReview={onReview} onLearn={onLearn} onLibrary={onLibrary} onBranch={onBranch} />

      {step.kind === "review" ? (
        <>
          <Text variant="title.2" accessibilityRole="header">{t("memorize.home.branch")}</Text>
          <ArtStrip name="E07-branch" height={128} focus={0.54} />
        </>
      ) : null}
      {known && step.kind === "backlog" ? (
        <RowCard testID="memorize-schedule" title={t("memorize.row.schedule")} action={t("memorize.row.view")} onPress={onReview}
          subtitle={t("memorize.row.scheduleBody", { due: plan.due, after: plan.deferred })} />
      ) : null}
      {current ? (
        <RowCard testID="memorize-branch" title={title} subtitle={branchDetail} action={t("memorize.row.open")} emphasis={reviewing} onPress={() => onBranch(current.branch.slug)} />
      ) : null}
      <RowCard testID="memorize-explore" title={t("memorize.row.exploreTitle")} subtitle={t("memorize.row.exploreBody")} action={t("memorize.row.explore")} onPress={onExplore} />
      {known ? (
        <RowCard testID="memorize-library" title={t("memorize.row.library")} subtitle={t("memorize.row.libraryBody")} action={t("memorize.row.view")} onPress={onLibrary} />
      ) : null}
    </Screen>
  );
}

/** The one suggested step, on the brand colour. */
function NextStepCard({ plan, known, onReview, onLearn, onLibrary, onBranch }: Pick<MemorizeHomeViewProps, "plan" | "known" | "onReview" | "onLearn" | "onLibrary" | "onBranch">) {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const refOf = usePassageRef();
  const { step, current } = plan;
  if (!current) return <Text color="text.secondary">{t("memorize.branch.empty")}</Text>;

  // Without the library (signed out), practising starts from the branch.
  const practise = () => (known ? onLibrary() : onBranch(current.branch.slug));
  const card = (() => {
    switch (step.kind) {
      case "review":
        return {
          eyebrow: t("memorize.home.review.eyebrow"),
          title: step.due > step.count ? t("memorize.home.some", { count: step.count, due: step.due }) : t("memorize.home.review.title", { count: step.count }),
          body: t("memorize.home.review.body"), action: t("memorize.home.review.action"), onPress: onReview,
        };
      case "backlog":
        return {
          eyebrow: t("memorize.home.backlog.eyebrow"), title: t("memorize.home.some", { count: step.count, due: step.due }),
          body: t("memorize.home.backlog.body", { limit: HOLD_NEW_AT_DUE }), action: t("memorize.home.review.action"), onPress: onReview,
        };
      case "learn":
        return {
          eyebrow: t("memorize.home.learn.eyebrow"), title: t("memorize.home.learn.title", { ref: refOf(step.next.passage.ref) }),
          body: localized(step.branch.title, i18n.language), action: t("memorize.home.learn.action"), onPress: () => onLearn(step.next),
        };
      default:
        return {
          eyebrow: t(`memorize.home.${step.kind}.eyebrow`), title: t(`memorize.home.${step.kind}.title`),
          body: t(`memorize.home.${step.kind}.body`), action: t(`memorize.home.${step.kind}.action`), onPress: practise,
        };
    }
  })();
  const inside = step.kind === "review";
  const button = <Button testID="memorize-next" label={card.action} variant={inside ? "secondary" : "primary"} onPress={card.onPress} />;
  return (
    <>
      <View testID={`memorize-step-${step.kind}`} style={{ gap: theme.space[1], padding: theme.space[4], borderRadius: theme.radius.lg, backgroundColor: theme.colors["fill.brand"] }}>
        <Text variant="eyebrow" color="text.onBrand">{card.eyebrow}</Text>
        <Text variant="title.3" color="text.onBrand" accessibilityRole="header">{card.title}</Text>
        <Text color="text.onBrand">{card.body}</Text>
        {inside ? <View style={{ marginTop: theme.space[2] }}>{button}</View> : null}
      </View>
      {inside ? null : button}
    </>
  );
}
