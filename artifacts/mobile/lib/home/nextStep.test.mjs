// Home's Next Step priority (BW-G2-07, DESIGN_DIRECTION §4.1, playbook Home priority).
import test from "node:test";
import assert from "node:assert/strict";

import { EVENING_START_HOUR, chooseNextStep, scriptureDoneToday } from "./nextStep.ts";

const base = {
  alarmPermissionIssue: false,
  wantsWake: true,
  wantsConfess: true,
  hasAlarm: true,
  scriptureDoneToday: true,
  confessedToday: true,
  flight: null,
  localHour: 10,
};
const kind = (patch) => chooseNextStep({ ...base, ...patch }).kind;

test("a permission problem that would stop an alarm comes first", () => {
  assert.equal(kind({ alarmPermissionIssue: true, scriptureDoneToday: false, flight: "back" }), "fixAlarmPermission");
});

test("a permission problem with no alarm set isn't a safety issue", () => {
  assert.equal(kind({ alarmPermissionIssue: true, hasAlarm: false, wantsWake: false }), "keepGoing");
});

test("alarm setup only when the user asked for Wake", () => {
  assert.equal(kind({ hasAlarm: false, scriptureDoneToday: false }), "setAlarm");
  assert.equal(kind({ hasAlarm: false, wantsWake: false, scriptureDoneToday: false }), "todayPassage");
});

test("today's Scripture comes before the dove, and unknown counts as not done", () => {
  assert.equal(kind({ scriptureDoneToday: false, flight: "back" }), "todayPassage");
  assert.equal(kind({ scriptureDoneToday: null, flight: "ready" }), "todayPassage");
});

test("with Scripture done: a returned dove, then a ready flight", () => {
  assert.equal(kind({ flight: "back" }), "flightBack");
  assert.equal(kind({ flight: "ready" }), "flightReady");
  for (const flight of ["building", "inFlight", "flownToday", null]) {
    assert.equal(kind({ flight }), "keepGoing", String(flight));
  }
});

test("the evening check starts at EVENING_START_HOUR and needs an alarm", () => {
  assert.equal(kind({ localHour: EVENING_START_HOUR - 1 }), "keepGoing");
  assert.equal(kind({ localHour: EVENING_START_HOUR }), "eveningCheck");
  assert.equal(kind({ localHour: 23, hasAlarm: false, wantsWake: false }), "keepGoing");
  assert.equal(kind({ localHour: 22, flight: "ready" }), "flightReady");
});

test("scriptureDoneToday reads the server streak", () => {
  assert.equal(scriptureDoneToday(null), null);
  assert.equal(scriptureDoneToday({ lastActiveLocalDate: null, asOfLocalDate: "2026-12-09" }), false);
  assert.equal(scriptureDoneToday({ lastActiveLocalDate: "2026-12-08", asOfLocalDate: "2026-12-09" }), false);
  assert.equal(scriptureDoneToday({ lastActiveLocalDate: "2026-12-09", asOfLocalDate: "2026-12-09" }), true);
});

test("Confess users who haven't confessed: today's confession, after today's passage", () => {
  assert.equal(kind({ confessedToday: false }), "confessToday");
  // Today's passage still comes first when no Scripture is done yet.
  assert.equal(kind({ scriptureDoneToday: false, confessedToday: false }), "todayPassage");
  assert.equal(kind({ scriptureDoneToday: null, confessedToday: false }), "todayPassage");
});

test("the confession comes before the dove and the evening check", () => {
  assert.equal(kind({ confessedToday: false, flight: "back" }), "confessToday");
  assert.equal(kind({ confessedToday: false, flight: "ready" }), "confessToday");
  assert.equal(kind({ confessedToday: false, localHour: 21 }), "confessToday");
});

test("safety and alarm setup still come before the confession", () => {
  assert.equal(kind({ confessedToday: false, alarmPermissionIssue: true }), "fixAlarmPermission");
  assert.equal(kind({ confessedToday: false, hasAlarm: false }), "setAlarm");
});

test("no confession step for users who didn't choose Confess, or once confessed", () => {
  assert.equal(kind({ confessedToday: false, wantsConfess: false }), "keepGoing");
  assert.equal(kind({ confessedToday: true }), "keepGoing");
  assert.equal(kind({ confessedToday: true, flight: "ready" }), "flightReady");
});

test("an unknown confession state never suggests one", () => {
  assert.equal(kind({ confessedToday: null }), "keepGoing");
  assert.equal(kind({ confessedToday: null, flight: "back" }), "flightBack");
});
