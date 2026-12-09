import { Stack } from "expo-router";
import React from "react";

/** Me: the hub, with progress, journal, the dove and settings pushed on top. */
export default function MeLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
