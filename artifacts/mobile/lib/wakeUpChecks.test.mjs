import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  normalizeWakeUpChecks, normalizeAlarmChecks, checksForAlarm,
  moveWakeUpCheck, restoredCheckCount, checkProgressKey, configuredWakeUpChecks,
  wakeUpCheckSettingsForSave,
  wakeUpCheckRowSettings, isRetiredAlarmEvent,
} from "./wakeUpChecks.ts";
import { parsePhotoVerification } from "./devotionalVerification.ts";

test("mission configuration preserves order, removes duplicates, and excludes Object Hunt", () => {
  assert.deepEqual(normalizeWakeUpChecks(["devotional", "math", "typing", "math", "object-hunt", null]), ["devotional", "math", "typing"]);
  assert.deepEqual(normalizeWakeUpChecks(null), []);
});
test("normal alarms do not run supplemental missions", () => {
  assert.deepEqual(checksForAlarm({ alarmType: "normal", wakeUpCheckTypes: ["math"] }), []);
  assert.deepEqual(checksForAlarm({ alarmType: "verse", wakeUpCheckTypes: ["typing", "math"] }), ["typing", "math"]);
  assert.deepEqual(checksForAlarm({ wakeUpCheck: true }), []);
});
test("supplemental typing does not also schedule a separate ten-minute alarm", () => {
  const fresh = wakeUpCheckSettingsForSave("verse", ["typing"]);
  assert.equal("wakeUpCheck" in fresh, false);
  assert.deepEqual(checksForAlarm({ alarmType: "verse", ...fresh }), ["typing"]);
  assert.equal("wakeUpCheck" in normalizeAlarmChecks({ alarmType: "normal", wakeUpCheck: true }), false);
  assert.equal("wakeUpCheck" in normalizeAlarmChecks({ alarmType: "verse", wakeUpCheck: true }), false);
});
test("legacy-only settings are removed without creating an immediate Typing mission", () => {
  const legacy = { alarmType: "verse", wakeUpCheck: true, wakeUpCheckTypes: ["typing"], wakeUpChecksConfigured: false };
  assert.deepEqual(configuredWakeUpChecks(legacy), []);
  const loaded = normalizeAlarmChecks(legacy);
  assert.equal("wakeUpCheck" in loaded, false);
  assert.deepEqual(checksForAlarm(loaded), []);
  const edited = { ...loaded, ...wakeUpCheckSettingsForSave("verse", configuredWakeUpChecks(loaded)), name: "Renamed" };
  assert.equal("wakeUpCheck" in edited, false);
  assert.deepEqual(checksForAlarm(edited), []);
  const selected = { ...loaded, ...wakeUpCheckSettingsForSave("verse", ["typing", "math"]) };
  assert.equal("wakeUpCheck" in selected, false);
  assert.deepEqual(checksForAlarm(selected), ["typing", "math"]);
});
test("explicit Typing remains immediate when the historical flag was also enabled", () => {
  assert.deepEqual(configuredWakeUpChecks({
    wakeUpCheck: true, wakeUpCheckTypes: ["typing"], wakeUpChecksConfigured: true,
  }), ["typing"]);
  assert.deepEqual(configuredWakeUpChecks({
    wakeUpCheck: true, wakeUpCheckTypes: ["math", "typing"],
  }), ["math", "typing"]);
});
test("editor and native schedulers cannot enable the retired follow-up", () => {
  const editor = readFileSync(new URL("../components/AlarmEditSheet.tsx", import.meta.url), "utf8");
  assert.match(editor, /\.\.\.wakeUpCheckSettingsForSave\(alarmType, selectedWakeUpChecks\)/);
  for (const filename of ["alarmScheduler.ts", "alarmKitScheduler.ts"]) {
    const source = readFileSync(new URL(filename, import.meta.url), "utf8");
    assert.doesNotMatch(source, /if \(alarm\.wakeUpCheck/);
  }
});
test("guest-to-account saves preserve each immediate configuration and always disable the retired flag", () => {
  const cases = [
    [{ alarmType: "verse", wakeUpCheck: false, wakeUpCheckTypes: ["typing"], wakeUpChecksConfigured: true }, ["typing"]],
    [{ alarmType: "verse", wakeUpCheck: true, wakeUpCheckTypes: [] }, []],
    [{ alarmType: "verse", wakeUpCheck: true, wakeUpCheckTypes: ["typing"], wakeUpChecksConfigured: true }, ["typing"]],
    [{ alarmType: "verse", wakeUpCheck: true, wakeUpCheckTypes: ["devotional", "math", "typing"], wakeUpChecksConfigured: true }, ["devotional", "math", "typing"]],
    [{ alarmType: "verse", wakeUpCheck: true, wakeUpCheckTypes: ["typing"], wakeUpChecksConfigured: false }, []],
    [{ alarmType: "normal", wakeUpCheck: true, wakeUpCheckTypes: ["math"] }, []],
  ];
  for (const [alarm, expected] of cases) {
    assert.deepEqual(wakeUpCheckRowSettings(alarm), {
      wake_up_check: false, wake_up_check_types: expected, wake_up_checks_configured: true,
    });
  }
  const auth = readFileSync(new URL("../context/AuthContext.tsx", import.meta.url), "utf8");
  assert.match(auth, /\.\.\.wakeUpCheckRowSettings\(a\)/);
  assert.doesNotMatch(auth, /wakeUpCheckTypes\?\.includes\("typing"\)/);
});
test("stale notification and deep-link deliveries are classified only as retired events", () => {
  for (const event of [{ type: "wakeup" }, { alarmId: "abc_wakeup" }, { alarmId: "abc:123:wakeup" }]) {
    assert.equal(isRetiredAlarmEvent(event), true);
  }
  for (const event of [{}, { type: "verse", alarmId: "abc" }, { alarmId: "wakeup-normal-name" }]) {
    assert.equal(isRetiredAlarmEvent(event), false);
  }
});
test("reordering moves only the requested mission and protects array boundaries", () => {
  const original = ["typing", "math", "devotional"];
  assert.deepEqual(moveWakeUpCheck(original, 2, -1), ["typing", "devotional", "math"]);
  assert.deepEqual(moveWakeUpCheck(original, 0, -1), original);
  assert.deepEqual(original, ["typing", "math", "devotional"]);
});
test("interruption recovery accepts only a recent exact ordered prefix", () => {
  const checks = ["typing", "math", "devotional"];
  const saved = { checks, completed: ["typing", "math"], updatedAt: 100 };
  assert.equal(restoredCheckCount(saved, checks, 200), 2);
  assert.equal(restoredCheckCount({ ...saved, completed: checks }, checks, 200), 3);
  assert.equal(restoredCheckCount({ ...saved, completed: ["math"] }, checks, 200), 0);
  assert.equal(restoredCheckCount({ ...saved, checks: [...checks].reverse() }, checks, 200), 0);
  assert.equal(restoredCheckCount(saved, checks, 7 * 3600000), 0);
  assert.equal(restoredCheckCount(saved, checks, 50), 0);
  for (const raw of [null, {}, "bad", { checks, completed: ["object-hunt"] }]) {
    assert.equal(restoredCheckCount(raw, checks, 200), 0);
  }
});
test("progress is isolated by account, alarm, day, and test runs", () => {
  const date = new Date(2026, 9, 18, 7);
  const key = checkProgressKey("one", "alarm", date, false);
  assert.notEqual(checkProgressKey("two", "alarm", date, false), key);
  assert.notEqual(checkProgressKey("one", "other", date, false), key);
  assert.notEqual(checkProgressKey("one", "alarm", new Date(2026, 9, 19), false), key);
  assert.notEqual(checkProgressKey("one", "alarm", date, true), key);
});
test("only an explicit successful server result accepts a photo", () => {
  assert.equal(parsePhotoVerification({ status: "accepted", message: "ok" }).status, "accepted");
  assert.equal(parsePhotoVerification({ status: "rejected", message: "retake" }).status, "rejected");
  for (const value of [null, {}, { accepted: true }, { status: "accepted" }, { status: "unavailable", message: "retry" }]) {
    assert.equal(parsePhotoVerification(value).status, "unavailable");
  }
  assert.equal(parsePhotoVerification({ status: "accepted", message: "ok" }, false).status, "unavailable");
});
test("ringing flow runs every selected check and retains the verse recording pause", () => {
  const runner = readFileSync(new URL("../app/alarm/ringing.tsx", import.meta.url), "utf8");
  assert.match(runner, /<WakeUpCheckFlow/);
  assert.match(runner, /completedWakeUpChecks=\{checks\}/);
  assert.match(runner, /onAlarmStop=\{stopAlarm\}/);
  assert.doesNotMatch(runner, /keepAlarmRinging/);
  assert.match(runner, /beginChallenge\.current\(\)/);
  const flow = readFileSync(new URL("../components/recital/WakeUpCheckFlow.tsx", import.meta.url), "utf8");
  assert.match(flow, /checks\.slice\(0, next\)/);
  assert.match(flow, /next === checks\.length/);
  assert.match(flow, /requireDone/);
});
