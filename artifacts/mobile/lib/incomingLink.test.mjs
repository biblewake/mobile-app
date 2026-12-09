// SAFETY-CRITICAL: how an alarm opens (BW-G2-03, review on #37). Every URL an
// installed or coming build emits for a ringing alarm must reach the ringing
// screen with the alarm session started, and the alarm layer must then
// outrank every gate.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { resolveRootLayer } from "./contracts/navigation.ts";
import { LEGACY_RINGING_PATH, legacyRingingLink, planIncomingLink } from "./incomingLink.ts";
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

/** The exact URL AlarmService opens in the installed Android builds. */
function kotlinUrl(alarmId, type) {
  // Mirrors withBootReceiver.js: Uri.encode(alarmId), Uri.encode(type), nativeOccurrence=true.
  return `biblewake://alarm-ringing?alarmId=${encodeURIComponent(alarmId)}&type=${encodeURIComponent(type)}&nativeOccurrence=true`;
}

function assertAlarmOnTop(plan, label) {
  assert.equal(plan.kind, "alarm", `${label}: must start the alarm session`);
  assert.ok(plan.href.startsWith(`${LEGACY_RINGING_PATH}?`), `${label}: must open the ringing screen, got ${plan.href}`);
  // With the session started, the alarm layer outranks every access state.
  for (const access of ACCESS) {
    for (const currentRoute of ["(tabs)", "onboarding", "paywall", "alarm-ringing", undefined]) {
      const gate = planRootGate({ decision: resolveRootLayer({ alarmFlow: "ringing", access }), currentRoute });
      assert.deepEqual(gate, { showAlarm: true, redirect: null, overlay: "none" }, `${label}: ${access} at ${currentRoute}`);
    }
  }
}

test("the installed builds still emit the legacy alarm URL this test covers", () => {
  const plugin = fs.readFileSync(new URL("../plugins/withBootReceiver.js", import.meta.url), "utf8");
  assert.match(
    plugin,
    /"biblewake:\/\/alarm-ringing\?alarmId=" \+ android\.net\.Uri\.encode\(alarmId\) \+ "&type=" \+ android\.net\.Uri\.encode\(type\) \+ "&nativeOccurrence=true"/,
    "if AlarmService's URL changes, update kotlinUrl() and these tests in the same pull request",
  );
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
        assert.equal(plan.href, `${LEGACY_RINGING_PATH}?${url.split("?")[1]}`);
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
  assert.deepEqual(planIncomingLink("biblewake://learn", { layer: "app" }), { kind: "open", href: "/learn" });
  assert.deepEqual(planIncomingLink("biblewake://learn", { layer: "gate", gate: "onboarding" }), { kind: "pending", href: "/learn" });
  assert.deepEqual(
    planIncomingLink("biblewake://lesson/rooted-in-the-word/unit-01/jhn-3-16", { layer: "alarm", screen: "alarm.ringing" }),
    { kind: "pending", href: "/lesson/rooted-in-the-word/unit-01/jhn-3-16" },
  );
  assert.deepEqual(planIncomingLink(`biblewake://alarms/${ALARM_ID}`, { layer: "app" }), { kind: "open", href: `/alarms/${ALARM_ID}` });
});
