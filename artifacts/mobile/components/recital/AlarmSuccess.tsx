import React from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { CelebrationLayout, Text, useTheme } from "@/components/ui";
import { Companion } from "@/features/companion";
import type { SettleOutcome } from "@/features/settlement";

interface Props {
  accuracy?: number | null;
  onContinue: () => void;
  result: SettleOutcome | null;
  pending: boolean;
  isTest: boolean;
}

export default function AlarmSuccess({ accuracy, onContinue, result, pending, isTest }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const settled = !isTest && result?.status === "settled" ? result.response : null;
  const earned = settled?.rewarded && !settled.replayed && settled.award.reduce((sum, line) => sum + line.xp, 0);
  const syncing = !isTest && pending && (!result || result.status === "pending");
  const milestone = settled?.milestones.some((m) => m.kind === "journey_milestone");
  const grew = settled?.milestones.some((m) => m.kind === "growth_stage_up");
  return (
    <CelebrationLayout
      testID="wake-success"
      tone={isTest ? "brand" : "streak"}
      eyebrow={t(isTest ? "alarm.ringing.test" : "wakeFlow.silent")}
      art={<Companion pose="wingsOpen" expression="happy" size={210} />}
      headline={t(isTest ? "wakeFlow.testComplete" : "wakeFlow.complete")}
      body={isTest ? t("wakeFlow.noCredit") : syncing ? t("results.syncing") : undefined}
      actionLabel={t("actions.continue")}
      onAction={onContinue}
    >
      <View style={{ gap: 12, alignItems: "center", padding: 18, backgroundColor: theme.colors["bg.surface"], borderRadius: theme.radius.xl }}>
        {accuracy != null && <Text variant="headline">{t("wakeFlow.match", { percent: Math.round(accuracy * 100) })}</Text>}
        {typeof earned === "number" && earned > 0 && <Text variant="title.2" color="text.success">{t("wakeFlow.xp", { xp: earned })}</Text>}
        {milestone && <Text variant="headline">{t("wakeFlow.milestone")}</Text>}
        {grew && <Text variant="headline">{t("wakeFlow.grew")}</Text>}
      </View>
    </CelebrationLayout>
  );
}
