/**
 * `alarm.ringing` (navigation contract §3.2): `/alarm/ringing?alarmId=…&occurrenceId=…&scheduledForUtc=…&kind=…`.
 *
 * Until A3's new ringing screen replaces this file (BW-G2-02), it hands the
 * ring to the legacy ringing screen (`app/alarm-ringing.tsx`) with the params
 * mapped, so stopping works exactly as it does today. It starts the alarm
 * session first, so no gate can act in between (the `alarm` route is also an
 * alarm route to the root gate).
 */
import { Redirect, useLocalSearchParams, type Href } from "expo-router";
import React, { useState } from "react";

import { beginAlarmRinging } from "@/features/shell/alarmSession";
import { LEGACY_RINGING_PATH, legacyParamsForContractRinging } from "@/lib/incomingLink";

export default function AlarmRingingRoute() {
  const raw = useLocalSearchParams<{ alarmId?: string; occurrenceId?: string; scheduledForUtc?: string; kind?: string }>();
  const [params] = useState(() => {
    const clean: Record<string, string> = {};
    for (const [key, value] of Object.entries(raw)) if (typeof value === "string") clean[key] = value;
    const mapped = legacyParamsForContractRinging({ ...clean, alarmId: clean.alarmId ?? "" });
    beginAlarmRinging(mapped);
    return mapped;
  });
  return <Redirect href={{ pathname: LEGACY_RINGING_PATH, params } as Href} />;
}
