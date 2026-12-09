// plugins/withBootReceiver.js and its Kotlin (plugins/kotlin/alarm/), BW-G2-02.
// The engine's behaviour is checked on devices (docs/dev/ALARM_DEVICE_CHECKLIST.md)
// and its math on the JVM (scripts/test-alarm-kotlin.mjs). This file checks what
// can be read from the sources: constants, manifest, strings, deep link, and the
// order of the stop path.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import {
  DEFAULT_SNOOZE_MAX_COUNT,
  DEFAULT_SNOOZE_MINUTES,
  DEFAULT_SOUND_ID,
  MAX_RING_SECONDS,
  MISSED_RING_GRACE_MINUTES,
  NATIVE_ALARM_CONTRACT_VERSION,
  RINGING_DEEP_LINK,
} from "../contracts/alarm.ts";

const require = createRequire(import.meta.url);
const kotlin = (name) => readFileSync(new URL(`../../plugins/kotlin/alarm/${name}`, import.meta.url), "utf8");
const engine = kotlin("AlarmEngine.kt");
const service = kotlin("AlarmService.kt");

function constant(source, name) {
  const match = source.match(new RegExp(`const val ${name} = ("?)([^"\\n]+)\\1`));
  assert.ok(match, `${name} missing`);
  return match[2];
}

test("the Kotlin engine's constants match lib/contracts/alarm.ts", () => {
  assert.equal(constant(engine, "CONTRACT_VERSION"), NATIVE_ALARM_CONTRACT_VERSION);
  assert.equal(Number(constant(engine, "MAX_RING_SECONDS")), MAX_RING_SECONDS);
  assert.equal(Number(constant(engine, "MISSED_RING_GRACE_MINUTES")), MISSED_RING_GRACE_MINUTES);
  assert.equal(constant(engine, "DEFAULT_SOUND_ID"), DEFAULT_SOUND_ID);
  assert.equal(Number(constant(engine, "DEFAULT_SNOOZE_MINUTES")), DEFAULT_SNOOZE_MINUTES);
  assert.equal(Number(constant(engine, "DEFAULT_SNOOZE_MAX_COUNT")), DEFAULT_SNOOZE_MAX_COUNT);
});

test("stop silences AlarmService before touching storage, and never throws", () => {
  const stop = engine.slice(engine.indexOf("fun stop(context: Context, reason: String)"), engine.indexOf("@Synchronized\n  private fun stopBookkeeping"));
  assert.ok(stop.indexOf("stopService") < stop.indexOf("stopBookkeeping"), "the sound stops first");
  assert.match(stop, /runCatching \{ stopBookkeeping/);
  assert.doesNotMatch(stop, /@Synchronized/, "silencing never waits for the engine lock");
  // Stop needs only the ringing record: no spec, cache entry or occurrence row.
  const bookkeeping = engine.slice(engine.indexOf("private fun stopBookkeeping"), engine.indexOf("fun snooze("));
  assert.doesNotMatch(bookkeeping, /store\.spec\(|store\.entry\(/);
});

test("ringing always ends: AlarmService schedules its own MAX_RING_SECONDS timeout", () => {
  assert.match(service, /AlarmEngine\.stop\(applicationContext, "timeout"\)/);
  assert.match(service, /AlarmEngine\.MAX_RING_SECONDS \* 1000L/);
});

test("the notification carries Stop (always) and Snooze (when allowed) actions handled with JS dead", () => {
  assert.match(service, /addAction\(0, context\.getString\(R\.string\.alarm_notification_action_stop\), actionIntent\(context, AlarmEngine\.ACTION_STOP/);
  assert.match(service, /if \(info\?\.snoozeAllowed == true\)[\s\S]*?R\.string\.alarm_notification_action_snooze/);
  const receivers = kotlin("AlarmReceivers.kt");
  assert.match(receivers, /AlarmEngine\.ACTION_STOP -> AlarmEngine\.stop\(context, "notification-action"\)/);
  assert.match(receivers, /AlarmEngine\.ACTION_SNOOZE ->/);
  assert.doesNotMatch(service, /"Bible Wake"|"Time to wake up"/, "notification text comes from string resources");
});

test("the ringing deep link is RINGING_DEEP_LINK with the occurrence id", () => {
  assert.match(service, new RegExp(`scheme\\("${RINGING_DEEP_LINK.scheme}"\\)\\.authority\\("${RINGING_DEEP_LINK.route}"\\)`));
  for (const param of RINGING_DEEP_LINK.params) assert.match(service, new RegExp(`appendQueryParameter\\("${param}"`));
});

test("request codes come from a persisted counter; hashCode() is used only to find pre-contract intents", () => {
  const uses = engine.split("\n").filter((line) => line.includes("hashCode()") && !/^\s*(\/\/|\*)/.test(line));
  assert.equal(uses.length, 1);
  assert.match(uses[0], /row\.optString\("id"\)\.hashCode\(\)/);
  assert.match(kotlin("AlarmStore.kt"), /fun nextRequestCode\(\): Int/);
  assert.match(kotlin("AlarmStore.kt"), /createDeviceProtectedStorageContext\(\)/);
});

function runManifestMod(manifest) {
  let mod;
  const Module = require("node:module");
  const original = Module._load;
  Module._load = function load(name, ...rest) {
    if (name === "expo/config-plugins") {
      return {
        withAndroidManifest: (config, fn) => ((mod = fn), config),
        withDangerousMod: (config) => config,
      };
    }
    return original.call(this, name, ...rest);
  };
  try {
    delete require.cache[require.resolve("../../plugins/withBootReceiver.js")];
    require("../../plugins/withBootReceiver.js")({});
  } finally {
    Module._load = original;
  }
  return mod({ modResults: manifest }).modResults.manifest;
}

test("the manifest registers direct-boot-aware receivers for boot, locked boot, update, clock and zone", () => {
  const manifest = { manifest: { application: [{ receiver: [{ $: { "android:name": ".BootReceiver" } }], service: [] }] } };
  let result = runManifestMod(manifest);
  result = runManifestMod({ manifest: result }); // idempotent
  const app = result.application[0];
  const names = (list) => list.map((c) => c.$["android:name"]).sort();
  assert.deepEqual(names(app.receiver), [".AlarmActionReceiver", ".AlarmReceiver", ".BootReceiver"]);
  assert.deepEqual(names(app.service), [".AlarmService"]);
  for (const component of [...app.receiver, ...app.service]) {
    assert.equal(component.$["android:directBootAware"], "true");
    assert.equal(component.$["android:exported"], "false");
  }
  const boot = app.receiver.find((r) => r.$["android:name"] === ".BootReceiver");
  assert.deepEqual(boot["intent-filter"][0].action.map((a) => a.$["android:name"]).sort(), [
    "android.intent.action.BOOT_COMPLETED",
    "android.intent.action.LOCKED_BOOT_COMPLETED",
    "android.intent.action.MY_PACKAGE_REPLACED",
    "android.intent.action.TIMEZONE_CHANGED",
    "android.intent.action.TIME_SET",
  ]);
  assert.equal(app.service[0].$["android:foregroundServiceType"], "mediaPlayback");
  const exact = result["uses-permission"].filter((p) => p.$["android:name"] === "android.permission.SCHEDULE_EXACT_ALARM");
  assert.equal(exact.length, 1);
  assert.equal(exact[0].$["android:maxSdkVersion"], "32");
});

test("notification strings are generated from locales/<lang>/common.json and escaped for Android", () => {
  const { notificationStrings, NOTIFICATION_STRINGS } = require("../../plugins/withBootReceiver.js");
  const files = notificationStrings(new URL("../..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
  const en = JSON.parse(readFileSync(new URL("../../locales/en/common.json", import.meta.url), "utf8"));
  for (const [key, [name]] of Object.entries(NOTIFICATION_STRINGS)) {
    const value = key.split(".").reduce((node, part) => node[part], en);
    assert.equal(typeof value, "string", `${key} is in locales/en/common.json`);
    assert.ok(files.values.includes(`<string name="${name}">`), name);
    assert.match(engine + service, new RegExp(`R\\.string\\.${name}`), `${name} is used`);
  }
  assert.ok(files.values.includes("Your verse is waiting. Tap to open Bible Wake."));
  assert.doesNotMatch(files.values, /[ÂÃ]/);
});
