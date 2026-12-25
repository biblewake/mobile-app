import test from "node:test";
import assert from "node:assert/strict";
import { WORD_FADE_MS, WORD_MS, wordReveal } from "./wordReveal.ts";

test("every word appears once, in order, at a reading pace", () => {
  const { words, totalMs } = wordReveal("one two  three\nfour");
  assert.deepEqual(words.map((w) => w.word), ["one", "two", "three", "four"]);
  assert.deepEqual(words.map((w) => w.startMs), [0, WORD_MS, 2 * WORD_MS, 3 * WORD_MS]);
  assert.equal(totalMs, 3 * WORD_MS + WORD_FADE_MS);
});

test("punctuation takes a breath, longer at the end of a sentence, also inside quotes", () => {
  const gap = (text) => wordReveal(text).words[1].startMs;
  assert.ok(gap("one, two") > gap("one two"));
  assert.ok(gap("one. two") > gap("one, two"));
  assert.equal(gap("one.\u201d two"), gap("one. two"));
});

test("an empty verse has nothing to reveal", () => {
  assert.deepEqual(wordReveal("  "), { words: [], totalMs: 0 });
});
