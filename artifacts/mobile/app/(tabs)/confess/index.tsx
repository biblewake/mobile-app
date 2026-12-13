import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter, type Href } from "expo-router";
import React, { useCallback, useReducer, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppState, ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, Card, EmptyState, ErrorState, LoadingState, SegmentedProgress, StreakPill, TAB_BAR_CLEARANCE, Text, useTheme } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";
import { Companion } from "@/features/companion";
import { localized, orderedPassages, useCurrentBundle, usePassageRef } from "@/features/learn/content";
import { fetchHomeState, subscribeSettlement } from "@/features/settlement";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { homeWeekDates } from "@/lib/home/homeV2";
import { dailyPlan, dailySet, settledConfessions } from "@/lib/learn/dailyConfessions";
import { supabase } from "@/lib/supabase";

type History = ReturnType<typeof settledConfessions> & { date: string; streak: number };

function localDay() {
  const now = new Date();
  return homeWeekDates(now)[(now.getDay() + 6) % 7];
}

/** get_learning_history excludes confessions. Read only our own settled passage IDs and dates. */
async function readHistory(userId: string): Promise<History | null> {
  const home = await fetchHomeState();
  if (!home) return null;
  const date = home.today.localDate;
  const monday = homeWeekDates(new Date(date + "T12:00:00"))[0];
  const { data, error, count } = await supabase.from("activity_settlements")
    .select("local_date,passage_path", { count: "exact" })
    .eq("user_id", userId)
    .eq("activity_type", "confession")
    .eq("request->>completed", "true")
    .gte("local_date", monday)
    .lte("local_date", date);
  // Never count a partial page as the full week.
  if (error || !data || count !== data.length) return null;
  return { ...settledConfessions(data, date), date, streak: home.streak.current };
}

function useConfessionHistory() {
  const { isLoading, user } = useAuth();
  const id = user?.id;
  const [refresh, retry] = useReducer((n: number) => n + 1, 0);
  const [snapshot, setSnapshot] = useState<{ id: string; value: History | null } | null>(null);
  const [today, setToday] = useState(localDay);

  useFocusEffect(useCallback(() => {
    let active = true;
    const now = new Date();
    setToday(localDay());
    setSnapshot(null);
    if (id && !isLoading) {
      void readHistory(id).catch(() => null).then(value => {
        if (active) setSnapshot({ id, value });
      });
    }
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const clock = setTimeout(retry, midnight.getTime() - now.getTime() + 1000);
    const foreground = AppState.addEventListener("change", state => {
      if (state === "active") retry();
    });
    const unsubscribe = subscribeSettlement(event => {
      if (event.type === "settled") retry();
    });
    return () => {
      active = false;
      clearTimeout(clock);
      foreground.remove();
      unsubscribe();
    };
  }, [id, isLoading, refresh]));

  const history = !isLoading && id && snapshot?.id === id ? snapshot.value : null;
  return { history, date: history?.date ?? today, loading: isLoading || (!!id && snapshot?.id !== id), guest: !id, retry };
}

export default function ConfessScreen() {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const bundle = useCurrentBundle();
  const refOf = usePassageRef();
  const { history, date, loading, guest, retry } = useConfessionHistory();
  const items = dailySet(orderedPassages(bundle).filter(p => p.confession), date);
  const { done, session, complete } = dailyPlan(items, history?.paths ?? null);
  const first = session[0];
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const small = width < 355 || fontScale > 1.2;
  const size = small ? 84 : 124;
  const padding = theme.layout.screenPadding;
  const canvas = theme.colors["bg.canvas"];
  const progress = t("confessDaily.progress", { done, count: items.length });
  const start = () => {
    const url = hrefForScreen("activity.confession", { confession: first.slug });
    const extra = session.slice(1).map(p => p.slug).join(",");
    router.push((extra ? url + "?more=" + encodeURIComponent(extra) : url) as Href);
  };

  return (
    <ScrollView testID="confess-screen" style={{ flex: 1, backgroundColor: canvas }} contentContainerStyle={{ paddingBottom: TAB_BAR_CLEARANCE + insets.bottom }}>
      <LinearGradient colors={[canvas, "#F6E9D7"]} style={{ paddingHorizontal: padding, paddingTop: insets.top + 10, paddingBottom: 30 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
          <Text variant="title.1" accessibilityRole="header">{t("confessTab.title")}</Text>
          {history ? <StreakPill days={history.streak} /> : null}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 }}>
          <View style={{ flex: 1, gap: 10 }}>
            <Text variant="title.1" style={{ fontSize: 29, lineHeight: 35 }}>{t("confessDaily.hero")}</Text>
            <Text variant="footnote" color="text.secondary">{t("confessDaily.intro")}</Text>
          </View>
          <View style={{ width: size + 20, height: size + 20, borderRadius: size, alignItems: "center", justifyContent: "center", backgroundColor: "#FFF8EB" }}>
            <Companion pose={complete ? "wingsOpen" : "holdingBranch"} expression={complete ? "happy" : "neutral"} size={complete ? size * 0.72 : size} />
          </View>
        </View>
      </LinearGradient>
      <View style={{ padding, gap: 12, backgroundColor: canvas, marginTop: -24, borderTopLeftRadius: 24, borderTopRightRadius: 24 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
          <Text variant="title.2" accessibilityRole="header">{t("confessDaily.title")}</Text>
          <View style={{ borderRadius: 16, paddingVertical: 5, paddingHorizontal: 12, backgroundColor: theme.colors[complete ? "bg.success" : "bg.streak"] }}>
            <Text variant="footnote" color={complete ? "text.success" : "text.primary"}>{t(complete ? "confessDaily.complete" : "confessDaily.goal")}</Text>
          </View>
        </View>
        {loading ? <LoadingState /> : !first ? (
          <EmptyState icon="book-outline" title={t("confessTab.empty.title")} body={t("confessTab.empty.body")} />
        ) : (
          <>
            <Card>
              <View style={{ gap: 12 }}>
                <Text variant="label" color="text.link">{localized(bundle.pathway.title, i18n.language)}</Text>
                <Text variant="callout" color="text.secondary">{t("confessDaily.items", { count: session.length })}</Text>
                <View style={{ gap: 6, backgroundColor: theme.colors["bg.info"], padding: 12, borderRadius: theme.radius.md }}>
                  <Text variant="headline">{localized(first.confession.text, i18n.language)}</Text>
                  <Text variant="footnote" color="text.link">{t("confessTab.paraphrase", { ref: refOf(first.ref) })}</Text>
                </View>
                <Button testID="confess-start" fullWidth icon="book-outline" onPress={start}
                  label={t(complete ? "confessDaily.again" : done ? "confessDaily.resume" : "confessDaily.start")} />
              </View>
            </Card>
            {history && done !== null ? (
              <View style={{ flexDirection: small ? "column" : "row", gap: 10 }}>
                <Card padding={12} style={{ flexGrow: 1 }}>
                  <Text variant="headline">{progress}</Text>
                  <SegmentedProgress count={items.length} done={done} accessibilityLabel={progress} style={{ marginTop: 8 }} />
                </Card>
                <Card padding={12} style={{ flexGrow: 1 }}>
                  <Text variant="headline" color="text.success">{t("confessDaily.week", { count: history.weekly })}</Text>
                  <Text variant="footnote" color="text.secondary">{t("confessDaily.weekLabel")}</Text>
                </Card>
              </View>
            ) : guest ? (
              <Text variant="callout" align="center" color="text.secondary">{t("confessDaily.guest")}</Text>
            ) : <ErrorState body={t("confessDaily.unavailable")} onRetry={retry} />}
          </>
        )}
      </View>
    </ScrollView>
  );
}
