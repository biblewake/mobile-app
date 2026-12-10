// QA-12: the dove reacts to settled activities, through the real companion machine.
import test from "node:test";
import assert from "node:assert/strict";

import { pendingReactions, reactionNames, settledReactions } from "./settlementReactions.ts";
import { applyCompanionEvent, initialCompanionState } from "./companionMachine.ts";

let n = 0;
function settled(activityType, { rewarded = true, milestones = [], growthStage = 0, firstDelivery = true } = {}) {
  n += 1;
  return {
    type: "settled",
    firstDelivery,
    activityType,
    response: {
      status: "settled",
      activitySessionId: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
      replayed: false,
      rewarded,
      milestones,
      companion: { activeDaysTotal: 7, growthStage },
    },
  };
}

/** Runs reactions through the machine and returns the triggers the dove fires. */
function fires(reactions, state = initialCompanionState()) {
  const out = [];
  let s = state;
  for (const [event, payload] of reactions) {
    const step = applyCompanionEvent(s, event, payload, { nowMs: 0, quietCelebrations: false });
    s = step.state;
    if (step.command?.fire) out.push(step.command.fire);
  }
  return { out, state: s };
}

test("a rewarded lesson, review or alarm recital cheers", () => {
  for (const kind of ["lesson", "review", "alarm_recital"]) {
    const r = settledReactions(settled(kind));
    assert.deepEqual(reactionNames(r), ["activity_settled"], kind);
    assert.deepEqual(fires(r).out, ["cheer"], kind);
  }
});

test("a streak, level or other milestone celebrates", () => {
  for (const kind of ["streak_milestone", "level_up", "verse_mastered", "unit_completed"]) {
    const r = settledReactions(settled("lesson", { milestones: [{ kind, value: 7 }] }));
    assert.deepEqual(reactionNames(r), ["activity_settled_milestone"], kind);
    assert.deepEqual(fires(r).out, ["celebrate"], kind);
  }
});

test("a growth stage reached makes the dove grow, after the cheer", () => {
  const r = settledReactions(settled("lesson", { milestones: [{ kind: "growth_stage_up", value: 1 }], growthStage: 1 }));
  assert.deepEqual(reactionNames(r), ["activity_settled", "growth_stage_changed"]);
  const { out, state } = fires(r);
  assert.deepEqual(out, ["cheer", "grow"]);
  assert.equal(state.values.growthStage, 1);
});

test("a confession only nods: it cheers even on a milestone, never celebrates", () => {
  const r = settledReactions(settled("confession", { milestones: [{ kind: "streak_milestone", value: 7 }] }));
  assert.deepEqual(reactionNames(r), ["activity_settled"]);
});

test("nothing earned, nothing shown: a test ring or a capped repeat gets no reaction", () => {
  assert.deepEqual(settledReactions(settled("alarm_recital", { rewarded: false })), []);
});

test("only the first delivery reacts, and the machine ignores a session it has seen", () => {
  assert.deepEqual(settledReactions(settled("lesson", { firstDelivery: false })), []);
  const once = settledReactions(settled("lesson"));
  const first = fires(once);
  assert.deepEqual(first.out, ["cheer"]);
  assert.deepEqual(fires(once, first.state).out, [], "the same session twice never replays");
});

test("flights are left to the flight code", () => {
  assert.deepEqual(settledReactions(settled("adventure_step", { milestones: [{ kind: "level_up", value: 2 }] })), []);
});

test("pending: one 'saved, syncing' reaction per newly queued activity, never before settlement for rewards", () => {
  const p = (id, activityType = "lesson") => ({ status: "pending", activitySessionId: id, activityType, queuedAtUtc: "2026-12-10T07:00:00Z", attempts: 1 });
  const first = pendingReactions([p("a"), p("b")], new Set());
  assert.deepEqual(reactionNames(first.reactions), ["activity_settlement_pending"]);
  assert.deepEqual(first.newlyNotified, ["a", "b"]);
  assert.deepEqual(pendingReactions([p("a"), p("b")], new Set(["a", "b"])).reactions, []);
  assert.deepEqual(pendingReactions([p("f", "adventure_step")], new Set()).reactions, []);
  const { out } = fires(first.reactions);
  assert.ok(!out.includes("cheer") && !out.includes("celebrate"), "no reward reaction while pending");
});
