import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { buildLesson } from "./exercises.ts";
import { blankFeedback, lessonStageNumber, presentationStage } from "./lessonPresentation.ts";

const bundle = JSON.parse(fs.readFileSync(new URL("../../fixtures/content/unit-01-gods-love.json", import.meta.url), "utf8"));

test("full and onboarding lessons advance through four stages even with repeated exercises", () => {
  for (const passage of bundle.passages) {
    for (const brief of [true, false]) {
      const { exercises } = buildLesson(bundle, passage.slug, { edition: "engwebp", seed: "lesson-stage", brief });
      const steps = exercises.map(exercise => lessonStageNumber(presentationStage(exercise, brief)));
      assert.deepEqual([...new Set(steps)], [1, 2, 3, 4]);
      assert.deepEqual(steps, [...steps].sort());
    }
  }
});

test("a near spelling gets close feedback only when the entire answer passed", () => {
  const blanks = [{ close: false }, { close: true }];
  assert.equal(blankFeedback({ correct: true, blanks }), "close");
  assert.equal(blankFeedback({ correct: false, blanks }), "retry");
  assert.equal(blankFeedback({ correct: true, blanks: [{ close: false }] }), "success");
});
