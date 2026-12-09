// Schema and behaviour check for the companion's .riv file (companion contract
// §9 step 6). It loads assets/rive/dove.riv with the Rive web runtime
// (@rive-app/canvas, the same reader the runtime's rive-gen-types CLI uses), then:
//   1. compares the file's artboard, state machine, enums and view model with
//      companion.ts, and
//   2. steps the state machine headlessly (1/60 s per frame, no rendering) to
//      check the contract's rules: one-shots, priority, away, reduced motion,
//      persistent poses and the output triggers.
// A file that drifts from the contract fails CI.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  COMPANION_ACTIVITIES,
  COMPANION_DEFAULT_VALUES,
  COMPANION_INPUT_TRIGGERS,
  COMPANION_OUTPUT_TIMEOUT_MS,
  COMPANION_OUTPUT_TRIGGERS,
  COMPANION_PERSISTENT_STATE_RULES,
  COMPANION_REDUCED_MOTION_HOLD_MS,
  COMPANION_RIVE,
  COMPANION_RIVE_ENUMS,
  COMPANION_SPECIES_LIST,
  COMPANION_TIMES_OF_DAY,
  COMPANION_TRIGGERS_ALLOWED_WHILE_AWAY,
  COMPANION_TRIGGER_EFFECTS,
  COMPANION_VALUE_PROPERTIES,
} from "./companion.ts";

const FPS = 60;
const msToFrames = (ms) => Math.round((ms / 1000) * FPS);

// The web runtime expects a browser; it only needs these two globals to load and step a file.
globalThis.document ??= { createElement: () => ({ getContext: () => null }) };
globalThis.Image ??= class {};
const rive = (await import("@rive-app/canvas")).default;
const runtime = await rive.RuntimeLoader.awaitInstance();
const rivPath = fileURLToPath(new URL(`../../${COMPANION_RIVE.file}`, import.meta.url));
const file = await runtime.load(new Uint8Array(readFileSync(rivPath)));

/** A fresh artboard, state machine and Default view model instance, bound together. */
function machine(values = {}) {
  const artboard = file.artboardByName(COMPANION_RIVE.artboard);
  const sm = new runtime.StateMachineInstance(artboard.stateMachineByName(COMPANION_RIVE.stateMachine), artboard);
  const vmi = file.viewModelByName(COMPANION_RIVE.viewModel).instanceByName(COMPANION_RIVE.viewModelInstance);
  artboard.bindViewModelInstance(vmi);
  sm.bindViewModelInstance(vmi);
  const set = (v) => {
    if ("activity" in v) vmi.enum("activity").value = v.activity;
    if ("timeOfDay" in v) vmi.enum("timeOfDay").value = v.timeOfDay;
    if ("reducedMotion" in v) vmi.boolean("reducedMotion").value = v.reducedMotion;
    if ("growthStage" in v) vmi.number("growthStage").value = v.growthStage;
  };
  const outputs = COMPANION_OUTPUT_TRIGGERS.map((name) => [name, vmi.trigger(name)]);
  const events = [];
  let frame = 0;
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sm.advanceAndApply(1 / FPS);
      frame++;
      for (const [name, t] of outputs) {
        if (t.hasChanged) { events.push([name, frame]); t.clearChanges(); }
      }
    }
  };
  set(values);
  step(30); // settle into the persistent state
  events.length = 0;
  frame = 0;
  return {
    artboard, sm, vmi, set, step, events,
    fire: (name) => vmi.trigger(name).trigger(),
    get frame() { return frame; },
  };
}

/** Frames from firing `trigger` alone until reactionDone, or null if it never comes. */
function oneShotFrames(trigger, values = { activity: "resting" }, limit = 400) {
  const m = machine(values);
  m.fire(trigger);
  m.step(limit);
  const done = m.events.filter(([n]) => n === "reactionDone");
  return { done, events: m.events, frames: done.length ? done[0][1] : null };
}

// ── 1. Schema ────────────────────────────────────────────────────────────────

test("the file has exactly the contract's artboard, state machine and view model instance", () => {
  const artboards = Array.from({ length: file.artboardCount() }, (_, i) => file.artboardByIndex(i).name);
  assert.deepEqual(artboards, [COMPANION_RIVE.artboard]);
  const artboard = file.artboardByName(COMPANION_RIVE.artboard);
  const machines = Array.from({ length: artboard.stateMachineCount() }, (_, i) => artboard.stateMachineByIndex(i).name);
  assert.deepEqual(machines, [COMPANION_RIVE.stateMachine]);
  const vm = file.viewModelByName(COMPANION_RIVE.viewModel);
  assert.ok(vm, "view model");
  // The editor keeps a built-in instance it won't delete; the app binds the
  // file's default instance (useViewModelInstance), which must be Default.
  assert.equal(vm.getInstanceNames()[0], COMPANION_RIVE.viewModelInstance);
});

test("the enums have exactly the contract's values, in order", () => {
  const enums = Object.fromEntries(file.enums().map((e) => [e.name, e.values]));
  assert.deepEqual(enums, {
    [COMPANION_RIVE_ENUMS.activity]: [...COMPANION_ACTIVITIES],
    [COMPANION_RIVE_ENUMS.timeOfDay]: [...COMPANION_TIMES_OF_DAY],
  });
});

test("the view model has exactly the contract's properties and types (no strings)", () => {
  const vm = file.viewModelByName(COMPANION_RIVE.viewModel);
  const actual = Object.fromEntries(
    vm.getProperties().map((p) => [p.name, p.type === "enumType" ? `enum:${p.enumName}` : p.type]),
  );
  const expected = {};
  for (const [name, spec] of Object.entries(COMPANION_VALUE_PROPERTIES))
    expected[name] = spec.type === "enum" ? `enum:${spec.enum}` : spec.type;
  for (const name of [...COMPANION_INPUT_TRIGGERS, ...COMPANION_OUTPUT_TRIGGERS]) expected[name] = "trigger";
  assert.deepEqual(actual, expected);
});

test("the Default instance, which is the file's default instance, holds the contract's default values", () => {
  const vm = file.viewModelByName(COMPANION_RIVE.viewModel);
  for (const vmi of [vm.instanceByName(COMPANION_RIVE.viewModelInstance), vm.defaultInstance()]) {
    assert.equal(vmi.enum("activity").value, COMPANION_DEFAULT_VALUES.activity);
    assert.equal(vmi.enum("timeOfDay").value, COMPANION_DEFAULT_VALUES.timeOfDay);
    assert.equal(vmi.number("growthStage").value, COMPANION_DEFAULT_VALUES.growthStage);
    assert.equal(vmi.boolean("reducedMotion").value, COMPANION_DEFAULT_VALUES.reducedMotion);
  }
});

test("no text runs, no legacy inputs or events, and no species in any name", () => {
  const m = machine();
  assert.equal(m.artboard.textValueRunCount(), 0, "text runs (D-009)");
  assert.equal(m.sm.inputCount(), 0, "legacy state machine inputs throw in runtime 0.5");
  assert.equal(m.artboard.eventCount(), 0, "Rive events throw in runtime 0.5");
  const vm = file.viewModelByName(COMPANION_RIVE.viewModel);
  const names = [
    m.artboard.name, COMPANION_RIVE.stateMachine, vm.name,
    ...file.enums().map((e) => e.name), ...vm.getProperties().map((p) => p.name),
  ];
  for (const species of COMPANION_SPECIES_LIST)
    for (const name of names) assert.ok(!name.toLowerCase().includes(species), name);
});

// ── 2. Behaviour ─────────────────────────────────────────────────────────────

const frames = Object.fromEntries(COMPANION_INPUT_TRIGGERS.map((t) => [t, oneShotFrames(t).frames]));

test("every trigger plays a one-shot that ends before the app's output timeout and fires reactionDone once", () => {
  for (const t of COMPANION_INPUT_TRIGGERS) {
    const { done, events } = oneShotFrames(t);
    assert.equal(done.length, 1, `${t}: ${JSON.stringify(events)}`);
    assert.ok(done[0][1] < msToFrames(COMPANION_OUTPUT_TIMEOUT_MS), `${t} ends in ${done[0][1]} frames`);
    const arrival = events.filter(([n]) => n === "arrivalDone");
    if (t === "arrive") assert.deepEqual(arrival, [["arrivalDone", done[0][1]]]);
    else assert.deepEqual(arrival, [], t);
  }
});

test("a higher-priority trigger interrupts a one-shot; a lower one is dropped, not queued", () => {
  const delay = 10;
  for (const a of COMPANION_INPUT_TRIGGERS) {
    for (const b of COMPANION_INPUT_TRIGGERS) {
      if (COMPANION_TRIGGER_EFFECTS[a].priority >= COMPANION_TRIGGER_EFFECTS[b].priority) continue;
      // low first, then high: the high one replaces it, one reactionDone at its end
      let m = machine({ activity: "resting" });
      m.fire(a); m.step(delay); m.fire(b); m.step(400);
      let done = m.events.filter(([n]) => n === "reactionDone").map(([, f]) => f);
      assert.equal(done.length, 1, `${a} then ${b}`);
      assert.ok(Math.abs(done[0] - (delay + frames[b])) <= 2, `${a} then ${b}: ${done[0]}`);
      // high first, then low: the low one is dropped
      m = machine({ activity: "resting" });
      m.fire(b); m.step(delay); m.fire(a); m.step(400);
      done = m.events.filter(([n]) => n === "reactionDone").map(([, f]) => f);
      assert.deepEqual(done.length, 1, `${b} then ${a}`);
      assert.ok(Math.abs(done[0] - frames[b]) <= 2, `${b} then ${a}: ${done[0]}`);
    }
  }
});

test("while away, every trigger is ignored except takeOff", () => {
  for (const t of COMPANION_INPUT_TRIGGERS) {
    const { done } = oneShotFrames(t, { activity: "away" });
    if (COMPANION_TRIGGERS_ALLOWED_WHILE_AWAY.includes(t)) assert.equal(done.length, 1, t);
    else assert.equal(done.length, 0, t);
  }
});

test("a flight: away + takeOff, then resting + returnHome lands and reports once", () => {
  const m = machine({ activity: "resting" });
  m.set({ activity: "away" }); m.fire("takeOff"); m.step(300);
  assert.equal(m.events.length, 1);
  m.fire("cheer"); m.step(120);
  assert.equal(m.events.length, 1, "nothing plays while flying");
  m.set({ activity: "resting" }); m.fire("returnHome"); m.step(300);
  assert.equal(m.events.filter(([n]) => n === "reactionDone").length, 2);
});

test("with reduced motion, every one-shot holds for the contract's hold time, then returns", () => {
  const hold = msToFrames(COMPANION_REDUCED_MOTION_HOLD_MS);
  for (const t of COMPANION_INPUT_TRIGGERS) {
    const { frames: f } = oneShotFrames(t, { activity: t === "takeOff" ? "away" : "resting", reducedMotion: true });
    assert.ok(f !== null && Math.abs(f - hold) <= 2, `${t}: ${f}`);
  }
});

// Persistent states are recognised by the pose of a few exported rig nodes.
const POSE = {
  sleeping: (p) => p.headScaleX < 0,
  sleepy: (p) => p.headScaleX > 0 && p.lid > 0.4 && p.lid < 0.75,
  listening: (p) => p.headScaleX > 0 && p.headRotation < -0.15 && p.lid < 0.1,
  ready: (p) => p.headScaleX > 0 && p.wingRotation > 0.4,
  idle: (p) => p.headScaleX > 0 && p.lid < 0.1 && Math.abs(p.headRotation) < 0.05 && Math.abs(p.wingRotation) < 0.05,
};
function pose(m) {
  const head = m.artboard.node("Head");
  return {
    headScaleX: head.scaleX, headRotation: head.rotation,
    lid: m.artboard.node("Lid").scaleY, wingRotation: m.artboard.node("NearWing").rotation,
  };
}
function expectedPersistent(values) {
  return COMPANION_PERSISTENT_STATE_RULES.find((r) => Object.entries(r.when).every(([k, v]) => values[k] === v)).state;
}

test("the persistent state follows the contract's rules, with and without reduced motion", () => {
  for (const reducedMotion of [false, true]) {
    for (const activity of COMPANION_ACTIVITIES) {
      for (const timeOfDay of COMPANION_TIMES_OF_DAY) {
        const values = { activity, timeOfDay, reducedMotion };
        const state = expectedPersistent(values);
        if (state === "away") continue; // away is checked by the trigger rules above
        const m = machine(values);
        m.step(30);
        const p = pose(m);
        for (const [name, check] of Object.entries(POSE)) {
          assert.equal(check(p), name === state, `${JSON.stringify(values)} → ${state}, ${name}? ${JSON.stringify(p)}`);
        }
      }
    }
  }
});

test("changing values mid-way moves to the new persistent state (resting → asleep → resting at night)", () => {
  const m = machine({ activity: "resting", timeOfDay: "day" });
  assert.ok(POSE.idle(pose(m)));
  m.set({ activity: "asleep" }); m.step(30);
  assert.ok(POSE.sleeping(pose(m)));
  m.set({ activity: "resting", timeOfDay: "night" }); m.step(30);
  assert.ok(POSE.sleepy(pose(m)));
});
