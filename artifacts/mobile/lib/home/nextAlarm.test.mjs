// Home's next-alarm card reads the legacy 12-hour alarm record (BW-G2-03).
import test from "node:test";
import assert from "node:assert/strict";
import { formatAlarmTime, hour24 } from "../../features/home/nextAlarm.ts";

test("12-hour alarm times convert to 0-23 hours", () => {
  assert.equal(hour24({ hour: 12, isPM: false }), 0);
  assert.equal(hour24({ hour: 6, isPM: false }), 6);
  assert.equal(hour24({ hour: 12, isPM: true }), 12);
  assert.equal(hour24({ hour: 7, isPM: true }), 19);
});

test("alarm times are formatted in the user's language, not by string joining", () => {
  assert.match(formatAlarmTime({ hour: 6, minute: 5, isPM: false }, "en-US"), /^6:05\sAM$/);
  assert.equal(formatAlarmTime({ hour: 7, minute: 30, isPM: true }, "en-GB"), "19:30");
  // An unknown locale tag falls back instead of throwing.
  assert.ok(formatAlarmTime({ hour: 6, minute: 0, isPM: false }, "not a locale!").length > 0);
});
