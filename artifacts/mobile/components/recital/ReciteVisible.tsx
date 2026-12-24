import React from "react";
import { ScrollView, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Button, Card, Text, useTheme } from "@/components/ui";
import { Pressable } from "@/components/ui/TapTarget";

interface Props {
  reference: string;
  text: string;
  verseMode: "memory" | "declare";
  onContinue: () => void;
  onType: () => void;
  onDeclare: () => void;
}

/**
 * Ready to recite (V3 C06, C08). The alarm is already silent. The recorder mounts only after the
 * deliberate Start action. This screen requests no permissions.
 */
export default function ReciteVisible({ reference, text, verseMode, onContinue, onType, onDeclare }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const memory = verseMode === "memory";
  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, gap: 14, paddingHorizontal: 20, paddingTop: insets.top + 32 }}>
      <Text variant="eyebrow" color="text.success" align="center">{t("wakeFlow.silent")}</Text>
      <Text variant="eyebrow" color="text.link" align="center">{t(memory ? "wakeFlow.memoryTag" : "wakeFlow.declareTag")}</Text>
      <Text variant="title.1" align="center" accessibilityRole="header">{t(memory ? "wakeFlow.remember" : "wakeFlow.read")}</Text>
      <Text variant="callout" color="text.secondary" align="center">
        {t("ui.scripture.reference", { reference, edition: t("bible.editionShort.engwebp") })}
      </Text>
      {memory ? (
        <Card tone="bg.info">
          <Text variant="title.3">{t("wakeFlow.moment")}</Text>
          <Text variant="callout" color="text.secondary" style={{ marginTop: 4 }}>{t("wakeFlow.momentBody")}</Text>
        </Card>
      ) : (
        <Text variant="scripture.lg" align="center">{text}</Text>
      )}
      <View style={{ flexGrow: 1, alignItems: "center", justifyContent: "center", gap: 12, paddingVertical: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("wakeFlow.start")} onPress={onContinue}
          style={({ pressed }) => ({ width: 80, height: 80, borderRadius: 40, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors["fill.brand"], opacity: pressed ? 0.85 : 1 })}>
          <Ionicons name="mic-outline" size={36} color={theme.colors["text.onBrand"]} />
        </Pressable>
        <Text align="center" variant="callout" color="text.link">{t("wakeFlow.mic")}</Text>
      </View>
      <Button label={t("wakeFlow.start")} onPress={onContinue} fullWidth testID="wake-start-recital" />
      {memory && <Button label={t("wakeFlow.switch")} variant="secondary" onPress={onDeclare} />}
      <Button label={t("alarmRecital.typeInstead")} variant="ghost" size="md" onPress={onType} style={{ alignSelf: "center" }} />
    </ScrollView>
  );
}
