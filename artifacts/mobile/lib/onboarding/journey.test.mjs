import { test } from "node:test";
import assert from "node:assert/strict";
import { ONBOARDING_PAGES } from "../contracts/navigation.ts";
import { introProgress, STEPS_AFTER } from "./intro.ts";
import {
  differentOwner,
  recoverRegistration,
  advance,
  previous,
  resumeJourney,
  AFTER_INTRO,
  canGoBack,
  nextSub,
  onboardingProgress,
  SUBSTEPS,
  reminderAction,
  alarmAction,
  verifiedGuest,
} from "./journey.ts";

test("all 29 pages are distinct and the old draft resumes at its corresponding chapter", () => {
  assert.equal(new Set(ONBOARDING_PAGES).size, 29);
  assert.equal(ONBOARDING_PAGES.length, 29);
  assert.equal(resumeJourney(null, "onboarding.alarmPermission").page, 21);
  assert.equal(resumeJourney({ page: 30 }, "constructor").page, 1);
  assert.equal(resumeJourney({ page: 29 }).page, 27);
  assert.equal(resumeJourney({ page: 28, preparedFor: "uid" }).page, 28);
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
test("back cannot replay a submission or register a second alarm", () => {
  for (const p of [12, 15, 28]) {
    const j = advance(resumeJourney({ page: p - 1, history: [1] }), p);
    assert.equal(previous(j), j);
  }
  const j = resumeJourney({ page: 29, preparedFor: "uid", history: [28] });
  assert.equal(previous(j), j);
});
test("a returning user or interrupted alarm save never initiates another registration", () => {
  assert.equal(alarmAction({}, true, true), "skip");
  assert.equal(alarmAction({}, false, false), "skip");
  assert.equal(alarmAction({ savingAlarm: true }, true, false), "reconcile");
  assert.equal(alarmAction({ alarmId: "saved" }, true, false), "skip");
  assert.equal(alarmAction({}, true, false), "add");
});
test("password setup requires the same verified account", () => {
  const account = { id: "a", email_confirmed_at: "now", is_anonymous: false, email: "Me@example.org" };
  assert.equal(verifiedGuest(account, "a", "me@example.org"), true);
  for (const patch of [
    { id: "b" },
    { email_confirmed_at: undefined },
    { is_anonymous: true },
    { email: "other@example.org" },
  ]) {
    assert.equal(verifiedGuest({ ...account, ...patch }, "a", "me@example.org"), false);
  }
});
test("Android notification denial after alarm setup goes to settings without a second prompt", () => {
  assert.equal(reminderAction("android", "denied", true), "settings");
  assert.equal(reminderAction("ios", "not_asked", true), "request");
  assert.equal(reminderAction("ios", "granted", false), "enabled");
  assert.equal(reminderAction("web", "granted", true), "unsupported");
});

test("interrupted registration is tied to the exact alarm and account", () => {
  const j = resumeJourney({
    page: 27,
    savingAlarm: true,
    registrationId: "unique-id",
    registrationOwner: "first",
  });
  assert.equal(recoverRegistration(j, "first"), "unique-id");
  assert.equal(recoverRegistration(j, "second"), undefined);
  assert.equal(recoverRegistration({ ...j, savingAlarm: false }, "first"), undefined);
  assert.equal(recoverRegistration({ ...j, registrationId: undefined }, "first"), undefined);
});

test("failed alarm saves remain bound to the first user even on retry", () => {
  const failed = resumeJourney({ page: 27, savingAlarm: false, registrationOwner: "first" });
  assert.equal(differentOwner(failed, "second"), true);
  assert.equal(differentOwner(failed, null), true);
  assert.equal(differentOwner(failed, "first"), false);
  assert.equal(differentOwner(resumeJourney({ page: 27 }), "second"), false);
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
