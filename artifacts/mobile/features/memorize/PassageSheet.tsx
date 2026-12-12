import { useRouter, type Href } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, ScriptureCard, Sheet, Text, useTheme } from "@/components/ui";
import type { ContentBundle, Passage } from "@/lib/contracts/content-schema";
import { statusLabelKey, type PathRow } from "@/lib/learn/memorizePath";
import { passageText, usePassageRef } from "@/features/learn/content";
import { hrefForScreen } from "@/features/shell/deepLinks";

export interface PassageSheetProps {
  bundle: ContentBundle;
  passages: readonly Passage[];
  /** The tapped row, or null when the sheet is closed. */
  row: PathRow | null;
  onClose: () => void;
}

/**
 * A passage tapped on the path (Figma: "tap an introduced passage to see details or practise;
 * upcoming passages are previewable"). Introduced: the WEB text, its status, Practice again,
 * Review now when due, and Confess it. Current: Start lesson. Upcoming: a preview, opened in
 * teaching order.
 */
export function PassageSheet({ bundle, passages, row, onClose }: PassageSheetProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const refOf = usePassageRef();
  const passage = row ? passages.find((p) => p.slug === row.slug) : undefined;

  const go = (href: string) => {
    onClose();
    router.push(href as Href);
  };
  const lesson = (p: Passage) => hrefForScreen("activity.lesson", { pathway: bundle.pathway.slug, unit: bundle.unit.slug, passage: p.slug });

  let actions: React.ReactNode = null;
  let note: string | null = null;
  if (row && passage) {
    if (row.place === "introduced") {
      note = t(statusLabelKey(row.status));
      actions = (
        <View style={{ gap: theme.space[2] }}>
          {row.due ? (
            <Button testID="memorize-sheet-review" icon="refresh" label={t("memorize.sheet.review")} onPress={() => go(hrefForScreen("activity.review", {}))} />
          ) : null}
          <Button
            testID="memorize-sheet-practice"
            icon="play"
            variant={row.due ? "secondary" : "primary"}
            label={t("memorize.sheet.practice")}
            onPress={() => go(lesson(passage))}
          />
          {passage.confession ? (
            <Button
              testID="memorize-sheet-confess"
              icon="heart-outline"
              variant="secondary"
              label={t("memorize.sheet.confess")}
              onPress={() => go(hrefForScreen("activity.confession", { confession: passage.slug }))}
            />
          ) : null}
        </View>
      );
    } else if (row.place === "current") {
      actions = <Button testID="memorize-sheet-start" icon="play" label={t("memorize.sheet.start")} onPress={() => go(lesson(passage))} />;
    } else {
      const previous = passages[row.position - 2];
      note = t("memorize.sheet.upcoming", { ref: previous ? refOf(previous.ref) : refOf(passage.ref) });
      actions = <Button variant="secondary" label={t("actions.done")} onPress={onClose} />;
    }
  }

  return (
    <Sheet visible={!!row && !!passage} onClose={onClose} title={passage ? refOf(passage.ref) : undefined} closeLabel={t("actions.close")} testID="memorize-sheet">
      {row && passage ? (
        <View style={{ gap: theme.space[3] }}>
          <Text variant="footnote" color="text.secondary">
            {t("memorize.sheet.position", { position: row.position, count: passages.length })}
          </Text>
          <ScriptureCard reference={refOf(passage.ref)} text={passageText(bundle, passage)} />
          {note ? (
            <Text variant="label" color={row.place === "introduced" ? "text.success" : "text.secondary"}>
              {note}
            </Text>
          ) : null}
          {actions}
        </View>
      ) : null}
    </Sheet>
  );
}
