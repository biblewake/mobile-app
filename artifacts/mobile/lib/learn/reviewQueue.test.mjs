// Due reviews for the review flow (BW-G2-08): progress rebuilt from history entries, then the
// scheduler's daily plan on the Unit 1 fixture.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { dueReviews, localDateOf, reviewSchedule } from "./reviewQueue.ts";
import { rebuildProgress } from "./scheduler.ts";

const bundle = JSON.parse(fs.readFileSync(new URL("../../fixtures/content/unit-01-gods-love.json", import.meta.url), "utf8"));
const UNIT = bundle.unit.path;

let n = 0;
const lesson = (slug, date, score = 0.95, edition = "engwebp") => ({
  activitySessionId: `s${++n}`, activityType: "lesson", localDate: date,
  passagePath: `${UNIT}/${slug}`, edition, completed: true, unaidedRecallScore: score,
});
const review = (slug, date, score, passed = score >= 0.9) => ({
  activitySessionId: `s${++n}`, activityType: "review", localDate: date,
  passagePath: `${UNIT}/${slug}`, edition: "engwebp", completed: true, recallScore: score, passed,
});

test("local date is the device's calendar day", () => {
  assert.equal(localDateOf(new Date(2026, 11, 9, 23, 59)), "2026-12-09");
  assert.equal(localDateOf(new Date(2027, 0, 1, 0, 0)), "2027-01-01");
});

test("nothing learned, nothing due", () => {
  assert.deepEqual(dueReviews(rebuildProgress([]).values(), [bundle], "engwebp", "2026-12-10"), []);
});

test("forecast counts overdue once and carries the sixth passage across the calendar year", () => {
  const progress = rebuildProgress(bundle.unit.passages.map(slug => lesson(slug, "2026-12-23")));
  const schedule = reviewSchedule(progress.values(), [bundle], "engwebp", "2026-12-31");
  assert.equal(schedule.deferred, 1);
  assert.deepEqual(schedule.due, dueReviews(progress.values(), [bundle], "engwebp", "2026-12-31"));
  assert.deepEqual(schedule.forecast.map(f => f.count), [5, 1, 0, 0, 0]);
  assert.equal(schedule.forecast[1].day, "2027-01-01");
});

test("caught-up forecast uses actual future due dates for this unit and edition only", () => {
  const progress = rebuildProgress([
    lesson("jhn-3-16", "2026-12-01"),
    review("jhn-3-16", "2026-12-02", 1),
    lesson("rom-5-8", "2026-12-02", 1, "engkjv"),
    { ...lesson("rom-5-8", "2026-12-02"), passagePath: "other/unit/rom-5-8" },
  ]);
  const schedule = reviewSchedule(progress.values(), [bundle], "engwebp", "2026-12-02");
  assert.equal(schedule.due.length, 0);
  assert.equal(schedule.nextDay, "2026-12-05");
  assert.deepEqual(schedule.nextPaths, [`${UNIT}/jhn-3-16`]);
  assert.deepEqual(schedule.forecast.map(f => f.count), [0, 0, 0, 1, 0]);
});

test("no reviews produces an empty forecast and no invented next date", () => {
  const schedule = reviewSchedule([], [bundle], "engwebp", "2026-12-02");
  assert.equal(schedule.nextDay, null);
  assert.deepEqual(schedule.nextPaths, []);
  assert.deepEqual(schedule.forecast.map(f => f.count), [0, 0, 0, 0, 0]);
});

test("a lesson is due for review the next day, not the same day", () => {
  const progress = rebuildProgress([lesson("jhn-3-16", "2026-12-09")]);
  assert.deepEqual(dueReviews(progress.values(), [bundle], "engwebp", "2026-12-09"), []);
  const due = dueReviews(progress.values(), [bundle], "engwebp", "2026-12-10");
  assert.equal(due.length, 1);
  assert.equal(due[0].passagePath, `${UNIT}/jhn-3-16`);
  assert.equal(due[0].reason, "due");
  assert.equal(due[0].kind, "review");
});

test("oldest due first, then easier; capped; other editions and units ignored", () => {
  const progress = rebuildProgress([
    lesson("rom-8-38-39", "2026-12-01"), // difficulty 5, due 12-02
    lesson("1jn-4-19", "2026-12-01"), // difficulty 1, due 12-02
    lesson("jhn-3-16", "2026-11-28"), // due 11-29, the oldest
    lesson("rom-5-8", "2026-12-01", 0.95, "engkjv"), // another edition
    { ...lesson("jhn-3-16", "2026-11-01"), passagePath: "rooted-in-the-word/unit-02/jhn-3-16" }, // another unit
  ]);
  const due = dueReviews(progress.values(), [bundle], "engwebp", "2026-12-05");
  assert.deepEqual(due.map((a) => a.passagePath.split("/").pop()), ["jhn-3-16", "1jn-4-19", "rom-8-38-39"]);
  assert.ok(due.every((a) => a.reason === "overdue"));
  assert.equal(dueReviews(progress.values(), [bundle], "engwebp", "2026-12-05", 2).length, 2);
});

test("a strong review pushes the next one out; a weak one brings it back tomorrow", () => {
  const strong = rebuildProgress([lesson("rom-5-8", "2026-12-01"), review("rom-5-8", "2026-12-02", 1)]);
  assert.deepEqual(dueReviews(strong.values(), [bundle], "engwebp", "2026-12-03"), [], "next one is in 3 days");
  assert.equal(dueReviews(strong.values(), [bundle], "engwebp", "2026-12-05").length, 1);
  const weak = rebuildProgress([lesson("rom-5-8", "2026-12-01"), review("rom-5-8", "2026-12-02", 0.5)]);
  assert.equal(dueReviews(weak.values(), [bundle], "engwebp", "2026-12-03").length, 1);
});

test("reviews come from every unit on the device, oldest first", () => {
  const other = JSON.parse(JSON.stringify(bundle).replaceAll("rooted-in-the-word", "peace-and-trust"));
  const progress = rebuildProgress([
    lesson("jhn-3-16", "2026-12-02"),
    { ...lesson("jhn-3-16", "2026-12-01"), passagePath: "peace-and-trust/unit-01/jhn-3-16" },
  ]);
  const due = dueReviews(progress.values(), [bundle, other], "engwebp", "2026-12-05");
  assert.deepEqual(due.map((a) => a.passagePath.split("/")[0]), ["peace-and-trust", "rooted-in-the-word"]);
});
