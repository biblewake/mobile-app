import { Stack } from "expo-router";
import React from "react";

/** Alarms: the list. `new` and `[alarmId]` open its editor sheet. */
export default function AlarmsLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
