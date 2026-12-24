/** Confess (`tabs.confess`, Figma Confess V3 A01 to A03): one suggested session of three. */
import { useRouter, type Href } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, EmptyState, LoadingState, ProgressBar, TAB_BAR_CLEARANCE, Text, useTheme } from "@/components/ui";
import { CurvedPanel } from "@/features/art/WoodlandHero";
import { ConfessHero } from "@/features/confess/ConfessHero";
import { useConfessDay } from "@/features/confess/confessDay";
import { localized, orderedPassages, useCurrentBundle } from "@/features/learn/content";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { confessHome } from "@/lib/learn/confessionDay";
import { dailySet } from "@/lib/learn/dailyConfessions";

export default function ConfessScreen() {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const bundle = useCurrentBundle();
  const { status, date, confirmed, dayActive, waiting: queued, retry } = useConfessDay();
  const items = dailySet(orderedPassages(bundle).filter((p) => p.confession), date);
  const { done, waiting, session, before, state } = confessHome(items, confirmed, queued);
  const count = items.length;

  const start = () => {
    const [first, ...rest] = session;
    const query = [["more", rest], ["before", before]] as const;
    const extra = query.filter(([, list]) => list.length).map(([name, list]) => `${name}=${encodeURIComponent(list.map((p) => p.slug).join(","))}`);
    const url = hrefForScreen("activity.confession", { confession: first.slug });
    router.push((extra.length ? `${url}?${extra.join("&")}` : url) as Href);
  };

  const topic = localized(bundle.unit.title, i18n.language);
  const about = state === "complete" ? t("confessV3.home.aboutDone", { topic, count })
    : state === "resume" ? t("confessV3.home.aboutLeft", { topic, count: session.length })
    : t("confessV3.home.about", { topic, count });
  // Said only when the server agrees; queued items get their own line.
  const note = waiting ? null
    : state === "complete" ? t("confessV3.home.sessionDone")
    : state === "resume" && dayActive ? t("confessV3.home.dayCounts")
    : null;

  return (
    <ScrollView testID="confess-screen" style={{ flex: 1, backgroundColor: theme.colors["bg.canvas"] }} bounces={false}
      contentContainerStyle={{ paddingBottom: TAB_BAR_CLEARANCE + insets.bottom }} showsVerticalScrollIndicator={false}>
      <ConfessHero height={insets.top + Math.min(380, Math.max(280, height * 0.42))}>
        <View style={{ paddingTop: insets.top + 8, paddingHorizontal: theme.layout.screenPadding, gap: 2 }}>
          <Text variant="title.1" accessibilityRole="header">{t("confessTab.title")}</Text>
          <Text variant="callout">{t("confessV3.home.tagline")}</Text>
        </View>
      </ConfessHero>
      <CurvedPanel>
        {status === "loading" ? <LoadingState /> : !count ? (
          <EmptyState icon="book-outline" title={t("confessTab.empty.title")} body={t("confessTab.empty.body")} />
        ) : (
          <>
            <View style={{ gap: 4 }}>
              <Text variant="title.2" accessibilityRole="header">{t(`confessV3.home.title.${state === "complete" && waiting ? "saved" : state}`)}</Text>
              <Text variant="callout" color="text.secondary">{about}</Text>
            </View>
            {done !== null ? (
              <View style={{ gap: 6 }}>
                <ProgressBar progress={done / count} fill="fill.brand" height={8} accessibilityLabel={t("confessV3.progress", { done, count })} />
                <Text testID="confess-progress" variant="footnote" color={done ? "text.success" : "text.secondary"}>{t("confessV3.progress", { done, count })}</Text>
              </View>
            ) : null}
            <Button testID="confess-start" fullWidth onPress={start} label={t(`confessV3.home.action.${state}`)} />
            {waiting ? (
              <Text testID="confess-waiting" variant="footnote" color="text.secondary" align="center">
                {t(status === "guest" ? "confessV3.home.waitingGuest" : "confessV3.home.waiting", { count: waiting })}
              </Text>
            ) : status === "guest" ? (
              <Text variant="footnote" color="text.secondary" align="center">{t("confessDaily.guest")}</Text>
            ) : note ? (
              <Text testID="confess-note" variant="footnote" color="text.success" align="center">{note}</Text>
            ) : (
              <Text variant="footnote" color="text.secondary" align="center">{t("confessV3.home.moment")}</Text>
            )}
            {status === "unavailable" ? (
              <View style={{ alignItems: "center", gap: 4 }}>
                <Text variant="footnote" color="text.secondary" align="center">{t("confessDaily.unavailable")}</Text>
                <Button testID="confess-retry" variant="ghost" size="md" label={t("ui.state.retry")} onPress={retry} style={{ alignSelf: "center" }} />
              </View>
            ) : null}
          </>
        )}
      </CurvedPanel>
    </ScrollView>
  );
}
