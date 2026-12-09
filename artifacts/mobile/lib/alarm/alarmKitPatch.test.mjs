// patches/expo-alarm-kit@0.1.11.patch (BW-G2-02). Swift can't be compiled in
// CI here, so this reads the patched Swift that pnpm installs and checks it
// defines every native function, option and event features/alarm/iosBridge.ts
// uses, under the same names, and keeps the earlier patch's fixes. The iOS dev
// build is the compile check.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const packageDir = path.dirname(require.resolve("expo-alarm-kit/package.json"));
const swift = readFileSync(path.join(packageDir, "ios", "ExpoAlarmKitModule.swift"), "utf8");
const podspec = readFileSync(path.join(packageDir, "ios", "ExpoAlarmKit.podspec"), "utf8");
const moduleConfig = readFileSync(path.join(packageDir, "expo-module.config.json"), "utf8");
const patch = readFileSync(new URL("../../../../patches/expo-alarm-kit@0.1.11.patch", import.meta.url), "utf8");
const bridge = readFileSync(new URL("../../features/alarm/iosBridge.ts", import.meta.url), "utf8");

const nativeInterface = bridge.slice(bridge.indexOf("export interface AlarmKitNative {"), bridge.indexOf("\n}", bridge.indexOf("export interface AlarmKitNative {")));

test("the installed expo-alarm-kit is the patched one", () => {
  assert.ok(patch.includes('Function("getAlarmStates")'));
  assert.ok(swift.includes('Function("getAlarmStates")'), "pnpm applied patches/expo-alarm-kit@0.1.11.patch");
});

test("every AlarmKit function the iOS bridge calls is defined in the Swift module", () => {
  const names = [...nativeInterface.matchAll(/^\s{2}(\w+)\??\(/gm)].map((m) => m[1]).filter((name) => name !== "addListener");
  assert.ok(names.length >= 15, `the bridge declares the module's functions (${names.join(", ")})`);
  for (const name of names) {
    assert.match(swift, new RegExp(`(Async)?Function\\("${name}"\\)`), `${name} is defined`);
  }
  assert.match(swift, /Events\("onAlarmUpdates"\)/);
  assert.match(swift, /sendEvent\("onAlarmUpdates", \["alarms":/);
  assert.match(bridge, /addListener\("onAlarmUpdates"/);
});

test("every option the bridge passes exists on both Swift option records", () => {
  const passed = [...bridge.slice(bridge.indexOf("const common = {"), bridge.indexOf("};", bridge.indexOf("const common = {"))).matchAll(/^\s+(\w+):/gm)].map((m) => m[1]);
  assert.ok(passed.includes("snoozeEnabled") && passed.includes("snoozeDuration"));
  for (const field of passed) {
    assert.equal((swift.match(new RegExp(`@Field var ${field}\\b`, "g")) ?? []).length >= 2, true, `${field} on both records`);
  }
  for (const field of ["hour", "minute", "weekdays", "epochSeconds"]) assert.match(swift, new RegExp(`@Field var ${field}\\b`));
});

test("the system-UI intents record stop and snooze; alarm states use the bridge's names", () => {
  assert.equal((swift.match(/recordAction\(alarmId: self\.alarmId, action: "dismiss"\)/g) ?? []).length, 2);
  assert.equal((swift.match(/recordAction\(alarmId: self\.alarmId, action: "snooze"\)/g) ?? []).length, 2);
  for (const state of ["scheduled", "countdown", "paused", "alerting"]) {
    assert.match(swift, new RegExp(`case \\.${state}: return "${state}"`));
  }
  assert.match(bridge, /export type AlarmKitState = "scheduled" \| "countdown" \| "paused" \| "alerting"/);
  assert.match(swift, /uuidString\.lowercased\(\)/, "ids cross in lower case, like the contract's");
  assert.match(swift, /secondaryButtonBehavior: \.countdown/, "snooze is AlarmKit's countdown");
});

test("the earlier patch's fixes are kept", () => {
  assert.match(moduleConfig, /"podspecPath": "ios\/ExpoAlarmKit\.podspec"/);
  assert.match(podspec, /:ios => '26\.0'/);
  assert.match(podspec, /s\.frameworks = 'AlarmKit'/);
});
