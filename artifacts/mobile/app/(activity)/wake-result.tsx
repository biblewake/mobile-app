/**
 * `activity.wakeResult`: the result of an alarm's recital.
 *
 * It lives outside `/alarm` on purpose. The root layout takes every `/alarm` route for the alarm
 * itself, so a second alarm would not open its ringing screen over a result placed there.
 *
 * The celebration waits until the ringing screen has gone. That screen owns the alarm session, and
 * a celebration that mounts while the session is open stays still and silent for good.
 */
import { useNavigation, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";

import { useAuth } from "@/context/AuthContext";
import { WakeResultView } from "@/features/alarms/WakeResultView";
import { clearWakeResult, useWakeResult } from "@/features/alarms/wakeResultStore";
import { loadCelebrated, markCelebrated } from "@/features/celebration/seen";
import { useAlarmSession } from "@/features/shell/alarmSession";
import { RESULT_WAIT_MS, wakeResultView } from "@/lib/alarm/wakeResult";

export default function WakeResultScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const stored = useWakeResult();
  const { user } = useAuth();
  // Another account's result is never shown.
  const result = stored && stored.owner === (user?.id ?? null) ? stored : null;
  const alarmOpen = useAlarmSession().flow !== "none";
  const [quiet, setQuiet] = useState(!alarmOpen);
  if (!alarmOpen && !quiet) setQuiet(true);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), RESULT_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  // What was already celebrated, read once: marking this one as seen must not end it.
  const [seen, setSeen] = useState<ReadonlySet<string> | null>(null);
  const owner = stored?.owner ?? null;
  useEffect(() => {
    let live = true;
    void (owner ? loadCelebrated(owner) : Promise.resolve(new Set<string>())).then((ids) => live && setSeen(ids));
    return () => {
      live = false;
    };
  }, [owner]);
  useEffect(() => navigation.addListener("beforeRemove", clearWakeResult), [navigation]);

  const home = () => router.replace("/(tabs)");
  const missing = !result;
  useEffect(() => {
    if (missing) router.replace("/(tabs)");
  }, [missing, router]);

  const view = useMemo(
    () => (result ? wakeResultView(result, { waited, seen: seen ?? new Set(), quiet: quiet && seen !== null }) : null),
    [result, waited, seen, quiet],
  );
  const celebrated = view?.kind === "celebrate" ? [view.plan.lead, ...view.plan.alongside].map((e) => e.eventId).join("\n") : "";
  useEffect(() => {
    if (owner && celebrated) void markCelebrated(owner, celebrated.split("\n"));
  }, [owner, celebrated]);

  if (!result || !view) return null;
  return <WakeResultView view={view} result={result} onDone={home} />;
}
