/**
 * The Alarms tab (V3, frames A01 to A04). The state comes from real data only:
 * the saved alarms (AlarmContext), the native schedule (`nativeAlarm.list()`), the engine
 * (iOS below 26 has none, D-016) and the alarm permission. `alarmsHomeView` decides.
 *
 * `alarms.new` and `alarms.edit` (navigation contract §3.2) open the editor sheet here:
 * /alarms/new and /alarms/<id> redirect with `open`.
 */
import * as Crypto from "expo-crypto";
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from "expo-router";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppState, Platform } from "react-native";

import AlarmEditSheet from "@/components/AlarmEditSheet";
import AlarmPermissionSheet from "@/components/AlarmPermissionSheet";
import { Sheet } from "@/components/ui";
import { Alarm, useAlarms, type AddAlarmResult } from "@/context/AlarmContext";
import { useAuth } from "@/context/AuthContext";
import { alarmBridgeKind, nativeAlarm } from "@/features/alarm";
import { AlarmsHomeView, AlarmTypeChoices } from "@/features/alarms/AlarmsHomeView";
import { useMissedToday } from "@/features/alarms/useMissedToday";
import { useAlarmPermissionState } from "@/features/home/AlarmPermissionBanner";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { alarmSafeAlert } from "@/features/shell/alarmSafeAlert";
import { alarmsHomeView, needsNewId, retryMissingSchedules } from "@/lib/alarm/alarmsHome";
import { scheduleAlarmKit } from "@/lib/alarmKitScheduler";
import { scheduleAlarmNotifications } from "@/lib/alarmScheduler";
import type { ScheduledOccurrence } from "@/lib/contracts/alarm";

type Engine = "available" | "unavailable" | "pending";
const PLATFORM = Platform.OS === "ios" ? "ios" : Platform.OS === "android" ? "android" : "web";
/** A schedule read that hangs counts as unreadable, so the screen says so instead of waiting. */
const SCHEDULE_READ_MS = 5_000;

function readSchedule(): Promise<readonly ScheduledOccurrence[] | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), SCHEDULE_READ_MS);
    void nativeAlarm.list().catch(() => null).then((list) => {
      clearTimeout(timer);
      resolve(list);
    });
  });
}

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
  const { user } = useAuth();
  const permission = useAlarmPermissionState();
  const missed = useMissedToday();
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
  /**
   * The phone's schedule together with the saved alarms it was read for, so an alarm saved a moment
   * ago isn't reported missing before the next read. `list` is null when it can't be read (no engine,
   * web, an error): then nothing is shown as armed. Null until the first read for this account.
   */
  const owner = user?.id ?? "local";
  const [lastRead, setRead] = useState<{ owner: string; alarms: Alarm[]; list: readonly ScheduledOccurrence[] | null } | null>(null);
  const read = lastRead?.owner === owner ? lastRead : null;
  // The latest alarms, whichever render's callback asks for the read.
  const latest = useRef(alarms);
  useLayoutEffect(() => {
    latest.current = alarms;
  }, [alarms]);
  const [now, setNow] = useState(() => Date.now());
  const request = useRef(0);
  const refreshSchedule = useCallback(() => {
    if (engine === "pending" || !isLoaded) return;
    const id = ++request.current;
    const alarms = latest.current;
    const readable = engine === "available" && Platform.OS !== "web";
    void (readable ? readSchedule() : Promise.resolve(null)).then((list) => {
      if (request.current !== id) return;
      setNow(Date.now());
      setRead({ owner, alarms, list });
    });
  }, [engine, isLoaded, owner]);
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
        platform: PLATFORM,
        engine,
        loaded: isLoaded && read !== null,
        fetchError: alarmsFetchError,
        alarms: read?.alarms ?? [],
        scheduled: read?.list ?? null,
        permissionIssue: permission.issue,
        configureError: Platform.OS === "ios" && alarmKitConfigureError,
        now,
      }),
    [engine, isLoaded, alarmsFetchError, read, permission.issue, alarmKitConfigureError, now],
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
    setBusyIds((ids) => new Set(ids).add(alarm.id));
    const saved = alarms.find((a) => a.id === alarm.id);
    const change = saved && !saved.enabled && needsNewId(PLATFORM, saved) ? replaceAlarm({ ...saved, enabled: true }) : toggleAlarm(alarm.id);
    void change.catch(() => ({ success: false })).then((result) => {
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

  /** Without an account the context would pick an id AlarmKit refuses, so the id comes from here. */
  const create = (alarm: Omit<Alarm, "id">) =>
    addAlarm(alarm, user ? undefined : { id: Crypto.randomUUID().toLowerCase(), owner: "local" });

  /** Saves an alarm again under an id the iPhone accepts. The old record goes only once that worked. */
  const replaceAlarm = async ({ id, supabaseId: _cloudId, ...rest }: Alarm): Promise<AddAlarmResult> => {
    const saved = await addAlarm(rest, { id: Crypto.randomUUID().toLowerCase(), owner });
    if (!saved.success) return saved;
    deleteAlarm(id);
    return saved;
  };

  /** Retry the existing local schedule without rewriting the saved alarm or its cloud record. */
  const retrySchedule = async () => {
    if (retrying || busyIds.size || view.kind !== "list" || view.hero.kind !== "schedulingIssue") return;
    setRetrying(true);
    const repaired = await retryMissingSchedules(view.rows, alarmKitConfigureError, async (id) => {
      const saved = alarms.find((a) => a.id === id);
      if (!saved?.enabled) return false;
      if (needsNewId(PLATFORM, saved)) return (await replaceAlarm(saved)).success;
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
    const saved = alarms.find((a) => a.id === alarm.id);
    if (saved) setEditingAlarm(saved);
  };

  const startNew = (type: "verse" | "normal") => {
    setInitialPassagePath(undefined);
    setChoosingType(false);
    setNewAlarmType(type);
  };

  /** A test ring of the next alarm: marked as a test, never rewarded. */
  const testAlarm = () => {
    if (view.kind !== "list" || view.hero.kind !== "next") return;
    router.push({ pathname: "/alarm/ringing", params: { alarmId: view.hero.alarm.id, isTest: "true" } });
  };

  return (
    <>
      <AlarmsHomeView
        view={view}
        now={now}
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
        onMissed={missed.status === "missed" ? () => router.push(hrefForScreen("alarms.missed", {}) as Href) : undefined}
        onTest={Platform.OS !== "web" ? testAlarm : undefined}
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
        onSave={(alarm: Omit<Alarm, "id">) => create(alarm)}
        alarmType={newAlarmType ?? "verse"}
      />

      <AlarmEditSheet
        visible={!!editingAlarm}
        onClose={() => setEditingAlarm(null)}
        alarm={editingAlarm}
        onSave={(alarm: Omit<Alarm, "id">) => {
          if (!editingAlarm) return undefined;
          return needsNewId(PLATFORM, editingAlarm) ? replaceAlarm({ ...editingAlarm, ...alarm }) : updateAlarm(editingAlarm.id, alarm);
        }}
        onDelete={() => {
          if (!editingAlarm) return;
          deleteAlarm(editingAlarm.id);
          setEditingAlarm(null);
        }}
      />
    </>
  );
}
