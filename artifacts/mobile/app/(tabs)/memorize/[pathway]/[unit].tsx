/** A unit on the Memorize path (`memorize.unit`, was `learn.unit`), from a link or a future unit list. */
import { useLocalSearchParams } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";

import { useBundle } from "@/features/learn/content";
import { MemorizePath } from "@/features/memorize/MemorizePath";
import { PlaceholderScreen } from "@/features/shell/PlaceholderScreen";

export default function LearnUnitScreen() {
  const { t } = useTranslation();
  const { pathway, unit } = useLocalSearchParams<{ pathway: string; unit: string }>();
  const bundle = useBundle(pathway ?? "", unit ?? "");
  if (bundle) return <MemorizePath bundle={bundle} full />;
  // A link to a unit that isn't shipped: its empty state with a way to Learn (navigation contract §5).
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
