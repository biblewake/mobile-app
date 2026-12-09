// The app's NativeAlarmModule (BW-G2-02): lib/contracts/alarm.ts on this device.
//
//   import { nativeAlarm } from "@/features/alarm";
//   const ringing = await nativeAlarm.getRinging();   // native state only
//   await nativeAlarm.stop({ reason: "slide" });      // never rejects
//
// The bridge is picked once, on first use:
//   Android with the contract engine (new dev build)  -> android-contract
//   Android with the pre-contract build                -> android-legacy (no snooze, getRinging, ringTest)
//   iOS 26+ with the patched expo-alarm-kit            -> ios-alarmkit
//   iOS below 26, Expo Go, web                         -> unavailable (D-016)
// Contract: docs/contracts/native-alarm.md. Device checks: docs/dev/ALARM_DEVICE_CHECKLIST.md.
import { DeviceEventEmitter, NativeModules, Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";
import * as Crypto from "expo-crypto";
import { getCalendars } from "expo-localization";
import * as Notifications from "expo-notifications";
import { t } from "i18next";

import type { NativeAlarmEvent, NativeAlarmModule, PermissionState } from "@/lib/contracts/alarm";

import {
  createAndroidContractBridge,
  createAndroidLegacyBridge,
  hasContractEngine,
  type AndroidAlarmNative,
} from "./androidBridge";
import { createIosBridge, isPatchedAlarmKit, type AlarmKitNative } from "./iosBridge";
import { createNativeAlarmModule, createUnavailableBridge, type AlarmBridge, type NativeAlarmModuleExtras } from "./nativeAlarm";

export { occurrenceIdFor } from "./occurrenceId";
export { legacyAlarmToSpec } from "./legacyAlarm";

const APP_GROUP = "group.com.tinochiwara.biblewake";
const ANDROID_EVENT = "BibleWakeAlarmEvents";
/** Release 1 alarms need AlarmKit (D-016). */
const MIN_IOS_MAJOR = 26;

function deviceTimeZone(): string {
  try {
    return getCalendars()[0]?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  }
}

async function notificationPermission(): Promise<PermissionState> {
  const { status } = await Notifications.getPermissionsAsync();
  return status === "granted" ? "granted" : status === "denied" ? "denied" : "not-determined";
}

async function requestNotificationPermission(): Promise<PermissionState> {
  const { status } = await Notifications.requestPermissionsAsync();
  return status === "granted" ? "granted" : status === "denied" ? "denied" : "not-determined";
}

function iosMajor(): number {
  return parseInt(String(Platform.Version), 10) || 0;
}

async function pickBridge(): Promise<{ bridge: AlarmBridge; kind: string }> {
  const osVersion = String(Platform.Version);
  if (Platform.OS === "android") {
    const native = NativeModules.BibleWakeAlarm as AndroidAlarmNative | undefined;
    if (!native) return { bridge: createUnavailableBridge("android", osVersion), kind: "unavailable" };
    const deps = {
      osVersion,
      onNativeSignal: (callback: () => void) => {
        const subscription = DeviceEventEmitter.addListener(ANDROID_EVENT, callback);
        return () => subscription.remove();
      },
      notificationPermission,
      requestNotificationPermission,
      timeZone: deviceTimeZone,
    };
    if (await hasContractEngine(native)) return { bridge: createAndroidContractBridge(native, deps), kind: "android-contract" };
    return { bridge: createAndroidLegacyBridge(native, deps), kind: "android-legacy" };
  }
  if (Platform.OS === "ios" && iosMajor() >= MIN_IOS_MAJOR) {
    const ak = requireOptionalNativeModule<AlarmKitNative>("ExpoAlarmKit");
    if (isPatchedAlarmKit(ak)) {
      return {
        bridge: createIosBridge(ak, {
          osVersion,
          appGroup: APP_GROUP,
          timeZone: deviceTimeZone,
          randomUuid: () => Crypto.randomUUID().toLowerCase(),
          strings: () => ({
            title: t("alarm.notification.title"),
            stop: t("alarm.notification.action.stop"),
            snooze: t("alarm.notification.action.snooze"),
          }),
        }),
        kind: "ios-alarmkit",
      };
    }
  }
  return { bridge: createUnavailableBridge("ios", osVersion), kind: "unavailable" };
}

/** Defers every call until the bridge is picked. */
function lazyBridge(pick: Promise<{ bridge: AlarmBridge; kind: string }>): AlarmBridge {
  const b = () => pick.then((p) => p.bridge);
  return {
    getCapabilities: async () => (await b()).getCapabilities(),
    getPermissionStatus: async () => (await b()).getPermissionStatus(),
    requestPermission: async (kind) => (await b()).requestPermission(kind),
    schedule: async (spec) => (await b()).schedule(spec),
    cancel: async (alarmId) => (await b()).cancel(alarmId),
    cancelAll: async (reason) => (await b()).cancelAll(reason),
    list: async () => (await b()).list(),
    getRinging: async () => (await b()).getRinging(),
    snooze: async (request) => (await b()).snooze(request),
    stop: async (request) => (await b()).stop(request),
    reconcile: async (trigger) => (await b()).reconcile(trigger),
    ringTest: async (spec) => (await b()).ringTest(spec),
    emergencySilence: async () => {
      const bridge = await b();
      await bridge.emergencySilence?.();
    },
    subscribe(onEvent: (event: NativeAlarmEvent) => void) {
      let off: (() => void) | null = null;
      let cancelled = false;
      void b().then((bridge) => {
        if (!cancelled) off = bridge.subscribe(onEvent);
      });
      return () => {
        cancelled = true;
        off?.();
      };
    },
  };
}

const picked = pickBridge().catch((error) => {
  console.warn("[alarm] could not pick an alarm engine", error);
  return { bridge: createUnavailableBridge(Platform.OS === "android" ? "android" : "ios", String(Platform.Version)), kind: "unavailable" };
});

/** The app's single NativeAlarmModule. */
export const nativeAlarm: NativeAlarmModule & NativeAlarmModuleExtras = createNativeAlarmModule(lazyBridge(picked), "lazy");

/** Which engine bridge this device uses, for diagnostics and the transition from the pre-contract build. */
export async function alarmBridgeKind(): Promise<string> {
  return (await picked).kind;
}
