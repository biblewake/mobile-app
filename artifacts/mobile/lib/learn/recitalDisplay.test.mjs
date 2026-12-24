import test from "node:test";
import assert from "node:assert/strict";
import { elapsedTime, METER_BARS, nextLevels } from "./recitalDisplay.ts";

test("meter uses only the most recent 25 normalized samples, including silence", () => {
  let levels = [];
  for (let i = 0; i < 100; i++) levels = nextLevels(levels, i / 100);
  assert.equal(levels.length, METER_BARS);
  assert.equal(levels[0], 0.75);
  assert.equal(levels.at(-1), 0.99);
  assert.deepEqual([-1, 2, NaN, Infinity, 0].map(n => nextLevels([], n)[0]), [0, 1, 0, 0, 0]);
});

test("timer counts elapsed time across delayed ticks and minute boundaries", () => {
  assert.deepEqual([-5, 999, 13050, 60000, 121250].map(elapsedTime), ["0:00", "0:00", "0:13", "1:00", "2:01"]);
});
