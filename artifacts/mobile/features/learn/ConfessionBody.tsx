import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Card, Text, useTheme } from "@/components/ui";
import type { ContentBundle, Passage } from "@/lib/contracts/content-schema";
import { CONTENT_STRING_KEYS } from "@/lib/contracts/content-schema";

import { localized, passageText, RELEASE_EDITION, usePassageRef } from "./content";

/**
 * The quiet confession screen's body (DESIGN_DIRECTION §4.5), shared by
 * `activity.confession` and the first-confession onboarding step: one
 * confession in large serif text, always labelled as a paraphrase, with the
 * Scripture it comes from as its own card. No score, and no dove in the frame.
 */
export function ConfessionBody({ bundle, passage }: { bundle: ContentBundle; passage: Passage }) {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const refOf = usePassageRef();
  const ref = refOf(passage.ref);
  return (
    <>
      <View style={{ gap: theme.space[2], paddingVertical: theme.space[4] }}>
        <Text variant="scripture.lg">{localized(passage.confession.text, i18n.language)}</Text>
        <Text variant="footnote" color="text.secondary">
          {t(CONTENT_STRING_KEYS.confessionParaphraseLabel as "content.confession.paraphraseLabel", { ref })}
        </Text>
      </View>
      <Card tone="bg.info">
        <View style={{ gap: theme.space[2] }}>
          <Text variant="scripture.md">{passageText(bundle, passage)}</Text>
          <Text variant="scripture.ref" color="text.link">
            {t("bible.withEdition", { ref, edition: t(`bible.editionShort.${RELEASE_EDITION}` as "bible.editionShort.engwebp") })}
          </Text>
        </View>
      </Card>
    </>
  );
}
