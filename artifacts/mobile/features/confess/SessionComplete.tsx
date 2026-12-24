/**
 * The end of a session. Everything the server confirmed gets the result; anything still queued gets
 * "Waiting to sync" (Figma C04), with no claim about the day, a streak or XP.
 */
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { View, useWindowDimensions } from "react-native";

import { Button, Card, CelebrationLayout, Text, useTheme } from "@/components/ui";
import { Art } from "@/features/art/Art";
import { resultsView } from "@/lib/learn/results";

import type { SessionEntry } from "./ConfessionFlow";
import { Heading, Note, SessionFrame } from "./SessionFrame";

export function SessionComplete({ entries, total, waitingBefore, guest, onRetry, onDone }: {
  entries: readonly SessionEntry[];
  total: number;
  /** Items from an earlier visit that are still queued. */
  waitingBefore: number;
  guest: boolean;
  onRetry: () => Promise<void>;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const [retrying, setRetrying] = useState(false);
  const view = resultsView(entries.map((e) => e.outcome));
  const failed = entries.some((e) => e.outcome.status === "rejected");

  if (failed || waitingBefore > 0 || view.state !== "settled") {
    const waiting = !failed;
    const retry = () => {
      setRetrying(true);
      void onRetry().finally(() => setRetrying(false));
    };
    return (
      <SessionFrame testID="confession-pending" progress={null} centered
        footer={(
          <>
            <Button testID="confession-finish" label={t("confessV3.done.finish")} onPress={onDone} />
            {waiting && !guest ? <Button testID="confession-retry-sync" variant="secondary" loading={retrying} label={t("confessV3.pending.retry")} onPress={retry} /> : null}
          </>
        )}>
        <Heading title={t("confessV3.pending.title")} body={waiting ? t("confessV3.pending.body") : undefined} />
        {waiting
          ? <Note tone="bg.info" title={t("confessV3.day.waiting.title")} body={t(guest ? "confessV3.day.waiting.guest" : "confessV3.day.waiting.body")} />
          : <Note tone="bg.retry" title={t("confessV3.day.failed.title")} body={t("confessV3.day.failed.body")} />}
      </SessionFrame>
    );
  }

  const spoken = entries.every((e) => e.input.mode === "spoken");
  return (
    <CelebrationLayout
      testID="confession-done"
      eyebrow={t("confessDaily.finished")}
      art={(
        <View style={{ width: 226, height: 226, borderRadius: 113, alignItems: "center", justifyContent: "center", borderWidth: 21, borderColor: theme.colors["bg.streak"] }}>
          <Art name="M12-triumph" height={Math.min(170, width * 0.44)} />
        </View>
      )}
      headline={t(spoken ? "confessDaily.spoken" : "confessDaily.quiet")}
      body={t("confession.doneBody")}
      actionLabel={t("confession.continue")}
      onAction={onDone}
    >
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Card tone="bg.success" style={{ flex: 1 }}>
          <Text variant="label" color="text.success" align="center">{t("confessDaily.countLabel")}</Text>
          <Text variant="title.1" align="center">{t("confessDaily.progress", { done: total, count: total })}</Text>
        </Card>
        <Card tone="bg.streak" style={{ flex: 1 }}>
          <Text variant="label" align="center">{t("confessDaily.reward")}</Text>
          <Text variant="title.2" testID="confession-xp" align="center">{view.xp ? t("results.xpValue", { xp: view.xp }) : t("confessDaily.practice")}</Text>
        </Card>
      </View>
    </CelebrationLayout>
  );
}
