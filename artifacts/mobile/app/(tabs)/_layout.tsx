/**
 * The five tabs (navigation contract §3.1, D-029): Home, Memorize, Confess,
 * Alarms, Me. One tab bar on every platform (Figma `29:89`), with words and icons.
 */
import { Tabs } from "expo-router";
import React from "react";

import { GameTabBar } from "@/features/shell/TabBar";

export default function TabLayout() {
  return (
    <Tabs tabBar={(props) => <GameTabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="memorize" />
      <Tabs.Screen name="confess" />
      <Tabs.Screen name="alarms" />
      <Tabs.Screen name="me" />
    </Tabs>
  );
}
