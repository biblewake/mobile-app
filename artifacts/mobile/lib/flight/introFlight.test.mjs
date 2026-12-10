import test from "node:test";
import assert from "node:assert/strict";

import {
  INTRO_AWAY_MS,
  INTRO_AWAY_REDUCED_MS,
  INTRO_BEATS,
  INTRO_CLAIM_MAX_DELAY_MS,
  introAwayMs,
  introCelebrates,
  introClaimDelayMs,
  nextIntroBeat,
} from "./introFlight.ts";

const EVENTS = ["fly", "tookOff", "awayElapsed", "landed", "done"];

test("the beats run in order, one event each", () => {
  let beat = "ready";
  const seen = [beat];
  for (const type of EVENTS) {
    beat = nextIntroBeat(beat, { type });
    seen.push(beat);
  }
  assert.deepEqual(seen, [...INTRO_BEATS]);
});

test("any other event leaves the beat alone (double taps, late timers)", () => {
  for (const beat of INTRO_BEATS) {
    const expected = INTRO_BEATS.indexOf(beat);
    for (const [i, type] of EVENTS.entries()) {
      if (i === expected) continue;
      assert.equal(nextIntroBeat(beat, { type }), beat, `${beat} + ${type}`);
    }
  }
  assert.equal(nextIntroBeat("done", { type: "done" }), "done");
});

test("the away beat is short and never a wait (invariant 7)", () => {
  assert.equal(introAwayMs(false), INTRO_AWAY_MS);
  assert.equal(introAwayMs(true), INTRO_AWAY_REDUCED_MS);
  assert.ok(INTRO_AWAY_MS <= 4000 && INTRO_AWAY_REDUCED_MS < INTRO_AWAY_MS);
});

const run = (returnsAtUtc) => ({ adventure: { run: { returnsAtUtc }, storyMilestones: [], unlockedRegions: [] } });

test("the claim waits for returnsAt by server time, not the device clock", () => {
  const now = "2026-12-09T08:00:00.000Z";
  assert.equal(introClaimDelayMs({ serverNowUtc: now, ...run(now) }), 0);
  assert.equal(introClaimDelayMs({ serverNowUtc: now, ...run("2026-12-09T07:59:00.000Z") }), 0);
  assert.equal(introClaimDelayMs({ serverNowUtc: now, ...run("2026-12-09T08:00:30.000Z") }), 30_500);
  assert.equal(introClaimDelayMs({ serverNowUtc: now, ...run("2026-12-09T09:00:00.000Z") }), INTRO_CLAIM_MAX_DELAY_MS);
  assert.equal(introClaimDelayMs({ serverNowUtc: now }), 0);
  assert.equal(introClaimDelayMs({ serverNowUtc: "garbage", ...run(now) }), 0);
});

test("only the first delivery of intro_claimed celebrates", () => {
  const claimed = { adventure: { run: {}, storyMilestones: ["intro_claimed"], unlockedRegions: [] } };
  assert.equal(introCelebrates({ response: claimed, firstDelivery: true }), true);
  assert.equal(introCelebrates({ response: claimed, firstDelivery: false }), false);
  assert.equal(introCelebrates({ response: { adventure: { run: {}, storyMilestones: [], unlockedRegions: [] } }, firstDelivery: true }), false);
  assert.equal(introCelebrates({ response: {}, firstDelivery: true }), false);
});
