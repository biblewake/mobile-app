// Home's daily goal rings (BW-G2-07): server data only, chosen pillars only.
import test from "node:test";
import assert from "node:assert/strict";

import { GOAL_PILLARS, goalRings } from "./goals.ts";

const today = { wake: true, memorize: false, confess: true };

test("no server state: no row at all", () => {
  assert.equal(goalRings(null, ["wake"]), null);
  assert.equal(goalRings(undefined, null), null);
});

test("never chosen (returning users): all three, in pillar order", () => {
  assert.deepEqual(goalRings(today, null), [
    { pillar: "wake", done: true },
    { pillar: "memorize", done: false },
    { pillar: "confess", done: true },
  ]);
});

test("a pillar the user didn't choose is hidden, not shown as missed", () => {
  assert.deepEqual(goalRings(today, ["confess", "memorize"]), [
    { pillar: "memorize", done: false },
    { pillar: "confess", done: true },
  ]);
  assert.deepEqual(goalRings(today, ["wake"]), [{ pillar: "wake", done: true }]);
});

test("an empty or unknown choice falls back to all three", () => {
  assert.equal(goalRings(today, []).length, GOAL_PILLARS.length);
  assert.equal(goalRings(today, ["juggling"]).length, GOAL_PILLARS.length);
});

test("done is only ever the server's true", () => {
  assert.deepEqual(
    goalRings({ wake: "yes", memorize: 1, confess: null }, null).map((r) => r.done),
    [false, false, false],
  );
});
