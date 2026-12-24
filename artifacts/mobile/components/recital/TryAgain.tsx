import React from "react";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { Button, Text } from "@/components/ui";

interface Props {
  accuracy?: number | null;
  verseMode: "declare" | "memory";
  onTryAgain: () => void;
  onType: () => void;
  onDeclare: () => void;
}

export default function TryAgain({ accuracy, verseMode, onTryAgain, onType, onDeclare }: Props) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", gap: 18, paddingHorizontal: 20, paddingTop: insets.top + 20 }}>
      <Text variant="eyebrow" color="text.success">{t("wakeFlow.silent")}</Text>
      <Text variant="title.1" accessibilityRole="header">{t("wakeFlow.retry")}</Text>
      <Text variant="title.2" color="text.link">{accuracy == null ? t("wakeFlow.nothing") : t("wakeFlow.match", { percent: Math.round(accuracy * 100) })}</Text>
      <Text variant="body">{t("wakeFlow.pace")}</Text>
      <Button label={t("actions.tryAgain")} onPress={onTryAgain} />
      {verseMode === "memory" && <Button variant="secondary" label={t("wakeFlow.switch")} onPress={onDeclare} />}
      <Button variant="ghost" label={t("alarmRecital.typeInstead")} onPress={onType} />
    </ScrollView>
  );
}
