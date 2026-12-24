import React from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { Button, Card, Text } from "@/components/ui";
import { percentShown } from "@/lib/alarm/wakeResult";

interface Props {
  accuracy?: number | null;
  /** The mark this attempt was scored against, 0 to 1. */
  passMark: number | null;
  verseMode: "declare" | "memory";
  onTryAgain: () => void;
  onType: () => void;
  onDeclare: () => void;
}

/** The recital didn't pass (V3 C09, Recovery B09), or nothing was heard (C10). The alarm is already silent. */
export default function TryAgain({ accuracy, passMark, verseMode, onTryAgain, onType, onDeclare }: Props) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const heard = accuracy != null;
  const memory = verseMode === "memory";
  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, gap: 14, paddingHorizontal: 20, paddingTop: insets.top + 40, paddingBottom: 8 }}>
      <Text variant="eyebrow" color="text.success" align="center">{t("wakeFlow.silent")}</Text>
      <Text variant="title.1" align="center" accessibilityRole="header">{t(heard ? "wakeFlow.closer" : "wakeFlow.notHeard")}</Text>
      <Text variant="callout" color="text.secondary" align="center">{t(heard ? "wakeFlow.pace" : "wakeFlow.nothing")}</Text>
      {heard ? (
        <Card tone="bg.streak">
          <Text variant="title.3">{t("wakeFlow.match", { percent: percentShown(accuracy) })}</Text>
          {passMark !== null ? (
            <Text variant="callout" color="text.secondary" style={{ marginTop: 4 }}>{t("wakeFlow.needed", { percent: Math.ceil(passMark * 100 - 1e-6) })}</Text>
          ) : null}
        </Card>
      ) : null}
      {memory ? (
        <Card tone="bg.info">
          <Text variant="title.3">{t("wakeFlow.freshTitle")}</Text>
          <Text variant="callout" color="text.secondary" style={{ marginTop: 4 }}>{t("wakeFlow.freshBody")}</Text>
        </Card>
      ) : null}
      <View style={{ flexGrow: 1 }} />
      <Button label={t("actions.tryAgain")} onPress={onTryAgain} testID="recital-try-again" />
      {memory && <Button variant="secondary" label={t("wakeFlow.switch")} onPress={onDeclare} testID="recital-switch-declare" />}
      <Button variant="ghost" size="md" label={t("alarmRecital.typeInstead")} onPress={onType} style={{ alignSelf: "center" }} />
    </ScrollView>
  );
}
