import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import * as path from "node:path";
import ts from "typescript";
import * as logic from "./androidAlarmLogic.ts";

// Exercise the real schedulers with platform adapters injected, not a duplicate
// implementation of their scheduling or cancellation rules.
function loadScheduler(filename, adapters) {
  const source = readFileSync(new URL(filename, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const module = { exports: {} };
  vm.runInNewContext(outputText, {
    module, exports: module.exports, console,
    require: (name) => {
      if (name in adapters) return adapters[name];
      // Strings come from i18n keys (D-009, QA-06): the stand-in returns the key itself.
      if (name === "i18next") return { t: (key) => key };
      throw new Error(`Unexpected dependency: ${name}`);
    },
  }, { filename });
  return module.exports;
}

function storage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => { data.set(key, value); },
    removeItem: async (key) => { data.delete(key); },
  };
}
const alarm = {
  id: "morning", hour: 7, minute: 15, isPM: false, enabled: true,
  days: [false, true, false, true, false, false, false],
  scheduleType: "scheduled", alarmType: "verse", wakeUpCheck: true,
  wakeUpCheckTypes: ["typing", "math"], name: "Morning", verseRef: "", verseText: "",
};

test("Android schedules only main occurrences even if an old cached flag is true", async () => {
  const scheduled = [];
  const cancelled = [];
  const scheduler = loadScheduler("alarmScheduler.ts", {
    "@react-native-async-storage/async-storage": storage(),
    "react-native": { Platform: { OS: "android" } },
    "expo-notifications": { getPermissionsAsync: async () => ({ status: "granted" }) },
    "@/lib/androidAlarmLogic": logic,
    "@/features/alarm": { alarmBridgeKind: async () => "android-legacy" },
    "@/lib/androidAlarmNative": {
      isNativeAndroidAlarmAvailable: true,
      canScheduleAndroidExactAlarms: async () => true,
      cancelNativeAndroidAlarm: async (id) => cancelled.push(id),
      scheduleNativeAndroidAlarm: async (input) => scheduled.push(input),
    },
  });
  await scheduler.scheduleAlarmNotifications(alarm);
  assert.equal(scheduled.length, 2);
  assert.deepEqual(scheduled.map((item) => item.weekday), [2, 4]);
  assert.ok(scheduled.every((item) => item.type === "verse" && !item.id.endsWith("wakeup")));
  assert.deepEqual(cancelled, ["morning"]);
  scheduled.length = 0;
  await scheduler.scheduleAlarmNotifications({ ...alarm, scheduleType: "one-time" });
  assert.equal(scheduled.length, 1);
  scheduled.length = 0;
  await scheduler.scheduleAlarmNotifications({ ...alarm, enabled: false });
  assert.equal(scheduled.length, 0);
});

test("Android builds with the contract engine hand the alarm to the NativeAlarmModule", async () => {
  const specs = [];
  const legacyCalls = [];
  const scheduler = loadScheduler("alarmScheduler.ts", {
    "@react-native-async-storage/async-storage": storage(),
    "react-native": { Platform: { OS: "android" } },
    "expo-notifications": { getPermissionsAsync: async () => ({ status: "granted" }) },
    "@/lib/androidAlarmLogic": logic,
    "@/features/alarm": {
      alarmBridgeKind: async () => "android-contract",
      legacyAlarmToSpec: (a) => ({ alarmId: a.id, enabled: a.enabled }),
      nativeAlarm: {
        schedule: async (spec) => {
          specs.push(spec);
          return spec.enabled ? { status: "scheduled", occurrences: [] } : { status: "disabled" };
        },
      },
    },
    "@/lib/androidAlarmNative": {
      isNativeAndroidAlarmAvailable: true,
      canScheduleAndroidExactAlarms: async () => true,
      cancelNativeAndroidAlarm: async (id) => legacyCalls.push(["cancel", id]),
      scheduleNativeAndroidAlarm: async (input) => legacyCalls.push(["schedule", input]),
    },
  });
  await scheduler.scheduleAlarmNotifications(alarm);
  await scheduler.scheduleAlarmNotifications({ ...alarm, enabled: false });
  assert.deepEqual(specs, [{ alarmId: "morning", enabled: true }, { alarmId: "morning", enabled: false }]);
  assert.deepEqual(legacyCalls, [], "the pre-contract native path is not used");
});

test("iOS schedules only main alarms and removes queued follow-ups without cancelling other alarms", async () => {
  const scheduled = [];
  const cancelled = [];
  const store = storage({ "@bible_wake_pending_wakeup_epochs_ios": "{}" });
  let ids = ["morning", "morning_wakeup", "other"];
  const scheduler = loadScheduler("alarmKitScheduler.ts", {
    "@react-native-async-storage/async-storage": store,
    "react-native": { Platform: { OS: "ios" } },
    "@/features/alarm": { alarmBridgeKind: async () => "unavailable" },
    "expo-alarm-kit": {
      configure: () => true,
      requestAuthorization: async () => "authorized",
      getAllAlarms: () => ids,
      cancelAlarm: async (id) => { cancelled.push(id); ids = ids.filter((value) => value !== id); return true; },
      scheduleRepeatingAlarm: async (input) => { scheduled.push(input); return true; },
      scheduleAlarm: async (input) => { scheduled.push(input); return true; },
    },
  });
  await scheduler.cancelRetiredAlarmKitFollowUps();
  assert.deepEqual(cancelled, ["morning_wakeup"]);
  assert.deepEqual(ids, ["morning", "other"]);
  assert.equal(store.data.has("@bible_wake_pending_wakeup_epochs_ios"), false);
  await scheduler.scheduleAlarmKit(alarm);
  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].id, "morning");
  // The system alarm screen's title and buttons are localized (QA-06), never hard-coded English.
  assert.equal(scheduled[0].title, "alarm.notification.title");
  assert.equal(scheduled[0].stopButtonLabel, "alarm.notification.action.stop");
  assert.equal(scheduled[0].snoozeButtonLabel, "alarm.notification.action.snooze");
  assert.deepEqual([...scheduled[0].weekdays], [2, 4]);
  scheduled.length = 0;
  await scheduler.scheduleAlarmKit({ ...alarm, scheduleType: "one-time" });
  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].id, "morning");
});

test("iOS builds with the patched AlarmKit hand UUID alarms to the NativeAlarmModule", async () => {
  const specs = [];
  const direct = [];
  const id = "3f2b6c1e-8d4a-4f7b-9c2e-1a5d7e9f0b3c";
  const scheduler = loadScheduler("alarmKitScheduler.ts", {
    "@react-native-async-storage/async-storage": storage(),
    "react-native": { Platform: { OS: "ios" } },
    "@/features/alarm": {
      alarmBridgeKind: async () => "ios-alarmkit",
      legacyAlarmToSpec: (a) => ({ alarmId: a.id }),
      nativeAlarm: {
        schedule: async (spec) => (specs.push(spec), { status: "scheduled", occurrences: [] }),
        cancel: async (alarmId) => direct.push(["module-cancel", alarmId]),
      },
    },
    "expo-alarm-kit": {
      configure: () => true,
      requestAuthorization: async () => "authorized",
      getAllAlarms: () => [],
      cancelAlarm: async (alarmId) => (direct.push(["cancel", alarmId]), true),
      scheduleRepeatingAlarm: async (input) => (direct.push(["schedule", input.id]), true),
      scheduleAlarm: async (input) => (direct.push(["schedule", input.id]), true),
    },
  });
  assert.equal(await scheduler.scheduleAlarmKit({ ...alarm, id }), "ok");
  assert.deepEqual(specs, [{ alarmId: id }]);
  assert.deepEqual(direct, [["cancel", `${id}_wakeup`]], "only the retired follow-up is touched directly");
  await scheduler.cancelAlarmKit(id);
  assert.deepEqual(direct.at(-1), ["module-cancel", id]);
  // Ids AlarmKit can't use keep the previous path.
  direct.length = 0;
  assert.equal(await scheduler.scheduleAlarmKit(alarm), "ok");
  assert.ok(direct.some(([kind]) => kind === "schedule"));
});

test("retired Expo notifications are cancelled and dismissed while main notifications remain", async () => {
  const store = storage({
    "@bible_wake_notif_ids": JSON.stringify({ morning: ["main"], morning_wakeup: ["old"] }),
    "@bible_wake_pending_wakeup_epochs_android": "{}",
  });
  const cancelled = [];
  const dismissed = [];
  const scheduler = loadScheduler("alarmScheduler.ts", {
    "@react-native-async-storage/async-storage": store,
    "react-native": { Platform: { OS: "android" } },
    "@/lib/androidAlarmLogic": logic,
    "@/features/alarm": { alarmBridgeKind: async () => "android-legacy" },
    "@/lib/androidAlarmNative": {},
    "expo-notifications": {
      getAllScheduledNotificationsAsync: async () => [
        { identifier: "untracked", content: { data: { type: "wakeup" } } },
        { identifier: "main", content: { data: { alarmId: "morning" } } },
      ],
      cancelScheduledNotificationAsync: async (id) => cancelled.push(id),
      getPresentedNotificationsAsync: async () => [
        { request: { identifier: "old-shown", content: { data: { type: "wakeup" } } } },
        { request: { identifier: "main-shown", content: { data: { alarmId: "morning" } } } },
      ],
      dismissNotificationAsync: async (id) => dismissed.push(id),
    },
  });
  await scheduler.cancelRetiredFollowUpNotifications();
  assert.deepEqual(cancelled.sort(), ["old", "untracked"]);
  assert.deepEqual(dismissed, ["old-shown"]);
  assert.deepEqual(JSON.parse(store.data.get("@bible_wake_notif_ids")), { morning: ["main"] });
  assert.equal(store.data.has("@bible_wake_pending_wakeup_epochs_android"), false);
});

test("native prebuild output preserves removal at initialization, reboot, and delivery", async () => {
  const plugin = readFileSync(new URL("../plugins/withBootReceiver.js", import.meta.url), "utf8");
  const files = new Map();
  let generate;
  const module = { exports: {} };
  const realRequire = (name) => readFileSync(new URL(`../plugins/${name.replace(/^\.\//, "")}`, import.meta.url), "utf8");
  vm.runInNewContext(plugin, {
    module, exports: module.exports,
    require: Object.assign((name) => {
      if (name === "path") return path;
      if (name === "fs") return {
        mkdirSync() {},
        existsSync: () => false,
        // The plugin copies its Kotlin sources; serve them from the repository.
        readFileSync: (file) => realRequire(file),
        writeFileSync: (filename, source) => files.set(path.basename(filename), source),
        unlinkSync() {},
      };
      if (name === "expo/config-plugins") return {
        withAndroidManifest: (config) => config,
        withDangerousMod: (config, [, callback]) => { generate = callback; return config; },
      };
      throw new Error(`Unexpected prebuild dependency: ${name}`);
    }, { resolve: (name) => name }),
  });
  module.exports({});
  assert.ok(generate);
  await generate({ modRequest: { platformProjectRoot: "/virtual/android", projectRoot: "/virtual" } });
  // Delivery: a retired follow-up never rings.
  const receivers = files.get("AlarmReceivers.kt");
  assert.ok(receivers.indexOf('== "wakeup"') < receivers.indexOf("AlarmEngine.fire"));
  assert.match(receivers, /cancelRetiredFollowUps\(context\)/);
  // Reboot and app start: reconcile migrates the pre-contract store and skips retired rows.
  // Line endings normalized: a Windows checkout may have CRLF.
  const engine = files.get("AlarmEngine.kt").replace(/\r\n/g, "\n");
  assert.match(engine, /fun reconcile\(context: Context, trigger: String\): JSONObject \{\s+val store = AlarmStore\.open\(context\)\s+runCatching \{ migrateLegacy\(context, store\) \}/);
  assert.match(engine, /if \(isRetired\(row\) \|\| !row\.optBoolean\("enabled", false\)\) continue/);
  assert.match(engine, /fun cancelRetiredFollowUps\(context: Context\) \{\s+migrateLegacy/);
  // Initialization: the module reconciles (and falls back to removing follow-ups).
  assert.match(files.get("BibleWakePackage.kt"), /override fun initialize\(\)[\s\S]*?AlarmEngine\.reconcile\(context, "app-start"\)[\s\S]*?cancelRetiredFollowUps\(context\)/);
  // The contract engine has no follow-up type to schedule at all.
  const withoutRetirementCheck = engine.replace(/private fun isRetired[\s\S]*?\n  \}\n/, "");
  assert.doesNotMatch(withoutRetirementCheck, /wakeup/);
});
