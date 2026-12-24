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
import { useConfessFocus } from "@/features/confess/focus";
import { LibraryRow, sessionHref, useConfessionItems } from "@/features/confess/library";
import { useSavedConfessions } from "@/features/confess/savedConfessions";
import { localized, useCurrentBundle } from "@/features/learn/content";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { confessHome } from "@/lib/learn/confessionDay";
import { availableThemes } from "@/lib/learn/confessionThemes";
import { dailySet } from "@/lib/learn/dailyConfessions";

export default function ConfessScreen() {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const bundle = useCurrentBundle();
  const { status, date, confirmed, dayActive, waiting: queued, retry } = useConfessDay();
  const all = useConfessionItems();
  const saved = useSavedConfessions();
  const focus = useConfessFocus();
  const themes = availableThemes(all);
  const focused = themes.find((g) => g.theme === focus.on(date));
  const planned = focus.planned !== focus.on(date) ? themes.find((g) => g.theme === focus.planned) : undefined;
  const items = dailySet(focused?.items ?? all.filter((i) => i.bundle === bundle), date);
  const { done, waiting, session, before, state } = confessHome(items, confirmed, queued);
  const count = items.length;

  const start = () => router.push(sessionHref(session, before));

  const topic = focused ? t(`confessV3.theme.${focused.theme}.title`) : localized(bundle.unit.title, i18n.language);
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
        {status === "loading" || !focus.loaded ? <LoadingState /> : !count ? (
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
            {themes.length ? (
              <>
                <LibraryRow testID="confess-open-focus" title={t("confessV3.focus.title")} body={planned ? t("confessV3.focus.tomorrow", { theme: t(`confessV3.theme.${planned.theme}.title`) }) : focused ? topic : t("confessV3.focus.none")} action={t("confessV3.focus.change")}
                  onPress={() => router.push(hrefForScreen("confess.focus", {}) as Href)} />
                <LibraryRow testID="confess-open-themes" title={t("confessV3.themes.title")} body={t("confessV3.themes.rowBody")} action={t("confessV3.themes.explore")}
                  onPress={() => router.push(hrefForScreen("confess.themes", {}) as Href)} />
              </>
            ) : null}
            {saved.status === "ready" ? (
              <LibraryRow testID="confess-open-saved" title={t("confessV3.saved.title")} body={t("confessV3.saved.rowBody")} action={t("confessV3.saved.view")}
                onPress={() => router.push(hrefForScreen("confess.saved", {}) as Href)} />
            ) : null}
          </>
        )}
      </CurvedPanel>
    </ScrollView>
  );
}
