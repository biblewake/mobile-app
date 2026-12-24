import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import React from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, Card, IconButton, SegmentedProgress, Text, useTheme } from "@/components/ui";
import { ILLUSTRATIONS } from "@/features/companion/illustrations";
import { stillFor } from "@/lib/art/artRegistry";
import type { ContentBundle } from "@/lib/contracts/content-schema";
import type { reviewSchedule } from "@/lib/learn/reviewQueue";
import type { Assignment } from "@/lib/learn/scheduler";

import { usePassageRef } from "../content";

type Schedule = ReturnType<typeof reviewSchedule>;

export function ReviewHeader({ index, count, close }: { index: number; count: number; close: () => void }) {
  const { t } = useTranslation();
  const { space } = useTheme();
  const label = t("review.position", { number: index + 1, total: count });
  return (
    <View style={{ flexDirection: "row", gap: space[3], alignItems: "center" }}>
      <IconButton icon="close" variant="outlined" testID="lesson-close" accessibilityLabel={t("review.close")} onPress={close} />
      <View style={{ flex: 1, gap: space[1] }}>
        <SegmentedProgress count={count} done={index} showCurrent label={label} accessibilityLabel={label} />
        <Text variant="eyebrow" color="text.secondary">{t("review.daily")}</Text>
      </View>
    </View>
  );
}

function Forecast({ days }: { days: Schedule["forecast"] }) {
  const { t, i18n } = useTranslation();
  const { colors, radius, space } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  // Calendar labels use UTC for a plain ISO date, so evening offsets never change the day.
  const weekday = new Intl.DateTimeFormat(i18n.language, { weekday: "short", timeZone: "UTC" });
  const stacked = width < 360 || fontScale > 1.15;
  return (
    <View style={{ gap: space[2] }}>
      <Text variant="title.2" accessibilityRole="header">{t("review.schedule")}</Text>
      <View style={{ flexDirection: stacked ? "column" : "row", gap: space[1] }}>
        {days.map(({ day, count }, index) => {
          const today = index === 0;
          const label = today ? t("review.today") : weekday.format(new Date(day));
          const ink = today ? "bg.canvas" : "text.primary";
          return (
            <View accessible key={day} accessibilityLabel={t("review.forecast", { day: label, count })}
              style={{ flex: stacked ? undefined : 1, flexDirection: stacked ? "row" : "column", justifyContent: "space-between",
                alignItems: "center", gap: space[1], borderWidth: 1, borderRadius: radius.md, paddingVertical: space[2],
                paddingHorizontal: stacked ? space[3] : 0, borderColor: colors[today ? "text.success" : "border.subtle"],
                backgroundColor: colors[today ? "text.success" : "bg.surface"] }}>
              <Text variant="footnote" align="center" style={{ color: colors[ink] }}>{label}</Text>
              <Text variant="title.2" style={{ color: colors[ink] }}>{count}</Text>
              <Text variant="caption" style={{ color: colors[ink] }}>{count ? t("review.due") : t("review.clear")}</Text>
            </View>
          );
        })}
      </View>
      <Text variant="footnote" color="text.secondary">{t("review.estimate")}</Text>
    </View>
  );
}

export function ReviewOverview({ bundle, schedule, stale, retry, close, start, memorize, library }: {
  bundle: ContentBundle;
  schedule: Schedule;
  stale: boolean;
  retry: () => void;
  close: () => void;
  start: (assignments: Assignment[]) => void;
  memorize: () => void;
  library: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { top, bottom } = useSafeAreaInsets();
  const { space, colors, layout, radius } = useTheme();
  const refOf = usePassageRef();
  const { due, deferred, forecast, nextDay, nextPaths } = schedule;
  const caughtUp = !due.length;
  const references = new Map(bundle.passages.map(p => [p.path, refOf(p.ref)]));
  const date = new Intl.DateTimeFormat(i18n.language, { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
  return (
    <View testID="review-screen" style={{ flex: 1, backgroundColor: colors["bg.canvas"] }}>
      <ScrollView style={{ flex: 1 }}>
        <View style={{ gap: space[4], paddingTop: top + space[2], paddingHorizontal: layout.screenPadding, paddingBottom: space[8] }}>
          <Image source={ILLUSTRATIONS.mountains} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="bottom" accessible={false} />
          <LinearGradient colors={[colors["bg.success"], `${colors["bg.success"]}DD`, `${colors["bg.success"]}88`]} style={StyleSheet.absoluteFill} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
            <IconButton icon="chevron-back" variant="outlined" accessibilityLabel={t("review.close")} onPress={close} />
            <Text variant="title.2" style={{ flex: 1 }}>{t("review.title")}</Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
            <View style={{ flex: 1, gap: space[2] }}>
              <Text variant="eyebrow" color="text.success">{t("review.daily")}</Text>
              <Text accessibilityRole="header" variant="title.1">{caughtUp && !stale ? t("review.caughtUp") : t("review.remember")}</Text>
              <Text variant="label" color="text.success">
                {caughtUp ? (stale ? t("review.lastSaved") : t("review.noneDue")) : t("review.ready", { count: due.length })}
              </Text>
            </View>
            <View style={{ width: "32%", maxWidth: 126, aspectRatio: 1, borderRadius: 100, backgroundColor: colors["bg.canvas"] }}>
              <Image accessible={false} style={{ width: "100%", height: "100%" }} contentFit="contain"
                source={ILLUSTRATIONS[stillFor(caughtUp ? "M15-relaxed" : "M03-wave")]} />
            </View>
          </View>
        </View>
        <View style={{ marginTop: -space[4], borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl,
          gap: space[3], backgroundColor: colors["bg.canvas"], padding: layout.screenPadding }}>
          {stale ? (
            <Card tone="bg.info" onPress={retry} accessibilityLabel={t("review.stale")}>
              <Text>{t("review.stale")}</Text>
            </Card>
          ) : null}
          {!caughtUp ? (
            <>
              <Forecast days={forecast} />
              <Text variant="title.2" accessibilityRole="header">{t("review.queue")}</Text>
              {deferred ? <Text color="text.secondary">{t("review.cap", { count: deferred })}</Text> : null}
              {due.map(assignment => {
                const ref = references.get(assignment.passagePath);
                if (!ref) return null;
                return (
                  <Card key={assignment.id} padding={space[3]} accessibilityLabel={t("review.single", { ref })} onPress={() => start([assignment])}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
                      <View style={{ backgroundColor: colors["bg.streak"], padding: space[3], borderRadius: radius.md }}>
                        <Ionicons name="book-outline" color={colors["text.accent"]} size={22} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text variant="headline">{ref}</Text>
                        <Text variant="footnote" color="text.accent">{assignment.reason === "overdue" ? t("review.overdue") : t("review.dueToday")}</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={colors["text.secondary"]} />
                    </View>
                  </Card>
                );
              })}
              <Card tone="bg.success">
                <Text variant="headline" color="text.success">{t("review.keep")}</Text>
                <Text variant="callout" color="text.secondary">{t("review.intervals")}</Text>
              </Card>
            </>
          ) : nextDay ? (
            <>
              <Text variant="title.2">{t("review.next")}</Text>
              <Card>
                <Text variant="headline">{date.format(new Date(nextDay))}</Text>
                <Text color="text.secondary">{nextPaths.map(path => references.get(path)).join(" · ")}</Text>
              </Card>
            </>
          ) : <Text color="text.secondary">{t("review.noSchedule")}</Text>}
          <Button icon="book-outline" variant="ghost" label={t("review.library")} onPress={library} />
        </View>
      </ScrollView>
      <View style={{ padding: space[3], gap: space[2], paddingHorizontal: layout.screenPadding,
        borderTopWidth: 1, borderColor: colors["border.subtle"], paddingBottom: bottom + space[3], backgroundColor: colors["bg.surface"] }}>
        {caughtUp ? <Button label={t("review.more")} onPress={memorize} /> : (
          <>
            <Button testID="review-start" label={t("review.startSet", { count: due.length })} onPress={() => start(due)} />
            <Text variant="footnote" color="text.secondary" align="center">{t("review.methods")}</Text>
          </>
        )}
      </View>
    </View>
  );
}
