/** A unit on the Learn path (`learn.unit`). Placeholder until BW-G2-07. */
import React from "react";
import { useTranslation } from "react-i18next";

import { PlaceholderScreen } from "@/features/shell/PlaceholderScreen";

export default function LearnUnitScreen() {
  const { t } = useTranslation();
  return (
    <PlaceholderScreen
      title={t("nav.learn.unit")}
      icon="map"
      heading={t("learn.unit.placeholderTitle")}
      body={t("learn.placeholder.body")}
      next={{ screen: "tabs.learn", label: t("learn.unit.backToLearn") }}
    />
  );
}
