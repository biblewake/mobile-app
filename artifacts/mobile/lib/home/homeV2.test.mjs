// Home V2 (G3.5): today's rows, the Monday-first week, the next alarm's day.
import test from "node:test";
import assert from "node:assert/strict";

import { homeWeekDates, nextAlarmDay, nextHomeAlarm, todayRows } from "./homeV2.ts";

test("Home picks the nearest enabled alarm, including a repeat next week", () => {
  const now = new Date(2026, 11, 13, 8);
  const weekly = { enabled: true, hour: 7, minute: 15, isPM: false, days: [true, false, false, false, false, false, false] };
  const laterToday = { ...weekly, isPM: true };
  const disabled = { ...laterToday, enabled: false, hour: 6 };
  assert.equal(nextHomeAlarm([disabled], now), null);
  assert.equal(nextHomeAlarm([disabled, weekly], now), weekly);
  assert.equal(nextHomeAlarm([weekly, disabled, laterToday], now), laterToday);
});

test("no server state: no rows (loading or offline, never a guess)", () => {
  assert.equal(todayRows(null, null), null);
});

test("Figma's morning: Wake done, Memorize is the one next action, Confess pending", () => {
  const t = todayRows({ wake: true, memorize: false, confess: false }, null);
  assert.deepEqual(t.rows, [
    { pillar: "wake", state: "done" },
    { pillar: "memorize", state: "next" },
    { pillar: "confess", state: "pending" },
  ]);
  assert.equal(t.done, 1);
  assert.equal(t.count, 3);
});

test("Memorize done: Confess becomes next; Wake is never the on-demand next row", () => {
  assert.deepEqual(
    todayRows({ wake: false, memorize: true, confess: false }, null).rows.map((r) => r.state),
    ["pending", "done", "next"],
  );
  assert.deepEqual(todayRows({ wake: false, memorize: true, confess: true }, null).rows.map((r) => r.state), ["pending", "done", "done"]);
});

test("exactly one next row at most, and none when all done", () => {
  for (const wake of [true, false]) for (const memorize of [true, false]) for (const confess of [true, false]) {
    const t = todayRows({ wake, memorize, confess }, null);
    assert.ok(t.rows.filter((r) => r.state === "next").length <= 1);
  }
  assert.equal(todayRows({ wake: true, memorize: true, confess: true }, null).rows.filter((r) => r.state === "next").length, 0);
});

test("pillars the user didn't choose are hidden, and the count follows", () => {
  const t = todayRows({ wake: false, memorize: false, confess: true }, ["memorize", "confess"]);
  assert.deepEqual(t.rows, [
    { pillar: "memorize", state: "next" },
    { pillar: "confess", state: "done" },
  ]);
  assert.equal(t.count, 2);
  assert.equal(t.done, 1);
});

test("the week runs Monday to Sunday and contains today", () => {
  const thu = new Date(2026, 11, 10, 9); // Thursday 10 Dec 2026
  const week = homeWeekDates(thu);
  assert.equal(week.length, 7);
  assert.equal(week[0], "2026-12-07"); // Monday
  assert.equal(week[6], "2026-12-13"); // Sunday
  assert.ok(week.includes("2026-12-10"));
  const sun = new Date(2026, 11, 13, 9);
  assert.equal(homeWeekDates(sun)[0], "2026-12-07", "Sunday belongs to the week that started Monday");
});

test("next alarm: later today is 0, earlier today is tomorrow, and set days are honoured", () => {
  const thu7am = new Date(2026, 11, 10, 7, 0); // Thursday 07:00
  const weekdays = [false, true, true, true, true, true, false];
  assert.equal(nextAlarmDay({ hour: 9, minute: 0, isPM: false, days: weekdays }, thu7am), 0);
  assert.equal(nextAlarmDay({ hour: 6, minute: 30, isPM: false, days: weekdays }, thu7am), 1);
  const fri7am = new Date(2026, 11, 11, 7, 0); // Friday after 6:30 → Monday
  assert.equal(nextAlarmDay({ hour: 6, minute: 30, isPM: false, days: weekdays }, fri7am), 3);
  assert.equal(nextAlarmDay({ hour: 12, minute: 0, isPM: false, days: [] }, thu7am), 1, "12 AM is midnight: tomorrow");
  assert.equal(nextAlarmDay({ hour: 8, minute: 0, isPM: true, days: [false, false, false, false, false, false, false] }, thu7am), 0);
});
