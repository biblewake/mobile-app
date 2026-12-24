/** `confess.saved` (Figma Confess V3 E01, E02, E04): the user's own list, with search. */
import { useRouter, type Href } from "expo-router";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, EmptyState, ErrorState, LoadingState, Text, TextField } from "@/components/ui";
import { Art } from "@/features/art/Art";
import { ConfessionRow, LibraryScreen, NotAvailable, useBack, useConfessionItems } from "@/features/confess/library";
import { useSavedConfessions } from "@/features/confess/savedConfessions";
import { localized, usePassageRef } from "@/features/learn/content";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { availableThemes, searchByWords } from "@/lib/learn/confessionThemes";

export default function SavedConfessionsScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const back = useBack();
  const refOf = usePassageRef();
  const items = useConfessionItems();
  const { status, paths, retry } = useSavedConfessions();
  const [query, setQuery] = useState("");
  const title = t("confessV3.saved.title");
  if (status === "missing" || status === "guest") return <NotAvailable title={title} />;

  // A saved passage that isn't in this device's content yet has nothing to show.
  const saved = paths.map((path) => items.find((i) => i.path === path)).filter((i) => i !== undefined);
  const found = searchByWords(saved, query, (i) => [
    refOf(i.passage.ref), localized(i.passage.confession.text, i18n.language), ...i.themes.map((s) => t(`confessV3.theme.${s}.title`)),
  ]);
  const explore = availableThemes(items).length > 0;

  return (
    <LibraryScreen testID="confess-saved" title={title} subtitle={t("confessV3.saved.subtitle")} onBack={back}
      footer={explore ? <Button testID="confess-explore" label={t("confessV3.themes.title")} onPress={() => router.push(hrefForScreen("confess.themes", {}) as Href)} /> : undefined}>
      {status === "loading" ? <LoadingState /> : status === "unavailable" ? <ErrorState onRetry={retry} /> : !saved.length ? (
        <EmptyState testID="confess-saved-empty" icon="bookmark-outline" art={<Art name="M23-quiet" height={130} />} title={t("confessV3.saved.emptyTitle")} body={t("confessV3.saved.emptyBody")}
          actionLabel={explore ? undefined : t("confessV3.library.back")} onAction={back} />
      ) : (
        <>
          <TextField testID="confess-saved-search" label={t("confessV3.saved.search")} placeholder={t("confessV3.saved.search")} value={query} onChangeText={setQuery}
            autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing" />
          <Text variant="footnote" color="text.secondary" accessibilityLiveRegion="polite">
            {query.trim() ? t("confessV3.saved.results", { count: found.length }) : t("confessV3.saved.count", { count: saved.length })}
          </Text>
          <View style={{ gap: 10 }}>
            {found.map((item) => <ConfessionRow key={item.path} item={item} onPress={() => router.push(hrefForScreen("confess.item", { confession: item.slug }) as Href)} />)}
          </View>
          {query.trim() ? <Button testID="confess-saved-clear" variant="secondary" haptic="none" label={t("confessV3.saved.clear")} onPress={() => setQuery("")} fullWidth /> : null}
        </>
      )}
    </LibraryScreen>
  );
}
