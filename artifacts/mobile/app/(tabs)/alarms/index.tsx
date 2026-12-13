/**
 * The Alarms tab: Alarms Home V2 (Figma page 38, G3.5). The state comes from real data only:
 * the saved alarms (AlarmContext), the native schedule (`nativeAlarm.list()`), the engine
 * (iOS below 26 has none, D-016) and the alarm permission. `alarmsHomeView` decides.
 *
 * `alarms.new` and `alarms.edit` (navigation contract §3.2) open the editor sheet here:
 * /alarms/new and /alarms/<id> redirect with `open`.
 */
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppState, Platform } from "react-native";

import AlarmEditSheet from "@/components/AlarmEditSheet";
import AlarmPermissionSheet from "@/components/AlarmPermissionSheet";
import { Sheet } from "@/components/ui";
import { Alarm, useAlarms } from "@/context/AlarmContext";
import { alarmBridgeKind, nativeAlarm } from "@/features/alarm";
import { AlarmsHomeView, AlarmTypeChoices } from "@/features/alarms/AlarmsHomeView";
import { useAlarmPermissionState } from "@/features/home/AlarmPermissionBanner";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { alarmSafeAlert } from "@/features/shell/alarmSafeAlert";
import { alarmsHomeView, retryMissingSchedules } from "@/lib/alarm/alarmsHome";
import { scheduleAlarmKit } from "@/lib/alarmKitScheduler";
import { scheduleAlarmNotifications } from "@/lib/alarmScheduler";
import { timeOfDayForHour } from "@/lib/companion/companionMachine";
import type { ScheduledOccurrence } from "@/lib/contracts/alarm";
import { Haptics } from "@/lib/haptics";

type Engine = "available" | "unavailable" | "pending";

export default function AlarmsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const {
    alarms,
    isLoaded,
    addAlarm,
    updateAlarm,
    deleteAlarm,
    toggleAlarm,
    alarmKitConfigureError,
    clearAlarmKitConfigureError,
    alarmsFetchError,
    retryLoadAlarms,
  } = useAlarms();
  const permission = useAlarmPermissionState();
  const [editingAlarm, setEditingAlarm] = useState<Alarm | null>(null);
  const [newAlarmType, setNewAlarmType] = useState<"verse" | "normal" | null>(null);
  const [choosingType, setChoosingType] = useState(false);
  const [permissionSheet, setPermissionSheet] = useState(false);
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(new Set());
  const [retrying, setRetrying] = useState(false);

  // ── The native engine and its schedule ──────────────────────────────────────
  const [engine, setEngine] = useState<Engine>("pending");
  useEffect(() => {
    let live = true;
    void alarmBridgeKind().then(
      (kind) => live && setEngine(kind === "unavailable" ? "unavailable" : "available"),
      () => live && setEngine("unavailable"),
    );
    return () => {
      live = false;
    };
  }, []);
  /** null: the schedule can't be read here (no engine, web), so nothing is claimed as confirmed. */
  const [scheduled, setScheduled] = useState<readonly ScheduledOccurrence[] | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const request = useRef(0);
  const refreshSchedule = useCallback(() => {
    const id = ++request.current;
    setNow(Date.now());
    if (engine !== "available" || Platform.OS === "web") {
      setScheduled(null);
      return;
    }
    void nativeAlarm.list().catch(() => null).then((list) => {
      if (request.current === id) setScheduled(list);
    });
  }, [engine]);
  useFocusEffect(useCallback(() => {
    refreshSchedule();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") refreshSchedule();
    });
    const timer = setInterval(refreshSchedule, 60_000);
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [refreshSchedule]));
  // Saving, switching or deleting reschedules natively: read the schedule again.
  useEffect(refreshSchedule, [refreshSchedule, alarms]);
  useEffect(() => {
    const sub = nativeAlarm.addListener((event) => {
      if (event.type !== "ringing") refreshSchedule();
    });
    return () => sub.remove();
  }, [refreshSchedule]);

  const view = useMemo(
    () =>
      alarmsHomeView({
        platform: Platform.OS === "ios" ? "ios" : Platform.OS === "android" ? "android" : "web",
        engine,
        loaded: isLoaded,
        fetchError: alarmsFetchError,
        alarms,
        scheduled,
        permissionIssue: permission.issue,
        configureError: Platform.OS === "ios" && alarmKitConfigureError,
        now,
      }),
    [engine, isLoaded, alarmsFetchError, alarms, scheduled, permission.issue, alarmKitConfigureError, now],
  );

  // ── Links into the editor ───────────────────────────────────────────────────
  const { open, passagePath } = useLocalSearchParams<{ open?: string; passagePath?: string }>();
  const [initialPassagePath, setInitialPassagePath] = useState<string>();
  useEffect(() => {
    if (!open || !isLoaded || engine === "pending") return;
    if (Platform.OS === "ios" && engine === "unavailable") {
      router.setParams({ open: undefined, passagePath: undefined });
      return;
    }
    if (open === "new") {
      setInitialPassagePath(typeof passagePath === "string" ? passagePath : undefined);
      setNewAlarmType("verse");
    } else {
      const target = alarms.find((a) => a.id === open || a.supabaseId === open);
      if (!target) return; // wait for the alarms to load
      setEditingAlarm(target);
    }
    router.setParams({ open: undefined, passagePath: undefined });
  }, [open, passagePath, alarms, router, engine, isLoaded]);

  // ── Actions ─────────────────────────────────────────────────────────────────
  const toggle = (alarm: { id: string }) => {
    Haptics.selectionAsync();
    setBusyIds((ids) => new Set(ids).add(alarm.id));
    void toggleAlarm(alarm.id).catch(() => ({ success: false })).then((result) => {
      setBusyIds((ids) => {
        const next = new Set(ids);
        next.delete(alarm.id);
        return next;
      });
      if (!result.success) {
        alarmSafeAlert(t("alarmsHome.scheduling.failedTitle"), t("alarmsHome.scheduling.failedBody"));
      }
      refreshSchedule();
    });
  };

  /** Retry the existing local schedule without rewriting the saved alarm or its cloud record. */
  const retrySchedule = async () => {
    if (retrying || busyIds.size || view.kind !== "list" || view.hero.kind !== "schedulingIssue") return;
    setRetrying(true);
    const repaired = await retryMissingSchedules(view.rows, alarmKitConfigureError, async (id) => {
      const saved = alarms.find((a) => a.id === id);
      if (!saved?.enabled) return false;
      if (Platform.OS === "ios") return (await scheduleAlarmKit(saved)) === "ok";
      await scheduleAlarmNotifications(saved);
      return true;
    });
    if (repaired && alarmKitConfigureError) clearAlarmKitConfigureError();
    setRetrying(false);
    refreshSchedule();
    if (!repaired) alarmSafeAlert(t("alarmsHome.scheduling.failedTitle"), t("alarmsHome.scheduling.failedBody"));
  };

  const edit = (alarm: { id: string }) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const saved = alarms.find((a) => a.id === alarm.id);
    if (saved) setEditingAlarm(saved);
  };

  const startNew = (type: "verse" | "normal") => {
    setInitialPassagePath(undefined);
    setChoosingType(false);
    setNewAlarmType(type);
  };

  /** A test ring of the next alarm (or the first one): marked as a test, never rewarded. */
  const testAlarm = () => {
    const target = view.kind === "list" && view.hero.kind === "next" ? view.hero.alarm : alarms.find((a) => a.enabled) ?? alarms[0];
    if (!target) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    router.push({ pathname: "/alarm/ringing", params: { alarmId: target.id, isTest: "true" } });
  };

  return (
    <>
      <AlarmsHomeView
        view={view}
        now={now}
        timeOfDay={timeOfDayForHour(new Date(now).getHours())}
        permissionFullScreen={permission.fullScreen}
        busyIds={busyIds}
        retrying={retrying}
        onAdd={() => setChoosingType(true)}
        onAddType={startNew}
        onEdit={edit}
        onToggle={toggle}
        onFixPermission={() => setPermissionSheet(true)}
        onRetrySchedule={() => void retrySchedule()}
        onHelp={() => router.push(hrefForScreen("me.alarmHelp", {}) as Href)}
        onRetryLoad={retryLoadAlarms}
        onTest={Platform.OS !== "web" && alarms.length > 0 ? testAlarm : undefined}
      />

      <Sheet visible={choosingType} onClose={() => setChoosingType(false)} title={t("alarmsHome.type.choose")} closeLabel={t("actions.close")}>
        <AlarmTypeChoices onPick={startNew} />
      </Sheet>

      <AlarmPermissionSheet visible={permissionSheet} permissionType={permission.type} onClose={() => setPermissionSheet(false)} />

      <AlarmEditSheet
        visible={newAlarmType !== null}
        initialPassagePath={initialPassagePath}
        onClose={() => {
          setNewAlarmType(null);
          setInitialPassagePath(undefined);
        }}
        onSave={(alarm: Omit<Alarm, "id">) => addAlarm(alarm)}
        alarmType={newAlarmType ?? "verse"}
      />

      <AlarmEditSheet
        visible={!!editingAlarm}
        onClose={() => setEditingAlarm(null)}
        alarm={editingAlarm}
        onSave={(alarm: Omit<Alarm, "id">) => (editingAlarm ? updateAlarm(editingAlarm.id, alarm) : undefined)}
        onDelete={() => {
          if (!editingAlarm) return;
          deleteAlarm(editingAlarm.id);
          setEditingAlarm(null);
        }}
      />
    </>
  );
}
