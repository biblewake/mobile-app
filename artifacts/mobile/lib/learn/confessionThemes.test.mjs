import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { availableThemes, chooseFocus, confessionItems, focusOn, parseFocus, searchByWords } from "./confessionThemes.ts";
import { validateBundle } from "./bundle.ts";

const bundle = JSON.parse(fs.readFileSync(new URL("../../fixtures/content/unit-01-gods-love.json", import.meta.url), "utf8"));
const themed = (n) => {
  const copy = structuredClone(bundle);
  copy.passages.slice(0, n).forEach((p) => { p.confession.themes = ["peace-and-trust", "not-a-theme"]; });
  return copy;
};

test("today's content has six confessions and no themes", () => {
  const items = confessionItems([bundle]);
  assert.deepEqual(items.map((i) => i.slug), bundle.unit.passages);
  assert.deepEqual(availableThemes(items), []);
});

test("a theme appears at three confessions; unknown names are ignored; repeated passages count once", () => {
  assert.deepEqual(availableThemes(confessionItems([themed(2)])), []);
  const [group, ...rest] = availableThemes(confessionItems([themed(3), bundle]));
  assert.equal(rest.length, 0);
  assert.deepEqual([group.theme, group.items.length], ["peace-and-trust", 3]);
  assert.equal(confessionItems([bundle, bundle]).length, 6);
});

test("a bundle with themes already passes this app's validator", () => {
  assert.deepEqual(validateBundle(themed(3)), validateBundle(bundle));
});

test("a new focus applies now, or tomorrow when today's session has begun", () => {
  const now = chooseFocus(null, "gratitude", "2026-12-31", false);
  assert.equal(focusOn(now, "2026-12-31"), "gratitude");
  const later = chooseFocus(now, "peace-and-trust", "2026-12-31", true);
  assert.equal(focusOn(later, "2026-12-31"), "gratitude");
  assert.equal(focusOn(later, "2027-01-01"), "peace-and-trust");
  // Changing it again the same day still keeps today's set.
  assert.equal(focusOn(chooseFocus(later, null, "2026-12-31", true), "2026-12-31"), "gratitude");
  assert.equal(focusOn(null, "2026-12-31"), null);
});

test("a stored focus is read safely", () => {
  const focus = { theme: "gratitude", from: "2026-12-24", previous: null };
  assert.deepEqual(parseFocus(JSON.stringify(focus)), focus);
  assert.deepEqual(parseFocus(JSON.stringify({ ...focus, theme: "retired" })), { ...focus, theme: null });
  for (const raw of [null, "", "{", "null", "[]", '{"theme":"gratitude"}']) assert.equal(parseFocus(raw), null);
});

test("search ignores case and accents and needs every word", () => {
  const rows = [["John 3:16", "God loves me"], ["Psalm 46:1", "Él es mi refugio"]];
  const find = (q) => searchByWords(rows, q, (r) => r).map((r) => r[0]);
  assert.deepEqual(find("  LOVES john "), ["John 3:16"]);
  assert.deepEqual(find("el refugio"), ["Psalm 46:1"]);
  assert.deepEqual(find("46:1"), ["Psalm 46:1"]);
  assert.deepEqual(find("john refugio"), []);
  assert.equal(find(" ").length, 2);
});
