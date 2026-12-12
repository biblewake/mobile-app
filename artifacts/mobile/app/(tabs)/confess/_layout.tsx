import { Stack } from "expo-router";
import React from "react";

/**
 * Confess: the tab root, and (Phase 2) the screens pushed on top of it. The layout also makes
 * the tab's route name `confess` (not `confess/index`), which the tab bar keys on.
 */
export default function ConfessLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
