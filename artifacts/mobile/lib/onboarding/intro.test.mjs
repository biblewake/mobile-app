import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildChallenge, HEART_PASSAGE, heldThought, INTRO_STEPS, introProgress, isQuestion, momentPassage, nextIntroStep, personalFocus,
  previousIntroStep, projection, QUESTIONS, resumeIntro, suggestedGoal, toggleAnswer, winMessage,
} from "./intro.ts";

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const bundle = read("../../fixtures/content/unit-01-gods-love.json");
const { onboardingIntro: copy, onboardingPractice: practice } = read("../../locales/en/common.json");

test("the bar starts at the first question and only ever moves forward", () => {
  assert.deepEqual(INTRO_STEPS.filter((s) => introProgress(s) === null), ["welcome", "guide", "prepare"]);
  const values = INTRO_STEPS.map(introProgress).filter((v) => v !== null);
  assert.ok(values.every((v, i) => v > 0 && v < 1 && (i === 0 || v > values[i - 1])));
});

test("back retraces every step", () => {
  assert.equal(previousIntroStep("welcome"), null);
  assert.equal(nextIntroStep("rhythm"), null);
  for (const step of INTRO_STEPS.slice(0, -1)) assert.equal(previousIntroStep(nextIntroStep(step)), step);
});

test("an exclusive answer clears the others, and the other way round", () => {
  assert.deepEqual(toggleAnswer("routine", ["phone", "rush"], "none"), ["none"]);
  assert.deepEqual(toggleAnswer("routine", ["none"], "phone"), ["phone"]);
  assert.deepEqual(toggleAnswer("obstacles", ["nothing"], "busy"), ["busy"]);
  assert.deepEqual(toggleAnswer("growth", ["know"], "know"), []);
  assert.deepEqual(toggleAnswer("feeling", ["tired"], "calm"), ["calm"], "one answer replaces the last");
});

test("a relaunch keeps known answers only", () => {
  const state = resumeIntro({
    step: "goal",
    answers: { routine: ["phone", "hacked"], feeling: ["calm", "tired"], needs: "stress", goal: 4, email: "me@example.org", challenged: "yes" },
  });
  assert.deepEqual(state, { step: "goal", answers: { routine: ["phone"], feeling: ["tired"] } });
  assert.deepEqual(resumeIntro({ step: "constructor", answers: { goal: 3, challenged: true } }), { step: "welcome", answers: { goal: 3, challenged: true } });
  assert.deepEqual(resumeIntro(null, "routine"), { step: "routine", answers: {} });
});

test("wording follows the answers and has a neutral fallback", () => {
  assert.deepEqual(personalFocus({}), { growth: null, need: null, message: "moments" });
  assert.deepEqual(personalFocus({ growth: ["discipline", "know"], needs: ["wisdom", "stress"] }), { growth: "know", need: "stress", message: "remember" });
  assert.equal(personalFocus({ growth: ["closer"] }).message, "closer");
  assert.equal(personalFocus({ needs: ["fear"] }).message, "peace");
  assert.equal(personalFocus({ obstacles: ["consistency"] }).message, "consistency");
  assert.equal(personalFocus({ needs: ["temptation"] }).message, "moments");
  assert.equal(winMessage({}), "beginner");
  assert.equal(winMessage({ verses: ["few"], recall: ["instant"] }), "beginner");
  assert.equal(winMessage({ verses: ["many"], recall: ["struggle"] }), "ready");
  assert.equal(winMessage({ verses: ["some"] }), "growing");
  assert.equal(winMessage({ verses: ["most"], recall: ["effort"] }), "experienced");
});

test("the goal is suggested by experience, and the projection is simple arithmetic", () => {
  assert.deepEqual([undefined, "none", "few", "unsure", "some", "many", "most"].map((v) => suggestedGoal(v ? { verses: [v] } : {})), [1, 1, 1, 1, 3, 3, 5]);
  assert.deepEqual(projection(3), [12, 39, 78, 156]);
  assert.deepEqual(projection(7), [28, 91, 182, 364]);
});

test("every verse shown is in the seeded content, for every need", () => {
  const slugs = new Set(bundle.passages.map((p) => p.slug));
  assert.ok(slugs.has(HEART_PASSAGE));
  assert.ok(slugs.has(momentPassage({})));
  for (const need of QUESTIONS.needs.choices) assert.ok(slugs.has(momentPassage({ needs: [need] })), need);
});

test("the puzzle is cut from the World English Bible text, with one right answer", () => {
  const c = buildChallenge(bundle, "engwebp");
  const verse = bundle.verses.find((v) => v.edition === "engwebp" && v.book === "1JN" && v.chapter === 4 && v.verse === 19).text;
  assert.equal(c.before + c.answer + c.after, verse);
  assert.equal(new Set(c.options).size, 4);
  assert.ok(c.options.includes(c.answer));
  assert.equal(buildChallenge({ ...bundle, passages: [] }, "engwebp"), null);
});

test("every question and answer has its words, and no screen quotes a statistic", () => {
  assert.equal(INTRO_STEPS.filter(isQuestion).length, 8);
  for (const step of Object.keys(QUESTIONS)) {
    assert.ok(copy.question[step], step);
    assert.deepEqual(Object.keys(copy.choice[step]).sort(), [...QUESTIONS[step].choices].sort(), step);
  }
  assert.doesNotMatch(JSON.stringify(copy), /%|percent|survey/i);
});

test("the thought beside the verse is the person's own, or a general one", () => {
  assert.equal(heldThought({}), null);
  assert.equal(heldThought({ thoughts: ["none"] }), null);
  assert.equal(heldThought({ thoughts: ["alone", "future"] }), "future");
  assert.deepEqual(toggleAnswer("thoughts", ["fear"], "none"), ["none"]);
  for (const id of QUESTIONS.thoughts.choices.filter((c) => c !== "none")) assert.ok(practice.thought[id], id);
  assert.ok(practice.thought.general);
});
