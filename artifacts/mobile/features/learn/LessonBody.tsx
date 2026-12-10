import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Card, Pill, Text, useTheme } from "@/components/ui";
import type { ContentBundle, Passage } from "@/lib/contracts/content-schema";

import { passageText, RELEASE_EDITION, usePassageRef } from "./content";

/**
 * The lesson's body for one passage, shared by `activity.lesson` and the
 * first-lesson onboarding step (navigation contract §3.2: the same feature
 * components). A placeholder until A2's engine (BW-G2-05) brings the word
 * tiles; the verse is real WEB text with its reference.
 */
export function LessonBody({ bundle, passage }: { bundle: ContentBundle; passage: Passage }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const refOf = usePassageRef();
  const ref = refOf(passage.ref);
  return (
    <>
      <Card>
        <View style={{ gap: theme.space[3] }}>
          <Text variant="scripture.lg">{passageText(bundle, passage)}</Text>
          <Text variant="scripture.ref" color="text.accent">
            {t("bible.withEdition", { ref, edition: t(`bible.editionShort.${RELEASE_EDITION}` as "bible.editionShort.engwebp") })}
          </Text>
        </View>
      </Card>
      <Card tone="bg.sunken">
        <View style={{ gap: theme.space[2] }}>
          <Pill icon="construct-outline" tone="milestone" label={t("placeholder.badge")} />
          <Text variant="headline">{t("lesson.placeholder.title")}</Text>
          <Text variant="body" color="text.secondary">
            {t("lesson.placeholder.body")}
          </Text>
        </View>
      </Card>
    </>
  );
}
