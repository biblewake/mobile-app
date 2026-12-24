import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { access, alarmCheckup } from "./checkup.ts";

const alarm = { id: "a", enabled: true, hour: 7, minute: 0, isPM: false, days: Array(7).fill(true) };
const occurrence = { alarmId: "a", kind: "scheduled", state: "pending", scheduledForUtc: "2026-11-01T07:00:00Z" };
const base = {
  alarms: [alarm],
  platform: "android",
  bridge: "android-contract",
  scheduled: [occurrence],
  now: Date.parse("2026-11-01T06:30:00Z"),
  permissions: { scheduleAlarms: "granted", notifications: "granted", fullScreenIntent: "granted" },
};
const check = (over) => alarmCheckup({ ...base, ...over });
test("permissions are passive, missing results are unknown", () => {
  for (const status of [undefined, null, "not-applicable", "undetermined", "not-determined"])
    assert.equal(access(status), "unknown");
  assert.equal(access("restricted"), "blocked");
  assert.equal(check({ permissions: null }).permission, "unknown");
  for (const key of Object.keys(base.permissions)) {
    const actual = check({ permissions: { ...base.permissions, [key]: "denied" } });
    assert.equal(actual.blocked, true);
    assert.equal(actual.schedule, "unconfirmed");
  }
});
test("only a matching live native occurrence confirms the next alarm", () => {
  assert.equal(check({}).schedule, "scheduled");
  assert.equal(check({ scheduled: null }).schedule, "unknown");
  assert.equal(check({ bridge: "android-legacy" }).schedule, "unknown");
  assert.equal(check({ scheduled: [] }).schedule, "unconfirmed");
  for (const change of [
    { alarmId: "other" },
    { kind: "test" },
    { state: "stopped" },
    { scheduledForUtc: "2025-01-01T00:00:00Z" },
  ])
    assert.equal(check({ scheduled: [{ ...occurrence, ...change }] }).schedule, "unconfirmed");
  assert.equal(check({ configureError: true }).schedule, "unconfirmed");
  assert.equal(check({ alarms: [] }).schedule, "off");
  assert.equal(check({ alarms: [{ ...alarm, enabled: false }] }).schedule, "off");
  assert.equal(check({ fetchError: true }).schedule, "readFailed");
});
test("test action requires a known alarm on a supported phone", () => {
  assert.equal(check({}).testId, "a");
  for (const input of [
    { alarms: [] },
    { fetchError: true },
    { platform: "web" },
    { bridge: null },
    { platform: "ios", bridge: "unavailable" },
  ])
    assert.equal(check(input).testId, undefined);
  // An iPhone alarm the schedule doesn't have is unconfirmed, whatever its id looks like.
  assert.equal(check({ platform: "ios", bridge: "ios-alarmkit", scheduled: [] }).schedule, "unconfirmed");
});
test("checkup reads permissions without prompts and uses an unrewarded test route", () => {
  const source = readFileSync(new URL("../../features/alarms/AlarmHelp.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /requestPermission|requestCameraPermissions|requestRecordingPermissions|\.schedule\(/);
  assert.match(source, /isTest:\s*"true"/);
  assert.match(source, /fromHelp:\s*"1"/);
  assert.match(source, /nativeAlarm.getRinging\(\)/);
});
