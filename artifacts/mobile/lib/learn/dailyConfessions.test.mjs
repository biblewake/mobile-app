import test from "node:test";
import assert from "node:assert/strict";
import { dailySet, settledConfessions, dailyPlan, sessionItems } from "./dailyConfessions.ts";

const items = ["a", "b", "c", "d"].map(slug => ({ slug, path: "unit/" + slug }));

test("daily rotations are stable, unique, and advance one across year boundaries", () => {
  const today = dailySet(items, "2026-12-31");
  assert.deepEqual(today, dailySet(items, "2026-12-31"));
  assert.equal(new Set(today).size, 3);
  assert.deepEqual(today.slice(1), dailySet(items, "2027-01-01").slice(0, 2));
  assert.deepEqual(dailySet([], "2026-12-31"), []);
  assert.equal(dailySet(items.slice(0, 2), "2026-12-31").length, 2);
});

test("only settled unique date and passage combinations count, including same-day repeats", () => {
  const row = { local_date: "2026-12-11", passage_path: "unit/b" };
  const { weekly, paths } = settledConfessions([row, row, { ...row, local_date: "2026-12-10" },
    { ...row, local_date: "2026-12-12" }, { ...row, passage_path: null }], row.local_date);
  assert.equal(weekly, 2);
  assert.deepEqual([...paths], ["unit/b"]);
  const plan = dailyPlan(items.slice(0, 3), paths);
  assert.equal(plan.done, 1);
  assert.deepEqual(plan.session, [items[0], items[2]]);
});

test("offline and guest learners can practise without a guessed count, complete sessions replay", () => {
  assert.equal(dailyPlan(items, null).done, null);
  const plan = dailyPlan(items, new Set(items.map(p => p.path)));
  assert.equal(plan.complete, true);
  assert.deepEqual(plan.session, items);
  assert.equal(dailyPlan([], new Set()).complete, false);
});

test("direct links stay single and invalid session suffixes cannot add passages", () => {
  for (const bad of [undefined, "", "a", "b,b", "b,c,d", "missing"]) {
    assert.deepEqual(sessionItems(items[0], items, bad), [items[0]]);
  }
  assert.deepEqual(sessionItems(items[1], items, "c,a"), [items[1], items[2], items[0]]);
});
