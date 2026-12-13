import { readFileSync } from "node:fs";
import { alarmVerseChoices } from "./alarmVerses.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { collection, libraryRows, newAlarmLink, recallHistory } from "./scriptureLibrary.ts";
import { emptyProgress } from "./scheduler.ts";

const passages = ["JHN", "PSA", "ROM"].map((book) => ({ path: book, ref: { book, chapter: 1, verse: 1 } }));
const states = new Map(passages.map(({ path }) => [path, emptyProgress(path, "engwebp")]));
Object.assign(states.get("JHN"), {
  learnedOn: "2026-01-01",
  retainedOn: "2026-02-01",
  masteredOn: "2026-01-15",
  dueOn: "2026-03-01",
  lastScheduledOn: "2026-02-10",
});
Object.assign(states.get("PSA"), { learnedOn: "2026-01-02", dueOn: "2026-03-12" });
const rows = collection(passages, states, "2026-03-01").map((row) => ({
  ...row,
  reference: row.passage.path,
  text: "sample words",
}));
const names = (filter, sort = "recent", query = "") =>
  libraryRows(rows, filter, sort, query).map((row) => row.reference);

test("only introduced passages join the library, retained may still be due", () => {
  assert.deepEqual(names("all"), ["JHN", "PSA"]);
  assert.deepEqual(names("due"), ["JHN"]);
  assert.deepEqual(names("retained"), ["JHN"]);
  assert.deepEqual(names("learning"), ["PSA"]);
  assert.deepEqual(collection(passages, new Map(), "2026-03-01"), []);
});
test("sorts do not mutate source, reference and wording search work together", () => {
  assert.deepEqual(names("all", "bible"), ["PSA", "JHN"]);
  assert.deepEqual(names("all", "next"), ["JHN", "PSA"]);
  assert.deepEqual(names("all", "added"), ["PSA", "JHN"]);
  assert.deepEqual(names("all", "recent", "  WoRdS   psa "), ["PSA"]);
  assert.deepEqual(names("all", "recent", "other"), []);
  assert.equal(rows[0].reference, "JHN");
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
