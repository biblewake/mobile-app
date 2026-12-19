import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import { BottomSheet, Button, CelebrationLayout, Pill, ProgressBar, Text, WeekDots, useTheme } from "@/components/ui";
import { Companion } from "@/features/companion";
import { xpForLevel } from "@/lib/contracts/reward-settlement";
import { homeWeekDates } from "@/lib/home/homeV2";
import { statusOf } from "@/lib/learn/progressView";
import { durationParts, resultsView } from "@/lib/learn/results";
import { newestResult, recallSummary, streakForActivity } from "@/lib/learn/sessionResults";
import { supabase } from "@/lib/supabase";

import type { FinishedActivity } from "./activityStore";
import { usePassageRef } from "./content";
import { useLearnProgressView, useProgressSource } from "./progress";

const NOT_REWARDED_KEYS = {
  daily_cap_reached: "results.notRewardedBody.daily_cap_reached",
  not_scheduled_review: "results.notRewardedBody.not_scheduled_review",
  not_completed: "results.notRewardedBody.not_completed",
} as const;

interface StreakStep {
  count: number;
  today: string;
  dates: string[];
  active: Set<string>;
}

function useStreakStep(activity: FinishedActivity, today?: string) {
  const [week, setWeek] = useState<StreakStep | null>(null);
  useEffect(() => {
    const owner = activity.owner;
    if (!owner || !today) return;
    let active = true;
    const dates = homeWeekDates(new Date(today + "T12:00:00"));
    void (async () => {
      const { data, error } = await supabase.from("user_daily_activity")
        .select("local_date,first_activity_session_id")
        .eq("user_id", owner).gte("local_date", dates[0]).lte("local_date", today);
      if (!active || error || !data) return;
      const streak = streakForActivity(activity.outcomes.map(item => item.outcome), data);
      if (streak?.asOfLocalDate === today) {
        setWeek({ count: streak.current, today, dates, active: new Set(data.map(d => d.local_date)) });
      }
    })().catch(() => undefined);
    return () => { active = false; };
  }, [activity, today]);
  return week?.today === today ? week : null;
}

function RewardTile({ title, value, note, gold, onPress, testID }: {
  title: string; value: string; note?: string; gold?: boolean; onPress?: () => void; testID: string;
}) {
  const theme = useTheme();
  const color = gold ? "text.accent" : "text.success";
  const fill = theme.colors[gold ? "bg.streak" : "bg.success"];
  return (
    <Pressable testID={testID} disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? "button" : "text"}
      style={{ flexGrow: 1, flexBasis: 144, borderWidth: 2, borderRadius: theme.radius.lg, overflow: "hidden", borderColor: fill, backgroundColor: theme.colors["bg.surface"] }}>
      <Text variant="label" color={color} align="center" style={{ backgroundColor: fill, padding: 8 }}>{title}</Text>
      <View style={{ padding: 12, gap: 4 }}>
        <Text variant="title.1" color={color} align="center">{value}</Text>
        {note ? <Text variant="footnote" align="center" color="text.secondary">{note}</Text> : null}
      </View>
    </Pressable>
  );
}

function Art({ streak = false }: { streak?: boolean }) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const size = Math.min(250, width - 70);
  return (
    <View style={{ width: size, height: size, borderRadius: size, backgroundColor: theme.colors["bg.streak"],
      borderWidth: 22, borderColor: theme.colors[streak ? "bg.surface" : "bg.info"], alignItems: "center", justifyContent: "center" }}>
      {streak ? <Ionicons name="flame-outline" size={32} style={{ position: "absolute", top: 0 }} color={theme.colors["text.celebrate"]} /> : null}
      <View style={streak ? { position: "absolute", right: -20, bottom: 0 } : undefined}>
        <Companion pose="wingsOpen" expression="happy" size={size * (streak ? 0.3 : 0.67)} />
      </View>
      {[-1, 1].map(side => (
        <Ionicons key={side} name="star" size={20} color={theme.colors["text.celebrate"]}
          style={{ position: "absolute", top: side < 0 ? 16 : 42, left: side < 0 ? -30 : size - 35 }} />
      ))}
    </View>
  );
}

export function ResultsBody({ activity, onDone, onMemorize }: {
  activity: FinishedActivity; onDone: () => void; onMemorize: () => void;
}) {
  const { t, i18n } = useTranslation();
  const refOf = usePassageRef();
  const progress = useLearnProgressView();
  const source = useProgressSource();
  const [step, setStep] = useState<"summary" | "streak">("summary");
  const [sheet, setSheet] = useState<"words" | "xp" | null>(null);
  const outcomes = useMemo(() => activity.outcomes.map(item => item.outcome), [activity]);
  const view = resultsView(outcomes);
  const rejected = outcomes.some(o => o.status === "rejected");
  const latest = view.state === "settled" ? newestResult(outcomes) : null;
  const week = useStreakStep(activity, latest?.streak.asOfLocalDate);
  const recall = recallSummary(activity.passages);
  const { minutes, seconds } = durationParts(activity.durationMs);
  const time = minutes > 0 ? t("results.timeValue", { minutes, seconds }) : t("results.timeSeconds", { seconds });
  const balance = latest?.balances;
  const levelMin = balance ? xpForLevel(balance.level) : 0;
  const levelNext = balance ? xpForLevel(balance.level + 1) : 0;
  const close = () => setSheet(null);
  const heading = !recall ? t(`results.title.${activity.kind}`) : t(recall.strong ? "sessionResults.strong" : "sessionResults.reinforce");

  if (step === "streak" && week) {
    return (
      <CelebrationLayout
        testID="results-streak" tone="streak" eyebrow={t("sessionResults.streakTitle")}
        numeral={String(week.count)} art={<Art streak />} headline={t("sessionResults.streak", { count: week.count })}
        body={t("sessionResults.streakBody")} actionLabel={t("results.continue")} onAction={onDone}
      >
        <WeekDots variant="celebrate" dates={week.dates} activeDates={week.active} today={week.today} />
      </CelebrationLayout>
    );
  }

  return (
    <>
      <CelebrationLayout testID="results" tone="brand" eyebrow={t("sessionResults.complete")} art={<Art />}
        headline={heading} body={activity.passages.map(p => refOf(p.ref)).join(" · ")}
        actionLabel={t("results.continue")} onAction={() => week ? setStep("streak") : onDone()}
        secondaryLabel={t("sessionResults.back")} onSecondary={onMemorize}
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
          <RewardTile testID="results-xp" gold title={t("results.xp")}
            value={view.xp === null ? t(view.state === "rejected" ? "sessionResults.unavailable" : "results.syncing") : t("results.xpValue", { xp: view.xp })}
            note={balance ? t("sessionResults.level", { level: balance.level }) : undefined}
            onPress={balance ? () => setSheet("xp") : undefined} />
          {recall ? (
            <RewardTile testID="results-recall" title={t("sessionResults.match")} value={t("sessionResults.percent", { percent: recall.percent })}
              note={recall.total ? t("sessionResults.exact", { done: recall.exact, count: recall.total }) : time}
              onPress={recall.hasDetails ? () => setSheet("words") : undefined} />
          ) : <RewardTile testID="results-time" title={t("results.time")} value={time} />}
        </View>
        {rejected ? <Text variant="body" color="text.retry" align="center">{t("sessionResults.rejected")}</Text> : null}
        {latest && source.known && !source.failed && source.userId === activity.owner ? activity.passages.map((passage, i) => {
          const entry = progress.byPath.get(passage.passagePath);
          if (!entry || outcomes[i]?.status !== "settled") return null;
          const due = entry.dueOn ? new Date(entry.dueOn + "T12:00:00").toLocaleDateString(i18n.language, { month: "short", day: "numeric" }) : null;
          return (
            <View key={passage.passagePath}>
              <Text variant="headline" color="text.success" align="center">
                {t("sessionResults.status", { ref: refOf(passage.ref), status: t(`results.status.${statusOf(progress, passage.passagePath)}`) })}
              </Text>
              {due ? <Text variant="footnote" color="text.secondary" align="center">{t("sessionResults.due", { date: due })}</Text> : null}
            </View>
          );
        }) : null}
        {view.milestones.map((m, i) => m.kind === "verse_mastered" || m.kind === "retention_confirmed"
          ? <Pill key={i} tone="milestone" icon="star" label={t(`results.milestone.${m.kind}`)} /> : null)}
        {view.notRewardedReason && view.notRewardedReason in NOT_REWARDED_KEYS ? (
          <Text variant="callout" align="center">{t(NOT_REWARDED_KEYS[view.notRewardedReason as keyof typeof NOT_REWARDED_KEYS])}</Text>
        ) : null}
        {recall?.hasDetails ? <Button variant="ghost" label={t("sessionResults.details")} onPress={() => setSheet("words")} /> : null}
      </CelebrationLayout>
      <BottomSheet visible={!!sheet} closeLabel={t("lesson.close")} onClose={close}
        title={t(sheet === "xp" ? "results.xp" : "sessionResults.details")}>
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 12 }}>
          {sheet === "xp" && balance ? (
            <>
              <Text variant="title.1">{t("sessionResults.level", { level: balance.level })}</Text>
              <Text variant="body">{t("sessionResults.total", { xp: balance.xpTotal })}</Text>
              {levelNext > levelMin ? (
                <>
                  <ProgressBar progress={(balance.xpTotal - levelMin) / (levelNext - levelMin)} />
                  <Text variant="footnote">{t("sessionResults.next", { xp: levelNext, level: balance.level + 1 })}</Text>
                </>
              ) : null}
            </>
          ) : sheet === "words" ? (
            <>
              <Text variant="footnote" color="text.secondary">{t("sessionResults.legend")}</Text>
              {activity.passages.map(p => p.words?.length ? (
                <View key={p.passagePath} style={{ gap: 8 }}>
                  <Text variant="headline">{t("ui.scripture.reference", { reference: refOf(p.ref), edition: t("bible.editionShort.engwebp") })}</Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
                    {p.words.map(w => (
                      <Text key={w.index} variant="body" color={w.status === "correct" ? "text.success" : "text.retry"}
                        accessibilityLabel={t(`sessionResults.word.${w.status}`, { word: w.text })}
                        style={w.status === "correct" ? undefined : { textDecorationLine: "underline" }}>
                        {w.text}
                      </Text>
                    ))}
                  </View>
                </View>
              ) : null)}
            </>
          ) : null}
        </ScrollView>
        <Button haptic="none" label={t("lesson.close")} onPress={close} />
      </BottomSheet>
    </>
  );
}
