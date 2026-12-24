/** Shared parts of the saved and theme screens (Figma 5D, 5E). */
import { useRouter, type Href } from "expo-router";
import React, { type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { Button, Card, Screen, Text, useTheme } from "@/components/ui";
import { Pressable } from "@/components/ui/TapTarget";
import { localized, useCurrentBundle, usePassageRef } from "@/features/learn/content";
import { contentStore } from "@/features/learn/contentStore";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { confessionItems, type ConfessionItem } from "@/lib/learn/confessionThemes";

/** Every confession on the device, kept current as content loads. */
export function useConfessionItems(): ConfessionItem[] {
  useCurrentBundle();
  return confessionItems(contentStore.list());
}

/** Opens a session over `items`, after `before`, which were already finished today. */
export function sessionHref(items: readonly { slug: string }[], before: readonly { slug: string }[] = []): Href {
  const [first, ...rest] = items;
  const url = hrefForScreen("activity.confession", { confession: first.slug });
  const query = ([["more", rest], ["before", before]] as const)
    .filter(([, list]) => list.length)
    .map(([name, list]) => `${name}=${encodeURIComponent(list.map((i) => i.slug).join(","))}`);
  return (query.length ? `${url}?${query.join("&")}` : url) as Href;
}

/** Back to the Confess tab, or to the list this screen was opened from. */
export function useBack(): () => void {
  const router = useRouter();
  return () => {
    if (router.canGoBack()) router.back();
    else router.replace(hrefForScreen("tabs.confess", {}) as Href);
  };
}

export function LibraryScreen({ testID, title, subtitle, onBack, footer, children }: {
  testID: string; title: string; subtitle?: string; onBack: () => void; footer?: ReactNode; children: ReactNode;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <Screen testID={testID} inTabs footer={footer ? <View style={{ gap: theme.space[2] }}>{footer}</View> : undefined}>
      <Pressable testID="confess-back" haptic="none" accessibilityRole="button" accessibilityLabel={t("confessV3.library.back")} onPress={onBack} hitSlop={8}
        style={{ flexDirection: "row", alignItems: "center", alignSelf: "flex-start", minHeight: 32, gap: 2 }}>
        <Ionicons name="chevron-back" size={18} color={theme.colors["text.link"]} />
        <Text variant="label" color="text.link">{t("confessTab.title")}</Text>
      </Pressable>
      <View style={{ gap: 4 }}>
        <Text variant="title.1" accessibilityRole="header">{title}</Text>
        {subtitle ? <Text color="text.secondary">{subtitle}</Text> : null}
      </View>
      {children}
    </Screen>
  );
}

/** A pressable row: a title, a line and what tapping does. */
export function LibraryRow({ title, body, action, onPress, testID }: { title: string; body: string; action: string; onPress: () => void; testID?: string }) {
  const theme = useTheme();
  return (
    <Card testID={testID} padding={14} onPress={onPress} accessibilityLabel={`${title}, ${body}, ${action}`}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline">{title}</Text>
          <Text variant="footnote" color="text.secondary" numberOfLines={2}>{body}</Text>
        </View>
        <View style={{ minHeight: 28, paddingHorizontal: 14, borderRadius: 14, justifyContent: "center", backgroundColor: theme.colors["bg.info"] }}>
          <Text variant="label" color="text.link">{action}</Text>
        </View>
      </View>
    </Card>
  );
}

/** Confessions have no titles, so a row is named by its passage. */
export function ConfessionRow({ item, onPress }: { item: ConfessionItem; onPress: () => void }) {
  const { t, i18n } = useTranslation();
  const refOf = usePassageRef();
  return <LibraryRow testID={`confession-row-${item.slug}`} title={refOf(item.passage.ref)} body={localized(item.passage.confession.text, i18n.language)} action={t("confessV3.library.open")} onPress={onPress} />;
}

export function NotAvailable({ title }: { title: string }) {
  const { t } = useTranslation();
  const back = useBack();
  return (
    <LibraryScreen testID="confess-not-available" title={title} onBack={back} footer={<Button label={t("confessV3.library.back")} onPress={back} />}>
      <Text color="text.secondary">{t("confessV3.library.notAvailable")}</Text>
    </LibraryScreen>
  );
}
