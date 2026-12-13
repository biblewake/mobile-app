// A standalone draft with no persistence, scheduling or test-alarm action.
import { Redirect } from "expo-router";
import React, { useState } from "react";

import AlarmEditSheet from "@/components/AlarmEditSheet";

export default function AlarmEditorProof() {
  const [open, setOpen] = useState(true);
  if (!__DEV__ || !open) return <Redirect href="/" />;
  return <AlarmEditSheet visible onClose={() => setOpen(false)} onSave={async () => ({ success: false })} />;
}
