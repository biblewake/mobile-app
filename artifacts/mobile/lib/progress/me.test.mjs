import test from "node:test";
import assert from "node:assert/strict";
import { monthGrid, recallPercent, visitChange } from "./me.ts";

test("calendar uses local month boundaries, leap days and Monday alignment", () => {
  assert.equal(monthGrid("2025-01-31", -1).days.at(-1), "2024-12-31");
  assert.equal(monthGrid("2024-03-31", -1).days.at(-1), "2024-02-29");
  assert.equal(monthGrid("2024-01-31", 0).blanks, 0);
});
test("missing and invalid scores are never shown as failed recall", () => {
  for (const value of [null, undefined, -1, 100]) assert.equal(recallPercent(value), null);
  assert.equal(recallPercent(0), 0);
  assert.equal(recallPercent(.918), 92);
});

test("a genuine return or settlement starts a fresh read, while hidden screens stay inactive", () => {
  const opened = visitChange({ active: false, version: 0 }, "enter");
  const hidden = visitChange(opened, "leave");
  assert.equal(hidden.active, false);
  assert.equal(visitChange(hidden, "settled"), hidden);
  const returned = visitChange(hidden, "enter");
  assert.equal(returned.active, true);
  assert.ok(returned.version > opened.version);
  assert.ok(visitChange(returned, "settled").version > returned.version);
});

