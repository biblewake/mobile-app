import { test } from "node:test";
import assert from "node:assert/strict";
import { ONBOARDING_PAGES } from "../contracts/navigation.ts";
import {
  differentOwner,
  recoverRegistration,
  advance,
  previous,
  resumeJourney,
  reminderAction,
  alarmAction,
  verifiedGuest,
} from "./journey.ts";

test("all 29 pages are distinct and the old draft resumes at its corresponding chapter", () => {
  assert.equal(new Set(ONBOARDING_PAGES).size, 29);
  assert.equal(ONBOARDING_PAGES.length, 29);
  assert.equal(resumeJourney(null, "onboarding.alarmPermission").page, 23);
  assert.equal(resumeJourney({ page: 30 }, "constructor").page, 1);
  assert.equal(resumeJourney({ page: 29 }).page, 27);
  assert.equal(resumeJourney({ page: 28, preparedFor: "uid" }).page, 28);
});
test("relaunch drops malformed choices and credentials", () => {
  const j = resumeJourney({
    page: 7,
    history: [0, 2, 2, 6, 9],
    password: "secret",
    answers: {
      reason: "wake",
      obstacles: ["phone", "other", "forget"],
      familiarity: "unknown",
      email: "secret",
    },
  });
  assert.deepEqual(j.history, [2, 6]);
  assert.deepEqual(j.answers, { reason: "wake", obstacles: ["phone", "forget"], familiarity: undefined });
  assert.equal(JSON.stringify(j).includes("secret"), false);
});
test("back follows visited pages, correcting a skip clears its marker", () => {
  const alarm = advance(resumeJourney({ page: 9 }), 18, true);
  const pledge = advance(advance(alarm, 19), 25, true);
  assert.deepEqual(pledge.skipped, [9, 19]);
  assert.equal(previous(pledge).page, 19);
  assert.equal(previous(alarm).page, 9);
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
test("a draft saved on a retired story page goes on to the rhythm page (D-038)", () => {
  for (const page of [6, 7, 8]) assert.equal(resumeJourney({ page }).page, 9);
  assert.equal(resumeJourney(null, "onboarding.meetCompanion").page, 9);
  assert.equal(resumeJourney({ page: 5 }).page, 5);
});
