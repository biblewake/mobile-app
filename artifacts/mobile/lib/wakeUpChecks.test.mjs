import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  normalizeWakeUpChecks, normalizeAlarmChecks, checksForAlarm,
  moveWakeUpCheck, restoredCheckCount, checkProgressKey, configuredWakeUpChecks,
  wakeUpCheckSettingsForSave,
} from "./wakeUpChecks.ts";
import { parsePhotoVerification } from "./devotionalVerification.ts";

test("mission configuration preserves order, removes duplicates, and excludes Object Hunt", () => {
  assert.deepEqual(normalizeWakeUpChecks(["devotional", "math", "typing", "math", "object-hunt", null]), ["devotional", "math", "typing"]);
  assert.deepEqual(normalizeWakeUpChecks(null), []);
});
test("normal alarms and legacy follow-ups never run supplemental missions", () => {
  assert.deepEqual(checksForAlarm({ alarmType: "normal", wakeUpCheckTypes: ["math"] }), []);
  assert.deepEqual(checksForAlarm({ alarmType: "verse", wakeUpCheckTypes: ["math"] }, true), []);
  assert.deepEqual(checksForAlarm({ alarmType: "verse", wakeUpCheckTypes: ["typing", "math"] }), ["typing", "math"]);
  assert.deepEqual(checksForAlarm({ wakeUpCheck: true }), []);
});
test("supplemental typing does not also schedule a separate ten-minute alarm", () => {
  const fresh = wakeUpCheckSettingsForSave(null, "verse", ["typing"]);
  assert.equal(fresh.wakeUpCheck, false);
  assert.deepEqual(checksForAlarm({ alarmType: "verse", ...fresh }), ["typing"]);
  assert.equal(normalizeAlarmChecks({ alarmType: "normal", wakeUpCheck: true }).wakeUpCheck, true);
  assert.equal(normalizeAlarmChecks({ alarmType: "verse", wakeUpCheck: true }).wakeUpCheck, true);
});
test("legacy backfilled typing does not become an immediate mission or lose its follow-up", () => {
  const legacy = { alarmType: "verse", wakeUpCheck: true, wakeUpCheckTypes: ["typing"], wakeUpChecksConfigured: false };
  assert.deepEqual(configuredWakeUpChecks(legacy), []);
  const loaded = normalizeAlarmChecks(legacy);
  assert.equal(loaded.wakeUpCheck, true);
  assert.deepEqual(checksForAlarm(loaded), []);
  const edited = { ...loaded, ...wakeUpCheckSettingsForSave(loaded, "verse", configuredWakeUpChecks(loaded)), name: "Renamed" };
  assert.equal(edited.wakeUpCheck, true);
  assert.deepEqual(checksForAlarm(edited), []);
  // An explicit new selection can coexist with the unchanged legacy follow-up.
  const selected = { ...loaded, ...wakeUpCheckSettingsForSave(loaded, "verse", ["typing", "math"]) };
  assert.equal(selected.wakeUpCheck, true);
  assert.deepEqual(checksForAlarm(selected), ["typing", "math"]);
});
test("explicit Typing remains an immediate mission even alongside a legacy follow-up", () => {
  assert.deepEqual(configuredWakeUpChecks({
    wakeUpCheck: true, wakeUpCheckTypes: ["typing"], wakeUpChecksConfigured: true,
  }), ["typing"]);
  assert.deepEqual(configuredWakeUpChecks({
    wakeUpCheck: true, wakeUpCheckTypes: ["math", "typing"],
  }), ["math", "typing"]);
});
test("editor uses the legacy-preserving serializer and both native schedulers still honor the follow-up flag", () => {
  const editor = readFileSync(new URL("../components/AlarmEditSheet.tsx", import.meta.url), "utf8");
  assert.match(editor, /\.\.\.wakeUpCheckSettingsForSave\(alarm, alarmType, selectedWakeUpChecks\)/);
  for (const filename of ["alarmScheduler.ts", "alarmKitScheduler.ts"]) {
    const source = readFileSync(new URL(filename, import.meta.url), "utf8");
    assert.match(source, /if \(alarm\.wakeUpCheck/);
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
test("ringing flow runs every selected check and suppresses intermediate alarm stops", () => {
  const runner = readFileSync(new URL("../app/alarm-ringing.tsx", import.meta.url), "utf8");
  assert.match(runner, /<WakeUpCheckFlow/);
  assert.match(runner, /completedWakeUpChecks=\{checks\}/);
  assert.match(runner, /checks\.length > 0\s*\? \(\) => \{\}\s*: stopAlarm/);
  assert.match(runner, /beginChallenge\.current\(\)/);
  const flow = readFileSync(new URL("../components/recital/WakeUpCheckFlow.tsx", import.meta.url), "utf8");
  assert.match(flow, /checks\.slice\(0, next\)/);
  assert.match(flow, /next === checks\.length/);
  assert.match(flow, /requireDone/);
});
