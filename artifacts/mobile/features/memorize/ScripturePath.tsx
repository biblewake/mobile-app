import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import { Button, PathNode, Text, useTheme } from "@/components/ui";
import type { Passage } from "@/lib/contracts/content-schema";
import type { PathRow } from "@/lib/learn/memorizePath";
import { usePassageRef } from "@/features/learn/content";

export interface ScripturePathProps {
  rows: readonly PathRow[];
  /** All passages of the unit, in order, for references. */
  passages: readonly Passage[];
  /** The unit's passage count, for "verse n of N". */
  count: number;
  onOpen: (row: PathRow) => void;
  onContinue: (row: PathRow) => void;
  testID?: string;
}

/** The subtitle under a row's reference (Figma rows "Introduced · practice anytime", "Coming up next"). */
export function rowSubtitleKey(row: PathRow, nextUpcoming: boolean) {
  if (row.place === "upcoming") return nextUpcoming ? "memorize.row.upcomingNext" : "memorize.row.upcoming";
  return `memorize.row.${row.detail}` as const;
}

/**
 * The vertical Scripture path (Figma Memorize V2 `35:40`, Pathway `37:33`–`37:61`): a node and
 * connector per passage, introduced rows with their status and a chevron, the current passage
 * as a card with "Continue memorizing", upcoming rows in grey. A check means introduced.
 */
export function ScripturePath({ rows, passages, count, onOpen, onContinue, testID }: ScripturePathProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const refOf = usePassageRef();
  const bySlug = new Map<string, Passage>(passages.map((p) => [p.slug, p]));
  const firstUpcoming = rows.find((r) => r.place === "upcoming")?.slug;
  const anyIntroduced = rows.some((r) => r.place === "introduced");

  return (
    <View testID={testID}>
      {rows.map((row, index) => {
        const passage = bySlug.get(row.slug);
        if (!passage) return null;
        const ref = refOf(passage.ref);
        const subtitle = t(rowSubtitleKey(row, row.slug === firstUpcoming));
        const label = t("memorize.row.a11y", { ref, position: row.position, count, detail: subtitle });
        const last = index === rows.length - 1;
        const node = (
          <View style={styles.rail}>
            <PathNode
              state={row.place === "introduced" ? "done" : row.place}
              index={row.position}
              accessibilityLabel={label}
              style={row.place === "current" ? undefined : { marginTop: theme.space[3] }}
            />
            {!last ? <View style={[styles.connector, { backgroundColor: theme.colors["fill.successTrack"] }]} /> : null}
          </View>
        );

        if (row.place === "current") {
          return (
            <View key={row.slug} style={[styles.row, { gap: theme.space[3] }]}>
              {node}
              <View
                testID={`memorize-current-${row.position}`}
                style={[
                  styles.grow,
                  {
                    backgroundColor: theme.colors["bg.info"],
                    borderColor: theme.colors["border.brand"],
                    borderWidth: 1.5,
                    borderRadius: theme.radius.lg,
                    padding: theme.space[4],
                    gap: theme.space[2],
                    marginBottom: theme.space[3],
                  },
                ]}
              >
                <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => onOpen(row)}>
                  <Text variant="eyebrow" color="text.link">
                    {t("memorize.path.nextUp")}
                  </Text>
                  <Text variant="title.2">{ref}</Text>
                </Pressable>
                <Button
                  testID="memorize-continue"
                  icon="book-outline"
                  label={anyIntroduced ? t("memorize.path.continue") : t("memorize.path.begin")}
                  onPress={() => onContinue(row)}
                />
              </View>
            </View>
          );
        }

        return (
          <View key={row.slug} style={[styles.row, { gap: theme.space[3] }]}>
            {node}
            <Pressable
              testID={`memorize-row-${row.position}`}
              accessibilityRole="button"
              accessibilityLabel={label}
              onPress={() => onOpen(row)}
              style={({ pressed }) => [styles.grow, styles.rowBody, { paddingVertical: theme.space[3], opacity: pressed ? 0.7 : 1 }]}
            >
              <View style={styles.grow}>
                <Text variant="title.3" color={row.place === "upcoming" ? "text.secondary" : "text.primary"}>
                  {ref}
                </Text>
                <Text variant="footnote" color={row.detail === "review" ? "text.accent" : "text.secondary"}>
                  {subtitle}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={theme.colors["text.secondary"]} />
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "stretch",
  },
  rail: {
    width: 32,
    alignItems: "center",
  },
  connector: {
    flex: 1,
    width: 4,
    borderRadius: 2,
    marginTop: 4,
    minHeight: 12,
  },
  grow: {
    flex: 1,
  },
  rowBody: {
    flexDirection: "row",
    alignItems: "center",
  },
});
