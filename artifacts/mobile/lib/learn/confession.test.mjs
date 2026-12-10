// Confessions (BW-G2-08): the settlement body on the Unit 1 fixture. Never scored, never any text.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { CONFESSION_MODES, confessionBody, findConfession, shownLocale } from "./confession.ts";

const bundle = JSON.parse(fs.readFileSync(new URL("../../fixtures/content/unit-01-gods-love.json", import.meta.url), "utf8"));

test("every Unit 1 passage has a confession labelled as a paraphrase", () => {
  for (const p of bundle.passages) {
    assert.equal(p.confession.kind, "paraphrase");
    assert.equal(findConfession([bundle], p.slug).passage, p);
  }
  assert.equal(findConfession([bundle], "gen-1-1"), null);
});

test("the locale is the one shown: exact, then base language, then en", () => {
  const text = { en: "a", pt: "b", "es-MX": "c" };
  assert.equal(shownLocale(text, "es-MX"), "es-MX");
  assert.equal(shownLocale(text, "pt-BR"), "pt");
  assert.equal(shownLocale(text, "fr"), "en");
  assert.equal(shownLocale(bundle.passages[0].confession.text, "en-GB"), "en");
});

test("the body: ids, the mode and completed, never any text", () => {
  const passage = bundle.passages[1];
  for (const mode of CONFESSION_MODES) {
    const body = confessionBody({
      bundle, passage, language: "en", mode,
      activitySessionId: "0b6a1f9e-3c2d-4e5f-8a7b-9c0d1e2f3a4b",
      startedAtUtc: "2026-12-10T07:00:00.000Z", completedAtUtc: "2026-12-10T07:01:00.000Z",
    });
    assert.deepEqual(body, {
      activitySessionId: "0b6a1f9e-3c2d-4e5f-8a7b-9c0d1e2f3a4b",
      startedAtUtc: "2026-12-10T07:00:00.000Z",
      completedAtUtc: "2026-12-10T07:01:00.000Z",
      passagePath: "rooted-in-the-word/unit-01/1jn-4-19",
      contentVersionRef: "rooted-in-the-word/unit-01@1",
      locale: "en",
      mode,
      completed: true,
    });
    const json = JSON.stringify(body);
    assert.ok(!json.includes(passage.confession.text.en.slice(0, 12)), "no confession text");
    assert.ok(!/score|transcript|text/i.test(Object.keys(body).join(",")), "never scored");
  }
});
