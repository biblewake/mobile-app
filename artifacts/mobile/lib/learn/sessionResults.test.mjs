import test from "node:test";
import assert from "node:assert/strict";
import { newestResult, recallFeedback, recallSummary, streakForActivity } from "./sessionResults.ts";

const today = "2026-12-13";
const streak = { current: 5, asOfLocalDate: today, lastActiveLocalDate: today };
const response = { activitySessionId: "first", localDate: today, replayed: false, streak, serverNowUtc: "2026-12-13T01:00:01Z" };
const item = { status: "settled", response, firstDelivery: true };
const rows = [{ local_date: today, first_activity_session_id: "first" }];

test("the streak screen requires a confirmed first activity on this local date", () => {
  assert.equal(streakForActivity([{ status: "pending" }, item], rows), streak);
  assert.equal(streakForActivity([item], []), null);
  assert.equal(streakForActivity([{ ...item, firstDelivery: false }], rows), null);
  for (const change of [{ replayed: true }, { activitySessionId: "later" }, { localDate: "2026-12-12" }, { streak: { ...streak, current: 0 } }]) {
    assert.equal(streakForActivity([{ ...item, response: { ...response, ...change } }], rows), null);
  }
});

test("XP level detail is from newest server state, independent of completion order", () => {
  assert.equal(newestResult([{ status: "pending" }, { status: "rejected" }]), null);
  const earlier = { ...response, serverNowUtc: "2026-12-13T01:00:00Z" };
  assert.equal(newestResult([item, { ...item, response: earlier }]), response);
});

test("feedback whitelists expected words and drops details when unaided score is absent", () => {
  const word = { index: 0, text: "expected", status: "correct", answer: "private" };
  assert.deepEqual(recallFeedback(1, [word]).words, [{ index: 0, text: "expected", status: "correct" }]);
  assert.equal(recallFeedback(null, [word]).words, undefined);
  assert.equal(recallSummary([{ score: null }]), null);
});

test("reviews show actual exact matches separately from partial credit and average only scored items", () => {
  const a = { score: 1, words: [{ status: "correct" }] };
  const b = { score: 0.8, words: [{ status: "close" }] };
  assert.deepEqual(recallSummary([a, b]), { percent: 90, strong: false, exact: 1, total: 2, hasDetails: true });
  assert.equal(recallSummary([a, { score: null }]).percent, 100);
  assert.equal(recallSummary([{ score: 0 }]).percent, 0);
  assert.equal(recallSummary([{ score: 0.9 }]).strong, true);
  assert.equal(recallSummary([a, { score: 0.9 }]).total, null);
});
