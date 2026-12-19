import assert from "node:assert/strict";
import test from "node:test";
import { practiceSummary } from "./practiceSummary.ts";

const home = {
  today: { localDate: "2026-12-14", memorize: true, confess: true, wake: false },
  streak: { current: 4, lastActiveLocalDate: "2026-12-14" },
};

test("reaching the milestone while offline does not invent progress or a streak", () => {
  assert.deepEqual(practiceSummary([], null), {
    lesson: false, confession: false, active: false, streak: null,
    skippedBoth: false, unconfirmed: true, afterMilestone: 17,
  });
});

test("both skipped excludes previous activities and skips the streak and plan", () => {
  for (const skipped of [[10, 13], [11, 14], [10, 14]]) {
    const result = practiceSummary(skipped, home);
    assert.equal(result.skippedBoth, true);
    assert.equal(result.active || result.unconfirmed, false);
    assert.equal(result.afterMilestone, 18);
  }
});

test("show only eligible pillars and the actual server count, even on returning accounts", () => {
  const confessionOnly = practiceSummary([10], home);
  assert.equal(confessionOnly.lesson, false);
  assert.equal(confessionOnly.confession, true);
  assert.equal(confessionOnly.streak, 4);
  assert.equal(confessionOnly.afterMilestone, 16);
  assert.equal(practiceSummary([14], home).confession, false);
  const pending = practiceSummary([], { ...home, today: { ...home.today, confess: false } });
  assert.ok(pending.lesson && pending.unconfirmed && !pending.confession);
});

test("yesterday's streak or a wake alone cannot be presented as today's practice", () => {
  const old = practiceSummary([], { ...home, streak: { ...home.streak, lastActiveLocalDate: "2026-12-13" } });
  assert.equal(old.streak, null);
  const wake = practiceSummary([], { ...home, today: { ...home.today, wake: true, memorize: false, confess: false } });
  assert.equal(wake.active, false);
  assert.equal(wake.streak, null);
});
