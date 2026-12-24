/** The wake-up result (V3, Figma D01, D02 and D06). The route decides what may be shown. */
import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, Card, LoadingState, Screen, Text } from "@/components/ui";
import { Art } from "@/features/art/Art";
import { Celebration, type CelebrationStat } from "@/features/celebration/Celebration";
import type { WakeResult, WakeResultView as View_ } from "@/lib/alarm/wakeResult";

export function WakeResultView({ view, result, onDone }: { view: View_; result: Pick<WakeResult, "mode" | "reference">; onDone: () => void }) {
  const { t } = useTranslation();
  if (view.kind === "saving") return <Screen testID="wake-result-saving"><LoadingState label={t("wakeResult.saving")} /></Screen>;
  if (view.kind === "celebrate") {
    const { lead, alongside } = view.plan;
    const stats: CelebrationStat[] = [];
    for (const event of alongside) {
      if (event.value) stats.push({ value: event.value, label: t(`wakeResult.stats.${event.milestone}` as "wakeResult.stats.wake_recited") });
    }
    if (view.xp > 0) stats.push({ value: `+${view.xp}`, label: t("wakeResult.stats.xp") });
    if (view.streak !== null && lead.milestone !== "streak_milestone") stats.push({ value: String(view.streak), label: t("wakeResult.stats.streak") });
    return (
      <Celebration
        testID="wake-result"
        event={lead}
        headline={t(`wakeResult.headline.${lead.milestone}` as "wakeResult.headline.wake_recited")}
        title={t(`wakeResult.title.${result.mode}`)}
        body={t(`wakeResult.body.${result.mode}`, { reference: result.reference })}
        stats={stats}
        actionLabel={t("actions.continue")}
        onComplete={onDone}
      />
    );
  }
  const pending = view.kind === "pending";
  return (
    <Screen testID={pending ? "wake-result-pending" : "wake-result-done"} footer={<Button label={t("actions.done")} onPress={onDone} testID="wake-result-continue" />}>
      <View style={{ alignItems: "center", gap: 14, paddingTop: 48 }}>
        <Art name="M15-relaxed" height={132} />
        <Text variant="title.1" align="center" accessibilityRole="header">
          {t("wakeResult.finished")}
        </Text>
        <Text variant="callout" color="text.secondary" align="center">
          {t(pending ? "wakeResult.savedHere" : `wakeResult.done.${view.reason}`)}
        </Text>
      </View>
      {pending ? (
        <Card tone="bg.info">
          <Text variant="title.3">{t("wakeResult.waitingTitle")}</Text>
          <Text variant="callout" color="text.secondary" style={{ marginTop: 4 }}>
            {t("wakeResult.waitingBody")}
          </Text>
        </Card>
      ) : null}
    </Screen>
  );
}
