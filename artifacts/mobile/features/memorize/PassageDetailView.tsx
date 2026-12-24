/**
 * One passage (Figma Memorize E03, and D01's mastery days): the Scripture, what the server's
 * history says about it, and what can be done with it. The confession stays a separate paraphrase.
 */
import React from "react";
import { useTranslation } from "react-i18next";
import { View, useWindowDimensions } from "react-native";

import { Button, Card, LoadingState, Screen, Text, useTheme } from "@/components/ui";
import { VerseCard } from "@/features/learn/lesson/frame";
import { localized, passageText, usePassageRef } from "@/features/learn/content";
import type { BranchPassage, BranchRow, NewPassagePause } from "@/lib/learn/branches";
import { statusLabelKey } from "@/lib/learn/progressView";
import { HOLD_NEW_AT_DUE, MASTERY_RULES, type PassageProgress } from "@/lib/learn/scheduler";

import { BackLink, Heading, Notice, RowCard } from "./parts";
import type { MemorizeSource } from "./useMemorize";

export interface PassageDetailViewProps {
  source: MemorizeSource;
  known: boolean;
  row: BranchRow;
  /** The server's record of this passage, when there is one. */
  progress: PassageProgress | null;
  /** Unaided recalls, newest first. */
  history: readonly { id: string; day: string; score: number }[];
  pause: NewPassagePause;
  onBack: () => void;
  onRetry: () => void;
  onLearn: (item: BranchPassage) => void;
  onReview: () => void;
  onAlarm: (item: BranchPassage) => void;
  onConfess: (item: BranchPassage) => void;
}

/** Enough to see a trend; the rest is in the activity history. */
const HISTORY_SHOWN = 5;

export function PassageDetailView({ source, known, row, progress, history, pause, onBack, onRetry, onLearn, onReview, onAlarm, onConfess }: PassageDetailViewProps) {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { width, fontScale } = useWindowDimensions();
  const refOf = usePassageRef();
  const { bundle, passage } = row;
  const top = (
    <>
      <BackLink onPress={onBack} />
      <Heading title={refOf(passage.ref)} subtitle={`${t("bible.editionShort.engwebp")} \u00b7 ${localized(bundle.pathway.title, i18n.language)}`} />
    </>
  );
  if (source === "loading") return <Screen inTabs testID="passage-loading">{top}<LoadingState /></Screen>;

  const started = known && row.place === "learned";
  const status = t(statusLabelKey(row.status));
  const strip = row.place === "syncing" ? t("passageDetail.strip.syncing") : !started ? (known ? t("passageDetail.strip.new") : null)
    : row.due ? t("passageDetail.strip.due", { status }) : row.reviewIn ? t("passageDetail.strip.next", { status, count: row.reviewIn }) : status;
  const stripTone = row.due ? "bg.streak" : row.mastered ? "bg.success" : "bg.sunken";
  // Plain ISO dates are read as UTC, so evening offsets never change the day.
  const dates = new Intl.DateTimeFormat(i18n.language, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const date = (day: string) => dates.format(new Date(day));
  const last = progress?.successDays.at(-1);
  const facts = [
    progress?.masteredOn ? { label: t("passageDetail.facts.first"), value: date(progress.masteredOn) } : null,
    progress?.retainedOn ? { label: t("passageDetail.facts.retained"), value: date(progress.retainedOn) } : null,
    last ? { label: t("passageDetail.facts.last"), value: date(last) } : null,
  ].filter((f) => f !== null);
  const days = Math.min(progress?.successDays.length ?? 0, MASTERY_RULES.memorizedDistinctDays);
  const isNew = row.place === "next" || row.place === "upcoming";
  const stack = width < 340 || fontScale > 1.3;

  const footer = row.due && started ? <Button testID="passage-review" label={t("passageDetail.review")} onPress={onReview} />
    : isNew ? (pause ? undefined : <Button testID="passage-learn" label={t("passageDetail.learn")} onPress={() => onLearn(row)} />) : undefined;

  return (
    <Screen inTabs testID="passage-detail" footer={footer}>
      {top}
      {source === "guest" ? <Notice text={t("memorize.guest")} /> : null}
      {source === "stale" ? <Notice text={t("memorize.stale")} onRetry={onRetry} /> : null}
      {source === "unavailable" ? <Notice text={t("memorize.unavailable")} onRetry={onRetry} /> : null}
      {strip ? (
        <View style={{ padding: theme.space[3], borderRadius: theme.radius.md, backgroundColor: theme.colors[stripTone] }}>
          <Text variant="label" color={row.due ? "text.accent" : row.mastered ? "text.success" : "text.secondary"}>{strip}</Text>
        </View>
      ) : null}
      <VerseCard eyebrow={t("passageDetail.scripture")} note={`${refOf(passage.ref)} \u00b7 ${t("bible.editions.engwebp")}`}>
        <Text variant="scripture.md">{passageText(bundle, passage)}</Text>
      </VerseCard>
      {started ? (
        <View style={{ flexDirection: stack ? "column" : "row", gap: theme.space[2] }}>
          {[
            { label: t("passageDetail.days"), value: `${days} / ${MASTERY_RULES.memorizedDistinctDays}`, bg: "bg.success" as const },
            ...(row.due || row.reviewIn ? [{ label: t("passageDetail.nextReview"), value: row.due ? t("passageDetail.dueNow") : t("passageDetail.inDays", { count: row.reviewIn ?? 0 }), bg: "bg.sunken" as const }] : []),
          ].map(({ label, value, bg }) => (
            <View key={label} accessible accessibilityLabel={`${label}: ${value}`} style={{ flex: stack ? undefined : 1, alignItems: "center", padding: theme.space[3], borderRadius: theme.radius.lg, backgroundColor: theme.colors[bg] }}>
              <Text variant="title.2">{value}</Text>
              <Text variant="caption" color="text.secondary" align="center">{label}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {started && days === 1 && !row.mastered ? <Notice text={t("passageDetail.towards")} /> : null}
      {started && facts.length ? (
        <Card>
          <View style={{ gap: theme.space[2] }}>
            {facts.map(({ label, value }) => (
              <View key={label} accessible style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: theme.space[2] }}>
                <Text variant="callout" color="text.secondary">{label}</Text>
                <Text variant="headline">{value}</Text>
              </View>
            ))}
          </View>
        </Card>
      ) : null}
      {isNew && pause ? <Notice text={pause === "backlog" ? t("memorize.branch.pausedBacklog", { limit: HOLD_NEW_AT_DUE }) : t("memorize.branch.pausedToday")} /> : null}
      {isNew ? null : (
        <RowCard testID="passage-practice" title={t("passageDetail.practice")} subtitle={row.due ? undefined : t("passageDetail.practiceBody")} action={t("passageDetail.start")} emphasis onPress={() => onLearn(row)} />
      )}
      <RowCard testID="passage-alarm" title={t("passageDetail.alarm")} subtitle={t("passageDetail.alarmBody")} action={t("passageDetail.set")} onPress={() => onAlarm(row)} />
      {passage.confession ? (
        <RowCard testID="passage-confess" title={t("passageDetail.confess")} subtitle={t("passageDetail.confessBody")} action={t("passageDetail.open")} onPress={() => onConfess(row)} />
      ) : null}
      {started && history.length ? (
        <View style={{ gap: theme.space[2] }}>
          <Text variant="title.3" accessibilityRole="header">{t("passageDetail.history")}</Text>
          {history.slice(0, HISTORY_SHOWN).map((h) => (
            <Text key={h.id} variant="callout" color="text.secondary">{t("passageDetail.attempt", { date: date(h.day), score: h.score })}</Text>
          ))}
        </View>
      ) : null}
    </Screen>
  );
}
