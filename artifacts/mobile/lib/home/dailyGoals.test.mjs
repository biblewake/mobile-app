import { test } from "node:test";
import assert from "node:assert/strict";
import { toggleGoal, safeStreak } from "./goals.ts";
import { hasScriptureAlarmToday, todayRows } from "./homeV2.ts";
import { screenById } from "../contracts/navigation.ts";
test("goals editor keeps canonical order and changes no server flags", () => {
  const chosen = Object.freeze(["confess"]);
  const next = toggleGoal(chosen, "wake");
  assert.deepEqual(next, ["wake", "confess"]);
  assert.deepEqual(toggleGoal(chosen, "confess"), []);
  assert.equal(todayRows(null, next), null);
  assert.equal(todayRows({ wake: false, memorize: true, confess: false }, next).done, 0);
});
test("only a qualifying day reported for today shows a safe streak", () => {
  const streak = { current: 7, lastActiveLocalDate: "2026-12-10" };
  assert.equal(safeStreak("2026-12-11", streak), null);
  assert.equal(safeStreak("2026-12-10", streak), 7);
  assert.equal(safeStreak("2026-12-10", { ...streak, current: 0 }), null);
});
test("Home and Me use the same goals route", () => assert.equal(screenById("me.goals").path, "/me/goals"));

test("unscheduled Wake stays available without counting against the daily goal", () => {
  const date = "2026-12-14";
  const a = { enabled: true, alarmType: "verse", days: [false, true, false, false, false, false, false] };
  assert.equal(hasScriptureAlarmToday([a], date), true);
  assert.equal(hasScriptureAlarmToday([a], "2026-12-15"), false);
  assert.equal(hasScriptureAlarmToday([{ ...a, alarmType: "normal" }], date), false);
  assert.equal(hasScriptureAlarmToday([{ ...a, enabled: false }], date), false);
  const flags = { wake: false, memorize: true, confess: true };
  const all = todayRows(flags, null, false);
  assert.equal(all.count, 2);
  assert.equal(all.done, 2);
  assert.equal(all.rows[0].pillar, "wake");
  assert.equal(todayRows(flags, ["wake"], false).count, 0);
  assert.equal(todayRows({ ...flags, wake: true }, null, false).count, 3);
});
