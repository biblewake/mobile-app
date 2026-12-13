/**
 * The Alarms tab: Alarms Home V2 (Figma page 38, G3.5). The state comes from real data only:
 * the saved alarms (AlarmContext), the native schedule (`nativeAlarm.list()`), the engine
 * (iOS below 26 has none, D-016) and the alarm permission. `alarmsHomeView` decides.
 *
 * `alarms.new` and `alarms.edit` (navigation contract §3.2) open the editor sheet here:
 * /alarms/new and /alarms/<id> redirect with `open`.
 */
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";

import AlarmEditSheet from "@/components/AlarmEditSheet";
import AlarmPermissionSheet from "@/components/AlarmPermissionSheet";
import { Sheet } from "@/components/ui";
import { Alarm, useAlarms } from "@/context/AlarmContext";
import { alarmBridgeKind, nativeAlarm } from "@/features/alarm";
import { AlarmsHomeView, AlarmTypeChoices } from "@/features/alarms/AlarmsHomeView";
import { useAlarmPermissionState } from "@/features/home/AlarmPermissionBanner";
import { alarmSafeAlert } from "@/features/shell/alarmSafeAlert";
import { alarmsHomeView } from "@/lib/alarm/alarmsHome";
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
  const refreshSchedule = useCallback(() => {
    if (engine !== "available" || Platform.OS === "web") {
      setScheduled(null);
      return;
    }
    void nativeAlarm.list().then(setScheduled, () => setScheduled(null));
  }, [engine]);
  useFocusEffect(refreshSchedule);
  // Saving, switching or deleting reschedules natively: read the schedule again.
  useEffect(refreshSchedule, [refreshSchedule, alarms]);
  useEffect(() => {
    const sub = nativeAlarm.addListener((event) => {
      if (event.type !== "ringing") refreshSchedule();
    });
    return () => sub.remove();
  }, [refreshSchedule]);

  // The clock for "In 7h 00m" and the scene's light: once a minute.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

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
  const { open } = useLocalSearchParams<{ open?: string }>();
  useEffect(() => {
    if (!open) return;
    if (open === "new") {
      setNewAlarmType("verse");
    } else {
      const target = alarms.find((a) => a.id === open || a.supabaseId === open);
      if (!target) return; // wait for the alarms to load
      setEditingAlarm(target);
    }
    router.setParams({ open: undefined });
  }, [open, alarms, router]);

  // ── Actions ─────────────────────────────────────────────────────────────────
  const toggle = (alarm: { id: string }) => {
    Haptics.selectionAsync();
    setBusyIds((ids) => new Set(ids).add(alarm.id));
    void toggleAlarm(alarm.id).then((result) => {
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

  /** Schedules again every alarm that is on but not confirmed (and clears AlarmKit's configure error). */
  const retrySchedule = async () => {
    if (retrying || view.kind !== "list") return;
    setRetrying(true);
    if (alarmKitConfigureError) clearAlarmKitConfigureError();
    let failed = false;
    for (const row of view.rows) {
      if (row.status !== "notConfirmed") continue;
      const saved = alarms.find((a) => a.id === row.alarm.id);
      if (!saved) continue;
      const { id: _id, ...fields } = saved;
      const result = await updateAlarm(saved.id, fields).catch(() => ({ success: false }));
      if (!result.success) failed = true;
    }
    const hero = view.hero;
    if (hero.kind === "schedulingIssue" && hero.alarm) {
      const heroId = hero.alarm.id;
      const saved = alarms.find((a) => a.id === heroId);
      if (saved && !view.rows.some((r) => r.alarm.id === saved.id)) {
        const { id: _id, ...fields } = saved;
        const result = await updateAlarm(saved.id, fields).catch(() => ({ success: false }));
        if (!result.success) failed = true;
      }
    }
    setRetrying(false);
    refreshSchedule();
    if (failed) alarmSafeAlert(t("alarmsHome.scheduling.failedTitle"), t("alarmsHome.scheduling.failedBody"));
  };

  const edit = (alarm: { id: string }) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const saved = alarms.find((a) => a.id === alarm.id);
    if (saved) setEditingAlarm(saved);
  };

  const startNew = (type: "verse" | "normal") => {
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
        onRetryLoad={retryLoadAlarms}
        onTest={alarms.length > 0 ? testAlarm : undefined}
      />

      <Sheet visible={choosingType} onClose={() => setChoosingType(false)} title={t("alarmsHome.type.choose")} closeLabel={t("actions.close")}>
        <AlarmTypeChoices onPick={startNew} />
      </Sheet>

      <AlarmPermissionSheet visible={permissionSheet} permissionType={permission.type} onClose={() => setPermissionSheet(false)} />

      <AlarmEditSheet
        visible={newAlarmType !== null}
        onClose={() => setNewAlarmType(null)}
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
