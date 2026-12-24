/** P14.02: what is really being prepared, and what came of it. No timer: done means done. */
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";

import { Text } from "@/components/ui";
import { Art } from "@/features/art/Art";

import { Heading } from "./intro/IntroChapter";
import { IntroFrame, TINT } from "./intro/IntroFrame";
import { usePrepare, type Preparation, type TaskState } from "./usePrepare";

const TASKS = ["verses", "goal", "practice", "alarm"] as const;

interface PrepareProps {
  progress: number | null;
  onBack?: () => void;
  onDone: () => void;
}

export function PrepareStep(props: PrepareProps) {
  return <PrepareView {...props} {...usePrepare()} />;
}

export function PrepareView({ progress, onBack, onDone, tasks, ready, retry, withoutAlarm }: PrepareProps & { tasks: Preparation; ready: boolean; retry: () => void; withoutAlarm: () => void }) {
  const { t } = useTranslation();
  const failed = tasks.alarm === "failed";
  return (
    <IntroFrame testID="onboarding-prepare" progress={progress} onBack={tasks.alarm === "working" ? undefined : onBack} center
      action={failed ? { label: t("actions.tryAgain"), onPress: retry } : { label: t("actions.continue"), onPress: onDone, disabled: !ready }}
      secondary={failed ? { label: t("onboardingAccount.prepare.without"), onPress: withoutAlarm } : undefined}>
      <Heading text={t(ready ? "onboardingAccount.prepare.ready" : "onboardingAccount.prepare.title")} center />
      <View style={{ alignItems: "center", justifyContent: "center", flexDirection: "row", padding: 20, borderRadius: 22, backgroundColor: TINT.sky }}>
        <Art name="M06-reading" height={140} />
        <View style={{ padding: 14, borderRadius: 14, backgroundColor: TINT.white }}><Ionicons name="book-outline" size={44} color="#5A6A75" /></View>
      </View>
      <View style={{ gap: 14, marginTop: 6 }} accessibilityLiveRegion="polite">
        {TASKS.map((key) => (
          <View key={key} accessible style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Mark state={tasks[key]} />
            <Text variant="headline" style={{ flex: 1 }}>{t(`onboardingAccount.prepare.${key}`)}</Text>
            <Text variant="footnote" color={tasks[key] === "failed" ? "text.retry" : "text.secondary"} style={{ flexShrink: 1 }}>{t(`onboardingAccount.prepare.${tasks[key]}`)}</Text>
          </View>
        ))}
      </View>
      {failed ? <Text align="center" color="text.retry">{t("onboardingAccount.prepare.alarmFailed")}</Text> : null}
    </IntroFrame>
  );
}

function Mark({ state }: { state: TaskState }) {
  if (state === "working") return <View style={{ width: 28 }}><ActivityIndicator size="small" color="#1688C7" /></View>;
  const [icon, color, bg] = state === "done" ? (["checkmark", "#176D48", "#DDF6E9"] as const)
    : state === "failed" ? (["alert", "#97402B", "#F7E3DC"] as const)
    : ([state === "later" ? "time-outline" : "remove", "#5A6A75", "#EEF2F3"] as const);
  return <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: bg }}><Ionicons name={icon} size={17} color={color} /></View>;
}
