// The Scripture tree's branches and the Memorize home plan (V3): content decides the branches,
// the server's history decides the numbers, and the scheduler decides what comes next.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { branchesOf, branchRows, memorizePlan } from "./branches.ts";
import { buildProgressView, statusLabelKey } from "./progressView.ts";

const read = (path) => JSON.parse(fs.readFileSync(new URL(path, import.meta.url), "utf8"));
const unit1 = read("../../fixtures/content/unit-01-gods-love.json");
const common = read("../../locales/en/common.json");
const EDITION = "engwebp";
const TODAY = "2026-12-24";

/** The Unit 1 fixture under another pathway and unit slug: only paths and titles change. */
function bundle(pathway, unit = "unit-01", position = 1) {
  const path = `${pathway}/${unit}`;
  return {
    ...unit1,
    pathway: { ...unit1.pathway, slug: pathway, position, title: { en: pathway } },
    unit: { ...unit1.unit, slug: unit, path, pathway },
    passages: unit1.passages.map((p) => ({ ...p, path: `${path}/${p.slug}` })),
  };
}
const A = "alpha";
const B = "beta";
const slugs = unit1.unit.passages;
const path = (i, pathway = A, unit = "unit-01") => `${pathway}/${unit}/${slugs[i]}`;

let n = 0;
const sid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const lesson = (passagePath, localDate, score = null) => ({
  activitySessionId: sid(), localDate, activityType: "lesson", passagePath, edition: EDITION, completed: true, unaidedRecallScore: score,
});
const review = (passagePath, localDate, score = 1) => ({
  activitySessionId: sid(), localDate, activityType: "review", passagePath, edition: EDITION, completed: true, recallScore: score, passed: score >= 0.9,
});
const queued = (passagePath, completedAtUtc = `${TODAY}T12:00:00Z`) => ({
  activityType: "lesson", activitySessionId: sid(), passagePath, edition: EDITION, completed: true, completedAtUtc,
});
const plan = (bundles, history = [], pending = []) =>
  memorizePlan({ bundles, view: buildProgressView(history, pending, EDITION), edition: EDITION, today: TODAY });

test("today's content is one branch; another pathway in the data is another branch", () => {
  assert.deepEqual(branchesOf([unit1]).map((b) => [b.slug, b.passages.length]), [["rooted-in-the-word", 6]]);
  const both = branchesOf([bundle(A), bundle(A, "unit-02"), bundle(B)]);
  assert.deepEqual(both.map((b) => [b.slug, b.unit, b.passages.length]), [[A, "unit-01", 12], [B, "unit-01", 6]]);
  assert.deepEqual(branchesOf([]), []);
});

test("a new learner: nothing counted, the first passage is next", () => {
  const p = plan([bundle(A), bundle(B)]);
  assert.deepEqual([p.mastered, p.retained, p.due, p.pause], [0, 0, 0, null]);
  assert.equal(p.step.kind, "learn");
  assert.equal(p.step.next.passage.path, path(0));
  assert.equal(p.current.branch.slug, A);
});

test("mastered and retained come from recall on separate days, and retained is part of mastered", () => {
  const p = plan([bundle(A)], [
    lesson(path(0), "2026-11-01", 1), review(path(0), "2026-11-02"), review(path(0), "2026-11-20"),
    lesson(path(1), "2026-12-20", 1), review(path(1), "2026-12-21"),
    lesson(path(2), "2026-12-22"),
  ]);
  assert.equal(p.mastered, 2);
  assert.equal(p.retained, 1);
  assert.equal(p.current.mastered, 2);
});

test("reviews come first, five at a time", () => {
  const due = [0, 1, 2, 3, 4, 5].map((i) => lesson(path(i), "2026-12-01"));
  assert.deepEqual(plan([bundle(A)], due.slice(0, 3)).step, { kind: "review", count: 3, due: 3 });
  const six = plan([bundle(A)], due);
  assert.deepEqual(six.step, { kind: "review", count: 5, due: 6 });
  assert.equal(six.deferred, 1);
  assert.equal(six.pause, null);
});

test("eight due pauses new passages; seven doesn't", () => {
  const bundles = [bundle(A), bundle(A, "unit-02")];
  const learned = (count) => Array.from({ length: count }, (_, i) => lesson(i < 6 ? path(i) : path(i - 6, A, "unit-02"), "2026-12-01"));
  const seven = plan(bundles, learned(7));
  assert.equal(seven.step.kind, "review");
  assert.equal(seven.pause, null);
  const eight = plan(bundles, learned(8));
  assert.deepEqual(eight.step, { kind: "backlog", count: 5, due: 8 });
  assert.equal(eight.pause, "backlog");
});

test("one new passage a day: after it, practice is optional", () => {
  const p = plan([bundle(A)], [lesson(path(0), TODAY)]);
  assert.equal(p.step.kind, "practice");
  assert.equal(p.pause, "today");
  assert.equal(plan([bundle(A)], [lesson(path(0), TODAY)]).due, 0);
});

test("a lesson waiting to sync moves the next passage along but is never counted", () => {
  const today = plan([bundle(A)], [], [queued(path(0))]);
  assert.equal(today.step.kind, "practice");
  assert.equal(today.mastered, 0);
  const earlier = plan([bundle(A)], [], [queued(path(0), "2026-12-20T12:00:00Z")]);
  assert.equal(earlier.step.kind, "learn");
  assert.equal(earlier.step.next.passage.path, path(1));
  const view = buildProgressView([], [queued(path(0))], EDITION);
  assert.deepEqual(branchRows(branchesOf([bundle(A)])[0], view, TODAY).map((r) => r.place).slice(0, 3), ["syncing", "next", "upcoming"]);
});

test("the current branch is the one practised last, while it has something left", () => {
  const bundles = [bundle(A), bundle(B)];
  const onB = [lesson(path(0), "2026-12-20"), review(path(0), "2026-12-22"), lesson(path(0, B), "2026-12-22"), review(path(0, B), "2026-12-23")];
  const p = plan(bundles, onB);
  assert.equal(p.current.branch.slug, B);
  assert.equal(p.step.next.passage.path, path(1, B), "its next passage is offered");
  const finishedB = slugs.map((_, i) => lesson(path(i, B), "2026-12-23"));
  assert.equal(plan(bundles, finishedB).current.branch.slug, A);
});

test("everything learned: nothing new is invented", () => {
  const p = plan([bundle(A)], slugs.map((_, i) => lesson(path(i), "2026-12-24")));
  assert.equal(p.step.kind, "allLearned");
  assert.equal(p.current.next, null);
});

test("branch rows: a passage learned out of order still shows as learned, with its next review", () => {
  const view = buildProgressView([lesson(path(3), "2026-12-24", 1), lesson(path(4), "2026-12-01")], [], EDITION);
  const rows = branchRows(branchesOf([bundle(A)])[0], view, TODAY);
  assert.deepEqual(rows.map((r) => r.place), ["next", "upcoming", "upcoming", "learned", "learned", "upcoming"]);
  assert.deepEqual([rows[3].due, rows[3].reviewIn], [false, 1]);
  assert.deepEqual([rows[4].due, rows[4].reviewIn], [true, null]);
});

test("due reviews of passages that left the content can't be practised, so they aren't counted", () => {
  const p = plan([bundle(A)], [lesson("gone/unit-01/jhn-3-16", "2026-12-01")]);
  assert.equal(p.due, 0);
});

test("every status has an English label", () => {
  const labels = ["new", "learning", "practicing", "memorized", "retained"].map((s) => statusLabelKey(s).split(".").reduce((o, k) => o?.[k], common));
  assert.deepEqual(labels, ["Not started", "Learning", "Familiar", "Mastered", "Retained"]);
});
