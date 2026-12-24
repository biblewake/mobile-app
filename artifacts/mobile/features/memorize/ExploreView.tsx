/**
 * Explore the branches: the tree (Figma Memorize A04) or the same branches as a list (A08). Both do
 * everything. The list opens first for screen readers and larger text, where labels on a picture
 * would be hard to use.
 */
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, LoadingState, Screen, TAB_BAR_CLEARANCE, Text, useTheme } from "@/components/ui";
import { PANEL_OVERLAP } from "@/features/art/WoodlandHero";
import { localized, usePassageRef } from "@/features/learn/content";
import type { BranchSummary, MemorizePlan } from "@/lib/learn/branches";
import { TREE_SPOTS } from "@/lib/learn/scriptureTree";

import { ArtStrip, BackLink, Heading, RowCard } from "./parts";

import { ScriptureTree } from "./ScriptureTree";

export interface ExploreViewProps {
  loading: boolean;
  known: boolean;
  plan: MemorizePlan;
  /** Start with the list (a screen reader is on). */
  listFirst: boolean;
  onBack: () => void;
  onBranch: (slug: string) => void;
}

export function ExploreView({ loading, known, plan, listFirst, onBack, onBranch }: ExploreViewProps) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const refOf = usePassageRef();
  const { height, fontScale } = useWindowDimensions();
  const [choice, setChoice] = useState<"tree" | "list" | null>(null);
  const [picked, pick] = useState<string | null>(null);
  const mode = choice ?? (listFirst || fontScale > 1.3 ? "list" : "tree");
  const { branches } = plan;
  const selected = branches.find((b) => b.branch.slug === picked) ?? plan.current;
  const name = (b: BranchSummary) => localized(b.branch.title, i18n.language);

  if (loading || !selected) {
    return (
      <Screen inTabs testID="memorize-explore">
        <BackLink onPress={onBack} />
        <Heading title={t("memorize.explore.tree")} />
        {loading ? <LoadingState /> : <Text color="text.secondary">{t("memorize.branch.empty")}</Text>}
      </Screen>
    );
  }

  if (mode === "list") {
    return (
      <Screen inTabs testID="memorize-branch-list" footer={<Button testID="memorize-as-tree" label={t("memorize.explore.asTree")} onPress={() => setChoice("tree")} />}>
        <BackLink onPress={onBack} />
        <Heading title={t("memorize.explore.list")} subtitle={t("memorize.explore.listBody")} />
        <ArtStrip name="E06-tree" height={132} focus={0.02} />
        {branches.map((b) => (
          <RowCard key={b.branch.slug} testID={`branch-row-${b.branch.slug}`} title={name(b)} action={t("memorize.row.open")} emphasis={b === plan.current} onPress={() => onBranch(b.branch.slug)}
            subtitle={[
              t("memorize.branch.passages", { count: b.total }),
              !known ? null : b.started === 0 ? t("memorize.branch.start") : t("memorize.branch.masteredCount", { count: b.mastered }),
            ].filter(Boolean).join(" \u00b7 ")} />
        ))}
      </Screen>
    );
  }

  const detail = (b: BranchSummary) => (known ? t("memorize.branch.mastered", { mastered: b.mastered, total: b.total }) : t("memorize.branch.passages", { count: b.total }));
  const more = branches.length - TREE_SPOTS.length;
  return (
    <ScrollView testID="memorize-explore" style={{ flex: 1, backgroundColor: theme.colors["bg.canvas"] }} showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_CLEARANCE + theme.space[3] }}>
      <View style={{ paddingTop: insets.top + theme.space[3], paddingHorizontal: theme.layout.screenPadding, paddingBottom: theme.space[3] }}>
        <BackLink onPress={onBack} />
        <Heading title={t("memorize.explore.tree")} subtitle={t("memorize.explore.treeBody")} />
      </View>
      <ScriptureTree branches={branches} selected={selected.branch.slug} onSelect={pick} detail={detail}
        height={Math.min(620, Math.max(380, height - insets.top - insets.bottom - TAB_BAR_CLEARANCE - 268))} />
      <View style={{ marginTop: -PANEL_OVERLAP, borderTopLeftRadius: PANEL_OVERLAP, borderTopRightRadius: PANEL_OVERLAP, backgroundColor: theme.colors["bg.canvas"], paddingHorizontal: theme.layout.screenPadding, paddingTop: theme.space[4], gap: theme.space[3] }}>
        <View accessibilityLiveRegion="polite" style={{ gap: 2 }}>
          <Text variant="title.2" accessibilityRole="header">{name(selected)}</Text>
          <Text color="text.secondary">
            {[detail(selected), selected.next ? t("memorize.branch.nextRef", { ref: refOf(selected.next.passage.ref) }) : null].filter(Boolean).join(" \u00b7 ")}
          </Text>
        </View>
        <Button testID="memorize-open-branch" label={t("memorize.explore.continue")} onPress={() => onBranch(selected.branch.slug)} />
        <Button testID="memorize-as-list" variant="ghost" label={t("memorize.explore.asList")} onPress={() => setChoice("list")} />
        {more > 0 ? <Text variant="footnote" color="text.secondary" align="center">{t("memorize.explore.more", { count: more })}</Text> : null}
      </View>
    </ScrollView>
  );
}
