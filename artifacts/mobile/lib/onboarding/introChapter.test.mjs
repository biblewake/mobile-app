import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { questions, replyKey, toggleObstacle } from "./introChapter.ts";

const { introChapter: copy } = JSON.parse(readFileSync(new URL("../../locales/en/common.json", import.meta.url), "utf8"));

test("multiple obstacles exclude 'nothing', and every choice can be cleared", () => {
  const selected = Object.freeze(["phone", "forget"]);
  assert.deepEqual(toggleObstacle(selected, "none"), ["none"]);
  assert.deepEqual(toggleObstacle(["none"], "phone"), ["phone"]);
  assert.deepEqual(toggleObstacle(["none"], "none"), []);
  assert.deepEqual(toggleObstacle(selected, "phone"), ["forget"]);
  assert.deepEqual(toggleObstacle(selected, "snooze"), ["phone", "forget", "snooze"]);
});

test("optional answers personalize the next bubble only and unknown restored answers fall back", () => {
  for (const [page, { field, choices }] of Object.entries(questions)) {
    const next = Number(page) + 1;
    const fallback = replyKey(next, {});
    assert.ok(copy[fallback]);
    assert.equal(replyKey(next, { [field]: field === "obstacles" ? ["unknown"] : "unknown" }), fallback);
    for (const value of choices) {
      assert.equal(copy.choices[value].length, 2);
      const answer = { [field]: field === "obstacles" ? [value] : value };
      const key = replyKey(next, answer);
      assert.notEqual(key, fallback);
      assert.ok(key.split(".").reduce((obj, part) => obj[part], copy));
      assert.equal(replyKey(Number(page), answer), replyKey(Number(page), {}));
    }
  }
});

