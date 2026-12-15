import test from "node:test";
import assert from "node:assert/strict";
import { encodeRecoveryCache, readRecoveryCache } from "./recoveryCache.ts";

const enabled = { id: "one", enabled: true };
const disabled = { id: "two", enabled: false };
test("only the original owner may recover enabled alarms, including local guests", () => {
  for (const owner of ["first", null]) {
    const raw = encodeRecoveryCache(owner, [enabled, disabled]);
    assert.deepEqual(readRecoveryCache(raw, owner), [enabled]);
    for (const other of ["second", undefined, owner === null ? "first" : null])
      assert.deepEqual(readRecoveryCache(raw, other), []);
  }
});
test("old, unowned and unreadable caches never schedule another account's alarms", () => {
  for (const raw of [null, "{", "null", JSON.stringify([enabled]), JSON.stringify({alarms:[enabled]})])
    assert.deepEqual(readRecoveryCache(raw, null), []);
});
