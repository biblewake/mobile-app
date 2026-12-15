/** Existing links open the same native-only alarm settings as the Settings hub. */
import { Redirect } from "expo-router";
import React from "react";

export default function AlarmSettingsRoute() {
  return <Redirect href={{ pathname: "/me/settings", params: { panel: "alarms" } }} />;
}
