// A paused lesson: the same exercises at the same step, or nothing at all.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { buildLesson } from "./exercises.ts";
import { parseDraft, resumeLesson, toDraft } from "./lessonDraft.ts";
import { addHint, currentExercise, finishExercise, isFinished, lessonBody, startSession } from "./session.ts";

const bundle = JSON.parse(fs.readFileSync(new URL("../../fixtures/content/unit-01-gods-love.json", import.meta.url), "utf8"));
const passage = bundle.passages[0];
const SEED = "0b6a1f9e-3c2d-4e5f-8a7b-9c0d1e2f3a4b";
const FACTS = { owner: "user-a", sessionId: SEED, startedAtMs: 1000, activeMs: 60000 };
const HERE = { bundle, passageSlug: passage.slug, passagePath: passage.path, edition: "engwebp", owner: "user-a" };

const start = () => startSession("lesson", buildLesson(bundle, passage.slug, { edition: "engwebp", seed: SEED }));
const steps = (s, n) => {
  for (let i = 0; i < n; i++) s = finishExercise(s, { score: null, passed: true });
  return s;
};
const stored = (s, facts = FACTS) => parseDraft(JSON.stringify(toDraft(s, facts)));

test("resuming after any step continues with the very same exercise", () => {
  const total = start().plan.exercises.length;
  for (let n = 1; n < total; n++) {
    const before = steps(start(), n);
    const after = resumeLesson(stored(before), HERE);
    assert.deepEqual(after, before);
    assert.deepEqual(currentExercise(after), currentExercise(before));
  }
});

test("pausing after a hint doesn't make the recall unaided", () => {
  let s = steps(start(), start().plan.exercises.length - 1);
  assert.equal(currentExercise(s).kind, "recall");
  s = resumeLesson(stored(addHint(s)), HERE);
  assert.equal(s.hints, 1);
  s = finishExercise(s, { score: 1, passed: true });
  assert.ok(isFinished(s));
  const body = lessonBody(s, { activitySessionId: SEED, startedAtUtc: "2026-12-10T07:00:00.000Z", completedAtUtc: "2026-12-10T07:04:30.000Z" });
  assert.equal(body.unaidedRecallScore, null);
});

test("a draft never opens for another user, passage, edition or content version", () => {
  const draft = stored(steps(start(), 2));
  assert.equal(resumeLesson(draft, { ...HERE, owner: "user-b" }), null);
  assert.equal(resumeLesson(draft, { ...HERE, owner: null }), null);
  const other = bundle.passages[1];
  assert.equal(resumeLesson(draft, { ...HERE, passageSlug: other.slug, passagePath: other.path }), null);
  assert.equal(resumeLesson({ ...draft, edition: "engkjv" }, HERE), null);
  assert.equal(resumeLesson({ ...draft, contentVersionRef: "rooted-in-the-word/unit-01@0" }, HERE), null);
});

test("nothing done, a finished lesson or mismatched results are not offered", () => {
  const total = start().plan.exercises.length;
  assert.equal(resumeLesson(stored(start()), HERE), null);
  assert.equal(resumeLesson(stored(steps(start(), total)), HERE), null);
  const draft = stored(steps(start(), 2));
  assert.equal(resumeLesson({ ...draft, results: [...draft.results].reverse() }, HERE), null);
  assert.equal(resumeLesson(null, HERE), null);
});

test("damaged storage reads as no draft", () => {
  for (const raw of [null, "", "{", "null", "[]", "{}", JSON.stringify({ ...toDraft(start(), FACTS), v: 2 }), JSON.stringify({ ...toDraft(start(), FACTS), results: "x" })]) {
    assert.equal(parseDraft(raw), null, String(raw));
  }
});

test("a draft holds ids, scores and counts only", () => {
  const draft = stored(steps(start(), 3));
  assert.deepEqual(Object.keys(draft).sort(), ["activeMs", "contentVersionRef", "edition", "hints", "owner", "passagePath", "results", "sessionId", "startedAtMs", "v"]);
  for (const r of draft.results) assert.deepEqual(Object.keys(r).sort(), ["completed", "exerciseId", "hintsUsed", "kind", "passed", "score"]);
});
