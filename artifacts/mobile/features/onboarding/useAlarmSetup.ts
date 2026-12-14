import { randomUUID } from "expo-crypto";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform } from "react-native";

import { alarmBridgeKind, legacyAlarmToSpec, nativeAlarm } from "@/features/alarm";
import { getAlarmSession } from "@/features/shell/alarmSession";
import { testAvailable, testPhase } from "@/lib/alarm/onboarding";

import { getOnboardingDraft, updateOnboardingDraft, type AlarmDraft } from "./draft";
import { requestAlarmPermission } from "./permissions";

type Access = "checking" | "unsupported" | "ready" | "ask" | "denied" | "error";

/** Native state only. Neither mounting nor foregrounding asks for permission or starts sound. */
export function useAlarmSetup(page: number, alarm: AlarmDraft) {
  const [access, setAccess] = useState<Access>("checking");
  const [bridge, setBridge] = useState("");
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState(false);
  const [now, setNow] = useState(Date.now);
  const revision = useRef(0);
  const locked = useRef(false);
  const invalidate = useCallback(() => { revision.current += 1; }, []);
  const ready = () => getAlarmSession().flow === "none" && AppState.currentState === "active";

  const inspect = useCallback(async (requested = false) => {
    const token = ++revision.current;
    try {
      const engine = Platform.OS === "web" ? "unavailable" : await alarmBridgeKind();
      const status = engine === "unavailable" ? null : await nativeAlarm.getPermissionStatus();
      if (token !== revision.current) return;
      setBridge(engine);
      if (!status) setAccess("unsupported");
      else if (status.canRing) setAccess("ready");
      else if (requested || status.scheduleAlarms === "denied" || status.notifications === "denied") setAccess("denied");
      else setAccess("ask");
    } catch {
      if (token === revision.current) setAccess("error");
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    void Promise.resolve().then(() => { if (mounted) void inspect(); });
    const sub = AppState.addEventListener("change", state => {
      if (mounted && state === "active") {
        setNow(Date.now());
        if (!locked.current) void inspect();
      }
    });
    const clock = setInterval(() => setNow(Date.now()), page === 24 ? 1000 : 15000);
    return () => {
      mounted = false;
      invalidate();
      clearInterval(clock);
      sub.remove();
    };
  }, [inspect, invalidate, page]);

  const settings = () => {
    if (ready()) void Linking.openSettings().catch(() => setAccess("error"));
  };

  const enable = async () => {
    if (locked.current || !ready()) return;
    locked.current = true;
    setBusy(true);
    try {
      await requestAlarmPermission();
      await inspect(true);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };

  const phase = testPhase(alarm.testAt, now, bridge);
  const test = async () => {
    if (page !== 24 || access !== "ready" || locked.current || !ready() || phase !== "idle" || !testAvailable(bridge)) return;
    const selection = getOnboardingDraft().alarm;
    if (!selection) return;
    locked.current = true;
    setBusy(true);
    const token = revision.current;
    try {
      const status = await nativeAlarm.getPermissionStatus();
      if (!status.canRing) { setAccess("denied"); return; }
      const current = await nativeAlarm.getRinging();
      if (getOnboardingDraft().journey && getOnboardingDraft().journey?.page !== 24) return;
      if (current || token !== revision.current || !ready() || getOnboardingDraft().alarm !== selection) return;
      // Use a fresh ID with no matching stored alarm. Sound and native Stop only,
      // no scheduled alarm, recital, snooze or settlement.
      const spec = legacyAlarmToSpec({ ...selection, id: randomUUID(), enabled: true });
      const result = await nativeAlarm.ringTest({ ...spec, snooze: { ...spec.snooze, allowed: false } });
      if (result.kind !== "test" || result.alarmId !== spec.alarmId) return;
      // The alarm layer may already have taken focus. Persist only for this selection.
      if (getOnboardingDraft().alarm === selection) {
        const testAt = Date.now();
        updateOnboardingDraft({ alarm: { ...selection, testAt } });
        setNow(testAt);
      }
    } catch {
      setTrouble(true);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };

  return { access, now, phase, busy, trouble, setTrouble, settings, enable, inspect, test, canTest: testAvailable(bridge) };
}
