import test from "node:test";
import assert from "node:assert/strict";
import {
  getRandomWakeUpPhrase,
  WAKE_UP_PHRASES,
} from "./wakeUpTyping.ts";

test("includes all 30 requested typing phrases", () => {
  assert.equal(WAKE_UP_PHRASES.length, 30);
  assert.equal(WAKE_UP_PHRASES[0], "I am fearfully and wonderfully made");
  assert.equal(WAKE_UP_PHRASES[29], "God's grace is sufficient for me");
});

test("selects a phrase randomly from the configured list", () => {
  assert.equal(getRandomWakeUpPhrase(() => 0), WAKE_UP_PHRASES[0]);
  assert.equal(getRandomWakeUpPhrase(() => 0.5), WAKE_UP_PHRASES[15]);
  assert.equal(getRandomWakeUpPhrase(() => 0.9999), WAKE_UP_PHRASES[29]);
});

test("keeps injected random values within the phrase list", () => {
  assert.equal(getRandomWakeUpPhrase(() => -0.2), WAKE_UP_PHRASES[0]);
  assert.equal(getRandomWakeUpPhrase(() => 1), WAKE_UP_PHRASES[29]);
});
