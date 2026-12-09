// NativeAlarmModule core (BW-G2-02): lib/contracts/alarm.ts over a platform
// bridge (androidBridge.ts, iosBridge.ts, or the unavailable engine).
//
// The bridges talk to native code. This layer adds the guarantees every
// platform shares, so a bridge bug cannot break them:
//   - stop() never rejects (contract §4.2). If the bridge throws, it tries the
//     bridge's emergency silence and still resolves.
//   - expected failures are results: an engine that is unavailable or a
//     malformed spec gives `rejected`, not an exception.
//   - exactly one `stopped` event per occurrence reaches listeners (§4.3).
//   - one native subscription, shared by every listener.
//
// No React Native imports here, so the Node tests can load it.
import { isValidSchedule } from "./schedule.ts";
import type {
  AlarmCapabilities,
  AlarmPermissionKind,
  AlarmPermissionStatus,
  AlarmSpec,
  NativeAlarmEvent,
  NativeAlarmModule,
  PermissionState,
  ReconcileSummary,
  ReconcileTrigger,
  RingingState,
  ScheduleResult,
  ScheduledOccurrence,
  SnoozeRequest,
  SnoozeResult,
  StopRequest,
  StopResult,
  Subscription,
} from "../../lib/contracts/alarm.ts";

/** What a platform provides. Same shapes as the contract, plus two hooks. */
export interface AlarmBridge {
  getCapabilities(): Promise<AlarmCapabilities>;
  getPermissionStatus(): Promise<AlarmPermissionStatus>;
  requestPermission(kind: AlarmPermissionKind): Promise<PermissionState>;
  schedule(spec: AlarmSpec): Promise<ScheduleResult>;
  cancel(alarmId: string): Promise<void>;
  cancelAll(reason: "signed-out" | "reset"): Promise<void>;
  list(): Promise<readonly ScheduledOccurrence[]>;
  getRinging(): Promise<RingingState | null>;
  snooze(request: SnoozeRequest): Promise<SnoozeResult>;
  stop(request: StopRequest): Promise<StopResult>;
  reconcile(trigger: ReconcileTrigger): Promise<ReconcileSummary>;
  ringTest(spec: AlarmSpec): Promise<RingingState>;
  /** Native events. Called once, when the first listener subscribes. Returns the unsubscribe. */
  subscribe(onEvent: (event: NativeAlarmEvent) => void): () => void;
  /** Last resort when stop() throws: silence whatever plays, with no bookkeeping. */
  emergencySilence?(): Promise<void>;
}

const NOT_RINGING: StopResult = { wasRinging: false, occurrenceId: null };
const STOPPED_MEMORY = 64;

/** Checks the parts of a spec native code relies on. */
export function isValidSpec(spec: AlarmSpec | null | undefined): boolean {
  if (!spec || typeof spec !== "object") return false;
  if (typeof spec.alarmId !== "string" || spec.alarmId.length === 0) return false;
  if (!spec.schedule || !isValidSchedule(spec.schedule)) return false;
  if (!spec.snooze || typeof spec.snooze.allowed !== "boolean") return false;
  if (!Number.isFinite(spec.snooze.minutes) || spec.snooze.minutes < 1) return false;
  if (!Number.isFinite(spec.snooze.maxCount) || spec.snooze.maxCount < 0) return false;
  return true;
}

export interface NativeAlarmModuleExtras {
  /** Which bridge is in use, for diagnostics ("android-contract", "android-legacy", "ios-alarmkit", "unavailable"). */
  readonly bridgeKind: string;
}

export function createNativeAlarmModule(bridge: AlarmBridge, bridgeKind = "custom"): NativeAlarmModule & NativeAlarmModuleExtras {
  const listeners = new Set<(event: NativeAlarmEvent) => void>();
  const stopped: string[] = [];
  let unsubscribe: (() => void) | null = null;

  function deliver(event: NativeAlarmEvent) {
    if (event.type === "stopped") {
      if (stopped.includes(event.occurrenceId)) return;
      stopped.push(event.occurrenceId);
      if (stopped.length > STOPPED_MEMORY) stopped.shift();
    }
    for (const listener of [...listeners]) {
      try {
        listener(event);
      } catch (error) {
        console.warn("[alarm] listener failed", error);
      }
    }
  }

  async function engineAvailable(): Promise<boolean> {
    try {
      return (await bridge.getCapabilities()).engine !== "unavailable";
    } catch {
      return false;
    }
  }

  return {
    bridgeKind,
    getCapabilities: () => bridge.getCapabilities(),
    getPermissionStatus: () => bridge.getPermissionStatus(),
    requestPermission: (kind) => bridge.requestPermission(kind),

    async schedule(spec) {
      if (!(await engineAvailable())) return { status: "rejected", reason: "engine-unavailable" };
      if (!isValidSpec(spec)) return { status: "rejected", reason: "invalid-spec" };
      return bridge.schedule({ ...spec, alarmId: spec.alarmId.toLowerCase() as AlarmSpec["alarmId"] });
    },

    cancel: (alarmId) => bridge.cancel(alarmId.toLowerCase()),
    cancelAll: (reason) => bridge.cancelAll(reason),
    list: () => bridge.list(),
    getRinging: () => bridge.getRinging(),

    async snooze(request) {
      return bridge.snooze(request ?? {});
    },

    async stop(request) {
      // Contract §4.2: never rejects, needs no id, idempotent.
      try {
        const result = await bridge.stop(request ?? { reason: "slide" });
        return result && typeof result.wasRinging === "boolean" ? result : NOT_RINGING;
      } catch (error) {
        console.warn("[alarm] stop failed; silencing directly", error);
        try {
          await bridge.emergencySilence?.();
        } catch (silenceError) {
          console.warn("[alarm] emergency silence failed", silenceError);
        }
        return NOT_RINGING;
      }
    },

    reconcile: (trigger) => bridge.reconcile(trigger),

    async ringTest(spec) {
      if (!isValidSpec(spec)) throw new Error("ringTest needs a valid AlarmSpec");
      return bridge.ringTest({ ...spec, alarmId: spec.alarmId.toLowerCase() as AlarmSpec["alarmId"] });
    },

    addListener(listener): Subscription {
      listeners.add(listener);
      if (!unsubscribe) unsubscribe = bridge.subscribe(deliver);
      return {
        remove() {
          listeners.delete(listener);
          if (listeners.size === 0 && unsubscribe) {
            unsubscribe();
            unsubscribe = null;
          }
        },
      };
    },
  };
}

/** The engine on a platform with no alarm support (iOS below 26, web, Expo Go). D-016. */
export function createUnavailableBridge(platform: "android" | "ios", osVersion: string): AlarmBridge {
  const capabilities: AlarmCapabilities = {
    platform,
    osVersion,
    engine: "unavailable",
    ringsInSilentMode: false,
    ringsThroughFocus: false,
    loopsUntilStopped: false,
    nativeStopControl: false,
    snooze: false,
    maxRingSeconds: null,
  };
  const na: PermissionState = "not-applicable";
  return {
    getCapabilities: async () => ({ ...capabilities }),
    getPermissionStatus: async () => ({
      engine: "unavailable",
      scheduleAlarms: na,
      notifications: na,
      fullScreenIntent: na,
      ignoreBatteryOptimizations: na,
      microphone: na,
      canRing: false,
    }),
    requestPermission: async () => na,
    schedule: async () => ({ status: "rejected", reason: "engine-unavailable" }),
    cancel: async () => {},
    cancelAll: async () => {},
    list: async () => [],
    getRinging: async () => null,
    snooze: async () => ({ snoozed: false, reason: "unsupported" }),
    stop: async () => NOT_RINGING,
    reconcile: async (trigger) => ({ trigger, rescheduled: 0, missed: 0, rungLate: 0 }),
    ringTest: async () => {
      throw new Error("No alarm engine on this device");
    },
    subscribe: () => () => {},
  };
}
