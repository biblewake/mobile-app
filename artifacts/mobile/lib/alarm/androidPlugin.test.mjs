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
import { ALARM_OCCURRENCE_TEST_VECTORS } from "../contracts/ids.ts";
import { buildDeepLink, parseDeepLink } from "../contracts/navigation.ts";

const require = createRequire(import.meta.url);
// Line endings normalized: a Windows checkout may have CRLF.
const kotlin = (name) => readFileSync(new URL(`../../plugins/kotlin/alarm/${name}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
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

/** The link AlarmService.deepLink builds, in the order its source appends the parameters. */
function nativeRingingLink(values) {
  const base = service.match(/const val RINGING_LINK = "([^"]+)"/)[1];
  const body = service.slice(service.indexOf("fun deepLink("), service.indexOf("private fun actionIntent"));
  const order = [...body.matchAll(/appendQueryParameter\("(\w+)", ([^)]+)\)/g)].map((m) => [m[1], m[2]]);
  const query = order
    .map(([name, source]) => [name, source.startsWith('"') ? source.slice(1, -1) : values[name]])
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`);
  return { base, order: order.map(([name]) => name), url: `${base}?${query.join("&")}` };
}

test("native opens RINGING_DEEP_LINK: the navigation contract's alarm.ringing route", () => {
  const vector = ALARM_OCCURRENCE_TEST_VECTORS[0];
  const scheduled = { alarmId: vector.alarmId, occurrenceId: vector.occurrenceId, scheduledForUtc: vector.scheduledForUtc, kind: "scheduled" };
  const { base, order, url } = nativeRingingLink(scheduled);
  assert.equal(base, `${RINGING_DEEP_LINK.scheme}://${RINGING_DEEP_LINK.route}`);
  assert.deepEqual(order.slice(0, RINGING_DEEP_LINK.params.length), [...RINGING_DEEP_LINK.params]);

  const parsed = parseDeepLink(url);
  assert.equal(parsed.ok, true, url);
  assert.equal(parsed.screen, "alarm.ringing");
  assert.deepEqual(parsed.params, scheduled);
  // Same link as the app builds itself, plus the legacy screen's two extra params.
  assert.ok(url.startsWith(buildDeepLink("alarm.ringing", scheduled) + "&"), url);

  const testRing = { alarmId: vector.alarmId, occurrenceId: "1b4e28ba-2fa1-41d2-883f-0016d3cca427", kind: "test" };
  const parsedTest = parseDeepLink(nativeRingingLink(testRing).url);
  assert.equal(parsedTest.ok, true);
  assert.deepEqual(parsedTest.params, testRing);
});

test("MainActivity shows over the lock screen for the new link and the old one", () => {
  const plugin = readFileSync(new URL("../../plugins/withBootReceiver.js", import.meta.url), "utf8");
  assert.match(plugin, /val isAlarmLaunch = intent\?\.data\.let \{ \(it\?\.host == "alarm" && it\?\.path == "\/ringing"\) \|\| it\?\.host == "alarm-ringing" \}/);
  assert.match(plugin, /if \(\(intent\.data\?\.host == "alarm" && intent\.data\?\.path == "\/ringing"\) \|\| intent\.data\?\.host == "alarm-ringing"\) \{/);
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
