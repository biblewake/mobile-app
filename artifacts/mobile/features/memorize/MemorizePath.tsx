import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from "expo-router";
import React, { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, Card, ErrorState, LoadingState, StreakPill, TAB_BAR_CLEARANCE, Text, useTheme } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";
import { ILLUSTRATIONS } from "@/features/companion/illustrations";
import { useServerHome } from "@/features/home/useServerHome";
import { localized, usePassageRef } from "@/features/learn/content";
import { refreshLearnProgress, useProgressSource } from "@/features/learn/progress";
import { hrefForScreen } from "@/features/shell/deepLinks";
import type { ContentBundle } from "@/lib/contracts/content-schema";
import { homeWindow, introducedCount, introducedShare, type PathRow } from "@/lib/learn/memorizePath";

import { ScriptureLibrary } from "./ScriptureLibrary";
import { MemorizeHeader } from "./MemorizeHeader";
import { PassageSheet } from "./PassageSheet";
import { ScripturePath } from "./ScripturePath";
import { usePathRows } from "./usePathRows";

const art = ["dove-front-olive-branch", "golden-drop", "mountains", "white-feather", "moon", "leaf"] as const;

export function MemorizePath({ bundle, full = false }: { bundle: ContentBundle; full?: boolean }) {
  const router = useRouter();
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { width, fontScale } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const refOf = usePassageRef();
  const { user, isLoading } = useAuth();
  const { rows, passages, loaded, dueCount } = usePathRows(bundle);
  const source = useProgressSource();
  const home = useServerHome();
  const [selected, select] = useState<string | null>(null);
  const [details, setDetails] = useState(false);
  const [libraryOwner, openLibrary] = useState<string | null>(null);
  const userId = user?.id ?? null;
  useFocusEffect(useCallback(() => {
    if (!isLoading) void refreshLearnProgress();
    return () => select(null);
  }, [isLoading]));
  const waiting = isLoading || !loaded;
  const known = !waiting && !!userId && source.userId === userId && source.known;
  const { library } = useLocalSearchParams<{ library?: string }>();
  useFocusEffect(useCallback(() => {
    if (full || library !== "1" || waiting) return;
    if (known) openLibrary(userId);
    router.setParams({ library: undefined });
  }, [full, library, waiting, known, userId, router]));
  const back = () => {
    if (details) setDetails(false);
    else if (router.canGoBack()) router.back();
    else router.replace(hrefForScreen("tabs.memorize", {}) as Href);
  };
  const openPath = () => router.push(hrefForScreen("memorize.unit", {
    pathway: bundle.pathway.slug, unit: bundle.unit.slug,
  }) as Href);
  const start = (row: PathRow) => router.push(hrefForScreen("activity.lesson", {
    pathway: bundle.pathway.slug, unit: bundle.unit.slug, passage: row.slug,
  }) as Href);
  const narrow = width < 350 || fontScale > 1.2;
  const selectedRow = rows.find(row => row.slug === selected) ?? null;
  const { space, colors, radius } = theme;
  if (libraryOwner === userId && known && !full) return <ScriptureLibrary key={userId} bundle={bundle} close={() => openLibrary(null)} stale={source.failed} />;
  return (
    <ScrollView style={{ backgroundColor: colors["bg.canvas"] }}
      contentContainerStyle={{ paddingBottom: bottom + TAB_BAR_CLEARANCE + space[4] }}
      testID={full ? "memorize-full" : "learn-path"}>
      <MemorizeHeader
        title={full ? (details ? t("memorize.details") : t("memorize.full")) : t("nav.tabs.memorize")}
        titleRight={!full && known && home ? <StreakPill days={home.streak.current} /> : undefined}
        back={full ? { label: t("memorize.back"), onPress: back } : undefined}
        heading={localized(bundle.pathway.title, i18n.language)}
        eyebrow={t("memorize.foundation")}
        progress={introducedShare(rows)}
        progressLabel={known && rows.length ? t("memorize.progress", { introduced: introducedCount(rows), total: rows.length }) : undefined}
      />
      <View style={{ marginTop: -space[4], borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg,
        paddingHorizontal: theme.layout.screenPadding, paddingTop: space[4], gap: space[3], backgroundColor: colors["bg.canvas"] }}>
        {waiting ? <LoadingState /> : source.userId !== userId ? (
          <ErrorState onRetry={() => void refreshLearnProgress()} />
        ) : !rows.length ? <Text>{t("memorize.empty")}</Text> : (
          <>
            {!userId ? <Text color="text.secondary">{t("memorize.guest")}</Text> : source.failed ? (
              <Card tone="bg.info" onPress={() => void refreshLearnProgress()} accessibilityLabel={t("memorize.retry")}>
                <Text>{known ? t("memorize.stale") : t("memorize.unavailable")}</Text>
                <Text color="text.link" variant="label">{t("memorize.retry")}</Text>
              </Card>
            ) : null}
            {source.pending && userId ? <Text color="text.secondary">{t("memorize.sync")}</Text> : null}
            {known && dueCount > 0 ? (
              <Card tone="bg.streak" testID="learn-review-card">
                <View style={{ flexDirection: narrow ? "column" : "row", alignItems: "center", gap: space[2] }}>
                  <Ionicons name="alarm-outline" size={24} color={colors["text.accent"]} />
                  <View style={{ flexShrink: 1, flexGrow: 1 }}>
                    <Text variant="headline">{t("memorize.due", { count: dueCount })}</Text>
                    <Text variant="footnote" color="text.secondary">{t("memorize.keep")}</Text>
                  </View>
                  <Button testID="learn-start-review" label={t("memorize.review")} variant="secondary"
                    onPress={() => router.push(hrefForScreen("activity.review", {}) as Href)} />
                </View>
              </Card>
            ) : null}
            <View style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
              <Text variant="title.2" accessibilityRole="header" style={{ flex: 1 }}>
                {details ? localized(bundle.unit.title, i18n.language) : t("memorize.heading")}
              </Text>
              <Pressable accessibilityRole="button" style={{ minHeight: 44, justifyContent: "center", maxWidth: "45%" }}
                onPress={full ? () => setDetails(!details) : openPath}>
                <Text variant="label" color="text.link">{!full ? t("memorize.viewAll") : details ? t("memorize.list") : t("memorize.details")}</Text>
              </Pressable>
            </View>
            {details ? (
              <>
                <Text color="text.secondary">{t("memorize.preview")}</Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: space[2] }}>
                  {passages.map((passage, index) => (
                    <Pressable key={passage.slug} accessibilityRole="button" onPress={() => select(passage.slug)}
                      style={{ width: narrow ? "100%" : "48%", borderWidth: 1, borderColor: colors["border.subtle"],
                        borderRadius: radius.md, overflow: "hidden", backgroundColor: colors["bg.surface"] }}>
                      <View style={{ backgroundColor: colors[index % 2 ? "bg.streak" : "bg.info"], alignItems: "center", padding: space[1] }}>
                        <Image source={ILLUSTRATIONS[art[index % art.length]]} style={{ height: 48, width: 80 }} contentFit="contain" accessible={false} />
                        <Text variant="label" color="text.link" style={{ position: "absolute", left: space[2], top: space[2] }}>{index + 1}</Text>
                      </View>
                      <Text variant="headline" style={{ padding: space[3] }}>{refOf(passage.ref)}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : (
              <ScripturePath rows={full ? rows : homeWindow(rows)} passages={passages} count={rows.length}
                onOpen={row => select(row.slug)} onContinue={start} />
            )}
            {known && !full ? <Button variant="secondary" icon="book-outline" label={t("scriptureLibrary.title")} onPress={() => openLibrary(userId)} /> : null}
            <PassageSheet bundle={bundle} passages={passages} row={selectedRow} onClose={() => select(null)} />
          </>
        )}
      </View>
    </ScrollView>
  );
}
