import { test } from "node:test";
import assert from "node:assert/strict";
import { toggleGoal, safeStreak } from "./goals.ts";
import { todayRows } from "./homeV2.ts";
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
