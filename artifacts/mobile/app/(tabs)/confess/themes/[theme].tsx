/** `confess.theme` (Figma Confess V3 D02, D03): a theme's confessions, and an extra session from it. */
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, Card, Text } from "@/components/ui";
import { ConfessionRow, LibraryScreen, NotAvailable, sessionHref, useBack, useConfessionItems } from "@/features/confess/library";
import { Note } from "@/features/confess/SessionFrame";
import { usePassageRef } from "@/features/learn/content";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { deviceDate } from "@/lib/learn/confessionDay";
import { availableThemes } from "@/lib/learn/confessionThemes";
import { dailySet } from "@/lib/learn/dailyConfessions";

export default function ThemeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const back = useBack();
  const refOf = usePassageRef();
  const { theme } = useLocalSearchParams<{ theme: string }>();
  const group = availableThemes(useConfessionItems()).find((g) => g.theme === theme);
  const [preview, setPreview] = useState(false);
  if (!group) return <NotAvailable title={t("confessV3.themes.title")} />;
  const title = t(`confessV3.theme.${group.theme}.title`);

  if (preview) {
    const session = dailySet(group.items, deviceDate(new Date()));
    return (
      <LibraryScreen testID="confess-theme-practice" title={title} subtitle={t("confessV3.themes.about", { count: session.length })} onBack={() => setPreview(false)}
        footer={<Button testID="confess-theme-start" label={t("confessV3.themes.start")} onPress={() => router.push(sessionHref(session))} />}>
        {session.map((item, i) => (
          <Card key={item.path}><Text variant="headline">{t("confessV3.themes.step", { number: i + 1, ref: refOf(item.passage.ref) })}</Text></Card>
        ))}
        <Note tone="bg.info" title={t("confessV3.themes.paceTitle")} body={t("confessV3.themes.pace")} />
      </LibraryScreen>
    );
  }

  return (
    <LibraryScreen testID="confess-theme" title={title} subtitle={t(`confessV3.theme.${group.theme}.body`)} onBack={back}
      footer={<Button testID="confess-theme-practise" label={t("confessV3.themes.practise")} onPress={() => setPreview(true)} />}>
      <Card tone="bg.info">
        <Text variant="headline">{t("confessV3.themes.focusTitle")}</Text>
        <Text variant="callout" color="text.secondary" style={{ marginTop: 4 }}>{t("confessV3.themes.focusBody")}</Text>
        <Button testID="confess-theme-focus" variant="ghost" size="md" label={t("confessV3.themes.focusAction")} style={{ alignSelf: "center" }}
          onPress={() => router.push(`${hrefForScreen("confess.focus", {})}?theme=${group.theme}` as Href)} />
      </Card>
      <Text variant="title.3" accessibilityRole="header">{t("confessV3.themes.list")}</Text>
      <View style={{ gap: 10 }}>
        {group.items.map((item) => <ConfessionRow key={item.path} item={item} onPress={() => router.push(hrefForScreen("confess.item", { confession: item.slug }) as Href)} />)}
      </View>
    </LibraryScreen>
  );
}
