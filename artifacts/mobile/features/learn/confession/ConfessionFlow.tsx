import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { View, useWindowDimensions } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";
import { Ionicons } from "@expo/vector-icons";

import { Button, Card, CelebrationLayout, Chip, Screen, ScriptureCard, SegmentedProgress, Text, useTheme } from "@/components/ui";
import { Companion } from "@/features/companion";
import { subscribeSettlement, type SettleOutcome } from "@/features/settlement";
import type { ContentBundle, Passage } from "@/lib/contracts/content-schema";
import { CONFESSION_MODES, type ConfessionMode } from "@/lib/learn/confession";
import { resultsView } from "@/lib/learn/results";

import { localized, passageText, usePassageRef } from "../content";
import { beginConfession, settleConfession } from "./settleConfession";

interface Entry {
  mode: ConfessionMode;
  outcome: SettleOutcome;
}

function Completion({ entries, onDone }: { entries: Entry[]; onDone: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const view = resultsView(entries.map(item => item.outcome));
  const failed = entries.some(item => item.outcome.status === "rejected");
  if (failed || view.xp === null) {
    return (
      <Screen testID="confession-pending" footer={<Button label={t("confession.continue")} onPress={onDone} />}>
        <View style={{ alignItems: "center", paddingTop: 52, gap: 16 }}>
          <Companion pose="holdingBranch" expression="neutral" size={130} />
          <Text variant="title.2" align="center">{t(failed ? "confessDaily.failed" : "results.syncing")}</Text>
          <Text variant="body" color="text.secondary" align="center">{t("confession.doneBody")}</Text>
        </View>
      </Screen>
    );
  }
  const spoken = entries.every(item => item.mode === "spoken");
  return (
    <CelebrationLayout
      testID="confession-done"
      eyebrow={t("confessDaily.finished")}
      art={(
        <View style={{ width: 226, height: 226, borderRadius: 113, alignItems: "center", justifyContent: "center", borderWidth: 21, borderColor: theme.colors["bg.streak"] }}>
          <Companion pose="wingsOpen" expression="happy" size={Math.min(176, width * 0.44)} />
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
          <Text variant="title.1" align="center">{entries.length}</Text>
        </Card>
        <Card tone="bg.streak" style={{ flex: 1 }}>
          <Text variant="label" align="center">{t("confessDaily.reward")}</Text>
          <Text variant="title.2" testID="confession-xp" align="center">{view.xp ? t("results.xpValue", { xp: view.xp }) : t("confessDaily.practice")}</Text>
        </Card>
      </View>
    </CelebrationLayout>
  );
}

/** A direct link practices one passage. The daily session may include up to three. */
export function ConfessionFlow({ bundle, passages, onClose }: {
  bundle: ContentBundle;
  passages: Passage[];
  onClose: () => void;
}) {
  // Lock the displayed text and content version together throughout the session.
  const [session] = useState(() => ({ bundle, passages }));
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const refOf = usePassageRef();
  const [entries, setEntries] = useState<Entry[]>([]);
  // A queued item can settle while a later passage is on screen.
  useEffect(() => subscribeSettlement(event => {
    if (event.type === "pending") return;
    setEntries(previous => previous.map(item => {
      if (item.outcome.status !== "pending" || item.outcome.activitySessionId !== event.response.activitySessionId) return item;
      const outcome: SettleOutcome = event.type === "settled"
        ? { status: "settled", firstDelivery: event.firstDelivery, response: event.response }
        : { status: "rejected", response: event.response };
      return { ...item, outcome };
    }));
  }), []);
  const [start, setStart] = useState(beginConfession);
  const [mode, setMode] = useState<ConfessionMode>("spoken");
  const [read, setRead] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const lock = useRef(false);
  const index = entries.length;
  const passage = session.passages[index];
  if (!passage) return <Completion entries={entries} onDone={onClose} />;
  const ref = refOf(passage.ref);
  const count = session.passages.length;
  const position = t("confessDaily.progress", { done: index + 1, count });
  const confirm = async () => {
    if (lock.current) return;
    lock.current = true;
    setSaving(true);
    setError(false);
    try {
      const outcome = await settleConfession({ start, bundle: session.bundle, passage, language: i18n.language, mode });
      if (outcome.status === "rejected") {
        setError(true);
        setStart(beginConfession());
        return;
      }
      setEntries(previous => [...previous, { mode, outcome }]);
      setRead(false);
      if (index + 1 < count) setStart(beginConfession());
    } catch {
      setError(true);
    } finally {
      setSaving(false);
      lock.current = false;
    }
  };
  return (
    <Screen
      key={index}
      testID="confession-screen"
      footer={<Button testID="confession-confirm" loading={saving}
        label={t(!read ? "confession.continue" : error ? "ui.state.retry" : index + 1 < count ? "confessDaily.next" : "confessDaily.finish")}
        onPress={read ? confirm : () => setRead(true)} />}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <Pressable haptic="none" accessibilityLabel={t("lesson.close")} accessibilityRole="button" onPress={onClose}
          style={{ padding: 10, borderWidth: 1, borderColor: theme.colors["border.subtle"], borderRadius: 14 }}>
          <Ionicons name="close" color={theme.colors["text.secondary"]} size={24} />
        </Pressable>
        <View style={{ flex: 1, gap: 6 }}>
          <SegmentedProgress count={count} done={index} showCurrent label={position} accessibilityLabel={position} />
          <Text variant="label" color="text.link">{t("confessTab.title")}</Text>
        </View>
      </View>
      <Text variant="title.1" accessibilityRole="header">{t(read ? "confessDaily.myConfession" : "confessDaily.read")}</Text>
      <ScriptureCard reference={ref} text={passageText(session.bundle, passage)} />
      {read ? (
        <>
          <Card tone="bg.streak">
            <View style={{ gap: 12 }}>
              <Text variant="title.2">{localized(passage.confession.text, i18n.language)}</Text>
              <Text variant="footnote" color="text.accent">{t("confessTab.paraphrase", { ref })}</Text>
            </View>
          </Card>
          <Text variant="headline">{t("confessDaily.choose")}</Text>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }} accessibilityRole="radiogroup">
            {CONFESSION_MODES.map(m => (
              <Chip key={m} testID={"confession-mode-" + m} disabled={saving} label={t(`confession.mode.${m}`)}
                selected={mode === m} onPress={() => setMode(m)} />
            ))}
          </View>
          <Text variant="footnote" color="text.secondary">{t("confessDaily.private")}</Text>
        </>
      ) : (
        <View style={{ alignItems: "center", gap: 16, paddingVertical: 24 }}>
          <Companion pose="holdingBranch" expression="neutral" size={100} />
          <Text variant="body" align="center" color="text.secondary">{t("confessDaily.pause")}</Text>
        </View>
      )}
      {error ? <Text variant="body" accessibilityRole="alert">{t("confessDaily.failed")}</Text> : null}
    </Screen>
  );
}
