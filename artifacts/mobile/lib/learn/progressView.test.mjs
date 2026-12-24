// The Learn screens' progress view (BW-G2-08): server history first, plus lessons finished
// offline that are still waiting in the settlement queue.
import test from "node:test";
import assert from "node:assert/strict";

import { buildProgressView, finishedSlugs, statusOf } from "./progressView.ts";

const UNIT = "rooted-in-the-word/unit-01";
const lessonEntry = (slug, date, sid, score = 0.95) => ({
  activitySessionId: sid,
  localDate: date,
  activityType: "lesson",
  passagePath: `${UNIT}/${slug}`,
  edition: "engwebp",
  completed: true,
  unaidedRecallScore: score,
});
const pendingLesson = (slug, completed = true, edition = "engwebp") => ({
  activityType: "lesson",
  activitySessionId: "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
  passagePath: `${UNIT}/${slug}`,
  edition,
  completed,
  completedAtUtc: "2026-12-10T12:00:00Z",
});

test("nothing settled and nothing queued: nothing finished, every passage new", () => {
  const view = buildProgressView([], [], "engwebp");
  assert.equal(view.finished.size, 0);
  assert.equal(statusOf(view, `${UNIT}/jhn-3-16`), "new");
  assert.deepEqual([...finishedSlugs(view, UNIT)], []);
});

test("settled lessons finish their passages; statuses come from the shared rules", () => {
  const view = buildProgressView(
    [lessonEntry("jhn-3-16", "2026-12-01", "11111111-1111-4111-8111-111111111111"), lessonEntry("1jn-4-19", "2026-12-02", "22222222-2222-4222-8222-222222222222", null)],
    [],
    "engwebp",
  );
  assert.deepEqual([...finishedSlugs(view, UNIT)].sort(), ["1jn-4-19", "jhn-3-16"]);
  assert.equal(statusOf(view, `${UNIT}/jhn-3-16`), "practicing");
  assert.equal(statusOf(view, `${UNIT}/1jn-4-19`), "learning");
});

test("a completed lesson in the queue unlocks the path; an unfinished one or another edition doesn't", () => {
  const view = buildProgressView([], [pendingLesson("jhn-3-16"), pendingLesson("rom-5-8", false), pendingLesson("jer-31-3", true, "engkjv")], "engwebp");
  assert.deepEqual([...finishedSlugs(view, UNIT)], ["jhn-3-16"]);
  assert.deepEqual([...view.pendingLessons.values()], ["2026-12-10"], "with the day it was finished");
  // The queue never makes up progress: the passage is still new until it settles.
  assert.equal(statusOf(view, `${UNIT}/jhn-3-16`), "new");
});

test("other units and editions stay out", () => {
  const other = { ...lessonEntry("jhn-3-16", "2026-12-01", "33333333-3333-4333-8333-333333333333"), passagePath: "rooted-in-the-word/unit-02/eph-2-8-9" };
  const kjv = { ...lessonEntry("rom-5-8", "2026-12-01", "44444444-4444-4444-8444-444444444444"), edition: "engkjv" };
  const view = buildProgressView([other, kjv], [], "engwebp");
  assert.deepEqual([...finishedSlugs(view, UNIT)], []);
  assert.equal(view.byPath.size, 1);
});
