/**
 * Me (`tabs.me`): the hub (DESIGN_DIRECTION §4.11). Tiles open Progress,
 * the journal, the dove and Settings. Progress and Settings are the current
 * Insights and Settings screens until BW-G2-07 replaces them, so Test Alarm
 * and "Alarm not working?" stay one tap away.
 */
import { Ionicons } from "@expo/vector-icons";
import { useRouter, type Href } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Card, Screen, Text, useTheme } from "@/components/ui";
import { hrefForScreen } from "@/features/shell/deepLinks";
import type { ScreenId } from "@/lib/contracts/navigation";

type Tile = {
  screen: ScreenId;
  labelKey: "me.tiles.progress" | "me.tiles.journal" | "me.tiles.companion" | "me.tiles.settings";
  icon: React.ComponentProps<typeof Ionicons>["name"];
};

const TILES: readonly Tile[] = [
  { screen: "me.progress", labelKey: "me.tiles.progress", icon: "stats-chart" },
  { screen: "me.journal", labelKey: "me.tiles.journal", icon: "journal" },
  { screen: "me.companion", labelKey: "me.tiles.companion", icon: "leaf" },
  { screen: "me.settings", labelKey: "me.tiles.settings", icon: "settings" },
];

export default function MeScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const router = useRouter();

  return (
    <Screen inTabs title={t("me.title")} testID="me-screen">
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.layout.cardGap }}>
        {TILES.map((tile) => (
          <Card
            key={tile.screen}
            testID={`me-tile-${tile.screen}`}
            onPress={() => router.push(hrefForScreen(tile.screen, {}) as Href)}
            accessibilityLabel={t(tile.labelKey)}
            style={{ flexBasis: "47%", flexGrow: 1 }}
          >
            <View style={{ gap: theme.space[3], minHeight: 88, justifyContent: "space-between" }}>
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: theme.radius.md,
                  backgroundColor: theme.colors["bg.info"],
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Ionicons name={tile.icon} size={24} color={theme.colors["text.link"]} />
              </View>
              <Text variant="headline">{t(tile.labelKey)}</Text>
            </View>
          </Card>
        ))}
      </View>
    </Screen>
  );
}
