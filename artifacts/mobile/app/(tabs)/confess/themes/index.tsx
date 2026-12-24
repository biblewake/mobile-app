/** `confess.themes` (Figma Confess V3 D01). Lists only themes that can fill a session. */
import { useRouter, type Href } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";

import { LibraryRow, LibraryScreen, NotAvailable, useBack, useConfessionItems } from "@/features/confess/library";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { availableThemes } from "@/lib/learn/confessionThemes";

export default function ThemesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const back = useBack();
  const groups = availableThemes(useConfessionItems());
  const title = t("confessV3.themes.title");
  if (!groups.length) return <NotAvailable title={title} />;
  return (
    <LibraryScreen testID="confess-themes" title={title} subtitle={t("confessV3.themes.subtitle")} onBack={back}>
      {groups.map(({ theme }) => (
        <LibraryRow key={theme} testID={`confess-theme-${theme}`} title={t(`confessV3.theme.${theme}.title`)} body={t(`confessV3.theme.${theme}.body`)}
          action={t("confessV3.themes.explore")} onPress={() => router.push(hrefForScreen("confess.theme", { theme }) as Href)} />
      ))}
    </LibraryScreen>
  );
}
