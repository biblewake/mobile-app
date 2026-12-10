import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Card, Pill, ProgressBar, Text, useTheme } from "@/components/ui";
import { durationParts, resultsView } from "@/lib/learn/results";
import { statusOf } from "@/lib/learn/progressView";

import type { FinishedActivity } from "./activityStore";
import { usePassageRef } from "./content";
import { useLearnProgressView } from "./progress";

const DOVE = require("@/assets/rive/fallback/dove-ready.png");

function Tile({ icon, label, value, testID }: { icon: React.ComponentProps<typeof Ionicons>["name"]; label: string; value: string; testID: string }) {
  const theme = useTheme();
  return (
    <Card style={{ flex: 1 }} testID={testID}>
      <View style={{ alignItems: "center", gap: theme.space[1] }}>
        <Ionicons name={icon} size={24} color={theme.colors["fill.brand"]} />
        <Text variant="headline" align="center">
          {value}
        </Text>
        <Text variant="footnote" color="text.secondary" align="center">
          {label}
        </Text>
      </View>
    </Card>
  );
}

/**
 * The results screen's body (DESIGN_DIRECTION §4.3): the dove, one headline, at most three tiles
 * (XP earned, the verse's status, time) and the readiness bar. XP and readiness come only from
 * settlement: until it answers, the XP tile says "Saved, syncing" and the bar waits. Mastery and
 * XP are never merged.
 */
export function ResultsBody({ activity }: { activity: FinishedActivity }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const refOf = usePassageRef();
  const progress = useLearnProgressView();
  const view = resultsView(activity.outcomes.map((o) => o.outcome));
  const { minutes, seconds } = durationParts(activity.durationMs);
  const first = activity.passages[0];
  const settled = view.state === "settled";
  const status = first && settled ? statusOf(progress, first.passagePath) : null;

  return (
    <>
      <View style={{ alignItems: "center", gap: theme.space[2] }}>
        <Image source={DOVE} style={{ width: 180, height: 180 }} contentFit="contain" accessible={false} />
        <Text variant="title.1" align="center" accessibilityRole="header">
          {t(`results.title.${activity.kind}`)}
        </Text>
        <Text variant="body" color="text.secondary" align="center">
          {activity.passages.map((p) => refOf(p.ref)).join(" · ")}
        </Text>
      </View>
      {view.milestones.some((m) => m.kind === "verse_mastered" || m.kind === "retention_confirmed") ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2], justifyContent: "center" }}>
          {view.milestones
            .filter((m) => m.kind === "verse_mastered" || m.kind === "retention_confirmed")
            .map((m, i) => (
              <Pill key={`${m.kind}-${i}`} icon="star" tone="milestone" label={t(`results.milestone.${m.kind as "verse_mastered" | "retention_confirmed"}`)} />
            ))}
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: theme.layout.cardGap }}>
        <Tile
          testID="results-xp"
          icon="sparkles"
          label={t("results.xp")}
          value={view.xp === null ? t("results.syncing") : t("results.xpValue", { xp: view.xp })}
        />
        {status ? <Tile testID="results-verse" icon="book" label={t("results.verse")} value={t(`results.status.${status}`)} /> : null}
        <Tile
          testID="results-time"
          icon="time"
          label={t("results.time")}
          value={minutes > 0 ? t("results.timeValue", { minutes, seconds }) : t("results.timeSeconds", { seconds })}
        />
      </View>
      {view.notRewardedReason && view.notRewardedReason in NOT_REWARDED_KEYS ? (
        <Card tone="bg.sunken">
          <Text variant="callout">{t(NOT_REWARDED_KEYS[view.notRewardedReason as keyof typeof NOT_REWARDED_KEYS])}</Text>
        </Card>
      ) : null}
      {view.energy ? (
        <View style={{ gap: theme.space[1] }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text variant="footnote" color="text.secondary">
              {t("results.readiness")}
            </Text>
            <Text variant="footnote" color="text.secondary">
              {t("results.readinessValue", { energy: view.energy.value, cap: view.energy.cap })}
            </Text>
          </View>
          <ProgressBar
            testID="results-readiness"
            progress={view.energy.cap > 0 ? view.energy.value / view.energy.cap : 0}
            segments={3}
            height={10}
            accessibilityLabel={t("results.readinessValue", { energy: view.energy.value, cap: view.energy.cap })}
          />
        </View>
      ) : null}
    </>
  );
}

const NOT_REWARDED_KEYS = {
  daily_cap_reached: "results.notRewardedBody.daily_cap_reached",
  not_scheduled_review: "results.notRewardedBody.not_scheduled_review",
  not_completed: "results.notRewardedBody.not_completed",
} as const;
