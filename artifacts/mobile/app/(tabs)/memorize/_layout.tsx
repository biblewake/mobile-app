import { Stack } from "expo-router";
import React from "react";

/** Memorize: the path, and units pushed on top of it. */
export default function MemorizeLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
