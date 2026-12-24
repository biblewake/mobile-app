import { Ionicons } from "@expo/vector-icons";
import { useRouter, type Href } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Card, Text, useTheme } from "@/components/ui";

type DevPage = {
  /** Development-only routes, outside the navigation contract's route table on purpose: they never ship. */
  href: Href;
  labelKey: "dev.links.uiKit" | "dev.links.rive" | "dev.links.companion" | "dev.links.celebrations";
  icon: React.ComponentProps<typeof Ionicons>["name"];
  testID: string;
};

const PAGES: readonly DevPage[] = [
  { href: "/dev/ui-kit" as Href, labelKey: "dev.links.uiKit", icon: "color-palette-outline", testID: "dev-link-ui-kit" },
  { href: "/dev/celebrations" as Href, labelKey: "dev.links.celebrations", icon: "trophy-outline", testID: "dev-link-celebrations" },
  { href: "/dev/rive" as Href, labelKey: "dev.links.rive", icon: "sparkles-outline", testID: "dev-link-rive" },
  { href: "/dev/companion" as Href, labelKey: "dev.links.companion", icon: "game-controller-outline", testID: "dev-link-companion" },
];

/**
 * The "Developer" section at the bottom of Me → Settings: links to the
 * development pages, so they can be reached on a dev build without a deep
 * link (`+native-intent` sends unknown links to Home). Renders nothing in a
 * release build: `__DEV__` is false there and the dev pages redirect to Home.
 */
export function DeveloperLinks() {
  const theme = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  if (!__DEV__) return null;

  return (
    <View testID="settings-developer" style={{ gap: theme.space[2], marginTop: theme.space[6] }}>
      <Text variant="footnote" color="text.secondary" accessibilityRole="header">
        {t("dev.links.title")}
      </Text>
      {PAGES.map((page) => (
        <Card key={page.testID} testID={page.testID} onPress={() => router.push(page.href)} accessibilityLabel={t(page.labelKey)} padding={theme.space[4]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[3] }}>
            <Ionicons name={page.icon} size={22} color={theme.colors["text.link"]} />
            <Text variant="headline" style={{ flex: 1 }}>
              {t(page.labelKey)}
            </Text>
            <Ionicons name="chevron-forward" size={20} color={theme.colors["text.secondary"]} />
          </View>
        </Card>
      ))}
    </View>
  );
}
