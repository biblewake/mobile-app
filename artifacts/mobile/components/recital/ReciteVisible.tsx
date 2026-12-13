import React from "react";
import { ScrollView, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Button, ScriptureCard, Text, useTheme } from "@/components/ui";

interface Props {
  reference: string;
  text: string;
  verseMode: "memory" | "declare";
  onContinue: () => void;
  onType: () => void;
  onDeclare: () => void;
}

// The recorder mounts only after the deliberate Start action. This screen requests no permissions.
export default function ReciteVisible({ reference, text, verseMode, onContinue, onType, onDeclare }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const memory = verseMode === "memory";
  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, gap: 16, paddingHorizontal: 20, paddingTop: insets.top + 22 }}>
      <Text variant="eyebrow" color="text.success">{t("wakeFlow.silent")}</Text>
      <View style={{ height: 6, borderRadius: 6, backgroundColor: theme.colors["fill.success"] }} />
      <Text variant="title.1" accessibilityRole="header">{t(memory ? "wakeFlow.remember" : "wakeFlow.read")}</Text>
      <ScriptureCard reference={reference} text={memory ? undefined : text}
        footnote={t(memory ? "alarmEditor.hidden" : "alarmEditor.declare")}
        style={{ backgroundColor: theme.colors[memory ? "bg.sunken" : "bg.info"] }}>
        {memory ? [100, 87, 65].map((w) => <View key={w} style={{ width: `${w}%`, height: 10, marginBottom: 8, borderRadius: 5, backgroundColor: theme.colors["fill.purple"], opacity: 0.25 }} />) : null}
      </ScriptureCard>
      {memory && <Button label={t("wakeFlow.switch")} variant="secondary" onPress={onDeclare} />}
      <View style={{ flexGrow: 1, alignItems: "center", justifyContent: "center", gap: 12 }}>
        <Ionicons name="mic-outline" size={48} color={theme.colors["text.link"]} />
        <Text align="center" variant="callout" color="text.secondary">{t("wakeFlow.mic")}</Text>
      </View>
      <Button label={t("wakeFlow.start")} onPress={onContinue} fullWidth testID="wake-start-recital" />
      <Button label={t("alarmRecital.typeInstead")} variant="ghost" size="md" onPress={onType} />
    </ScrollView>
  );
}
