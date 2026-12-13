import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { savedJourney, CHAPTER_THUMB, collectibleArtId, daysToGo, journeyView, milestoneView } from "./journeyView.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const manifest = JSON.parse(readFileSync(`${root}assets/illustrations/manifest.json`, "utf8"));
const ids = new Set(manifest.assets.map((a) => a.id));
const migration = readFileSync(`${root}supabase/migrations/026_journey_scripture_days.sql`, "utf8");
const locale = JSON.parse(readFileSync(`${root}locales/en/common.json`, "utf8"));
const at = (obj, path) => path.split(".").reduce((o, k) => (o == null ? o : o[k]), obj);

const ms = (milestone, position, daysRequired, daysDone, reachedAtUtc, rewardItemId) => ({
  milestone,
  position,
  titleKey: `journey.milestone.${milestone}.title`,
  released: true,
  daysRequired,
  daysDone,
  reachedAtUtc,
  rewardItemId,
  storyTemplateId: null,
});
const ark = (state, milestones) => ({
  regionKey: "ark",
  position: 1,
  release: "R1",
  titleKey: "story.region.ark.title",
  sceneAssetId: "scene.ark",
  state,
  milestones,
});
const later = (regionKey, position, titleKey) => ({
  regionKey,
  position,
  release: "P1",
  titleKey,
  sceneAssetId: `scene.${regionKey}`,
  state: "locked_release",
  milestones: [],
});
const state = (arkState, milestones, current, activeDaysTotal = 2) => ({
  activeDaysTotal,
  current,
  serverNowUtc: "2026-12-12T08:00:00Z",
  chapters: [later("olive_grove", 3, "story.region.oliveGrove.title"), ark(arkState, milestones), later("first_shore", 2, "story.region.firstShore.title")],
});

test("chapters in story order; the Ark current, the rest coming soon; 1 of 3 started", () => {
  const v = journeyView(
    state("current", [ms("signs_of_hope", 1, 3, 2, null, "collectible.leaf"), ms("land_in_sight", 2, 4, 0, null, "collectible.white-feather")], "signs_of_hope"),
  );
  assert.deepEqual(v.chapters.map((c) => [c.regionKey, c.number, c.display]), [
    ["ark", 1, "current"],
    ["first_shore", 2, "comingSoon"],
    ["olive_grove", 3, "comingSoon"],
  ]);
  assert.equal(v.startedCount, 1);
  assert.equal(v.next.milestone, "signs_of_hope");
  assert.deepEqual([v.next.daysDone, v.next.daysRequired, v.next.percent, v.next.collectible], [2, 3, 67, "leaf"]);
  assert.equal(v.chapters[1].afterTitleKey, "story.region.ark.title");
  assert.equal(daysToGo(v.next), 1);
});

test("reached milestones keep their collectible and count as full", () => {
  const v = journeyView(
    state(
      "current",
      [ms("signs_of_hope", 1, 3, 3, "2026-12-10T08:00:00Z", "collectible.leaf"), ms("land_in_sight", 2, 4, 1, null, "collectible.white-feather")],
      "land_in_sight",
      4,
    ),
  );
  const c = v.chapters[0];
  assert.deepEqual(c.reached.map((m) => [m.milestone, m.collectible, m.percent]), [["signs_of_hope", "leaf", 100]]);
  assert.equal(c.current.milestone, "land_in_sight");
  assert.deepEqual([c.current.daysDone, c.current.daysRequired], [1, 4]);
});

test("all reached: no next milestone; the chapter is completed", () => {
  const v = journeyView(
    state("completed", [ms("signs_of_hope", 1, 3, 3, "2026-12-10T08:00:00Z", "collectible.leaf")], null, 14),
  );
  assert.equal(v.next, null);
  assert.equal(v.allReached, true);
  assert.equal(v.chapters[0].display, "completed");
  assert.equal(v.chapters[0].current, null);
  assert.equal(daysToGo(null), 0);
});

test("server numbers are clamped, never trusted past their bounds", () => {
  const m = milestoneView(ms("x", 1, 3, 9, null, null));
  assert.deepEqual([m.daysDone, m.progress, m.collectible], [3, 1, null]);
  const neg = milestoneView(ms("x", 1, 3, -2, null, "bogus"));
  assert.deepEqual([neg.daysDone, neg.progress, neg.collectible], [0, 0, null]);
  assert.equal(milestoneView(ms("x", 1, 0, 0, null, null)).progress, 0);
});

test("unreleased milestones are not shown", () => {
  const hidden = { ...ms("future", 9, 5, 0, null, null), released: false };
  const v = journeyView(state("current", [ms("signs_of_hope", 1, 3, 0, null, "collectible.leaf"), hidden], "signs_of_hope"));
  assert.deepEqual(v.chapters[0].milestones.map((m) => m.milestone), ["signs_of_hope"]);
});

test("every seeded milestone has a title key in the locale and collectible art", () => {
  const rows = [...migration.matchAll(/\('([a-z_]+)', \d+, '[a-z_]+', \d+, 'R1', '([a-z_.]+)', '([a-z.-]+)'\)/g)];
  assert.equal(rows.length, 3);
  for (const [, , titleKey, reward] of rows) {
    assert.equal(typeof at(locale, titleKey), "string", titleKey);
    assert.ok(ids.has(collectibleArtId(reward)), reward);
  }
});

test("chapter thumbnails are library assets", () => {
  for (const id of Object.values(CHAPTER_THUMB)) assert.ok(ids.has(id), id);
  assert.equal(collectibleArtId("collectible.golden-drop"), "golden-drop");
});

test("offline Journey is only visible to the account that saved it", () => {
  const saved = { userId: "first", journey: { activeDaysTotal: 3 } };
  assert.equal(savedJourney("first", saved), saved.journey);
  assert.equal(savedJourney("other", saved), null);
  assert.equal(savedJourney(null, saved), null);
  assert.equal(savedJourney("first", null), null);
});
