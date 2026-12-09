/** `alarms.new`: opens the new-alarm sheet on the Alarms list. */
import { Redirect } from "expo-router";
import React from "react";

export default function NewAlarmRoute() {
  return <Redirect href={{ pathname: "/alarms", params: { open: "new" } }} />;
}
