/** A unit on the Learn path (`learn.unit`), from a link or a future unit list. */
import { useLocalSearchParams } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";

import { findBundle } from "@/features/learn/content";
import { UnitPath } from "@/features/learn/UnitPath";
import { PlaceholderScreen } from "@/features/shell/PlaceholderScreen";

export default function LearnUnitScreen() {
  const { t } = useTranslation();
  const { pathway, unit } = useLocalSearchParams<{ pathway: string; unit: string }>();
  const bundle = findBundle(pathway ?? "", unit ?? "");
  if (bundle) return <UnitPath bundle={bundle} />;
  // A link to a unit that isn't shipped: its empty state with a way to Learn (navigation contract §5).
  return (
    <PlaceholderScreen
      title={t("nav.learn.unit")}
      icon="map"
      heading={t("learn.path.unitNotFound")}
      body={t("learn.placeholder.body")}
      next={{ screen: "tabs.learn", label: t("learn.unit.backToLearn") }}
    />
  );
}
