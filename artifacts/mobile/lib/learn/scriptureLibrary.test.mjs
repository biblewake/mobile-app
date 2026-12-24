import { readFileSync } from "node:fs";
import { alarmVerseChoices } from "./alarmVerses.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { buildProgressView } from "./progressView.ts";
import { FILTERS, libraryEntries, matchesFilter, newAlarmLink, recallHistory, searchLibrary } from "./scriptureLibrary.ts";

const unit = JSON.parse(readFileSync(new URL("../../fixtures/content/unit-01-gods-love.json", import.meta.url), "utf8"));
const TODAY = "2026-12-24";
let n = 0;
const lesson = (slug, localDate, score = 1, pathway = "rooted-in-the-word") => ({
  activitySessionId: `s${++n}`, activityType: "lesson", localDate, passagePath: `${pathway}/unit-01/${slug}`, edition: "engwebp", completed: true, unaidedRecallScore: score,
});
const review = (slug, localDate, recallScore = 1) => ({
  activitySessionId: `s${++n}`, activityType: "review", localDate, passagePath: `rooted-in-the-word/unit-01/${slug}`, edition: "engwebp", completed: true, recallScore, passed: recallScore >= 0.9,
});
// John 3:16 retained and due; 1 John 4:19 mastered, not due; Romans 5:8 learning, not due.
const history = [
  lesson("jhn-3-16", "2026-11-01"), review("jhn-3-16", "2026-11-02"), review("jhn-3-16", "2026-11-20"),
  lesson("1jn-4-19", "2026-12-21"), review("1jn-4-19", "2026-12-22"),
  lesson("rom-5-8", "2026-12-24", null),
];
const queued = { activityType: "lesson", activitySessionId: "q", passagePath: "rooted-in-the-word/unit-01/jer-31-3", edition: "engwebp", completed: true, completedAtUtc: "2026-12-24T08:00:00Z" };
const entries = libraryEntries([unit], buildProgressView(history, [queued], "engwebp"), TODAY);
const find = (filter = "all", sort = "recent", query = "") =>
  searchLibrary(entries, { filter, sort, query, textOf: (e) => `${e.passage.ref.book} ${e.passage.ref.chapter} sample words` }).map((e) => e.passage.slug);

test("the library holds settled passages only, with overlapping filters", () => {
  assert.deepEqual(find(), ["rom-5-8", "1jn-4-19", "jhn-3-16"]);
  assert.deepEqual(find("learning"), ["rom-5-8"]);
  assert.deepEqual(find("mastered"), ["1jn-4-19", "jhn-3-16"], "retained passages are mastered too");
  assert.deepEqual(find("retained"), ["jhn-3-16"]);
  assert.deepEqual(find("due"), ["jhn-3-16"], "and can still need a review");
  assert.deepEqual(libraryEntries([unit], buildProgressView([], [queued], "engwebp"), TODAY), []);
});

test("every started passage is either learning or mastered", () => {
  for (const e of entries) assert.notEqual(matchesFilter(e, "learning"), matchesFilter(e, "mastered"));
  assert.ok(FILTERS.includes("due"));
});

test("search and sort work together and don't change the source", () => {
  const before = entries.map((e) => e.passage.slug);
  assert.deepEqual(find("all", "reference"), ["jhn-3-16", "rom-5-8", "1jn-4-19"]);
  assert.deepEqual(find("all", "recent", "  WoRdS   rom "), ["rom-5-8"]);
  assert.deepEqual(find("mastered", "recent", "rom"), []);
  assert.deepEqual(entries.map((e) => e.passage.slug), before);
});

test("passages come from every branch, named after it", () => {
  const other = JSON.parse(JSON.stringify(unit).replaceAll("rooted-in-the-word", "peace"));
  other.pathway.title = { en: "Peace" };
  const both = libraryEntries([unit, other], buildProgressView([...history, lesson("jhn-3-16", "2026-12-23", 1, "peace")], [], "engwebp"), TODAY);
  assert.deepEqual(both.map((e) => e.branchTitle.en).filter((t) => t === "Peace"), ["Peace"]);
  assert.equal(both.length, 4);
});

test("history ignores unfinished, assisted, other edition and unrelated recalls", () => {
  const entry = {
    activityType: "lesson",
    edition: "engwebp",
    passagePath: "a",
    localDate: "2026-01-02",
    completed: true,
    unaidedRecallScore: 0.93,
  };
  const data = [
    entry,
    { ...entry, completed: false },
    { ...entry, unaidedRecallScore: null },
    { ...entry, passagePath: "b" },
    { ...entry, edition: "other" },
    { ...entry, activityType: "review", recallScore: 0.97, passed: true },
  ];
  assert.deepEqual(
    recallHistory(data, "a", "engwebp").map((a) => a.score),
    [97, 93],
  );
});

test("all Unit 1 shortcuts round-trip through the new alarm editor without putting text in the URL", () => {
  const bundle = JSON.parse(
    readFileSync(new URL("../../fixtures/content/unit-01-gods-love.json", import.meta.url), "utf8"),
  );
  const choices = alarmVerseChoices([bundle], "engwebp");
  assert.ok(choices.length);
  for (const passage of bundle.passages) {
    const url = new URL(newAlarmLink("/alarms", passage), "https://example.test");
    assert.equal(url.pathname, "/alarms");
    assert.deepEqual([...url.searchParams.keys()], ["open", "passagePath"]);
    assert.equal(url.searchParams.get("open"), "new");
    const match = choices.find((choice) => choice.passagePath === url.searchParams.get("passagePath"));
    assert.equal(match?.passagePath, passage.path);
    assert.ok(match?.text);
  }
});
