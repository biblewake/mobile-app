// The results screen's numbers (BW-G2-08): only from settlement outcomes, never guessed.
import test from "node:test";
import assert from "node:assert/strict";

import { durationParts, resultsView } from "./results.ts";

const settled = (over = {}) => ({
  status: "settled",
  response: {
    status: "settled",
    activitySessionId: "11111111-1111-4111-8111-111111111111",
    replayed: false,
    localDate: "2026-12-10",
    timeZone: "UTC",
    rewarded: true,
    notRewardedReason: null,
    award: [{ source: "lesson", xp: 30, energy: 20 }],
    milestones: [],
    balances: { xpTotal: 30, level: 1, energy: 20, energyCap: 60 },
    streak: {},
    companion: { activeDaysTotal: 1, growthStage: 0 },
    settledAtUtc: "2026-12-10T07:05:00.000Z",
    serverNowUtc: "2026-12-10T07:05:00.000Z",
    ...over,
  },
});

test("pending: no numbers until the server answers", () => {
  assert.deepEqual(resultsView([{ status: "pending" }]), { state: "pending", xp: null, energy: null, milestones: [], notRewardedReason: null });
  assert.equal(resultsView([]).state, "pending");
  assert.equal(resultsView([settled(), { status: "pending" }]).state, "pending");
});

test("settled: XP from the award lines, readiness from the newest balances, milestones", () => {
  const view = resultsView([
    settled({ award: [{ source: "lesson", xp: 30, energy: 20 }, { source: "verse_mastered", xp: 40, energy: 0 }], milestones: [{ kind: "verse_mastered", value: "p" }] }),
    settled({ activitySessionId: "22222222-2222-4222-8222-222222222222", award: [{ source: "review", xp: 15, energy: 15 }], balances: { xpTotal: 85, level: 1, energy: 35, energyCap: 60 }, serverNowUtc: "2026-12-10T07:09:00.000Z" }),
  ]);
  assert.equal(view.state, "settled");
  assert.equal(view.xp, 85);
  assert.deepEqual(view.energy, { value: 35, cap: 60 });
  assert.deepEqual(view.milestones, [{ kind: "verse_mastered", value: "p" }]);
  assert.equal(view.notRewardedReason, null);
});

test("recorded only: zero XP and the reason", () => {
  const view = resultsView([settled({ rewarded: false, notRewardedReason: "daily_cap_reached", award: [] })]);
  assert.equal(view.xp, 0);
  assert.equal(view.notRewardedReason, "daily_cap_reached");
});

test("rejected: nothing shown as earned", () => {
  const view = resultsView([{ status: "rejected", response: { status: "rejected", activitySessionId: "x", error: "unknown_content", retryable: false } }]);
  assert.equal(view.state, "rejected");
  assert.equal(view.xp, null);
});

test("durations", () => {
  assert.deepEqual(durationParts(0), { minutes: 0, seconds: 0 });
  assert.deepEqual(durationParts(154_400), { minutes: 2, seconds: 34 });
  assert.deepEqual(durationParts(-5), { minutes: 0, seconds: 0 });
});
