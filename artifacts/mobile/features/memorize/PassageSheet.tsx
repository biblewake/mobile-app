/**
 * A passage tapped on its branch: the seeded text and what can be done with it now. Any passage
 * can be read. A new one can be started in any order, unless new passages are paused today.
 */
import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, ScriptureCard, Sheet, Text, useTheme } from "@/components/ui";
import { passageText, usePassageRef } from "@/features/learn/content";
import type { BranchPassage, BranchRow, NewPassagePause } from "@/lib/learn/branches";
import { HOLD_NEW_AT_DUE } from "@/lib/learn/scheduler";

export interface PassageSheetProps {
  /** The tapped row, or null when the sheet is closed. */
  row: BranchRow | null;
  position: number;
  count: number;
  /** The row's own status line. Already translated. */
  status: string;
  pause: NewPassagePause;
  onClose: () => void;
  onLearn: (item: BranchPassage) => void;
  onReview: () => void;
  onConfess: (item: BranchPassage) => void;
}

export function PassageSheet({ row, position, count, status, pause, onClose, onLearn, onReview, onConfess }: PassageSheetProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const refOf = usePassageRef();
  const go = (action: () => void) => () => {
    onClose();
    action();
  };
  const isNew = row?.place === "next" || row?.place === "upcoming";
  return (
    <Sheet visible={!!row} onClose={onClose} title={row ? refOf(row.passage.ref) : undefined} closeLabel={t("actions.close")} testID="memorize-sheet">
      {row ? (
        <View style={{ gap: theme.space[3] }}>
          <Text variant="footnote" color="text.secondary">{t("memorize.sheet.position", { position, count })}</Text>
          <ScriptureCard reference={refOf(row.passage.ref)} text={passageText(row.bundle, row.passage)} />
          <Text variant="label" color={row.mastered ? "text.success" : "text.secondary"}>{status}</Text>
          {isNew && pause ? (
            <>
              <Text color="text.secondary">{pause === "backlog" ? t("memorize.branch.pausedBacklog", { limit: HOLD_NEW_AT_DUE }) : t("memorize.branch.pausedToday")}</Text>
              <Button variant="secondary" label={t("actions.done")} onPress={onClose} />
            </>
          ) : isNew ? (
            <Button testID="memorize-sheet-start" label={t("memorize.sheet.start")} onPress={go(() => onLearn(row))} />
          ) : (
            <>
              {row.due ? <Button testID="memorize-sheet-review" label={t("memorize.sheet.review")} onPress={go(onReview)} /> : null}
              <Button testID="memorize-sheet-practice" variant={row.due ? "secondary" : "primary"} label={t("memorize.sheet.practice")} onPress={go(() => onLearn(row))} />
              {row.passage.confession ? (
                <Button testID="memorize-sheet-confess" variant="secondary" label={t("memorize.sheet.confess")} onPress={go(() => onConfess(row))} />
              ) : null}
            </>
          )}
        </View>
      ) : null}
    </Sheet>
  );
}
