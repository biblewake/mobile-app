/**
 * Reviews before they start (Figma Memorize C01, C06, C07, Recovery B08): what is due, what comes
 * next, and nothing to do when caught up. Order, dates and limits come from the scheduler.
 */
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { View, useWindowDimensions } from "react-native";

import { Button, Card, IconButton, ProgressBar, Screen, Text, useTheme } from "@/components/ui";
import { ArtStrip, BackLink, Heading, Notice, RowCard } from "@/features/memorize/parts";
import type { ContentBundle } from "@/lib/contracts/content-schema";
import { statusLabelKey, type LearnProgressView } from "@/lib/learn/progressView";
import type { reviewSchedule } from "@/lib/learn/reviewQueue";
import { HOLD_NEW_AT_DUE, MASTERY_RULES, overdueDays, passageStatus, type Assignment } from "@/lib/learn/scheduler";

import { usePassageRef } from "../content";
import { LessonTip } from "../lesson/frame";

type Schedule = ReturnType<typeof reviewSchedule>;

export function ReviewHeader({ index, count, progress, close }: { index: number; count: number; progress: number; close: () => void }) {
  const { t } = useTranslation();
  const { space } = useTheme();
  const label = t("review.position", { number: index + 1, total: count });
  return (
    <View style={{ gap: space[1] }}>
      <View style={{ flexDirection: "row", gap: space[3], alignItems: "center" }}>
        <IconButton icon="close" testID="lesson-close" accessibilityLabel={t("review.close")} onPress={close} />
        <View style={{ flex: 1 }}><ProgressBar progress={progress} fill="fill.brandBright" height={10} accessibilityLabel={label} /></View>
      </View>
      <Text variant="caption" color="text.secondary" align="center">{label}</Text>
    </View>
  );
}

/** Five days of reviews as bars. The numbers are the schedule as it stands, never a prediction of scores. */
function Forecast({ days }: { days: Schedule["forecast"] }) {
  const { t, i18n } = useTranslation();
  const { colors, radius, space } = useTheme();
  const { fontScale } = useWindowDimensions();
  // Calendar labels use UTC for a plain ISO date, so evening offsets never change the day.
  const weekday = new Intl.DateTimeFormat(i18n.language, { weekday: "short", timeZone: "UTC" });
  const most = Math.max(1, ...days.map((d) => d.count));
  const stack = fontScale > 1.4;
  return (
    <View style={{ flexDirection: stack ? "column" : "row", gap: space[2] }}>
      {days.map(({ day, count }, index) => {
        const label = index === 0 ? t("review.schedule.today") : weekday.format(new Date(day));
        return (
          <View key={day} accessible accessibilityLabel={t("review.schedule.bar", { day: label, count })}
            style={{ flex: stack ? undefined : 1, flexDirection: stack ? "row" : "column", alignItems: "center", justifyContent: "space-between", gap: space[1], padding: space[2], borderRadius: radius.md, backgroundColor: colors["bg.sunken"] }}>
            <Text variant="title.3">{String(count)}</Text>
            {stack ? null : (
              <View style={{ height: 64, alignSelf: "stretch", justifyContent: "flex-end", alignItems: "center" }}>
                <View style={{ width: 16, height: Math.round((64 * count) / most), borderRadius: 4, backgroundColor: colors["fill.brandBright"] }} />
              </View>
            )}
            <Text variant="caption" color="text.secondary">{label}</Text>
          </View>
        );
      })}
    </View>
  );
}

export interface ReviewOverviewProps {
  bundles: readonly ContentBundle[];
  schedule: Schedule;
  progress: LearnProgressView;
  today: string;
  stale: boolean;
  retry: () => void;
  close: () => void;
  start: (assignments: Assignment[]) => void;
  memorize: () => void;
  library: () => void;
}

export function ReviewOverview({ bundles, schedule, progress, today, stale, retry, close, start, memorize, library }: ReviewOverviewProps) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const refOf = usePassageRef();
  const [upcoming, showUpcoming] = useState(false);
  const { due, deferred, forecast, nextDay, nextPaths } = schedule;
  const total = due.length + deferred;
  const refs = new Map(bundles.flatMap((b) => b.passages.map((p) => [p.path as string, refOf(p.ref)])));
  const date = (day: string) => new Intl.DateTimeFormat(i18n.language, { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(day));
  const notice = stale ? <Notice text={t("review.stale")} onRetry={retry} /> : null;

  const dueRows = due.map((assignment) => {
    const p = progress.byPath.get(assignment.passagePath);
    const late = p ? (overdueDays(p, today) ?? 0) : 0;
    const known = !p ? null : p.masteredOn ? t(statusLabelKey(passageStatus(p)))
      : p.successDays.length ? t("review.row.days", { done: Math.min(p.successDays.length, MASTERY_RULES.memorizedDistinctDays) }) : null;
    return (
      <RowCard key={assignment.id} testID={`review-row-${assignment.passagePath}`} title={refs.get(assignment.passagePath) ?? ""} due action={t("review.row.due")} onPress={() => start([assignment])}
        subtitle={[late > 0 ? t("review.row.overdue", { count: late }) : t("review.row.today"), known].filter(Boolean).join(" \u00b7 ")} />
    );
  });
  const more = deferred > 0 ? <Text variant="footnote" color="text.secondary">{t("review.more", { count: deferred })}</Text> : null;

  if (upcoming) {
    return (
      <Screen testID="review-schedule" footer={due.length ? <Button testID="review-start" label={t("review.startToday")} onPress={() => start(due)} /> : undefined}>
        <BackLink onPress={() => showUpcoming(false)} />
        <Heading title={t("review.schedule.title")} subtitle={t("review.schedule.body")} />
        {notice}
        <Forecast days={forecast} />
        {due.length ? (
          <>
            <Text variant="title.2" accessibilityRole="header">{t("review.schedule.today")}</Text>
            {dueRows}
            {more}
          </>
        ) : null}
        {nextDay ? (
          <>
            <Text variant="title.2" accessibilityRole="header">{date(nextDay)}</Text>
            {nextPaths.map((path) => (
              <Card key={path}><Text variant="headline">{refs.get(path) ?? ""}</Text></Card>
            ))}
          </>
        ) : null}
        <Text variant="footnote" color="text.secondary">{t("review.schedule.intervals")}</Text>
      </Screen>
    );
  }

  const scheduleRow = nextDay || due.length ? (
    <RowCard testID="review-open-schedule" title={t("review.schedule.title")} subtitle={t("review.schedule.row")} action={t("review.schedule.view")} onPress={() => showUpcoming(true)} />
  ) : null;

  if (!due.length) {
    return (
      <Screen testID="review-caught-up" footer={
        <View style={{ gap: theme.space[2] }}>
          <Button testID="review-back" label={t("review.caughtUp.back")} onPress={memorize} />
          {nextDay ? <Button testID="review-practice" variant="secondary" label={t("review.caughtUp.practice")} onPress={library} /> : null}
        </View>
      }>
        <BackLink onPress={close} />
        <Heading title={t("review.caughtUp.title")} subtitle={stale ? t("review.caughtUp.stale") : t("review.caughtUp.body")} />
        {notice}
        <ArtStrip name="E12-open-bible" height={170} focus={0.62} />
        {nextDay ? (
          <>
            <View style={{ gap: 2 }}>
              <Text variant="title.3" accessibilityRole="header">{t("review.caughtUp.next", { date: date(nextDay) })}</Text>
              <Text color="text.secondary">{t("review.caughtUp.enjoy")}</Text>
            </View>
            <Card tone="bg.info">
              <Text variant="eyebrow">{t("review.caughtUp.optionalEyebrow")}</Text>
              <Text variant="title.3">{t("review.caughtUp.optional")}</Text>
              <Text color="text.secondary">{t("review.caughtUp.optionalBody")}</Text>
            </Card>
            {scheduleRow}
          </>
        ) : <Text color="text.secondary">{t("review.caughtUp.none")}</Text>}
      </Screen>
    );
  }

  const backlog = total >= HOLD_NEW_AT_DUE;
  return (
    <Screen testID="review-screen" footer={<Button testID="review-start" label={t("review.start")} onPress={() => start(due)} />}>
      <BackLink onPress={close} />
      <Heading title={t(backlog ? "review.backlog.title" : "review.title")} subtitle={t("review.due", { count: total })} />
      {notice}
      {backlog ? (
        <>
          <View style={{ flexDirection: "row", gap: theme.space[2] }}>
            {([["due", total, "bg.streak"], ["plan", due.length, "bg.info"]] as const).map(([key, value, bg]) => (
              <View key={key} accessible accessibilityLabel={`${t(`review.backlog.${key}`)}: ${value}`}
                style={{ flex: 1, alignItems: "center", padding: theme.space[3], borderRadius: theme.radius.lg, backgroundColor: theme.colors[bg] }}>
                <Text variant="title.1">{String(value)}</Text>
                <Text variant="caption" color="text.secondary" align="center">{t(`review.backlog.${key}`)}</Text>
              </View>
            ))}
          </View>
          <Card>
            <Text variant="headline">{t("review.backlog.cardTitle")}</Text>
            <Text color="text.secondary">{t("review.backlog.cardBody")}</Text>
          </Card>
          <Text variant="footnote" color="text.secondary">{t("review.backlog.note", { limit: HOLD_NEW_AT_DUE })}</Text>
        </>
      ) : (
        <LessonTip text={t("review.ready.body")} />
      )}
      {dueRows}
      {more}
      {scheduleRow}
    </Screen>
  );
}
