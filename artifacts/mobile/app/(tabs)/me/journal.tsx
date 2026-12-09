/** `me.journal`. Placeholder until it is built (BW-G2-07). */
import React from "react";
import { useTranslation } from "react-i18next";

import { PlaceholderScreen } from "@/features/shell/PlaceholderScreen";

export default function PlaceholderRoute() {
  const { t } = useTranslation();
  return (
    <PlaceholderScreen
      title={t("nav.me.journal")}
      icon="journal"
      heading={t("me.placeholder.title")}
      body={t("me.placeholder.body")}
      next={{ screen: "tabs.me", label: t("me.placeholder.back") }}
    />
  );
}
