import { Tabs } from "expo-router";
import { NativeTabs } from "expo-router/unstable-native-tabs";
import React from "react";
import { useTranslation } from "react-i18next";

import { useTheme } from "@/components/ui";
import { GameTabBar } from "@/features/shell/TabBar";
import { Haptics } from "@/lib/haptics";
import { useIsNativeTabs } from "@/hooks/useIsNativeTabs";

const destinations = [
  { route: "index", label: "nav.tabs.home", icon: "house", selected: "house.fill" },
  { route: "memorize", label: "nav.tabs.memorize", icon: "book", selected: "book.fill" },
  { route: "confess", label: "nav.tabs.confess", icon: "mic", selected: "mic.fill" },
  { route: "alarms", label: "nav.tabs.alarms", icon: "alarm", selected: "alarm.fill" },
  { route: "me", label: "nav.tabs.me", icon: "person.crop.circle", selected: "person.crop.circle.fill" },
] as const;

export default function TabLayout() {
  const { t } = useTranslation();
  const { colors } = useTheme();

  if (useIsNativeTabs()) {
    return (
      <NativeTabs
        tintColor={colors["text.link"]}
        screenListeners={{
          tabPress: () => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          },
        }}
      >
        {destinations.map(({ route, icon, selected, label }) => (
          <NativeTabs.Trigger key={route} name={route} disableAutomaticContentInsets>
            <NativeTabs.Trigger.Icon sf={{ default: icon, selected }} />
            <NativeTabs.Trigger.Label>{t(label)}</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
        ))}
      </NativeTabs>
    );
  }

  return (
    <Tabs tabBar={(props) => <GameTabBar {...props} />} screenOptions={{ headerShown: false }}>
      {destinations.map(({ route }) => <Tabs.Screen key={route} name={route} />)}
    </Tabs>
  );
}
