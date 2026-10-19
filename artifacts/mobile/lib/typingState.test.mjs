import test from "node:test";
import assert from "node:assert/strict";
import { clampTyped, getTypedCells, groupWordCells, isExactMatch, getProgress } from "./typingState.ts";
import { WAKE_UP_PHRASES } from "./wakeUpTyping.ts";

test("every target position starts pending and preserves spaces and punctuation", () => {
  const target = "God's love";
  const cells = getTypedCells(target, "");
  assert.equal(cells.map(cell => cell.expected).join(""), target);
  assert.ok(cells.every(cell => cell.actual === null && cell.status === "pending"));
});

test("correct and incorrect actual characters occupy their corresponding target indexes", () => {
  const cells = getTypedCells("I am", "I Wx");
  assert.deepEqual(cells.map(cell => cell.status), ["correct", "correct", "incorrect", "incorrect"]);
  assert.equal(cells[2].expected, "a");
  assert.equal(cells[2].actual, "W");
  assert.equal(cells[3].actual, "x");
  assert.equal(getTypedCells("I am", "I ")[2].status, "pending");
});

test("matching requires exact length, case, spaces and apostrophes", () => {
  for (const wrong of ["i am God's", "I am God’s", "I  am God's", "I am God's ", "I am God"]) {
    assert.equal(isExactMatch("I am God's", wrong), false);
  }
  assert.equal(isExactMatch("I am God's", "I am God's"), true);
});

test("non-BMP mistakes remain one visible character rather than broken surrogates", () => {
  assert.equal(getTypedCells("I am", "I💡")[1].actual, "💡");
  assert.deepEqual(getProgress("I am", "I💡"), { entered: 2, total: 4 });
  assert.equal(clampTyped("Hi", "💡xy"), "💡x");
});

test("word groups preserve every original character index once for stable wrapping", () => {
  for (const phrase of WAKE_UP_PHRASES) {
    const groups = groupWordCells(phrase);
    assert.deepEqual(groups.flat(), Array.from(phrase, (_, i) => i));
    for (const group of groups.slice(0, -1)) assert.equal(phrase[group.at(-1)], " ");
    assert.equal(clampTyped(phrase, phrase + " extra"), phrase);
    assert.deepEqual(getProgress(phrase, phrase), { entered: phrase.length, total: phrase.length });
  }
});
