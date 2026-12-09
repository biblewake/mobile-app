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
  vm.runInNewContext(plugin, {
    module, exports: module.exports,
    require: (name) => {
      if (name === "path") return path;
      if (name === "fs") return {
        mkdirSync() {},
        existsSync: () => false,
        writeFileSync: (filename, source) => files.set(path.basename(filename), source),
      };
      if (name === "expo/config-plugins") return {
        withAndroidManifest: (config) => config,
        withDangerousMod: (config, [, callback]) => { generate = callback; return config; },
      };
      throw new Error(`Unexpected prebuild dependency: ${name}`);
    },
  });
  module.exports({});
  assert.ok(generate);
  await generate({ modRequest: { platformProjectRoot: "/virtual/android", projectRoot: "/virtual" } });
  for (const filename of ["AlarmScheduler.kt", "AlarmReceiver.kt", "BibleWakePackage.kt"]) {
    assert.match(files.get(filename) ?? "", /cancelRetiredFollowUps/, `Missing retirement logic in generated ${filename}`);
  }
  const receiver = files.get("AlarmReceiver.kt");
  assert.ok(receiver.indexOf('== "wakeup"') < receiver.indexOf("rescheduleRepeating"));
  assert.match(files.get("AlarmScheduler.kt"), /fun restore\(context: Context\) \{\s+cancelRetiredFollowUps\(context\)/);
  assert.match(files.get("BibleWakePackage.kt"), /override fun initialize\(\)[\s\S]*?cancelRetiredFollowUps\(context\)/);
  assert.match(files.get("AlarmScheduler.kt"), /require\(type != "wakeup"/);
});
