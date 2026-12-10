// Tests for lib/companion/companionMachine.ts (BW-G2-06): the app-side rules
// that sit between screens and the companion's Rive file.
import test from "node:test";
import assert from "node:assert/strict";

import {
  COMPANION_ACTIVITIES,
  COMPANION_APP_EVENTS,
  COMPANION_ASSET,
  COMPANION_DEFAULT_VALUES,
  COMPANION_EVENT_TABLE,
  COMPANION_TIME_OF_DAY_START_HOUR,
  COMPANION_TIMES_OF_DAY,
} from "../contracts/companion.ts";
import {
  COMPANION_SEEN_SESSIONS_MAX,
  COMPANION_TAP_THROTTLE_MS,
  applyCompanionEvent,
  companionFallbackImage,
  companionPersistentState,
  initialCompanionState,
  msUntilNextBand,
  timeOfDayForHour,
} from "./companionMachine.ts";

const loud = { nowMs: 0, quietCelebrations: false };
const SAMPLE_PAYLOADS = {
  home_shown: { activity: "ready", timeOfDay: "night" },
  time_of_day_changed: { timeOfDay: "evening" },
  reduced_motion_changed: { reducedMotion: true },
  growth_stage_changed: { growthStage: 2 },
  activity_settled: { activitySessionId: "s-1", milestone: false },
  activity_settled_milestone: { activitySessionId: "s-2", milestone: true },
};

test("every app event writes and fires exactly what the contract's event table says", () => {
  for (const event of COMPANION_APP_EVENTS) {
    const mapping = COMPANION_EVENT_TABLE[event];
    const payload = SAMPLE_PAYLOADS[event];
    const { command, skipped } = applyCompanionEvent(initialCompanionState(), event, payload, loud);
    if (event === "activity_settlement_pending") {
      assert.equal(command, null, "no reaction before settlement (rule 6)");
      assert.equal(skipped, "pending");
      continue;
    }
    const expected = { ...COMPANION_DEFAULT_VALUES };
    for (const [key, write] of Object.entries(mapping.set)) expected[key] = write === "$payload" ? payload[key] : write;
    if (mapping.fire === null && Object.keys(mapping.set).every((k) => expected[k] === COMPANION_DEFAULT_VALUES[k])) {
      assert.equal(command, null, event);
    } else {
      assert.deepEqual(command, { values: expected, fire: mapping.fire }, event);
    }
  }
});

test("a missing $payload value is a programming error, not a silent default", () => {
  assert.throws(() => applyCompanionEvent(initialCompanionState(), "home_shown", { activity: "ready" }, loud), /timeOfDay/);
});

test("a settled activity reacts once, whatever the retries or re-renders", () => {
  let state = initialCompanionState();
  const reaction = { activitySessionId: "a1", milestone: true };
  let step = applyCompanionEvent(state, "activity_settled_milestone", reaction, loud);
  assert.equal(step.command.fire, "celebrate");
  state = step.state;
  for (const event of ["activity_settled_milestone", "activity_settled"]) {
    step = applyCompanionEvent(state, event, reaction, loud);
    assert.equal(step.command, null);
    assert.equal(step.skipped, "duplicate_settlement");
  }
  // Another session still reacts.
  assert.equal(applyCompanionEvent(state, "activity_settled", { activitySessionId: "a2", milestone: false }, loud).command.fire, "cheer");
});

test("the remembered sessions are bounded", () => {
  let state = initialCompanionState();
  for (let i = 0; i < COMPANION_SEEN_SESSIONS_MAX + 10; i++) {
    state = applyCompanionEvent(state, "activity_settled", { activitySessionId: `s${i}`, milestone: false }, loud).state;
  }
  assert.equal(state.seenSessions.length, COMPANION_SEEN_SESSIONS_MAX);
  assert.equal(state.seenSessions[0], `s${COMPANION_SEEN_SESSIONS_MAX + 9}`);
});

test("Celebrations = quiet turns a milestone celebration into a plain cheer", () => {
  const step = applyCompanionEvent(
    initialCompanionState(),
    "activity_settled_milestone",
    { activitySessionId: "q", milestone: true },
    { nowMs: 0, quietCelebrations: true },
  );
  assert.equal(step.command.fire, "cheer");
});

test("taps are throttled to one per 1.5 s", () => {
  let state = initialCompanionState();
  let step = applyCompanionEvent(state, "companion_tapped", undefined, { nowMs: 10_000, quietCelebrations: false });
  assert.equal(step.command.fire, "lookAround");
  state = step.state;
  step = applyCompanionEvent(state, "companion_tapped", undefined, { nowMs: 10_000 + COMPANION_TAP_THROTTLE_MS - 1, quietCelebrations: false });
  assert.equal(step.skipped, "throttled");
  step = applyCompanionEvent(state, "companion_tapped", undefined, { nowMs: 10_000 + COMPANION_TAP_THROTTLE_MS, quietCelebrations: false });
  assert.equal(step.command.fire, "lookAround");
});

test("property writes come first: a flight start writes away and fires takeOff in one command", () => {
  const { command } = applyCompanionEvent(initialCompanionState(), "adventure_started", undefined, loud);
  assert.deepEqual(command, { values: { ...COMPANION_DEFAULT_VALUES, activity: "away" }, fire: "takeOff" });
});

test("every persistent state but away has a fallback still; away draws nothing", () => {
  for (const activity of COMPANION_ACTIVITIES) {
    for (const timeOfDay of COMPANION_TIMES_OF_DAY) {
      const state = companionPersistentState({ activity, timeOfDay });
      assert.equal(companionFallbackImage({ activity, timeOfDay }), COMPANION_ASSET.fallbackImages[state]);
      if (activity === "away") assert.equal(companionFallbackImage({ activity, timeOfDay }), null);
    }
  }
  assert.equal(companionPersistentState({ activity: "resting", timeOfDay: "night" }), "sleepy");
  assert.equal(companionPersistentState({ activity: "asleep", timeOfDay: "day" }), "sleeping");
});

test("time-of-day bands follow the contract's start hours", () => {
  for (let hour = 0; hour < 24; hour++) {
    const band = timeOfDayForHour(hour);
    const starts = Object.entries(COMPANION_TIME_OF_DAY_START_HOUR).sort((a, b) => a[1] - b[1]);
    const expected = [...starts].reverse().find(([, h]) => hour >= h)?.[0] ?? starts[starts.length - 1][0];
    assert.equal(band, expected, `hour ${hour}`);
  }
  assert.equal(timeOfDayForHour(4), "night");
  assert.equal(timeOfDayForHour(5), "morning");
});

test("the next band boundary is found, across midnight too", () => {
  assert.equal(msUntilNextBand(new Date(2026, 11, 9, 4, 30)), 30 * 60 * 1000);
  assert.equal(msUntilNextBand(new Date(2026, 11, 9, 22, 0)), 7 * 60 * 60 * 1000);
  assert.equal(msUntilNextBand(new Date(2026, 11, 9, 11, 0)), 6 * 60 * 60 * 1000);
});
