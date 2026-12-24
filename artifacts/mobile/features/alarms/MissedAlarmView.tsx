/** Another way to make the day count after a missed alarm (V3 E03). No blame, nothing required. */
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, Card, Screen, Text, useTheme } from "@/components/ui";
import { Pressable } from "@/components/ui/TapTarget";
import { Art } from "@/features/art/Art";

export type MissedChoice = "review" | "memorize" | "confess";
const CHOICES: readonly MissedChoice[] = ["review", "memorize", "confess"];

export function MissedAlarmView({ onBack, onHome, onOpen }: { onBack: () => void; onHome: () => void; onOpen: (choice: MissedChoice) => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <Screen testID="missed-alarm" footer={<Button label={t("missedAlarm.home")} onPress={onHome} testID="missed-home" />}>
      <View>
        <Pressable haptic="none" accessibilityRole="button" accessibilityLabel={t("onboarding.back")} onPress={onBack}
          style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, alignSelf: "flex-start", paddingRight: 12 }}>
          <Ionicons name="chevron-back" size={18} color={theme.colors["text.link"]} />
          <Text variant="callout" color="text.link">{t("alarmsHome.title")}</Text>
        </Pressable>
        <Text variant="title.1" accessibilityRole="header">{t("missedAlarm.title")}</Text>
        <Text variant="callout" color="text.secondary">{t("missedAlarm.body")}</Text>
      </View>
      <View style={{ alignItems: "center" }}>
        <Art name="M16-welcome-back" height={104} />
      </View>
      <Card tone="bg.info">
        <Text variant="title.3">{t("missedAlarm.openTitle")}</Text>
        <Text variant="callout" color="text.secondary" style={{ marginTop: 4 }}>{t("missedAlarm.openBody")}</Text>
      </Card>
      {CHOICES.map((choice) => (
        <Pressable
          key={choice}
          testID={`missed-${choice}`}
          accessibilityRole="button"
          accessibilityLabel={`${t(`missedAlarm.${choice}.title`)}, ${t(`missedAlarm.${choice}.body`)}`}
          onPress={() => onOpen(choice)}
          style={({ pressed }) => ({
            flexDirection: "row", alignItems: "center", gap: 12, minHeight: 68, paddingHorizontal: 14, paddingVertical: 12,
            borderWidth: 1, borderColor: theme.colors["border.subtle"], borderRadius: theme.radius.lg,
            backgroundColor: theme.colors["bg.surface"], opacity: pressed ? 0.85 : 1,
          })}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="headline">{t(`missedAlarm.${choice}.title`)}</Text>
            <Text variant="footnote" color="text.secondary">{t(`missedAlarm.${choice}.body`)}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.colors["text.secondary"]} />
        </Pressable>
      ))}
    </Screen>
  );
}
