import test from "node:test";
import assert from "node:assert/strict";

import { resolveCompanionName } from "./companionName.ts";

test("offline or signed out keeps the cached name", () => {
  assert.equal(resolveCompanionName("Pip", undefined), "Pip");
  assert.equal(resolveCompanionName(null, undefined), null);
});

test("the server's answer wins when it could be read", () => {
  assert.equal(resolveCompanionName("Pip", "Olive"), "Olive");
  assert.equal(resolveCompanionName(null, "Olive"), "Olive");
});

test("no companion, or a blank name, shows the default (null)", () => {
  assert.equal(resolveCompanionName("Pip", null), null);
  assert.equal(resolveCompanionName("Pip", "   "), null);
});
