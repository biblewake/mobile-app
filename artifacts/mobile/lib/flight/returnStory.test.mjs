import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { RETURN_FALLBACK_KEYS, claimView, nextReturnBeat, returnStoryFor } from "./returnStory.ts";

const fixture = JSON.parse(readFileSync(new URL("../../fixtures/story/release-1-ark.json", import.meta.url), "utf8"));
const run = (over = {}) => ({
  templateId: "ark.intro",
  templateVersion: 1,
  regionKey: "ark",
  rewardItemId: null,
  milestone: null,
  ...over,
});

test("every fixture template returns its own text, scene and keepsake", () => {
  for (const t of fixture.templates) {
    const story = returnStoryFor(run({ templateId: t.templateId, templateVersion: t.version }), fixture);
    assert.equal(story.titleKey, t.textKeys.title);
    assert.equal(story.storyKey, t.textKeys.story);
    assert.equal(story.sceneAssetId, "scene.ark");
    assert.equal(story.keepsake?.itemId, t.rewardItemId, t.templateId);
    assert.equal(story.milestone, t.milestone);
  }
});

test("the intro returns the feather and claims intro_claimed", () => {
  const story = returnStoryFor(run(), fixture);
  assert.equal(story.keepsake?.itemId, "keepsake.feather");
  assert.equal(story.keepsake?.iconAssetId, "icon.keepsake.feather");
  assert.equal(story.milestone, "intro_claimed");
  assert.equal(story.scriptureLink, null);
});

test("the run's keepsake (set at claim) wins over the template's", () => {
  const story = returnStoryFor(run({ rewardItemId: "keepsake.sky-sketch" }), fixture);
  assert.equal(story.keepsake?.itemId, "keepsake.sky-sketch");
});

test("an unknown version uses the latest bundled one; an unknown template still returns (invariant 10)", () => {
  assert.equal(returnStoryFor(run({ templateVersion: 99 }), fixture).titleKey, "story.ark.intro.title");
  const unknown = returnStoryFor(run({ templateId: "ark.not-shipped", rewardItemId: "keepsake.unknown" }), fixture);
  assert.equal(unknown.titleKey, RETURN_FALLBACK_KEYS.title);
  assert.equal(unknown.storyKey, RETURN_FALLBACK_KEYS.story);
  assert.equal(unknown.sceneAssetId, "scene.ark");
  assert.equal(unknown.keepsake, null);
});

test("only a reviewed Scripture link is shown", () => {
  const link = { passagePath: null, ref: { book: "GEN", chapter: 8, verseStart: 11, verseEnd: 11 }, edition: "engwebp", reviewed: true };
  const withLink = (scriptureLink) => ({
    ...fixture,
    templates: [{ ...fixture.templates[0], scriptureLink }],
  });
  assert.deepEqual(returnStoryFor(run(), withLink(link)).scriptureLink, link);
  assert.equal(returnStoryFor(run(), withLink({ ...link, reviewed: false })).scriptureLink, null);
});

test("beats: landing, keepsake, done; other events are ignored", () => {
  assert.equal(nextReturnBeat("landing", "continue"), "keepsake");
  assert.equal(nextReturnBeat("landing", "done"), "landing");
  assert.equal(nextReturnBeat("keepsake", "continue"), "keepsake");
  assert.equal(nextReturnBeat("keepsake", "done"), "done");
  assert.equal(nextReturnBeat("done", "continue"), "done");
});

test("claim outcomes: show, wait or close", () => {
  const rejected = (error, notEligibleReason = null, retryable = false) => ({ status: "rejected", error, notEligibleReason, retryable });
  assert.equal(claimView({ status: "settled" }), "show");
  assert.equal(claimView({ status: "pending" }), "waiting");
  assert.equal(claimView(rejected("not_authenticated", null, true)), "waiting");
  assert.equal(claimView(rejected("not_eligible", "not_returned_yet")), "waiting");
  assert.equal(claimView(rejected("not_eligible", "already_claimed")), "show");
  assert.equal(claimView(rejected("not_eligible", "unknown_run")), "close");
  assert.equal(claimView(rejected("invalid_request")), "close");
});
