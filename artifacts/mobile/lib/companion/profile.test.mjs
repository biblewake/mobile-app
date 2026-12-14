import test from "node:test";
import assert from "node:assert/strict";
import { portraitStats, discoveries } from "./profile.ts";

test("growth uses active days and XP caps without an imaginary next level", () => {
  assert.deepEqual([0, 6, 7, 30, 90].map(d => portraitStats(0, d).stage), [0, 0, 1, 2, 3]);
  const cap = portraitStats(100000000, 1);
  assert.equal(cap.target, null);
  assert.equal(cap.progress, 1);
  assert.equal(portraitStats(0, 0).progress, 0);
});

test("server unlocks alone grant discoveries even when cumulative thresholds are met", () => {
  const rows = discoveries({ activeDaysTotal: 40, chapters: [{ milestones: [3, 4, 7, 9].map((daysRequired, i) => ({
    daysRequired, released: i < 3, reachedAtUtc: i === 0 ? "2026-12-14" : null, rewardItemId: i === 0 ? "collectible.leaf" : null,
  })) }] });
  assert.deepEqual(rows.map(r => r.days), [3, 7, 14]);
  assert.deepEqual(rows.filter(r => r.reached).map(r => r.item), ["leaf"]);
});
