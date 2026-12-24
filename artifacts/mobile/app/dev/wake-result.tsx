/**
 * Development only: the wake-up result states with sample numbers. No alarm, sound or settlement.
 * /dev/wake-result?state=memory|declare|streak|pending|already|saving
 */
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import React from "react";

import { WakeResultView } from "@/features/alarms/WakeResultView";
import type { WakeResultView as View_ } from "@/lib/alarm/wakeResult";

const STATES: Record<string, View_> = {
  memory: { kind: "celebrate", plan: { lead: { eventId: "dev-1", milestone: "wake_recited", value: "94%" }, alongside: [] }, xp: 20, streak: 8 },
  declare: { kind: "celebrate", plan: { lead: { eventId: "dev-2", milestone: "wake_declared" }, alongside: [] }, xp: 20, streak: 8 },
  streak: {
    kind: "celebrate",
    plan: { lead: { eventId: "dev-3", milestone: "streak_milestone", value: "7" }, alongside: [{ eventId: "dev-4", milestone: "wake_recited", value: "94%" }] },
    xp: 20,
    streak: 7,
  },
  pending: { kind: "pending" },
  already: { kind: "done", reason: "already" },
  saving: { kind: "saving" },
};

export default function WakeResultGallery() {
  const router = useRouter();
  const { state = "memory" } = useLocalSearchParams<{ state?: string }>();
  if (!__DEV__) return <Redirect href="/" />;
  return <WakeResultView view={STATES[state] ?? STATES.memory} result={{ mode: state === "declare" ? "declare" : "memory", reference: "John 3:16" }} onDone={() => router.replace("/")} />;
}
