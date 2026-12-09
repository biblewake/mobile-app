/** `me.alarmHelp`. Placeholder until it is built (BW-G2-07). */
import React from "react";
import { useTranslation } from "react-i18next";

import { PlaceholderScreen } from "@/features/shell/PlaceholderScreen";

export default function PlaceholderRoute() {
  const { t } = useTranslation();
  return (
    <PlaceholderScreen
      title={t("nav.me.alarmHelp")}
      icon="alarm"
      heading={t("me.placeholder.title")}
      body={t("me.placeholder.body")}
      next={{ screen: "me.settings", label: t("nav.me.settings") }}
    />
  );
}
