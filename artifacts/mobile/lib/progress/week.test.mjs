// The streak week row and the Insights percent (QA-03): from server data only.
import test from "node:test";
import assert from "node:assert/strict";

import { activeDayIndices, localDateString, successPercent, weekDates } from "./week.ts";

test("the week runs Sunday to Saturday around today, in local dates", () => {
  const wed = new Date(2026, 11, 9, 7, 30); // Wednesday 9 Dec 2026
  assert.deepEqual(weekDates(wed), [
    "2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12",
  ]);
  assert.equal(localDateString(new Date(2026, 0, 3)), "2026-01-03");
});

test("a week that crosses a month or year end", () => {
  assert.deepEqual(weekDates(new Date(2027, 0, 1)), [
    "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02",
  ]);
});

test("active days map to this week's indices; other weeks are ignored", () => {
  const wed = new Date(2026, 11, 9);
  assert.deepEqual(activeDayIndices(["2026-12-07", "2026-12-09", "2026-11-30", "2026-12-13"], wed), [1, 3]);
  assert.deepEqual(activeDayIndices([], wed), []);
});

test("the success rate shows as a whole percent and never over 100", () => {
  assert.equal(successPercent(0.666), 67);
  assert.equal(successPercent(1), 100);
  assert.equal(successPercent(1.4), 100);
  assert.equal(successPercent(-0.2), 0);
  assert.equal(successPercent(null), null);
  assert.equal(successPercent(Number.NaN), null);
});
