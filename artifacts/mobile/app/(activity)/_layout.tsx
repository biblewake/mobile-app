import { Stack } from "expo-router";
import React from "react";

/**
 * The activity layer (navigation contract §3.3): lessons, review, recital,
 * confession, results and the flight return, as full-screen modals over the
 * tabs. Each screen draws its own close ✕ top-left.
 */
export default function ActivityLayout() {
  return <Stack screenOptions={{ headerShown: false, presentation: "fullScreenModal", animation: "slide_from_bottom" }} />;
}
