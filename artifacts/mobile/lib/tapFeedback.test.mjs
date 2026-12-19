import assert from "node:assert/strict";
import { test } from "node:test";
import { withTapFeedback } from "./hapticsAdapter.ts";

test("a medium tap runs once after the action and cannot delay it", () => {
  const calls = [];
  const press = withTapFeedback(
    (value) => calls.push(value),
    true,
    () => {
      calls.push("medium");
      return Promise.reject(new Error());
    },
  );
  press("action");
  assert.deepEqual(calls, ["action", "medium"]);
});

test("silent and disabled targets do not request feedback", () => {
  let actions = 0;
  const action = () => {
    actions += 1;
  };
  const impact = () => {
    assert.fail("unexpected feedback");
  };
  assert.equal(withTapFeedback(action, false, impact), action);
  withTapFeedback(action, false, impact)();
  assert.equal(actions, 1);
  assert.equal(withTapFeedback(undefined, true, impact), undefined);
});
