/**
 * The Scripture tree (Figma Memorize A04): the whole tree, with a real button on it for every
 * branch. A tap chooses a branch and the dove sits on it; the panel below opens it. The tree is a
 * way to browse, never a measure of growth.
 */
import { Image } from "expo-image";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { View, type LayoutChangeEvent } from "react-native";

import { Text, useTheme } from "@/components/ui";
import { Pressable } from "@/components/ui/TapTarget";
import { Art } from "@/features/art/Art";
import { ILLUSTRATIONS } from "@/features/companion/illustrations";
import { localized } from "@/features/learn/content";
import { stillFor } from "@/lib/art/artRegistry";
import type { BranchSummary } from "@/lib/learn/branches";
import { coverRect, placeLabel, TREE_SPOTS, type Size } from "@/lib/learn/scriptureTree";

/** Labels keep their size on the picture; larger text uses the list, which scales freely. */
const LABEL: Size = { width: 140, height: 56 };
const DOVE = 66;

export interface ScriptureTreeProps {
  branches: readonly BranchSummary[];
  selected: string | null;
  onSelect: (slug: string) => void;
  /** The line under each name ("2 of 6 mastered"). Already translated. */
  detail: (branch: BranchSummary) => string;
  height: number;
}

export function ScriptureTree({ branches, selected, onSelect, detail, height }: ScriptureTreeProps) {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const [width, setWidth] = useState(0);
  const area = { width, height };
  const art = coverRect(area);
  const shown = branches.slice(0, TREE_SPOTS.length);
  const at = shown.findIndex((b) => b.branch.slug === selected);
  const perch = at >= 0 ? placeLabel(TREE_SPOTS[at], LABEL, area) : null;
  return (
    <View testID="scripture-tree" onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      style={{ height, overflow: "hidden", backgroundColor: theme.colors["bg.streak"] }}>
      {width > 0 ? (
        <>
          <Image source={ILLUSTRATIONS[stillFor("E06-tree")]} contentFit="fill" style={{ position: "absolute", ...art }}
            accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
          {perch ? (
            <View pointerEvents="none" style={{ position: "absolute", top: perch.top - DOVE + 4, left: perch.left + (TREE_SPOTS[at].x < 0.5 ? LABEL.width - 62 : 14) }}>
              <Art name="M03-wave" height={DOVE} />
            </View>
          ) : null}
          {shown.map((summary, index) => {
            const { slug, title } = summary.branch;
            const on = slug === selected;
            const name = localized(title, i18n.language);
            const line = detail(summary);
            return (
              <Pressable key={slug} testID={`tree-branch-${slug}`} accessibilityRole="button" accessibilityState={{ selected: on }}
                accessibilityLabel={t("memorize.explore.a11y", { title: name, detail: line })} onPress={() => onSelect(slug)}
                style={({ pressed }) => ({
                  position: "absolute", ...placeLabel(TREE_SPOTS[index], LABEL, area), width: LABEL.width, height: LABEL.height,
                  alignItems: "center", justifyContent: "center", paddingHorizontal: theme.space[2], borderRadius: theme.radius.md, borderWidth: 1,
                  borderColor: theme.colors[on ? "fill.brand" : "border.subtle"], backgroundColor: theme.colors[on ? "fill.brand" : "bg.surface"], opacity: pressed ? 0.85 : 1,
                })}>
                <Text variant="callout" color={on ? "text.onBrand" : "text.primary"} align="center" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.9} maxFontSizeMultiplier={1.2}>{name}</Text>
                <Text variant="footnote" color={on ? "text.onBrand" : "text.secondary"} align="center" numberOfLines={1} maxFontSizeMultiplier={1.2}>{line}</Text>
              </Pressable>
            );
          })}
        </>
      ) : null}
    </View>
  );
}
