import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WEEKLY_VERSE_GOALS } from "../contracts/reward-settlement.ts";
import { goalToRestore, isWeeklyVerseGoal, readWeeklyGoal } from "./weeklyGoal.ts";

const good = { goal: 3, masteredThisWeek: 1, weekStart: "2026-11-09" };

test("reads what the server sends, including no goal chosen and more than the goal", () => {
  assert.deepEqual(readWeeklyGoal(good), good);
  assert.deepEqual(readWeeklyGoal({ ...good, goal: null }), { ...good, goal: null });
  assert.equal(readWeeklyGoal({ ...good, goal: 1, masteredThisWeek: 4 }).masteredThisWeek, 4);
});

test("a server without the migration, or an unknown shape, hides the goal", () => {
  for (const value of [undefined, null, "3", {}, { ...good, goal: 2 }, { ...good, goal: undefined },
    { ...good, masteredThisWeek: -1 }, { ...good, masteredThisWeek: "1" }, { ...good, weekStart: "Monday" }]) {
    assert.equal(readWeeklyGoal(value), null, JSON.stringify(value));
  }
});

test("only 1, 3, 5 and 7, the same choices the database allows", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, "3", null].filter(isWeeklyVerseGoal), [1, 3, 5, 7]);
  const sql = readFileSync(new URL("../../supabase/migrations/028_weekly_verse_goal.sql", import.meta.url), "utf8");
  const lists = [...sql.matchAll(/(?:weekly_verse_goal|chosen not) in \(([\d, ]+)\)/g)].map((m) => m[1].split(",").map(Number));
  assert.equal(lists.length, 2);
  for (const list of lists) assert.deepEqual(list, [...WEEKLY_VERSE_GOALS]);
});

test("a goal kept since onboarding is saved once, for the right account, and never over a newer one", () => {
  const none = { ...good, goal: null };
  assert.equal(goalToRestore({ goal: 5, userId: "a" }, "a", none), 5);
  assert.equal(goalToRestore({ goal: 5, userId: null }, "a", none), 5);
  assert.equal(goalToRestore({ goal: 5, userId: "b" }, "a", none), "drop");
  assert.equal(goalToRestore({ goal: 5, userId: "a" }, "a", good), "drop");
  assert.equal(goalToRestore({ goal: 5, userId: "a" }, "a", null), "wait");
  for (const kept of [null, "5", {}, { goal: 2, userId: "a" }, { goal: 5 }]) assert.equal(goalToRestore(kept, "a", none), "drop");
});
