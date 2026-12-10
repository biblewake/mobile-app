// Normalization and tokenization for scoring (BW-G2-05): matches the content schema's reference
// normalize() on the Unit 1 fixture, and the extra matching steps behave.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import {
  editDistance,
  equivalenceTable,
  foldEquivalences,
  isNearSpelling,
  normalizeText,
  tokenTexts,
  tokenize,
} from "./normalize.ts";
import { NORMALIZATION_STEPS } from "../contracts/content-schema.ts";

const bundle = JSON.parse(fs.readFileSync(new URL("../../fixtures/content/unit-01-gods-love.json", import.meta.url), "utf8"));
const rules = bundle.scoring[0];

/** Copy of the reference in lib/contracts/content-schema.test.mjs. */
function referenceNormalize(text) {
  return text
    .replace(/[‘’ʼ]/g, "'")
    .toLowerCase()
    .replace(/["“”]|(^|\s)'|'(?=\s|$)/g, "$1")
    .replace(/[.,;:!?()—–]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

test("the fixture's normalization steps are the contract's, in order", () => {
  assert.deepEqual(rules.normalization, [...NORMALIZATION_STEPS]);
});

test("normalizeText matches the reference on every verse and chunk of Unit 1", () => {
  const samples = [
    ...bundle.verses.map((v) => v.text),
    ...bundle.passages.flatMap((p) => p.chunks.engwebp),
    "the LORD's",
    "the Lord’s",
    "saying, “Yes, I have",
    "his mercies don’t fail.",
    "'quoted' words",
  ];
  for (const s of samples) assert.equal(normalizeText(s, rules.normalization), referenceNormalize(s), s);
});

test("the contract's own cases", () => {
  const n = (t) => normalizeText(t, rules.normalization);
  assert.equal(n("the LORD's"), n("the Lord’s"));
  assert.equal(n("saying, “Yes, I have"), "saying yes i have");
  assert.equal(n("his mercies don’t fail."), "his mercies don't fail");
  assert.equal(n("'quoted' words"), "quoted words");
});

test("equivalences fold to one token, in both directions", () => {
  const t = (s) => tokenTexts(s, rules, "en");
  assert.deepEqual(t("don't"), t("do not"));
  assert.deepEqual(t("loving kindness"), t("lovingkindness"));
  assert.deepEqual(t("loving kindnesses"), t("lovingkindnesses"));
  assert.notDeepEqual(t("loving kindness"), t("loving kindnesses"));
  assert.deepEqual(t("it's"), t("it is"), "built-in English contraction");
  assert.equal(t("do not")[0].startsWith("="), true, "canonical tokens can't clash with words");
});

test("folded tokens remember the words they cover", () => {
  const tokens = tokenize("his mercies do not fail", rules, "en");
  const folded = tokens.find((x) => x.text.startsWith("="));
  assert.deepEqual([folded.firstWord, folded.lastWord], [2, 3]);
  const table = equivalenceTable(rules, "en");
  assert.equal(foldEquivalences(tokenize("do", rules, "en"), table)[0].text, "do");
});

test("numbers are spelled out in English and hyphens split", () => {
  const t = (s) => tokenTexts(s, rules, "en");
  assert.deepEqual(t("John 3 16"), ["john", "three", "sixteen"]);
  assert.deepEqual(t("42"), ["forty", "two"]);
  assert.deepEqual(t("1st"), ["first"]);
  assert.deepEqual(t("118"), ["one", "hundred", "eighteen"]);
  assert.deepEqual(t("well-known"), ["well", "known"]);
  assert.deepEqual(tokenTexts("3", rules, "fr"), ["3"], "other languages keep digits");
});

test("edit distance and near spellings", () => {
  assert.equal(editDistance("commends", "commands"), 1);
  assert.equal(editDistance("", "abc"), 3);
  assert.equal(isNearSpelling("commends", "commands"), true);
  assert.equal(isNearSpelling("faithfulness", "faithfullness"), true);
  assert.equal(isNearSpelling("he", "we"), false, "short words are never near");
  assert.equal(isNearSpelling("love", "loved"), true);
  assert.equal(isNearSpelling("death", "depth"), true);
  assert.equal(isNearSpelling("height", "depth"), false);
});
