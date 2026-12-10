// A lesson or review in progress (BW-G2-08): exercise order, hints, results and the settlement
// bodies, for every Unit 1 passage.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { buildLesson, buildReview } from "./exercises.ts";
import {
  addHint,
  currentExercise,
  finishExercise,
  isFinished,
  lessonBody,
  lessonSummary,
  reviewBody,
  sessionProgress,
  startSession,
} from "./session.ts";
import { recallAttemptFromRequest } from "./scheduler.ts";

const bundle = JSON.parse(fs.readFileSync(new URL("../../fixtures/content/unit-01-gods-love.json", import.meta.url), "utf8"));
const EDITION = "engwebp";
const SEED = "0b6a1f9e-3c2d-4e5f-8a7b-9c0d1e2f3a4b";
const TIMES = {
  activitySessionId: "4f1c2b3a-5d6e-4f70-8a9b-0c1d2e3f4a5b",
  startedAtUtc: "2026-12-10T07:00:00.000Z",
  completedAtUtc: "2026-12-10T07:04:30.000Z",
};

/** Plays a session to the end: unscored steps pass; recital steps score `recallScore`. */
function play(session, { recallScore = 0.95, recallHints = 0 } = {}) {
  let s = session;
  while (!isFinished(s)) {
    const ex = currentExercise(s);
    if (ex.kind === "recall") {
      for (let i = 0; i < recallHints; i++) s = addHint(s);
      s = finishExercise(s, { score: recallScore, passed: recallScore >= 0.9 });
    } else if (ex.kind === "first_letters") {
      s = finishExercise(s, { score: 0.8, passed: true });
    } else {
      s = finishExercise(s, { score: null, passed: true });
    }
  }
  return s;
}

test("a lesson walks every exercise in order and the progress bar fills", () => {
  for (const slug of bundle.unit.passages) {
    const plan = buildLesson(bundle, slug, { edition: EDITION, seed: SEED });
    let s = startSession("lesson", plan);
    assert.equal(sessionProgress(s), 0);
    const seen = [];
    while (!isFinished(s)) {
      seen.push(currentExercise(s).id);
      s = finishExercise(s, { score: null, passed: true });
    }
    assert.deepEqual(seen, plan.exercises.map((e) => e.id), slug);
    assert.equal(sessionProgress(s), 1);
    assert.equal(currentExercise(s), null);
  }
});

test("finishing after the end changes nothing (a double tap can't record twice)", () => {
  const s = play(startSession("lesson", buildLesson(bundle, "1jn-4-19", { edition: EDITION, seed: SEED })));
  assert.equal(finishExercise(s, { score: 1, passed: true }), s);
  assert.equal(addHint(s), s);
});

test("hints count on the exercise they were used on, then reset", () => {
  const plan = buildLesson(bundle, "jhn-3-16", { edition: EDITION, seed: SEED });
  let s = startSession("lesson", plan);
  s = addHint(addHint(s));
  s = finishExercise(s, { score: null, passed: true });
  assert.equal(s.results[0].hintsUsed, 2);
  assert.equal(s.hints, 0);
  s = finishExercise(s, { score: null, passed: true });
  assert.equal(s.results[1].hintsUsed, 0);
});

test("scores are clamped to 0..1", () => {
  let s = startSession("lesson", buildLesson(bundle, "1jn-4-19", { edition: EDITION, seed: SEED }));
  s = finishExercise(s, { score: 1.4, passed: true });
  s = finishExercise(s, { score: -0.2, passed: false });
  assert.deepEqual(s.results.map((r) => r.score), [1, 0]);
});

test("the lesson body: completed, counts, hints and the unaided recall score; no text", () => {
  const plan = buildLesson(bundle, "rom-5-8", { edition: EDITION, seed: SEED });
  const s = play(startSession("lesson", plan), { recallScore: 0.95 });
  const body = lessonBody(s, TIMES);
  assert.deepEqual(body, {
    ...TIMES,
    passagePath: "rooted-in-the-word/unit-01/rom-5-8",
    contentVersionRef: "rooted-in-the-word/unit-01@1",
    edition: EDITION,
    completed: true,
    exercisesCompleted: plan.exercises.length,
    exercisesTotal: plan.exercises.length,
    hintsUsed: 0,
    unaidedRecallScore: 0.95,
  });
  // What settlement would make of it: a lesson that counts as learned, with a strong recall.
  const attempt = recallAttemptFromRequest({ activityType: "lesson", ...body }, "2026-12-10");
  assert.equal(attempt.attempt.completed, true);
  assert.equal(attempt.attempt.score, 0.95);
});

test("a hinted recall is not unaided: the lesson still completes, with no recall score", () => {
  const plan = buildLesson(bundle, "rom-5-8", { edition: EDITION, seed: SEED });
  const s = play(startSession("lesson", plan), { recallScore: 1, recallHints: 1 });
  const summary = lessonSummary(s);
  assert.equal(summary.completed, true);
  assert.equal(summary.hintsUsed, 1);
  assert.equal(summary.unaidedRecallScore, null);
  assert.equal(lessonBody(s, TIMES).unaidedRecallScore, null);
});

test("a lesson closed early is sent as not completed", () => {
  const plan = buildLesson(bundle, "jer-31-3", { edition: EDITION, seed: SEED });
  let s = startSession("lesson", plan);
  s = finishExercise(s, { score: null, passed: true });
  const body = lessonBody(s, TIMES);
  assert.equal(body.completed, false);
  assert.equal(body.exercisesCompleted, 1);
  assert.equal(body.unaidedRecallScore, null);
});

test("the review body: the recall score, its pass and the scheduler's flag", () => {
  const plan = buildReview(bundle, "lam-3-22-23", { status: "memorized", lastBand: "strong" }, { edition: EDITION, seed: SEED });
  assert.equal(plan.exercises.length, 1);
  const passed = reviewBody(play(startSession("review", plan), { recallScore: 0.92 }), TIMES, true);
  assert.equal(passed.wasScheduled, true);
  assert.equal(passed.completed, true);
  assert.equal(passed.recallScore, 0.92);
  assert.equal(passed.passed, true);
  const missed = reviewBody(play(startSession("review", plan), { recallScore: 0.5 }), TIMES, false);
  assert.equal(missed.passed, false);
  assert.equal(missed.wasScheduled, false);
  for (const body of [passed, missed]) {
    assert.ok(Object.values(body).every((v) => typeof v !== "string" || !/\s/.test(v)), "no free text in the body");
  }
});

test("an empty plan can't start", () => {
  assert.throws(() => startSession("lesson", { passagePath: "x", contentVersionRef: "y", edition: EDITION, seed: SEED, exercises: [] }));
});
