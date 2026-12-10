/**
 * `onboarding.results` (§4.2 step 8): one results screen for both. No
 * numbers until settlement reports them (honest numbers): what the user did,
 * and the dove ready for its first flight.
 */
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Card, Text, useTheme } from "@/components/ui";
import { StepFrame, useGoNext } from "@/features/onboarding/StepFrame";
import { useDoveName } from "@/features/onboarding/useDoveName";

const DOVE = require("@/assets/rive/fallback/dove-ready.png");

export default function ResultsStep() {
  const theme = useTheme();
  const { t } = useTranslation();
  const next = useGoNext("onboarding.results");
  const name = useDoveName();
  const tile = (icon: "book" | "chatbubble-ellipses", label: string) => (
    <Card style={{ flex: 1 }}>
      <View style={{ alignItems: "center", gap: theme.space[2] }}>
        <Ionicons name={icon} size={28} color={theme.colors["fill.brand"]} />
        <Ionicons name="checkmark-circle" size={22} color={theme.colors["text.success"]} />
        <Text variant="callout" align="center">
          {label}
        </Text>
      </View>
    </Card>
  );
  return (
    <StepFrame step="onboarding.results" primary={{ label: t("onboarding.continue"), onPress: next, testID: "onboarding-continue" }}>
      <View style={{ alignItems: "center", gap: theme.space[2] }}>
        <Image source={DOVE} style={{ width: 200, height: 200 }} contentFit="contain" accessible={false} />
        <Text variant="title.1" align="center" accessibilityRole="header">
          {t("onboarding.results.title")}
        </Text>
        <Text variant="body" color="text.secondary" align="center">
          {t("onboarding.results.body", { name })}
        </Text>
      </View>
      <View style={{ flexDirection: "row", gap: theme.layout.cardGap }}>
        {tile("book", t("onboarding.results.lesson"))}
        {tile("chatbubble-ellipses", t("onboarding.results.confession"))}
      </View>
    </StepFrame>
  );
}
