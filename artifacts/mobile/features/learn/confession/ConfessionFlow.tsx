import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, Card, Chip, Screen, Text, useTheme } from "@/components/ui";
import type { ContentBundle, Passage } from "@/lib/contracts/content-schema";
import { CONFESSION_MODES, type ConfessionMode } from "@/lib/learn/confession";
import { resultsView } from "@/lib/learn/results";
import type { SettleOutcome } from "@/features/settlement";

import { ConfessionBody } from "../ConfessionBody";
import { LessonHeader } from "../lesson/frame";
import { beginConfession, settleConfession } from "./settleConfession";

const MODE_KEYS: Record<ConfessionMode, "confession.mode.spoken" | "confession.mode.silent" | "confession.mode.read"> = {
  spoken: "confession.mode.spoken",
  silent: "confession.mode.silent",
  read: "confession.mode.read",
};

/**
 * The quiet confession screen (DESIGN_DIRECTION §4.5): one confession in large serif text, always
 * labelled as a paraphrase, its Scripture as its own card, and how the user confessed it (aloud,
 * silently, or by reading). No score, no recording, no dove in the frame. Confirming settles it;
 * the done state shows the server's XP, or "Saved, syncing" until it answers (rule 6).
 */
export function ConfessionFlow({
  bundle,
  passage,
  onClose,
  onDone,
}: {
  bundle: ContentBundle;
  passage: Passage;
  onClose: () => void;
  onDone: () => void;
}) {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const [start] = useState(beginConfession);
  const [mode, setMode] = useState<ConfessionMode>("spoken");
  const [phase, setPhase] = useState<"confessing" | "done">("confessing");
  const [outcome, setOutcome] = useState<SettleOutcome | null>(null);

  const confess = () => {
    if (phase !== "confessing") return;
    setPhase("done");
    void settleConfession({ start, bundle, passage, language: i18n.language, mode })
      .then(setOutcome)
      .catch(() => {
        // The queue keeps it; the done state stays on "saved, syncing".
      });
  };

  if (phase === "done") {
    const view = resultsView(outcome ? [outcome] : [{ status: "pending" }]);
    return (
      <Screen testID="confession-done" footer={<Button testID="confession-continue" label={t("confession.continue")} onPress={onDone} />}>
        <LessonHeader progress={1} onClose={onDone} closeLabel={t("lesson.close")} />
        <View style={{ gap: theme.space[3], paddingVertical: theme.space[6], alignItems: "center" }}>
          <Text variant="title.1" align="center" accessibilityRole="header">
            {t("confession.doneTitle")}
          </Text>
          <Text variant="body" color="text.secondary" align="center">
            {t("confession.doneBody")}
          </Text>
          <Text testID="confession-xp" variant="headline" color="text.success" align="center">
            {view.xp === null ? t("results.syncing") : t("results.xpValue", { xp: view.xp })}
          </Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen
      testID="confession-screen"
      footer={<Button testID="confession-confirm" label={t("confession.confirm")} onPress={confess} />}
    >
      <LessonHeader progress={0} onClose={onClose} closeLabel={t("lesson.close")} />
      <ConfessionBody bundle={bundle} passage={passage} />
      <Card tone="bg.sunken">
        <View style={{ gap: theme.space[2] }}>
          <Text variant="footnote" color="text.secondary">
            {t("confession.howLabel")}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }} accessibilityRole="radiogroup">
            {CONFESSION_MODES.map((m) => (
              <Chip key={m} testID={`confession-mode-${m}`} label={t(MODE_KEYS[m])} selected={mode === m} onPress={() => setMode(m)} />
            ))}
          </View>
        </View>
      </Card>
    </Screen>
  );
}
