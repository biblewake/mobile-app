/** `alarms.edit`: opens the alarm's editor sheet on the Alarms list. */
import { Redirect, useLocalSearchParams } from "expo-router";
import React from "react";

export default function EditAlarmRoute() {
  const { alarmId } = useLocalSearchParams<{ alarmId: string }>();
  return <Redirect href={{ pathname: "/alarms", params: alarmId ? { open: alarmId } : {} }} />;
}
