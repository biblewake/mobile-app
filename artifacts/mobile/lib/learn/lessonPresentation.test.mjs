import assert from "node:assert/strict";
import test from "node:test";

import { blankFeedback } from "./lessonPresentation.ts";

test("a near spelling gets close feedback only when the entire answer passed", () => {
  const blanks = [{ close: false }, { close: true }];
  assert.equal(blankFeedback({ correct: true, blanks }), "close");
  assert.equal(blankFeedback({ correct: false, blanks }), "retry");
  assert.equal(blankFeedback({ correct: true, blanks: [{ close: false }] }), "success");
});
