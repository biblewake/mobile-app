/** Learn (`tabs.learn`). Placeholder until BW-G2-07 builds the path. */
import React from "react";
import { useTranslation } from "react-i18next";

import { PlaceholderScreen } from "@/features/shell/PlaceholderScreen";

export default function LearnScreen() {
  const { t } = useTranslation();
  return (
    <PlaceholderScreen
      testID="learn-screen"
      title={t("nav.tabs.learn")}
      icon="book"
      heading={t("learn.placeholder.title")}
      body={t("learn.placeholder.body")}
      next={{ screen: "alarms.new", label: t("home.nextAlarm.setOne") }}
    />
  );
}
