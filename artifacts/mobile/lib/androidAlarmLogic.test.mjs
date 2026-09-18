import test from "node:test";
import assert from "node:assert/strict";
import {
  assertAndroidSchedulingCapabilities,
  claimCompletionOnce,
  consumeOneTimeAlarm,
  findAlarmByRequestedId,
  nextWeeklyAlarmDate,
  resolveAndroidSoundName,
  shouldConsumeOneTimeAlarm,
  to24Hour,
} from "./androidAlarmLogic.ts";

test("converts noon and midnight correctly", () => {
  assert.equal(to24Hour(12, false), 0);
  assert.equal(to24Hour(12, true), 12);
  assert.equal(to24Hour(7, true), 19);
});

test("selects the next local weekday and rolls past today's elapsed time", () => {
  const mondayMorning = new Date(2026, 8, 14, 8, 30);
  const mondayOnly = [false, true, false, false, false, false, false];
  const next = nextWeeklyAlarmDate(8, 0, mondayOnly, mondayMorning);
  assert.equal(next.getDay(), 1);
  assert.equal(next.getDate(), 21);
  assert.equal(next.getHours(), 8);
});

test("resolves selected bundled sound names", () => {
  assert.equal(resolveAndroidSoundName("noisy_fire_fire"), "fire_fire.mp3");
  assert.equal(resolveAndroidSoundName("calm_daybreak"), "daybreak.mp3");
  assert.equal(resolveAndroidSoundName(), "chirps.mp3");
});

test("fails explicitly for unavailable exact alarms and denied notifications", () => {
  assert.throws(
    () => assertAndroidSchedulingCapabilities({
      nativeSchedulerAvailable: true,
      exactAlarmCapable: false,
      notificationsGranted: true,
    }),
    /exact alarm capability/
  );
  assert.throws(
    () => assertAndroidSchedulingCapabilities({
      nativeSchedulerAvailable: true,
      exactAlarmCapable: true,
      notificationsGranted: false,
    }),
    /notification permission/
  );
});

test("fails explicitly when the native scheduler is missing", () => {
  assert.throws(
    () => assertAndroidSchedulingCapabilities({
      nativeSchedulerAvailable: false,
      exactAlarmCapable: true,
      notificationsGranted: true,
    }),
    /scheduler is unavailable/
  );
});

test("cold-launch identity never falls back to another alarm", () => {
  const alarms = [{ id: "first" }, { id: "requested" }];
  assert.equal(findAlarmByRequestedId(alarms, "requested")?.id, "requested");
  assert.equal(findAlarmByRequestedId(alarms, "missing"), null);
  assert.equal(findAlarmByRequestedId(alarms), null);
});

test("challenge completion can be claimed only once", () => {
  const ref = { current: false };
  assert.equal(claimCompletionOnce(ref), true);
  assert.equal(claimCompletionOnce(ref), false);
});

test("a fired one-time alarm becomes disabled without changing repeats", () => {
  const oneTime = { id: "once", scheduleType: "one-time", enabled: true };
  const repeat = { id: "repeat", scheduleType: "scheduled", enabled: true };
  assert.equal(consumeOneTimeAlarm(oneTime).enabled, false);
  assert.equal(consumeOneTimeAlarm(repeat), repeat);
});

test("preview mode never consumes the persisted one-time alarm", () => {
  assert.equal(shouldConsumeOneTimeAlarm({
    scheduleType: "one-time",
    isTest: true,
    isNativeOccurrence: false,
  }), false);
  assert.equal(shouldConsumeOneTimeAlarm({
    scheduleType: "one-time",
    isTest: false,
    isNativeOccurrence: true,
  }), true);
});