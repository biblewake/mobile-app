import test from "node:test";
import assert from "node:assert/strict";
import { ALARM_SOON_MINUTES, alarmMissed, countDone, dayPart, minutesUntil, planHome } from "./homeV3.ts";

const NONE = { wake: false, memorize: false, confess: false };
const ALL = ["wake", "memorize", "confess"];
/** Mid-morning, nothing done, three reviews due, tomorrow's alarm set, never chose a routine. */
const base = {
  active: false, done: NONE, chosen: null, due: 3, lessonAllowed: true, alarmInMinutes: 19 * 60,
  activeDays: 7, hour: 11, weekly: null, mastered: 12,
};
const plan = (over) => planHome({ ...base, ...over });
const summary = (over) => {
  const p = plan(over);
  return [p.title, p.primary, p.rows.join("+"), p.tile];
};

test("the eight Figma states", () => {
  const wake = { ...NONE, wake: true };
  const two = { ...NONE, wake: true, memorize: true };
  assert.deepEqual(summary({ hour: 6, alarmInMinutes: 2 }), ["start", "alarm", "memorize+confess", "library"], "H01");
  assert.deepEqual(summary({ hour: 6, active: true, done: wake }), ["today", "review", "wake+confess", "library"], "H02");
  assert.deepEqual(summary({ due: 0 }), ["makeTime", "lesson", "wake+confess", "library"], "H03");
  assert.deepEqual(summary({ hour: 16, active: true, done: two, due: 0 }), ["speak", "confess", "wake+memorize", "nextAlarm"], "H04");
  assert.deepEqual(summary({ hour: 9, active: true, done: two, due: 0 }), ["counted", "success", ALL.join("+"), null], "H05");
  assert.deepEqual(summary({ hour: 20 }), ["stillTime", "confess", "wake+memorize", "nextAlarm"], "H06");
  assert.deepEqual(summary({ hour: 21, active: true, done: { wake: true, memorize: true, confess: true }, due: 0 }),
    ["rest", "success", ALL.join("+"), null], "H07");
  assert.deepEqual(summary({ hour: 8, active: true, done: { ...NONE, memorize: true }, due: 0, activeDays: 1, alarmInMinutes: null, mastered: 0 }),
    ["build", "setAlarm", "memorize+confess", null], "H08");
});

test("a day that counts is finished in the evening, whatever is left", () => {
  for (const hour of [18, 21, 23]) {
    const p = plan({ hour, active: true, done: { ...NONE, wake: true }, due: 6, chosen: ALL });
    assert.equal(p.primary, "success");
    assert.equal(p.title, "rest");
    assert.ok(p.alarmLine);
  }
});

test("an alarm leads only when it is about to ring and today doesn't count", () => {
  assert.equal(plan({ alarmInMinutes: ALARM_SOON_MINUTES }).primary, "alarm");
  assert.equal(plan({ alarmInMinutes: ALARM_SOON_MINUTES + 1 }).primary, "review");
  assert.equal(plan({ alarmInMinutes: 5, active: true, done: { ...NONE, confess: true } }).primary, "review");
  assert.equal(plan({ alarmInMinutes: 5, chosen: ["memorize"] }).primary, "review");
});

test("no lesson when the planner holds it back, and unknown reviews never lead", () => {
  assert.equal(plan({ due: 0, lessonAllowed: false }).primary, "confess");
  assert.equal(plan({ due: 9, lessonAllowed: false }).primary, "review");
  assert.equal(plan({ due: null, lessonAllowed: false }).primary, "confess");
  assert.equal(plan({ due: 5, active: true, done: { ...NONE, memorize: true } }).primary, "success", "one review session is enough");
});

test("chosen activities come first, but there is always something to do", () => {
  assert.equal(plan({ chosen: ["confess"] }).primary, "confess");
  assert.deepEqual(plan({ chosen: ["confess"] }).rows, []);
  assert.equal(plan({ chosen: ["memorize"], hour: 20 }).primary, "review");
  const wakeOnly = plan({ chosen: ["wake"] });
  assert.equal(wakeOnly.primary, "review", "after a missed alarm, practice is still offered");
  assert.deepEqual(wakeOnly.rows, ["wake"]);
  assert.equal(plan({ chosen: ["wake"], active: true, done: { ...NONE, wake: true } }).primary, "success", "waking with Scripture finishes the day");
  assert.equal(plan({ chosen: [] }).rows.length, 2, "an empty choice is no choice");
});

test("the tracker is only for someone who chose all three", () => {
  assert.equal(plan({}).tracker, null);
  assert.equal(plan({ chosen: ["wake", "memorize"] }).tracker, null);
  assert.deepEqual(plan({ chosen: ALL, active: true, done: { ...NONE, wake: true } }).tracker, { done: 1, count: 3 });
});

test("the card under the rows", () => {
  assert.equal(plan({ alarmInMinutes: null }).tile, "setAlarm", "without an alarm, setup is the second action");
  assert.equal(plan({ alarmInMinutes: null }).primary, "review", "and never the first one before Scripture");
  assert.equal(plan({ alarmInMinutes: null, chosen: ["memorize"], mastered: 0 }).tile, null);
  assert.equal(plan({ weekly: { goal: 3, mastered: 1 } }).tile, "weeklyGoal");
  assert.equal(plan({ mastered: 0 }).tile, "nextAlarm");
  assert.equal(plan({ mastered: null, alarmInMinutes: undefined }).tile, null, "nothing is guessed while loading");
  assert.equal(plan({ alarmInMinutes: undefined }).alarmLine, false);
  const finished = plan({ chosen: ["memorize"], active: true, done: { ...NONE, memorize: true }, alarmInMinutes: null });
  assert.deepEqual([finished.tile, finished.alarmLine], ["library", false], "a finished day without an alarm");
});

test("the setup card is for the first day only", () => {
  const day = { active: true, done: { ...NONE, confess: true }, alarmInMinutes: null, due: 0 };
  assert.equal(plan({ ...day, activeDays: 1 }).primary, "setAlarm");
  assert.equal(plan({ ...day, activeDays: 2 }).primary, "success");
  assert.equal(plan({ ...day, activeDays: 1, chosen: ["confess"] }).primary, "success");
  assert.equal(plan({ ...day, activeDays: 1, alarmInMinutes: undefined }).primary, "success", "alarms not loaded");
});

test("parts of the day", () => {
  assert.deepEqual([0, 4, 11, 12, 17, 18, 23].map(dayPart), ["morning", "morning", "morning", "afternoon", "afternoon", "evening", "evening"]);
});

test("missed comes only from the server's record of today's alarm", () => {
  const dateOf = (d) => d.toISOString().slice(0, 10);
  const at = (day, outcome) => ({ scheduled_for: `${day}T12:30:00Z`, outcome });
  assert.equal(alarmMissed([], "2026-12-24", dateOf), false);
  assert.equal(alarmMissed([at("2026-12-23", "missed")], "2026-12-24", dateOf), false);
  assert.equal(alarmMissed([at("2026-12-24", "stopped_without_recital")], "2026-12-24", dateOf), true);
  assert.equal(alarmMissed([at("2026-12-24", "missed"), at("2026-12-24", "declared")], "2026-12-24", dateOf), false);
});

test("today's completed activities; repeating a confession counts once", () => {
  const row = (activity_type, passage_path = "a") => ({ activity_type, passage_path });
  assert.deepEqual(countDone([row("review"), row("review", "b"), row("lesson"), row("confession"), row("confession"), row("confession", "b"), row("alarm_recital")]),
    { lessons: 1, reviews: 2, confessions: 2 });
});

test("minutes until the alarm, today, tomorrow and on its own weekday", () => {
  const now = new Date(2026, 11, 24, 6, 0); // a Thursday
  const at = (hour, minute, days = Array(7).fill(false)) => ({ hour, minute, isPM: false, days });
  assert.equal(minutesUntil(at(6, 30), now), 30);
  assert.equal(minutesUntil(at(5, 30), now), 23 * 60 + 30);
  assert.equal(minutesUntil(at(12, 15), now), 18 * 60 + 15, "12:15 AM");
  assert.equal(minutesUntil(at(6, 0, [false, false, false, false, false, false, true]), now), 2 * 1440);
});
