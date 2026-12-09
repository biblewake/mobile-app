// Android bridge for the NativeAlarmModule (BW-G2-02).
//
// On a build with the contract engine (plugins/withBootReceiver.js,
// AlarmEngine.kt) every call goes to native, which owns scheduling, ringing,
// stop, snooze and reconcile, and works with JS dead.
//
// On an older build (before this change) only the pre-contract native methods
// exist. The bridge then plans in JS and uses them, so the module still works
// until the next dev build is installed: schedule, cancel and stop work;
// snooze, getRinging and ringTest need the new build.
//
// No React Native imports: the native module and the event source are passed
// in, so the Node tests can drive this with a fake.
import { nextOccurrences } from "./schedule.ts";
import type { AlarmBridge } from "./nativeAlarm.ts";
import type {
  AlarmCapabilities,
  AlarmPermissionKind,
  AlarmPermissionStatus,
  AlarmSpec,
  NativeAlarmEvent,
  PermissionState,
  ReconcileSummary,
  RingingState,
  ScheduledOccurrence,
  ScheduleResult,
  SnoozeResult,
  StopResult,
} from "../../lib/contracts/alarm.ts";

/** NativeModules.BibleWakeAlarm. Contract methods take and return JSON strings. */
export interface AndroidAlarmNative {
  contractInfo?(): Promise<string>;
  getCapabilities?(): Promise<string>;
  getPermissionStatus?(): Promise<string>;
  requestPermission?(kind: string): Promise<string>;
  scheduleAlarm?(specJson: string): Promise<string>;
  cancelAlarm?(alarmId: string): Promise<boolean>;
  cancelAll?(reason: string): Promise<boolean>;
  listOccurrences?(): Promise<string>;
  getRinging?(): Promise<string | null>;
  snooze?(): Promise<string>;
  stopRinging?(reason: string): Promise<string>;
  reconcile?(trigger: string): Promise<string>;
  ringTest?(specJson: string): Promise<string>;
  drainEvents?(): Promise<string>;
  ackEvents?(throughSeq: number): Promise<boolean>;
  // Pre-contract methods (still present on new builds, except schedule).
  capability(): Promise<boolean>;
  fullScreenCapability(): Promise<boolean>;
  schedule?(
    id: string,
    alarmId: string,
    at: number,
    type: "verse",
    soundName: string,
    vibrate: boolean,
    weekday: number,
    hour: number,
    minute: number,
  ): Promise<boolean>;
  cancel(id: string): Promise<boolean>;
  stop(): Promise<boolean>;
}

export interface AndroidBridgeDeps {
  osVersion: string;
  /** Subscribes to the native "BibleWakeAlarmEvents" signal. Returns the unsubscribe. */
  onNativeSignal(callback: () => void): () => void;
  /** Notification permission as the OS reports it, with not-determined (expo-notifications). */
  notificationPermission?(): Promise<PermissionState>;
  requestNotificationPermission?(): Promise<PermissionState>;
  microphonePermission?(): Promise<PermissionState>;
  /** Device time zone (IANA). Used only by the pre-contract fallback. */
  timeZone(): string;
  now?(): number;
}

interface LoggedEvent {
  seq: number;
  event: NativeAlarmEvent;
}

const parse = <T>(json: string | null | undefined): T => JSON.parse(json ?? "null") as T;

/** Whether this build has the contract engine. */
export async function hasContractEngine(native: AndroidAlarmNative | null | undefined): Promise<boolean> {
  if (!native || typeof native.contractInfo !== "function") return false;
  try {
    return typeof parse<{ contractVersion?: string }>(await native.contractInfo()).contractVersion === "string";
  } catch {
    return false;
  }
}

export function createAndroidContractBridge(native: AndroidAlarmNative, deps: AndroidBridgeDeps): AlarmBridge {
  const call = <K extends keyof AndroidAlarmNative>(name: K) => {
    const fn = native[name];
    if (typeof fn !== "function") throw new Error(`BibleWakeAlarm.${String(name)} is missing from this build`);
    return fn.bind(native) as NonNullable<AndroidAlarmNative[K]>;
  };

  let lastSeq = 0;
  let draining: Promise<void> | null = null;
  let deliver: ((event: NativeAlarmEvent) => void) | null = null;

  /** Delivers logged native events in order, once each, then acknowledges them. */
  function drain(): Promise<void> {
    if (draining) return draining.then(() => drain());
    draining = (async () => {
      try {
        const log = parse<LoggedEvent[]>(await call("drainEvents")()) ?? [];
        let maxSeq = lastSeq;
        for (const item of log) {
          if (item.seq <= lastSeq) continue;
          maxSeq = Math.max(maxSeq, item.seq);
          deliver?.(item.event);
        }
        if (maxSeq > lastSeq) {
          lastSeq = maxSeq;
          await call("ackEvents")(maxSeq);
        }
      } catch (error) {
        console.warn("[alarm] could not read native alarm events", error);
      } finally {
        draining = null;
      }
    })();
    return draining;
  }

  async function permissionStatus(): Promise<AlarmPermissionStatus> {
    const status = parse<AlarmPermissionStatus>(await call("getPermissionStatus")());
    const notifications = deps.notificationPermission ? await deps.notificationPermission().catch(() => status.notifications) : status.notifications;
    const microphone = deps.microphonePermission ? await deps.microphonePermission().catch(() => status.microphone) : status.microphone;
    return {
      ...status,
      notifications,
      microphone,
      canRing: status.scheduleAlarms === "granted" && notifications === "granted",
    };
  }

  return {
    getCapabilities: async () => parse<AlarmCapabilities>(await call("getCapabilities")()),
    getPermissionStatus: permissionStatus,
    async requestPermission(kind: AlarmPermissionKind) {
      if (kind === "notifications" && deps.requestNotificationPermission) return deps.requestNotificationPermission();
      await call("requestPermission")(kind);
      const status = await permissionStatus();
      return {
        "schedule-alarms": status.scheduleAlarms,
        notifications: status.notifications,
        "full-screen-intent": status.fullScreenIntent,
        "ignore-battery-optimizations": status.ignoreBatteryOptimizations,
      }[kind];
    },
    schedule: async (spec) => parse<ScheduleResult>(await call("scheduleAlarm")(JSON.stringify(spec))),
    async cancel(alarmId) {
      await call("cancelAlarm")(alarmId);
    },
    async cancelAll(reason) {
      await call("cancelAll")(reason);
    },
    list: async () => parse<ScheduledOccurrence[]>(await call("listOccurrences")()) ?? [],
    getRinging: async () => parse<RingingState | null>(await call("getRinging")()),
    snooze: async () => parse<SnoozeResult>(await call("snooze")()),
    async stop(request) {
      const result = parse<StopResult>(await call("stopRinging")(request.reason));
      void drain();
      return result;
    },
    reconcile: async (trigger) => parse<ReconcileSummary>(await call("reconcile")(trigger)),
    ringTest: async (spec) => parse<RingingState>(await call("ringTest")(JSON.stringify(spec))),
    subscribe(onEvent) {
      deliver = onEvent;
      const off = deps.onNativeSignal(() => void drain());
      void drain(); // events logged while JS was not running
      return () => {
        off();
        deliver = null;
      };
    },
    async emergencySilence() {
      await native.stop();
    },
  };
}

/** Raw resource name for a sound id, as plugins/withAlarmSounds.js names the files. */
export function androidSoundName(soundId: string): string {
  const separator = soundId.indexOf("_");
  return `${(separator >= 0 ? soundId.slice(separator + 1) : soundId).toLowerCase().replace(/[^a-z0-9_]/g, "_")}.mp3`;
}

/**
 * The fallback for builds without the contract engine. Plans in JS and arms
 * one pre-contract native alarm per occurrence, using the occurrence id as
 * the native row id.
 */
export function createAndroidLegacyBridge(native: AndroidAlarmNative, deps: AndroidBridgeDeps): AlarmBridge {
  const now = () => deps.now?.() ?? Date.now();
  const planned = new Map<string, ScheduledOccurrence[]>();
  const notifications = async (): Promise<PermissionState> =>
    deps.notificationPermission ? deps.notificationPermission() : "not-determined";

  async function permissionStatus(): Promise<AlarmPermissionStatus> {
    const exact = await native.capability().catch(() => false);
    const fullScreen = await native.fullScreenCapability().catch(() => false);
    const notif = await notifications().catch((): PermissionState => "not-determined");
    return {
      engine: "android-alarm-manager",
      scheduleAlarms: exact ? "granted" : "denied",
      notifications: notif,
      fullScreenIntent: fullScreen ? "granted" : "denied",
      ignoreBatteryOptimizations: "not-determined",
      microphone: deps.microphonePermission ? await deps.microphonePermission().catch((): PermissionState => "not-determined") : "not-determined",
      canRing: exact && notif === "granted",
    };
  }

  return {
    getCapabilities: async () => ({
      platform: "android",
      osVersion: deps.osVersion,
      engine: "android-alarm-manager",
      ringsInSilentMode: true,
      ringsThroughFocus: true,
      loopsUntilStopped: true,
      nativeStopControl: false,
      snooze: false,
      maxRingSeconds: null,
    }),
    getPermissionStatus: permissionStatus,
    async requestPermission(kind) {
      if (kind === "notifications" && deps.requestNotificationPermission) return deps.requestNotificationPermission();
      const status = await permissionStatus();
      return {
        "schedule-alarms": status.scheduleAlarms,
        notifications: status.notifications,
        "full-screen-intent": status.fullScreenIntent,
        "ignore-battery-optimizations": status.ignoreBatteryOptimizations,
      }[kind];
    },
    async schedule(spec: AlarmSpec): Promise<ScheduleResult> {
      if (!(await native.capability().catch(() => false))) return { status: "rejected", reason: "exact-alarm-unavailable" };
      if (typeof native.schedule !== "function") return { status: "rejected", reason: "engine-unavailable" };
      await native.cancel(spec.alarmId);
      planned.delete(spec.alarmId);
      if (!spec.enabled) return { status: "disabled" };
      const occurrences = nextOccurrences(spec, now(), deps.timeZone());
      if (occurrences.length === 0) return { status: "rejected", reason: "invalid-spec" };
      const armed: string[] = [];
      try {
        for (const occ of occurrences) {
          const at = Date.parse(occ.scheduledForUtc);
          const [hour, minute] = occ.scheduledLocal.time.split(":").map(Number);
          // Pre-contract native repeats weekly by java.util.Calendar weekday (1 = Sunday).
          const weekday =
            spec.schedule.kind === "weekly" ? (new Date(at).getDay() + 1) : -1;
          const ok = await native.schedule(occ.occurrenceId, spec.alarmId, at, "verse", androidSoundName(spec.soundId), spec.vibrate, weekday, hour, minute);
          if (!ok) throw new Error("The alarm scheduler refused the alarm");
          armed.push(occ.occurrenceId);
        }
      } catch (error) {
        await Promise.all(armed.map((id) => native.cancel(id).catch(() => false)));
        throw error;
      }
      planned.set(spec.alarmId, occurrences);
      return { status: "scheduled", occurrences };
    },
    async cancel(alarmId) {
      await native.cancel(alarmId);
      planned.delete(alarmId);
    },
    async cancelAll() {
      await native.stop().catch(() => false);
      for (const alarmId of [...planned.keys()]) await native.cancel(alarmId).catch(() => false);
      planned.clear();
    },
    list: async () => [...planned.values()].flat().filter((o) => Date.parse(o.scheduledForUtc) > now()),
    getRinging: async () => null,
    snooze: async () => ({ snoozed: false, reason: "unsupported" }),
    async stop() {
      // The pre-contract build cannot say whether anything was ringing.
      await native.stop();
      return { wasRinging: false, occurrenceId: null };
    },
    reconcile: async (trigger) => ({ trigger, rescheduled: [...planned.values()].flat().length, missed: 0, rungLate: 0 }),
    ringTest: async () => {
      throw new Error("Test rings need the new dev build");
    },
    subscribe: () => () => {},
    async emergencySilence() {
      await native.stop();
    },
  };
}
