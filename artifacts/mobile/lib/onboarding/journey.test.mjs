import { test } from "node:test";
import assert from "node:assert/strict";
import { introProgress, STEPS_AFTER } from "./intro.ts";
import {
  advance,
  previous,
  resumeJourney,
  AFTER_INTRO,
  canGoBack,
  nextSub,
  onboardingProgress,
  SUBSTEPS,
} from "./journey.ts";

test("a draft from any earlier version resumes at the nearest screen", () => {
  const places = new Set(AFTER_INTRO.map((key) => parseInt(key, 10)).concat(1, 11));
  for (let page = 1; page <= 29; page += 1) assert.ok(places.has(resumeJourney({ page }).page), `page ${page}`);
  assert.equal(resumeJourney(null, "onboarding.alarmPermission").page, 21);
  assert.equal(resumeJourney({ page: 30 }, "constructor").page, 1);
  assert.equal(resumeJourney({ page: 29 }).page, 26);
  assert.equal(resumeJourney({ page: 28, preparedFor: "uid" }).page, 27);
});
test("relaunch drops malformed choices and credentials", () => {
  const j = resumeJourney({
    page: 12,
    history: [0, 2, 2, 6, 11, 14],
    password: "secret",
    intro: { step: "rhythm", answers: { growth: ["know", "other"], email: "secret" } },
  });
  assert.deepEqual(j.history, [1, 11], "old intro pages are one page now");
  assert.deepEqual(j.intro, { step: "rhythm", answers: { growth: ["know"] } });
  assert.equal(JSON.stringify(j).includes("secret"), false);
});
test("back follows visited pages, correcting a skip clears its marker", () => {
  const alarm = advance(resumeJourney({ page: 1 }), 18, true);
  const pledge = advance(advance(alarm, 19), 25, true);
  assert.deepEqual(pledge.skipped, [1, 19]);
  assert.equal(previous(pledge).page, 19);
  assert.equal(previous(alarm).page, 1);
  assert.deepEqual(advance(previous(alarm), 10).skipped, []);
});
test("back cannot replay a submission or change an alarm that is already set", () => {
  for (const p of [12, 15, 27]) {
    const j = advance(resumeJourney({ page: p - 1, history: [1] }), p);
    assert.equal(previous(j), j);
  }
  const preparing = advance(resumeJourney({ page: 25, history: [21] }), 26);
  assert.equal(previous(preparing).page, 25, "nothing is set yet");
  assert.equal(canGoBack({ ...preparing, alarmId: "a" }), false);
});
test("a draft from before the alarm moved ahead of the account sets it first, under its old id", () => {
  const j = resumeJourney({ page: 27, savingAlarm: true, registrationId: "unique-id", registrationOwner: "first" });
  assert.deepEqual([j.page, j.registrationId, j.alarmId], [26, "unique-id", undefined]);
  assert.equal(resumeJourney({ page: 27, preparedFor: "uid", alarmId: "a" }).page, 27);
});
test("a draft from the old intro goes on at the first question, and later ones stay put", () => {
  for (const page of [2, 5, 6, 8, 9]) {
    const j = resumeJourney({ page, answers: { reason: "wake" } });
    assert.deepEqual([j.page, j.intro], [1, { step: "routine", answers: {} }]);
  }
  assert.deepEqual(resumeJourney(null, "onboarding.meetCompanion").intro.step, "routine");
  assert.equal(resumeJourney({ page: 1 }).intro.step, "welcome");
  const practising = resumeJourney({ page: 10, history: [1, 9] });
  assert.equal(practising.page, 10);
  assert.deepEqual([previous(practising).page, previous(practising).intro.step], [1, "rhythm"]);
});
test("the intro survives a relaunch where it was", () => {
  const saved = { page: 1, intro: { step: "goal", answers: { verses: ["some"], goal: 3 } } };
  assert.deepEqual(resumeJourney(JSON.parse(JSON.stringify(saved))).intro, saved.intro);
});

test("a page with several screens is walked in order, and Back retraces it", () => {
  let j = advance(resumeJourney({ page: 12 }), 13);
  const seen = [j.sub];
  for (let n = nextSub(j); n; n = nextSub(n)) { j = n; seen.push(j.sub); }
  assert.deepEqual(seen, [...SUBSTEPS[13]]);
  const said = advance(j, 14);
  assert.equal(said.sub, undefined);
  assert.deepEqual([previous(said).page, previous(said).sub], [13, "verse"]);
  assert.equal(previous(previous(said)).sub, "speak");
  assert.deepEqual([previous(resumeJourney({ page: 13, history: [12] })).page], [12]);
});
test("the first spark plays once: no way back into it, and a relaunch keeps its place", () => {
  const spark = advance(advance(resumeJourney({ page: 14, history: [13] }), 15), 16);
  assert.equal(spark.sub, "spark");
  assert.equal(canGoBack(spark), false);
  const streak = nextSub(spark);
  assert.equal(canGoBack(streak), false);
  assert.equal(resumeJourney(JSON.parse(JSON.stringify(streak))).sub, "streak");
  assert.equal(canGoBack(advance(streak, 18)), false);
  assert.equal(canGoBack(advance(resumeJourney({ page: 13 }), 18, true)), true, "skipping practice can be undone");
});
test("drafts on pages V2 no longer has go to the nearest one", () => {
  assert.deepEqual([17, 20, 22, 23, 24].map((page) => resumeJourney({ page }).page), [18, 19, 21, 21, 21]);
  assert.equal(resumeJourney({ page: 13, sub: "constructor" }).sub, "thoughts");
  assert.deepEqual(resumeJourney({ page: 25, history: [18, 19, 20, 21, 22, 24] }).history, [18, 19, 21]);
});
test("one bar for all of onboarding, never going back", () => {
  assert.equal(AFTER_INTRO.length, STEPS_AFTER);
  const intro = resumeJourney(null).intro;
  const values = AFTER_INTRO.map((key) => {
    const [page, sub] = key.split(".");
    return onboardingProgress({ page: Number(page), sub, intro });
  });
  assert.ok(values[0] > introProgress("rhythm"));
  assert.ok(values.every((v, i) => i === 0 || v > values[i - 1]));
  assert.equal(values.at(-1), 1);
  assert.equal(onboardingProgress({ page: 1, intro }), null);
});
