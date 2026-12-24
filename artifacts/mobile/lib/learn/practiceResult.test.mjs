// What a finished lesson or review may say: only what the server confirmed, on one screen, once.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { masteryEventId, milestoneEvents } from "../celebration/milestoneEvents.ts";
import { averagePercent, historyIncludes, pathwaysCompleted, practiceResultView } from "./practiceResult.ts";
import { buildProgressView } from "./progressView.ts";

const bundle = JSON.parse(fs.readFileSync(new URL("../../fixtures/content/unit-01-gods-love.json", import.meta.url), "utf8"));
const paths = bundle.unit.passages.map((slug) => `${bundle.unit.path}/${slug}`);
const TODAY = "2026-12-24";
const S1 = "11111111-1111-4111-8111-111111111111";
const S2 = "22222222-2222-4222-8222-222222222222";

const settled = (activitySessionId, over = {}) => ({
  activitySessionId,
  outcome: {
    status: "settled",
    response: {
      status: "settled", activitySessionId, replayed: false, localDate: TODAY, timeZone: "UTC", rewarded: true, notRewardedReason: null,
      award: [{ source: "review", xp: 15, energy: 0 }], milestones: [], balances: { xpTotal: 100, level: 2, energy: 0, energyCap: 60 },
      streak: { current: 4, status: "active_today", asOfLocalDate: TODAY, lastActiveLocalDate: TODAY },
      companion: { activeDaysTotal: 4, growthStage: 0 }, settledAtUtc: "2026-12-24T07:00:00Z", serverNowUtc: "2026-12-24T07:00:00Z", ...over,
    },
  },
});
const pending = (activitySessionId) => ({ activitySessionId, outcome: { status: "pending" } });
const lesson = (outcome, score = 0.96) => ({ kind: "lesson", passages: [{ passagePath: paths[0], score }], outcomes: [outcome] });
const review = (scores, outcomes) => ({ kind: "review", passages: scores.map((score, i) => ({ passagePath: paths[i], score })), outcomes });
const emptyView = buildProgressView([], [], "engwebp");
const context = (over = {}) => ({ waited: false, seen: new Set(), quiet: true, historyReady: true, view: emptyView, bundles: [bundle], ...over });

let n = 0;
/** Mastered: a lesson recalled well, and a review the next day. */
const masteredHistory = (path) => [
  { activitySessionId: `h${++n}`, localDate: "2026-12-01", activityType: "lesson", passagePath: path, edition: "engwebp", completed: true, unaidedRecallScore: 1 },
  { activitySessionId: `h${++n}`, localDate: "2026-12-02", activityType: "review", passagePath: path, edition: "engwebp", completed: true, recallScore: 1, passed: true },
];

test("nothing is claimed until the server answers, and waiting becomes the calm saved state", () => {
  assert.deepEqual(practiceResultView(lesson(pending(S1)), context()), { kind: "saving" });
  assert.deepEqual(practiceResultView(lesson(pending(S1)), context({ waited: true })), { kind: "pending" });
  const half = review([1, 1], [settled(S1), pending(S2)]);
  assert.deepEqual(practiceResultView(half, context({ waited: true })), { kind: "pending" }, "one missing answer holds the whole result");
});

test("a settled lesson is celebrated once, with the server's XP and streak", () => {
  const view = practiceResultView(lesson(settled(S1)), context());
  assert.equal(view.kind, "celebrate");
  assert.deepEqual(view.plan.lead, { eventId: S1, milestone: "lesson", value: undefined });
  assert.deepEqual([view.xp, view.streak, view.percent], [15, 4, 96]);
  assert.deepEqual(practiceResultView(lesson(settled(S1)), context({ seen: new Set([S1]) })), { kind: "done", reason: "already" });
});

test("mastery leads, and everything else arrives on the same screen", () => {
  const result = review([1, 0.95], [
    settled(S1, { milestones: [{ kind: "verse_mastered", value: paths[0] }, { kind: "level_up", value: 3 }] }),
    settled(S2, { milestones: [{ kind: "retention_confirmed", value: paths[1] }] }),
  ]);
  const view = practiceResultView(result, context());
  assert.equal(view.plan.lead.milestone, "mastery");
  assert.deepEqual(view.plan.alongside.map((e) => e.milestone), ["retention", "level_up", "review"]);
  assert.equal(view.xp, 30);
});

test("a passage mastered through an alarm is not celebrated again by a review", () => {
  const response = { activitySessionId: S1, milestones: [{ kind: "verse_mastered", value: paths[0] }] };
  const [fromAlarm] = milestoneEvents(response);
  const [fromReview] = milestoneEvents({ ...response, activitySessionId: S2 });
  assert.equal(fromAlarm.eventId, fromReview.eventId);
  const result = review([1], [settled(S2, { milestones: response.milestones })]);
  const view = practiceResultView(result, context({ seen: new Set([masteryEventId(paths[0])]) }));
  assert.equal(view.plan.lead.milestone, "review");
  assert.deepEqual(view.plan.alongside, []);
});

test("streak and level events stay per session; other milestone kinds are ignored", () => {
  const events = milestoneEvents({ activitySessionId: S1, milestones: [{ kind: "streak_milestone", value: 7 }, { kind: "growth_stage_up", value: 1 }, { kind: "journey_milestone", value: "x" }] });
  assert.deepEqual(events, [{ eventId: `${S1}:streak_milestone`, milestone: "streak_milestone", value: "7" }]);
});

test("mastering the last passage completes the pathway; one passage short doesn't", () => {
  const five = buildProgressView(paths.slice(1).flatMap(masteredHistory), [], "engwebp");
  assert.deepEqual(pathwaysCompleted([paths[0]], five, [bundle]), ["rooted-in-the-word"]);
  const four = buildProgressView(paths.slice(2).flatMap(masteredHistory), [], "engwebp");
  assert.deepEqual(pathwaysCompleted([paths[0]], four, [bundle]), []);
  const unit2 = { ...bundle, passages: bundle.passages.map((p) => ({ ...p, path: p.path.replace("unit-01", "unit-02") })) };
  assert.deepEqual(pathwaysCompleted([paths[0]], five, [bundle, unit2]), [], "every unit counts");
  const view = practiceResultView(review([1], [settled(S1, { milestones: [{ kind: "verse_mastered", value: paths[0] }] })]), context({ view: five }));
  assert.equal(view.plan.lead.milestone, "pathway");
  assert.deepEqual(view.plan.alongside.map((e) => e.milestone), ["mastery", "review"]);
});

test("a weak review is never celebrated: it names the weakest passage and keeps mastery", () => {
  const almost = practiceResultView(review([0.82], [settled(S1)]), context());
  assert.deepEqual(almost, { kind: "strengthen", passagePath: paths[0], score: 0.82, relearn: false, mastered: false, todayCounts: true });
  const view = buildProgressView(masteredHistory(paths[1]), [], "engwebp");
  const relearn = practiceResultView(review([0.8, 0.64], [settled(S1), settled(S2)]), context({ view }));
  assert.deepEqual([relearn.passagePath, relearn.relearn, relearn.mastered], [paths[1], true, true]);
});

test("one strong recall is enough to celebrate a session; hints alone are guided practice", () => {
  assert.equal(practiceResultView(review([0.5, 0.95], [settled(S1), settled(S2)]), context()).kind, "celebrate");
  assert.deepEqual(practiceResultView(review([null], [settled(S1)]), context()), { kind: "done", reason: "guided" });
});

test("recorded without a reward, or refused: a plain finish", () => {
  const capped = lesson(settled(S1, { rewarded: false, notRewardedReason: "daily_cap_reached", award: [] }));
  assert.deepEqual(practiceResultView(capped, context()), { kind: "done", reason: "daily_cap_reached" });
  const refused = lesson({ activitySessionId: S1, outcome: { status: "rejected", response: {} } });
  assert.deepEqual(practiceResultView(refused, context()), { kind: "done", reason: "failed" });
});

test("no celebration starts during an alarm, or before the history had its moment", () => {
  assert.equal(practiceResultView(lesson(settled(S1)), context({ quiet: false })).kind, "saving");
  assert.equal(practiceResultView(lesson(settled(S1)), context({ historyReady: false })).kind, "saving");
  assert.equal(practiceResultView(lesson(settled(S1)), context({ historyReady: false, waited: true })).kind, "celebrate");
});

test("an older day synced late says nothing about today's streak", () => {
  assert.equal(practiceResultView(lesson(settled(S1, { localDate: "2026-12-20" })), context()).streak, null);
});

test("history readiness follows the session ids, and percentages round down", () => {
  const entry = { activitySessionId: S1, localDate: TODAY, activityType: "lesson", passagePath: paths[0], edition: "engwebp", completed: true, unaidedRecallScore: 0.96 };
  assert.equal(historyIncludes(lesson(settled(S1)), emptyView), false);
  assert.equal(historyIncludes(lesson(settled(S1)), buildProgressView([entry], [], "engwebp")), true);
  assert.equal(averagePercent([{ score: 0.8999 }]), 89);
  assert.equal(averagePercent([{ score: 1 }, { score: null }, { score: 0.8 }]), 90);
  assert.equal(averagePercent([{ score: null }]), null);
});
