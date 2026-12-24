/**
 * Flock (`tabs.flock`, D-037). The solo state of the hub (Figma Flock A02): the user's own bird on
 * the branch. Friends, streaks and missions arrive in Wave 2, server rules first.
 */
import React from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Card, TAB_BAR_CLEARANCE, Text, useTheme } from "@/components/ui";
import { CurvedPanel, WoodlandHero } from "@/features/art/WoodlandHero";
import { timeOfDayForHour } from "@/lib/companion/companionMachine";

export default function FlockScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const timeOfDay = timeOfDayForHour(new Date().getHours());
  const night = timeOfDay === "night";
  const ink = night ? { color: "#FFFFFF" } : undefined;
  return (
    <ScrollView testID="flock-screen" style={{ flex: 1, backgroundColor: theme.colors["bg.canvas"] }}
      contentContainerStyle={{ paddingBottom: TAB_BAR_CLEARANCE + insets.bottom }} showsVerticalScrollIndicator={false}>
      <WoodlandHero timeOfDay={timeOfDay} height={insets.top + 330} birds={[{ id: "me", label: t("flock.you"), me: true }]}>
        <View style={{ paddingTop: insets.top + 8, paddingHorizontal: theme.layout.screenPadding, gap: 2 }}>
          <Text variant="title.1" accessibilityRole="header" style={ink}>{t("nav.tabs.flock")}</Text>
          <Text variant="callout" style={ink}>{t("flock.tagline")}</Text>
        </View>
      </WoodlandHero>
      <CurvedPanel>
        <Text variant="title.2" accessibilityRole="header">{t("flock.solo.title")}</Text>
        <Text color="text.secondary">{t("flock.solo.body")}</Text>
        <Card tone="bg.info">
          <Text variant="headline">{t("flock.solo.building")}</Text>
          <Text color="text.secondary">{t("flock.solo.buildingBody")}</Text>
        </Card>
      </CurvedPanel>
    </ScrollView>
  );
}
