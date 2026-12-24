// A standalone draft with no persistence, scheduling or test-alarm action.
// /dev/alarm-editor-proof?state=new|normal|edit
import { Redirect, useLocalSearchParams } from "expo-router";
import React, { useState } from "react";

import AlarmEditSheet from "@/components/AlarmEditSheet";
import type { Alarm } from "@/context/AlarmContext";

const SAMPLE: Alarm = {
  id: "sample", hour: 6, minute: 30, isPM: false, days: [false, true, true, true, true, true, false], name: "Morning wake",
  verseRef: "", verseText: "", enabled: true, alarmType: "verse", verseMode: "memory", wakeUpCheckTypes: ["typing"], wakeUpChecksConfigured: true,
};

export default function AlarmEditorProof() {
  const { state } = useLocalSearchParams<{ state?: string }>();
  const [open, setOpen] = useState(true);
  if (!__DEV__ || !open) return <Redirect href="/" />;
  const close = () => setOpen(false);
  return (
    <AlarmEditSheet
      visible
      alarm={state === "edit" ? SAMPLE : null}
      alarmType={state === "normal" ? "normal" : "verse"}
      onClose={close}
      onSave={async () => ({ success: false })}
      onDelete={state === "edit" ? close : undefined}
    />
  );
}
