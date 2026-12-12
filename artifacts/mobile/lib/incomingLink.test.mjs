// SAFETY-CRITICAL: how an alarm opens (BW-G2-03, review on #37). Every URL an
// installed or coming build emits for a ringing alarm must reach the ringing
// screen with the alarm session started, and the alarm layer must then
// outrank every gate.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { LINK_ID_PATTERNS, resolveRootLayer } from "./contracts/navigation.ts";
import { DEV_SCREENS, RINGING_PATH, devScreenPath, legacyRingingLink, planIncomingLink } from "./incomingLink.ts";
import { planRootGate } from "./rootGate.ts";

const GATES = [
  { layer: "gate", gate: "loading" },
  { layer: "gate", gate: "onboarding" },
  { layer: "gate", gate: "signIn" },
  { layer: "gate", gate: "paywall" },
  { layer: "app" },
  { layer: "alarm", screen: "alarm.ringing" },
];
const ACCESS = ["loading", "onboarding", "signIn", "paywall", "open"];

const ALARM_ID = "3f2b6c1e-8d4a-4f7b-9c2e-1a5d7e9f0b3c";
const OCCURRENCE_ID = "9b1e4c2a-7d3f-5a8b-9c6d-2e4f6a8b0c1d";

/**
 * The exact URL AlarmService opens in the Android builds installed before the
 * native alarm engine (BW-G2-02): withBootReceiver.js up to #37 built it as
 * "biblewake://alarm-ringing?alarmId=" + Uri.encode(alarmId) + "&type=" +
 * Uri.encode(type) + "&nativeOccurrence=true". Those builds stay on phones
 * until the next install, so this form must keep working.
 */
function kotlinUrl(alarmId, type) {
  return `biblewake://alarm-ringing?alarmId=${encodeURIComponent(alarmId)}&type=${encodeURIComponent(type)}&nativeOccurrence=true`;
}

// ── The native alarm engine's URL (plugins/kotlin/alarm/AlarmService.kt) ────
// Line endings normalized: a Windows checkout may have CRLF.
const alarmService = fs.readFileSync(new URL("../plugins/kotlin/alarm/AlarmService.kt", import.meta.url), "utf8").replace(/\r\n/g, "\n");

function kotlinConst(name) {
  const match = alarmService.match(new RegExp(`const val ${name} = "([^"]+)"`));
  assert.ok(match, `AlarmService.kt defines ${name}`);
  return match[1];
}

/**
 * The URL AlarmService.deepLink() builds, read from its source: the base it
 * picks (contract route when both ids are UUIDs, else the legacy route) and
 * its parameters in the order it appends them.
 */
function engineUrl({ alarmId = "", occurrenceId, scheduledForUtc = "", kind }) {
  const uuid = new RegExp(alarmService.match(/CONTRACT_UUID = Regex\("([^"]+)"\)/)[1]);
  const contract = uuid.test(alarmId) && uuid.test(occurrenceId);
  const base = kotlinConst(contract ? "RINGING_LINK" : "LEGACY_RINGING_LINK");
  const body = alarmService.slice(alarmService.indexOf("fun deepLink("), alarmService.indexOf("private fun actionIntent"));
  // The conditions deepLink() puts on its optional parameters, applied below.
  assert.ok(body.includes('if (info.alarmId.isNotEmpty()) b.appendQueryParameter("alarmId", info.alarmId)'));
  assert.ok(body.includes('if (info.kind == "scheduled" && info.scheduledForUtc.isNotEmpty()) b.appendQueryParameter("scheduledForUtc", info.scheduledForUtc)'));
  const include = {
    alarmId: alarmId !== "",
    scheduledForUtc: kind === "scheduled" && scheduledForUtc !== "",
  };
  const values = { alarmId, occurrenceId, scheduledForUtc, kind };
  const query = [...body.matchAll(/appendQueryParameter\("(\w+)", ([^)]+)\)/g)]
    .filter(([, name]) => include[name] ?? true)
    .map(([, name, source]) => [name, source.startsWith('"') ? source.slice(1, -1) : values[name]])
    .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`);
  return `${base}?${query.join("&")}`;
}

function assertAlarmOnTop(plan, label) {
  assert.equal(plan.kind, "alarm", `${label}: must start the alarm session`);
  assert.ok(plan.href.startsWith(`${RINGING_PATH}?`), `${label}: must open the ringing screen, got ${plan.href}`);
  // With the session started, the alarm layer outranks every access state.
  for (const access of ACCESS) {
    for (const currentRoute of ["(tabs)", "onboarding", "paywall", "alarm-ringing", undefined]) {
      const gate = planRootGate({ decision: resolveRootLayer({ alarmFlow: "ringing", access }), currentRoute });
      assert.deepEqual(gate, { showAlarm: true, redirect: null, overlay: "none" }, `${label}: ${access} at ${currentRoute}`);
    }
  }
}

test("the native alarm engine opens the contract route, or the legacy route when the ids aren't UUIDs", () => {
  assert.equal(kotlinConst("RINGING_LINK"), "biblewake://alarm/ringing");
  assert.equal(kotlinConst("LEGACY_RINGING_LINK"), "biblewake://alarm-ringing");
  // The UUID check is the navigation contract's, so a link native calls valid parses.
  assert.equal(alarmService.match(/CONTRACT_UUID = Regex\("([^"]+)"\)/)[1], LINK_ID_PATTERNS.uuid.source);
  assert.match(alarmService, /val b = Uri\.parse\(if \(contractIds\(info\)\) RINGING_LINK else LEGACY_RINGING_LINK\)\.buildUpon\(\)/);
  assert.equal(
    engineUrl({ alarmId: ALARM_ID, occurrenceId: OCCURRENCE_ID, scheduledForUtc: "2026-12-08T06:30:00Z", kind: "scheduled" }),
    `biblewake://alarm/ringing?alarmId=${ALARM_ID}&occurrenceId=${OCCURRENCE_ID}&scheduledForUtc=2026-12-08T06%3A30%3A00Z&kind=scheduled&type=verse&nativeOccurrence=true`,
  );
});

test("every URL the native alarm engine emits reaches the ringing screen, whatever the root state", () => {
  const rings = [
    { alarmId: ALARM_ID, occurrenceId: OCCURRENCE_ID, scheduledForUtc: "2026-12-08T06:30:00Z", kind: "scheduled" },
    { alarmId: ALARM_ID, occurrenceId: "1b4e28ba-2fa1-41d2-883f-0016d3cca427", kind: "test" },
    // A guest alarm from the legacy app: its id is not a UUID.
    { alarmId: "1796802362095f0liyjpiw", occurrenceId: OCCURRENCE_ID, scheduledForUtc: "2026-12-08T06:30:00Z", kind: "scheduled" },
    // Native lost the definition: no alarm id at all.
    { alarmId: "", occurrenceId: OCCURRENCE_ID, scheduledForUtc: "2026-12-08T06:30:00Z", kind: "scheduled" },
  ];
  for (const ring of rings) {
    const url = engineUrl(ring);
    for (const root of GATES) {
      const plan = planIncomingLink(url, root);
      assertAlarmOnTop(plan, url);
      if (ring.alarmId) assert.equal(plan.params.alarmId, ring.alarmId, url);
      assert.equal(plan.params.occurrenceId, ring.occurrenceId, url);
    }
  }
});

test("MainActivity shows the ringing screen over the lock screen for the contract and legacy hosts", () => {
  const plugin = fs.readFileSync(new URL("../plugins/withBootReceiver.js", import.meta.url), "utf8");
  // Every alarm-launch check in the generated MainActivity (onCreate and onNewIntent).
  const checks = plugin.match(/host == "alarm[^\n]*/g) ?? [];
  assert.equal(checks.length, 2, "onCreate and onNewIntent");
  for (const check of checks) {
    assert.match(check, /host == "alarm" && [^|]*path == "\/ringing"/, `contract host: ${check}`);
    assert.match(check, /host == "alarm-ringing"/, `legacy host: ${check}`);
  }
  assert.match(plugin, /val isAlarmLaunch = intent\?\.data\.let \{ \(it\?\.host == "alarm" && it\?\.path == "\/ringing"\) \|\| it\?\.host == "alarm-ringing" \}/);
  assert.match(plugin, /if \(\(intent\.data\?\.host == "alarm" && intent\.data\?\.path == "\/ringing"\) \|\| intent\.data\?\.host == "alarm-ringing"\) \{\s+if \(android\.os\.Build\.VERSION\.SDK_INT >= 27\) \{\s+setShowWhenLocked\(true\)/);
});

test("the exact Kotlin AlarmService URL reaches the ringing screen with every param, whatever the root state", () => {
  for (const alarmId of [ALARM_ID, "1796802362095f0liyjpiw", "legacy id/with+chars"]) {
    for (const type of ["verse", "wakeup"]) {
      const url = kotlinUrl(alarmId, type);
      for (const root of GATES) {
        const plan = planIncomingLink(url, root);
        assertAlarmOnTop(plan, url);
        assert.deepEqual(plan.params, { alarmId, type, nativeOccurrence: "true" });
        // The query goes to the screen unchanged.
        assert.equal(plan.href, `${RINGING_PATH}?${url.split("?")[1]}`);
      }
    }
  }
});

test("the legacy path form reaches the ringing screen", () => {
  for (const url of [
    `/alarm-ringing?alarmId=${ALARM_ID}&type=verse&nativeOccurrence=true`,
    `alarm-ringing?alarmId=${ALARM_ID}&isTest=true`,
    `BibleWake://alarm-ringing/?alarmId=${ALARM_ID}&fromAlarmKit=true`,
  ]) {
    const plan = planIncomingLink(url, { layer: "gate", gate: "onboarding" });
    assertAlarmOnTop(plan, url);
    assert.equal(plan.params.alarmId, ALARM_ID);
  }
  // A ring with no query still opens the ringing screen (it never lands on Home).
  assert.equal(planIncomingLink("biblewake://alarm-ringing", { layer: "app" }).kind, "alarm");
});

test("the contract alarm.ringing URL (A3's native module) reaches the ringing screen", () => {
  const scheduled = `biblewake://alarm/ringing?alarmId=${ALARM_ID}&occurrenceId=${OCCURRENCE_ID}&scheduledForUtc=2026-12-08T06:30:00Z&kind=scheduled`;
  const testRing = `biblewake://alarm/ringing?alarmId=${ALARM_ID}&occurrenceId=${OCCURRENCE_ID}&kind=test`;
  for (const root of GATES) {
    const a = planIncomingLink(scheduled, root);
    assertAlarmOnTop(a, scheduled);
    assert.deepEqual(a.params, {
      alarmId: ALARM_ID,
      occurrenceId: OCCURRENCE_ID,
      scheduledForUtc: "2026-12-08T06:30:00Z",
      nativeOccurrence: "true",
    });
    const b = planIncomingLink(testRing, root);
    assertAlarmOnTop(b, testRing);
    assert.equal(b.params.isTest, "true");
    assert.equal(b.params.nativeOccurrence, undefined);
  }
  assert.equal(planIncomingLink(`/alarm/ringing?alarmId=${ALARM_ID}&occurrenceId=${OCCURRENCE_ID}`, { layer: "app" }).kind, "alarm");
});

test("other schemes and look-alike paths are not alarm links", () => {
  assert.equal(legacyRingingLink("https://example.com/alarm-ringing?alarmId=x"), null);
  assert.equal(legacyRingingLink("biblewake://alarm-ringing-x?alarmId=x"), null);
  assert.equal(legacyRingingLink("biblewake://me/alarm-ringing"), null);
  assert.equal(planIncomingLink("biblewake://nowhere", { layer: "app" }).kind, "home");
});

test("ordinary links open now when the app is open, and wait while a gate or the alarm is up", () => {
  assert.deepEqual(planIncomingLink("biblewake://memorize", { layer: "app" }), { kind: "open", href: "/memorize" });
  assert.deepEqual(planIncomingLink("biblewake://memorize", { layer: "gate", gate: "onboarding" }), { kind: "pending", href: "/memorize" });
  assert.deepEqual(planIncomingLink("biblewake://confess", { layer: "app" }), { kind: "open", href: "/confess" });
  // Links sent before navigation 2.0.0 (/learn) still open Memorize.
  assert.deepEqual(planIncomingLink("biblewake://learn", { layer: "app" }), { kind: "open", href: "/memorize" });
  assert.deepEqual(
    planIncomingLink("biblewake://learn/rooted-in-the-word/unit-01", { layer: "app" }),
    { kind: "open", href: "/memorize/rooted-in-the-word/unit-01" },
  );
  assert.deepEqual(
    planIncomingLink("biblewake://lesson/rooted-in-the-word/unit-01/jhn-3-16", { layer: "alarm", screen: "alarm.ringing" }),
    { kind: "pending", href: "/lesson/rooted-in-the-word/unit-01/jhn-3-16" },
  );
  assert.deepEqual(planIncomingLink(`biblewake://alarms/${ALARM_ID}`, { layer: "app" }), { kind: "open", href: `/alarms/${ALARM_ID}` });
});

test("dev builds: biblewake://dev/<screen> opens the development screens, and nothing else", () => {
  for (const screen of DEV_SCREENS) {
    assert.equal(devScreenPath(`biblewake://dev/${screen}`), `/dev/${screen}`);
    assert.equal(devScreenPath(`/dev/${screen}?x=1#y`), `/dev/${screen}`);
    assert.ok(fs.existsSync(new URL(`../app/dev/${screen}.tsx`, import.meta.url)), `app/dev/${screen}.tsx exists`);
  }
  for (const url of [
    "biblewake://dev",
    "biblewake://dev/unknown",
    "biblewake://dev/rive/extra",
    "https://example.com/dev/rive",
    `biblewake://alarm/ringing?alarmId=${ALARM_ID}&occurrenceId=${OCCURRENCE_ID}`,
    `biblewake://alarm-ringing?alarmId=${ALARM_ID}`,
    "biblewake://learn",
  ]) {
    assert.equal(devScreenPath(url), null, url);
  }
  // Only __DEV__ builds use it, and the screens themselves redirect Home outside __DEV__.
  const route = fs.readFileSync(new URL("../features/shell/deepLinks.ts", import.meta.url), "utf8");
  assert.match(route, /if \(__DEV__\) \{\s+const dev = devScreenPath\(url\);/);
  for (const screen of DEV_SCREENS) {
    assert.match(fs.readFileSync(new URL(`../app/dev/${screen}.tsx`, import.meta.url), "utf8"), /if \(!__DEV__\) return <Redirect href="\/" \/>/);
  }
});
