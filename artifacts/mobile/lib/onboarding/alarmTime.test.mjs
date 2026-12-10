// The onboarding alarm's time steppers (BW-G2-07).
import test from "node:test";
import assert from "node:assert/strict";

import { shiftAlarmTime } from "./alarmTime.ts";

test("an hour later stays in the morning", () => {
  assert.deepEqual(shiftAlarmTime({ hour: 6, minute: 30, isPM: false }, 60), { hour: 7, minute: 30, isPM: false });
});

test("11 AM plus an hour is 12 PM (noon)", () => {
  assert.deepEqual(shiftAlarmTime({ hour: 11, minute: 0, isPM: false }, 60), { hour: 12, minute: 0, isPM: true });
});

test("12 AM (midnight) minus five minutes wraps to 11:55 PM", () => {
  assert.deepEqual(shiftAlarmTime({ hour: 12, minute: 0, isPM: false }, -5), { hour: 11, minute: 55, isPM: true });
});

test("11:55 PM plus five minutes wraps to 12:00 AM", () => {
  assert.deepEqual(shiftAlarmTime({ hour: 11, minute: 55, isPM: true }, 5), { hour: 12, minute: 0, isPM: false });
});

test("minutes carry into the hour", () => {
  assert.deepEqual(shiftAlarmTime({ hour: 6, minute: 58, isPM: false }, 5), { hour: 7, minute: 3, isPM: false });
});

test("hour always stays in 1-12", () => {
  let t = { hour: 1, minute: 0, isPM: false };
  for (let i = 0; i < 48; i++) {
    t = shiftAlarmTime(t, 30);
    assert.ok(t.hour >= 1 && t.hour <= 12, JSON.stringify(t));
    assert.ok(t.minute >= 0 && t.minute <= 59);
  }
  assert.deepEqual(t, { hour: 1, minute: 0, isPM: false });
});
