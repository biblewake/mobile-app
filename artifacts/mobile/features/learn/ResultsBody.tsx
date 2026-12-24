/**
 * The result of a lesson or review (V3). `lib/learn/practiceResult.ts` decides what may be shown;
 * this only draws it. Confirmed milestones use the one `Celebration` screen.
 */
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, Card, LoadingState, Screen, Text, useTheme, type CardTone } from "@/components/ui";
import { Art } from "@/features/art/Art";
import { Celebration, type CelebrationStat } from "@/features/celebration/Celebration";
import type { Milestone } from "@/lib/celebration/celebration";
import type { PassageRef } from "@/lib/contracts/ids";
import { percentOf, type PracticeResultView } from "@/lib/learn/practiceResult";
import { MASTERY_RULES } from "@/lib/learn/scheduler";

import { usePassageRef } from "./content";
import { LessonTip } from "./lesson/frame";

/** The milestones a lesson or review can reach. */
const LEADS = ["lesson", "review", "mastery", "retention", "pathway", "streak_milestone", "level_up"] as const satisfies readonly Milestone[];
type Lead = (typeof LEADS)[number];
const isLead = (m: Milestone): m is Lead => (LEADS as readonly Milestone[]).includes(m);

export interface ResultPassage {
  passagePath: string;
  ref: PassageRef;
  score: number | null;
  /** From the server's history once it includes this activity; null until then. */
  progress: { days: number; nextOn: string | null } | null;
}

export interface ResultsBodyProps {
  kind: "lesson" | "review";
  view: PracticeResultView;
  passages: readonly ResultPassage[];
  /** The mastered pathway's name, already localized. */
  pathwayTitle?: string;
  signedOut: boolean;
  /** Reviews still due after this session. */
  moreDue: boolean;
  onDone: () => void;
  onPractice: (passagePath: string) => void;
  onMoreReviews: () => void;
}

export function ResultsBody({ kind, view, passages, pathwayTitle, signedOut, moreDue, onDone, onPractice, onMoreReviews }: ResultsBodyProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const refOf = usePassageRef();
  const nameOf = (path: string) => {
    const found = passages.find((p) => p.passagePath === path);
    return found ? refOf(found.ref) : "";
  };
  const names = passages.map((p) => refOf(p.ref)).join(" \u00b7 ");

  if (view.kind === "saving") return <Screen testID="results-saving"><LoadingState label={t("results.saving")} /></Screen>;

  if (view.kind === "pending" || view.kind === "done") {
    const pending = view.kind === "pending";
    return (
      <Screen testID={`results-${view.kind}`} footer={<Button testID="results-continue" label={t("results.done")} onPress={onDone} />}>
        <View style={{ alignItems: "center", gap: theme.space[4], paddingTop: theme.space[10] }}>
          <Art name="M15-relaxed" height={140} />
          <Text variant="title.1" align="center" accessibilityRole="header">{pending ? t("results.pending.title") : t(`results.doneTitle.${kind}`)}</Text>
          <Text color="text.secondary" align="center">{pending ? t("results.pending.body") : t(`results.reason.${view.reason}` as "results.reason.plain", { defaultValue: t("results.reason.plain") })}</Text>
        </View>
        {pending ? (
          <Card>
            <Text variant="headline">{t("results.pending.cardTitle")}</Text>
            <Text color="text.secondary">{t(signedOut ? "results.pending.guest" : "results.pending.cardBody")}</Text>
          </Card>
        ) : null}
      </Screen>
    );
  }

  if (view.kind === "strengthen") {
    const { relearn, mastered, passagePath } = view;
    const tiles: { value: string; label: string; bg: CardTone }[] = [
      { value: t("results.percent", { percent: percentOf(view.score) }), label: t("results.strengthen.recall"), bg: "bg.streak" },
      mastered ? { value: t("results.strengthen.kept"), label: t("results.strengthen.mastery"), bg: "bg.success" }
        : { value: t("results.percent", { percent: percentOf(MASTERY_RULES.successScore) }), label: t("results.strengthen.threshold"), bg: "bg.info" },
    ];
    return (
      <Screen testID="results-strengthen" footer={
        <View style={{ gap: theme.space[2] }}>
          <Button testID="results-practice" label={t(relearn ? "results.strengthen.relearnAction" : "results.strengthen.practice")} onPress={() => onPractice(passagePath)} />
          <Button testID="results-continue" variant="secondary" label={t("results.strengthen.later")} onPress={onDone} />
        </View>
      }>
        <View style={{ gap: 2, paddingTop: theme.space[6] }}>
          <Text variant="title.1" accessibilityRole="header">{t(relearn ? "results.strengthen.relearn" : "results.strengthen.almost")}</Text>
          <Text color="text.secondary">{nameOf(passagePath)}</Text>
        </View>
        <View style={{ flexDirection: "row", gap: theme.space[2] }}>
          {tiles.map(({ value, label, bg }) => (
            <View key={label} accessible accessibilityLabel={`${label}: ${value}`} style={{ flex: 1, alignItems: "center", padding: theme.space[3], borderRadius: theme.radius.lg, backgroundColor: theme.colors[bg] }}>
              <Text variant="title.1">{value}</Text>
              <Text variant="caption" color="text.secondary" align="center">{label}</Text>
            </View>
          ))}
        </View>
        <Card>
          <Text variant="headline">{t(relearn || mastered ? "results.strengthen.relearnTitle" : "results.strengthen.almostTitle")}</Text>
          <Text color="text.secondary">{t(mastered ? "results.strengthen.masteredBody" : relearn ? "results.strengthen.relearnBody" : "results.strengthen.almostBody")}</Text>
        </Card>
        {relearn ? <LessonTip text={t("results.strengthen.tip")} /> : null}
        {passages.length > 1 ? <Plan passages={passages} /> : null}
        {view.todayCounts ? <TodayCounts /> : null}
      </Screen>
    );
  }

  // Celebrate: the lead fills the stage, everything else confirmed is a fact under it.
  const { lead, alongside } = view.plan;
  const milestone: Lead = isLead(lead.milestone) ? lead.milestone : kind;
  const only = passages.length === 1 ? passages[0] : null;
  const strong = only?.score != null && only.score >= MASTERY_RULES.successScore;
  const firstRecall = milestone === "lesson" && strong && only?.progress?.days === 1;

  const stats: CelebrationStat[] = [];
  if (passages.length > 1) stats.push({ value: String(passages.length), label: t("results.stats.reviews") });
  if (view.percent !== null) stats.push({ value: t("results.percent", { percent: view.percent }), label: t("results.stats.recall") });
  if (only?.progress && only.score !== null) stats.push({ value: `${Math.min(only.progress.days, MASTERY_RULES.memorizedDistinctDays)}/${MASTERY_RULES.memorizedDistinctDays}`, label: t("results.stats.days") });
  for (const m of ["mastery", "retention", "pathway"] as const) {
    const count = alongside.filter((e) => e.milestone === m).length;
    if (count) stats.push({ value: String(count), label: t(`results.stats.${m}`) });
  }
  const level = alongside.find((e) => e.milestone === "level_up");
  if (level?.value) stats.push({ value: level.value, label: t("results.stats.level_up") });
  if (view.xp > 0) stats.push({ value: t("results.xpValue", { xp: view.xp }), label: t("results.stats.xp") });
  if (view.streak !== null && milestone !== "streak_milestone") stats.push({ value: String(view.streak), label: t("results.stats.streak") });

  const caption = milestone === "pathway" ? pathwayTitle : milestone === "streak_milestone" || milestone === "level_up" ? undefined
    : milestone === "mastery" || milestone === "retention" ? nameOf(lead.eventId.slice(lead.eventId.indexOf(":") + 1)) || names : names;
  const body = milestone !== "lesson" ? t(`results.body.${milestone}`)
    : !only || only.score === null ? t("results.body.lessonGuided") : strong ? (firstRecall ? t("results.body.lessonNext") : t("results.body.lesson")) : t("results.body.lessonWeak");
  return (
    <Celebration
      testID="results"
      event={lead}
      headline={t(firstRecall ? "results.headline.firstRecall" : milestone === "review" && only ? "results.headline.oneReview" : `results.headline.${milestone}`)}
      caption={caption}
      title={t(`results.title.${milestone}`)}
      body={body}
      stats={stats}
      actionLabel={t("results.continue")}
      onComplete={onDone}
      secondaryLabel={moreDue ? t("results.moreReviews") : undefined}
      onSecondary={moreDue ? onMoreReviews : undefined}
    >
      <Plan passages={passages} />
    </Celebration>
  );
}

function TodayCounts() {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2], padding: theme.space[3], borderRadius: theme.radius.md, backgroundColor: theme.colors["bg.success"] }}>
      <Ionicons name="checkmark" size={16} color={theme.colors["text.success"]} />
      <Text variant="label" color="text.success">{t("results.todayCounts")}</Text>
    </View>
  );
}

/** When each passage comes back. Only dates the server's history gives. */
function Plan({ passages }: { passages: readonly ResultPassage[] }) {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const refOf = usePassageRef();
  const rows = passages.filter((p) => p.progress?.nextOn);
  if (!rows.length) return null;
  const date = new Intl.DateTimeFormat(i18n.language, { month: "short", day: "numeric", timeZone: "UTC" });
  return (
    <Card>
      <View style={{ gap: theme.space[2] }}>
        <Text variant="eyebrow" color="text.secondary">{t("results.plan")}</Text>
        {rows.map((p) => (
          <View key={p.passagePath} accessible style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: theme.space[2] }}>
            <Text variant="headline">{refOf(p.ref)}</Text>
            <Text variant="callout" color="text.secondary">{t("results.next", { date: date.format(new Date(p.progress?.nextOn ?? "")) })}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}
