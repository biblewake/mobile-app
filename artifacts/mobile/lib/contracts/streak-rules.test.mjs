import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_GRACE_CONFIG,
  STREAK_MILESTONES,
  STREAK_STATUSES,
  addDays,
  computeStreak,
  localDateOf,
  missedDaysBetween,
  startOfLocalDay,
} from "./streak-rules.ts";

const CHI = "America/Chicago";
const LA = "America/Los_Angeles";
const TOKYO = "Asia/Tokyo";
const NO_GRACE = { mode: "none", perMonth: 0 };

const days = (tz, ...dates) => dates.map((localDate) => ({ localDate, timeZone: tz }));

test("§5 bug: local date, not UTC date — 11:30 pm in Los Angeles is still that day", () => {
  // 2026-12-08 23:30 PST is 2026-12-09 07:30 UTC. The current app stores "2026-12-09".
  const instant = "2026-12-09T07:30:00Z";
  assert.equal(new Date(instant).toISOString().split("T")[0], "2026-12-09", "the buggy UTC date");
  assert.equal(localDateOf(instant, LA), "2026-12-08");
  // And early morning in Tokyo is the next local day while UTC still says the previous one.
  assert.equal(localDateOf("2026-12-08T16:00:00Z", TOKYO), "2026-12-09");
});

test("consecutive local days build the streak; a missed day breaks it", () => {
  const s = computeStreak(days(CHI, "2026-12-01", "2026-12-02", "2026-12-03"), { instant: "2026-12-03T15:00:00Z", timeZone: CHI }, NO_GRACE);
  assert.equal(s.current, 3);
  assert.equal(s.status, "active_today");
  const broken = computeStreak(days(CHI, "2026-12-01", "2026-12-02", "2026-12-04"), { instant: "2026-12-04T15:00:00Z", timeZone: CHI }, NO_GRACE);
  assert.equal(broken.current, 1);
  assert.equal(broken.longest, 2);
  assert.equal(broken.activeDaysTotal, 3);
});

test("status as of now: at risk during the day after, broken once a whole day passes", () => {
  const history = days(CHI, "2026-12-01", "2026-12-02");
  const atRisk = computeStreak(history, { instant: "2026-12-03T20:00:00Z", timeZone: CHI }, NO_GRACE);
  assert.equal(atRisk.status, "at_risk");
  assert.equal(atRisk.current, 2, "still alive until the end of the next local day");
  const broken = computeStreak(history, { instant: "2026-12-04T20:00:00Z", timeZone: CHI }, NO_GRACE);
  assert.equal(broken.status, "broken");
  assert.equal(broken.current, 0);
  assert.equal(broken.longest, 2, "longest and total are kept");
  assert.equal(broken.activeDaysTotal, 2);
});

test("DST: a 23-hour or 25-hour day never breaks or double-counts a streak", () => {
  // US spring forward 2027-03-14, fall back 2026-11-01.
  assert.equal(startOfLocalDay("2027-03-15", CHI) - startOfLocalDay("2027-03-14", CHI), 23 * 3600 * 1000);
  assert.equal(startOfLocalDay("2026-11-02", CHI) - startOfLocalDay("2026-11-01", CHI), 25 * 3600 * 1000);
  const spring = computeStreak(days(CHI, "2027-03-13", "2027-03-14", "2027-03-15"), { instant: "2027-03-15T18:00:00Z", timeZone: CHI }, NO_GRACE);
  assert.equal(spring.current, 3);
  const fall = computeStreak(days(CHI, "2026-10-31", "2026-11-01", "2026-11-02"), { instant: "2026-11-02T18:00:00Z", timeZone: CHI }, NO_GRACE);
  assert.equal(fall.current, 3);
  // Skipping the short day is still a missed day.
  assert.equal(missedDaysBetween({ localDate: "2027-03-13", timeZone: CHI }, { localDate: "2027-03-15", timeZone: CHI }), 1);
});

test("travel east across the date line (a calendar day disappears) keeps the streak", () => {
  // Active Monday in Los Angeles, flies Tuesday, lands Wednesday in Tokyo and practises.
  const trip = [
    { localDate: "2026-12-07", timeZone: LA },
    { localDate: "2026-12-09", timeZone: TOKYO },
  ];
  assert.equal(missedDaysBetween(trip[0], trip[1]), 0);
  const s = computeStreak(trip, { instant: "2026-12-09T03:00:00Z", timeZone: TOKYO }, NO_GRACE);
  assert.equal(s.current, 2);
});

test("travel west (a calendar day repeats) counts each distinct local date once", () => {
  // Active Wednesday in Tokyo, flies back and is active again on (LA) Wednesday: same local date, one day.
  const trip = [
    { localDate: "2026-12-09", timeZone: TOKYO },
    { localDate: "2026-12-09", timeZone: LA },
    { localDate: "2026-12-10", timeZone: LA },
  ];
  const s = computeStreak(trip, { instant: "2026-12-10T20:00:00Z", timeZone: LA }, NO_GRACE);
  assert.equal(s.activeDaysTotal, 2);
  assert.equal(s.current, 2);
});

test("a time-zone change by a few hours behaves like ordinary consecutive days", () => {
  const s = computeStreak(
    [
      { localDate: "2026-12-07", timeZone: CHI },
      { localDate: "2026-12-08", timeZone: "Europe/London" },
      { localDate: "2026-12-09", timeZone: "Europe/London" },
    ],
    { instant: "2026-12-09T12:00:00Z", timeZone: "Europe/London" },
    NO_GRACE,
  );
  assert.equal(s.current, 3);
});

test("late offline sync fills a past day and the streak is recomputed, not incremented", () => {
  const before = computeStreak(days(CHI, "2026-12-01", "2026-12-03"), { instant: "2026-12-03T20:00:00Z", timeZone: CHI }, NO_GRACE);
  assert.equal(before.current, 1);
  // The 2026-12-02 activity was done offline and syncs on 2026-12-03.
  const after = computeStreak(days(CHI, "2026-12-01", "2026-12-03", "2026-12-02"), { instant: "2026-12-03T20:00:00Z", timeZone: CHI }, NO_GRACE);
  assert.equal(after.current, 3);
});

test("the same history always gives the same state (single writer can safely recompute)", () => {
  const history = days(CHI, "2026-12-05", "2026-12-01", "2026-12-02", "2026-12-03");
  const a = computeStreak(history, { instant: "2026-12-05T20:00:00Z", timeZone: CHI });
  const b = computeStreak([...history].reverse(), { instant: "2026-12-05T20:00:00Z", timeZone: CHI });
  assert.deepEqual(a, b);
});

test("provisional grace: one missed day per local month is bridged but not counted", () => {
  assert.deepEqual(DEFAULT_GRACE_CONFIG, { mode: "monthly_allowance", perMonth: 1 });
  const s = computeStreak(days(CHI, "2026-12-01", "2026-12-02", "2026-12-04"), { instant: "2026-12-04T20:00:00Z", timeZone: CHI });
  assert.equal(s.current, 3, "the grace day bridges but does not add");
  assert.equal(s.activeDaysTotal, 3, "a grace day is not a Scripture-active day");
  assert.equal(s.graceAvailable, 0);
  // A second gap in the same month breaks it.
  const twice = computeStreak(days(CHI, "2026-12-01", "2026-12-03", "2026-12-05"), { instant: "2026-12-05T20:00:00Z", timeZone: CHI });
  assert.equal(twice.current, 1);
  // A two-day gap is never bridged.
  const long = computeStreak(days(CHI, "2026-12-01", "2026-12-04"), { instant: "2026-12-04T20:00:00Z", timeZone: CHI });
  assert.equal(long.current, 1);
  // Status shows the pending grace during the day after a missed day.
  const pending = computeStreak(days(CHI, "2026-12-01", "2026-12-02"), { instant: "2026-12-04T20:00:00Z", timeZone: CHI });
  assert.equal(pending.status, "grace_pending");
  assert.equal(pending.current, 2);
});

test("no activity yet", () => {
  const s = computeStreak([], { instant: "2026-12-08T12:00:00Z", timeZone: CHI });
  assert.equal(s.status, "none");
  assert.equal(s.current, 0);
});

test("constants", () => {
  assert.deepEqual([...STREAK_STATUSES], ["none", "active_today", "at_risk", "grace_pending", "broken"]);
  assert.deepEqual([...STREAK_MILESTONES], [7, 30, 100, 365]);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2028-03-01", -1), "2028-02-29");
});
