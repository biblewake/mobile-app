// The dove's name check (BW-G2-07) on the companion contract's COMPANION_NAME rules.
import test from "node:test";
import assert from "node:assert/strict";

import { checkCompanionName, graphemeCount } from "./companionName.ts";
import { COMPANION_NAME, COMPANION_NAME_ERROR_KEYS } from "../contracts/companion.ts";
import fs from "node:fs";

test("names in any script, with emoji, are accepted and tidied", () => {
  assert.deepEqual(checkCompanionName("  Pip  "), { ok: true, name: "Pip" });
  assert.deepEqual(checkCompanionName("Olive   Branch"), { ok: true, name: "Olive Branch" });
  for (const name of ["Mañana", "Пирожок", "ハト", "سلام", "Dove 2", "O'Neil", "Pip 🕊️", "👨‍👩‍👧"]) {
    assert.equal(checkCompanionName(name).ok, true, name);
  }
});

test("empty and whitespace-only names are refused", () => {
  assert.deepEqual(checkCompanionName(""), { ok: false, error: "empty" });
  assert.deepEqual(checkCompanionName("   \n "), { ok: false, error: "empty" });
});

test("names over the limit are refused, counted as people see characters", () => {
  assert.equal(checkCompanionName("a".repeat(COMPANION_NAME.maxGraphemes)).ok, true);
  assert.deepEqual(checkCompanionName("a".repeat(COMPANION_NAME.maxGraphemes + 1)), { ok: false, error: "too_long" });
  // One family emoji is one character to a person, several code points to the server.
  assert.equal(graphemeCount("👨‍👩‍👧"), 1);
});

test("control, bidi-override and symbol-only names are refused", () => {
  assert.deepEqual(checkCompanionName("Pip\u202E"), { ok: false, error: "invalid_character" });
  assert.deepEqual(checkCompanionName("Pip\u0007"), { ok: false, error: "invalid_character" });
  assert.deepEqual(checkCompanionName("<Pip>"), { ok: false, error: "invalid_character" });
  assert.deepEqual(checkCompanionName("..."), { ok: false, error: "invalid_character" });
});

test("every error has its English string", () => {
  const common = JSON.parse(fs.readFileSync(new URL("../../locales/en/common.json", import.meta.url), "utf8"));
  for (const key of Object.values(COMPANION_NAME_ERROR_KEYS)) {
    const value = key.split(".").reduce((node, part) => node?.[part], common);
    assert.equal(typeof value, "string", key);
  }
});
