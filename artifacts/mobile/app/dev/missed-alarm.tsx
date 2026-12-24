/** Development only: the missed alarm page. Buttons do nothing. */
import { Redirect } from "expo-router";
import React from "react";

import { MissedAlarmView } from "@/features/alarms/MissedAlarmView";

const noop = () => {};
export default function MissedAlarmGallery() {
  if (!__DEV__) return <Redirect href="/" />;
  return <MissedAlarmView onBack={noop} onHome={noop} onOpen={noop} />;
}
