// Lamb / Rive state contract tests (BW-G1-04).
//
// The contract (lib/contracts/lamb.ts) is data only. This file holds a small
// reference model of how LambMachine must behave, built from that data, and
// checks that:
//   - every state is reachable from the inputs,
//   - every state is reachable from app events, starting from the defaults,
//   - the event table only writes properties and values that exist,
//   - no text goes into Rive, and the naming rules accept and refuse what the
//     contract says.
// G2 can reuse the model to test the real view model bridge.
import test from "node:test";
import assert from "node:assert/strict";
import {
  LAMB_ACTIVITIES,
  LAMB_APP_EVENTS,
  LAMB_ASSET,
  LAMB_DEFAULT_VALUES,
  LAMB_EVENT_TABLE,
  LAMB_GROWTH_STAGES,
  LAMB_GROWTH_STAGE_MIN_ACTIVE_DAYS,
  LAMB_INPUT_TRIGGERS,
  LAMB_NAME,
  LAMB_NAME_ERRORS,
  LAMB_NAME_ERROR_KEYS,
  LAMB_ONE_SHOT_STATES,
  LAMB_OUTPUT_TRIGGERS,
  LAMB_PERSISTENT_STATES,
  LAMB_PERSISTENT_STATE_RULES,
  LAMB_RIVE,
  LAMB_RIVE_ENUMS,
  LAMB_RIVE_STATE_NAMES,
  LAMB_STATES,
  LAMB_TIMES_OF_DAY,
  LAMB_TIME_OF_DAY_START_HOUR,
  LAMB_TRIGGERS_IGNORED_WHEN,
  LAMB_TRIGGER_EFFECTS,
  LAMB_VALUE_PROPERTIES,
} from "./lamb.ts";

// ── Reference model ──────────────────────────────────────────────────────────

function persistentState(values) {
  for (const rule of LAMB_PERSISTENT_STATE_RULES) {
    const matches = Object.entries(rule.when).every(([key, value]) => values[key] === value);
    if (matches) return rule.state;
  }
  throw new Error(`no persistent rule matched ${JSON.stringify(values)}`);
}

/** Machine snapshot: the values plus the one-shot playing, if any. */
function initialMachine(values = LAMB_DEFAULT_VALUES) {
  return { values: { ...values }, oneShot: null };
}

function visibleState(machine) {
  return machine.oneShot ? machine.oneShot.state : persistentState(machine.values);
}

function setValues(machine, writes) {
  return { ...machine, values: { ...machine.values, ...writes } };
}

function fireTrigger(machine, trigger) {
  if (LAMB_TRIGGERS_IGNORED_WHEN.includes(machine.values.activity)) return machine;
  const effect = LAMB_TRIGGER_EFFECTS[trigger];
  if (machine.oneShot && machine.oneShot.priority > effect.priority) return machine;
  return { ...machine, oneShot: { state: effect.state, priority: effect.priority } };
}

/** A one-shot finishes: back to the persistent state; outputs fired. */
function finishOneShot(machine) {
  if (!machine.oneShot) return { machine, outputs: [] };
  const outputs = machine.oneShot.state === "arriving" ? ["arrivalDone", "reactionDone"] : ["reactionDone"];
  return { machine: { ...machine, oneShot: null }, outputs };
}

/** All payload values an event may carry for a property. */
function payloadOptions(property) {
  const spec = LAMB_VALUE_PROPERTIES[property];
  if (spec.type === "enum") return [...spec.values];
  if (spec.type === "boolean") return [false, true];
  return [...LAMB_GROWTH_STAGES];
}

/** Every concrete set of writes an event can make (payloads expanded). */
function concreteWrites(mapping) {
  let combos = [{}];
  for (const [property, value] of Object.entries(mapping.set)) {
    const options = value === "$payload" ? payloadOptions(property) : [value];
    combos = combos.flatMap((combo) => options.map((option) => ({ ...combo, [property]: option })));
  }
  return combos;
}

function applyAppEvent(machine, event, writes) {
  const mapping = LAMB_EVENT_TABLE[event];
  let next = setValues(machine, writes);
  if (mapping.fire) next = fireTrigger(next, mapping.fire);
  return next;
}

function machineKey(machine) {
  return JSON.stringify([machine.values, machine.oneShot]);
}

/** Every next machine: each app event (payloads expanded), or the one-shot finishing. */
function successors(machine) {
  const steps = [];
  for (const event of LAMB_APP_EVENTS) {
    for (const writes of concreteWrites(LAMB_EVENT_TABLE[event])) {
      steps.push([`${event} ${JSON.stringify(writes)}`, applyAppEvent(machine, event, writes)]);
    }
  }
  steps.push(["one-shot finished", finishOneShot(machine).machine]);
  return steps;
}

/** Breadth-first search over app events (and one-shots finishing) from a start machine. */
function exploreFromAppEvents(start = initialMachine()) {
  const seen = new Map([[machineKey(start), start]]);
  const queue = [start];
  const reachedStates = new Set([visibleState(start)]);
  const reachedBy = new Map([[visibleState(start), "initial values"]]);
  while (queue.length > 0) {
    const machine = queue.shift();
    for (const [label, next] of successors(machine)) {
      const key = machineKey(next);
      if (seen.has(key)) continue;
      seen.set(key, next);
      queue.push(next);
      const state = visibleState(next);
      if (!reachedStates.has(state)) {
        reachedStates.add(state);
        reachedBy.set(state, label);
      }
    }
  }
  return { reachedStates, reachedBy, machines: [...seen.values()] };
}

function allValueCombinations() {
  const combos = [];
  for (const activity of LAMB_ACTIVITIES)
    for (const timeOfDay of LAMB_TIMES_OF_DAY)
      for (const growthStage of LAMB_GROWTH_STAGES)
        for (const reducedMotion of [false, true])
          combos.push({ activity, timeOfDay, growthStage, reducedMotion });
  return combos;
}

/** Reference implementation of the naming steps in LAMB_NAME. */
function checkLambName(raw) {
  const name = raw.normalize("NFC").replace(LAMB_NAME.whitespaceRun, " ").trim();
  if (name.length === 0) return { ok: false, error: "empty" };
  const codePoints = Array.from(name);
  if (!codePoints.every((ch) => LAMB_NAME.allowedCodePoint.test(ch)))
    return { ok: false, error: "invalid_character" };
  if (!LAMB_NAME.requiredCodePoint.test(name)) return { ok: false, error: "invalid_character" };
  const graphemes =
    typeof Intl.Segmenter === "function"
      ? Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(name)).length
      : codePoints.length;
  if (graphemes > LAMB_NAME.maxGraphemes || codePoints.length > LAMB_NAME.maxCodePoints)
    return { ok: false, error: "too_long" };
  if (graphemes < LAMB_NAME.minGraphemes) return { ok: false, error: "empty" };
  return { ok: true, name };
}

// ── Reachability ─────────────────────────────────────────────────────────────

test("every state is reachable from the inputs (values and triggers)", () => {
  const reached = new Set();
  for (const values of allValueCombinations()) {
    reached.add(visibleState(initialMachine(values)));
    for (const trigger of LAMB_INPUT_TRIGGERS) {
      reached.add(visibleState(fireTrigger(initialMachine(values), trigger)));
    }
  }
  assert.deepEqual([...reached].sort(), [...LAMB_STATES].sort());
});

test("every state is reachable from app events, starting from the default values", () => {
  const { reachedStates, reachedBy } = exploreFromAppEvents();
  const missing = LAMB_STATES.filter((state) => !reachedStates.has(state));
  assert.deepEqual(missing, [], `unreachable: ${missing.join(", ")}`);
  for (const state of LAMB_STATES) assert.ok(reachedBy.get(state), `${state} has a path`);
});

test("every state is reachable at every growth stage and with reduced motion on", () => {
  for (const growthStage of LAMB_GROWTH_STAGES) {
    for (const reducedMotion of [false, true]) {
      const start = initialMachine({ ...LAMB_DEFAULT_VALUES, growthStage, reducedMotion });
      // growth_stage_changed may move the stage; the point is the start does not lock any state out.
      const { reachedStates } = exploreFromAppEvents(start);
      assert.deepEqual([...reachedStates].sort(), [...LAMB_STATES].sort(), `stage ${growthStage}, reducedMotion ${reducedMotion}`);
    }
  }
});

test("from every reachable machine the lamb can always get back to idle", () => {
  const { machines } = exploreFromAppEvents();
  const next = new Map(machines.map((m) => [machineKey(m), successors(m).map(([, n]) => machineKey(n))]));
  const canReachIdle = new Set(machines.filter((m) => visibleState(m) === "idle").map(machineKey));
  let grew = true;
  while (grew) {
    grew = false;
    for (const [key, keys] of next) {
      if (!canReachIdle.has(key) && keys.some((k) => canReachIdle.has(k))) {
        canReachIdle.add(key);
        grew = true;
      }
    }
  }
  const stuck = machines.filter((m) => !canReachIdle.has(machineKey(m)));
  assert.deepEqual(stuck, []);
});

// ── States, triggers and rules ───────────────────────────────────────────────

test("states are unique, split into persistent and one-shot, and named in Rive", () => {
  assert.equal(new Set(LAMB_STATES).size, LAMB_STATES.length);
  assert.equal(LAMB_STATES.length, LAMB_PERSISTENT_STATES.length + LAMB_ONE_SHOT_STATES.length);
  for (const state of LAMB_STATES) {
    const riveName = LAMB_RIVE_STATE_NAMES[state];
    assert.equal(riveName, state[0].toUpperCase() + state.slice(1));
  }
  assert.equal(Object.keys(LAMB_RIVE_STATE_NAMES).length, LAMB_STATES.length);
});

test("each one-shot state is played by exactly one trigger, with distinct priorities", () => {
  assert.deepEqual(Object.keys(LAMB_TRIGGER_EFFECTS).sort(), [...LAMB_INPUT_TRIGGERS].sort());
  const played = Object.values(LAMB_TRIGGER_EFFECTS).map((effect) => effect.state);
  assert.deepEqual([...played].sort(), [...LAMB_ONE_SHOT_STATES].sort());
  const priorities = Object.values(LAMB_TRIGGER_EFFECTS).map((effect) => effect.priority);
  assert.equal(new Set(priorities).size, priorities.length);
});

test("persistent rules cover every combination of values and end in a catch-all", () => {
  for (const values of allValueCombinations()) assert.ok(LAMB_PERSISTENT_STATES.includes(persistentState(values)));
  const last = LAMB_PERSISTENT_STATE_RULES.at(-1);
  assert.equal(last.state, "idle");
  assert.deepEqual(last.when, {});
});

test("persistent state never depends on growth stage or reduced motion", () => {
  for (const values of allValueCombinations()) {
    assert.equal(persistentState(values), persistentState({ ...values, growthStage: 0, reducedMotion: false }));
  }
});

test("triggers are ignored while the lamb is away; returnHome works once activity is set", () => {
  const away = initialMachine({ ...LAMB_DEFAULT_VALUES, activity: "away" });
  for (const trigger of LAMB_INPUT_TRIGGERS) assert.equal(visibleState(fireTrigger(away, trigger)), "away");
  const back = applyAppEvent(away, "adventure_returned", { activity: "resting" });
  assert.equal(visibleState(back), "returning");
  assert.equal(visibleState(finishOneShot(back).machine), "idle");
});

test("a higher-priority trigger interrupts; a lower one is dropped, not queued", () => {
  const cheering = fireTrigger(initialMachine(), "cheer");
  assert.equal(visibleState(fireTrigger(cheering, "celebrate")), "celebrating");
  const celebrating = fireTrigger(initialMachine(), "celebrate");
  const afterCheer = fireTrigger(celebrating, "cheer");
  assert.equal(visibleState(afterCheer), "celebrating");
  assert.equal(visibleState(finishOneShot(afterCheer).machine), "idle");
});

test("one-shots fire the output triggers the app listens for", () => {
  assert.deepEqual(finishOneShot(fireTrigger(initialMachine(), "arrive")).outputs, ["arrivalDone", "reactionDone"]);
  assert.deepEqual(finishOneShot(fireTrigger(initialMachine(), "cheer")).outputs, ["reactionDone"]);
  for (const output of ["arrivalDone", "reactionDone"]) assert.ok(LAMB_OUTPUT_TRIGGERS.includes(output));
});

// ── Event table ──────────────────────────────────────────────────────────────

test("the event table maps every app event and only writes defined properties and values", () => {
  assert.deepEqual(Object.keys(LAMB_EVENT_TABLE).sort(), [...LAMB_APP_EVENTS].sort());
  for (const [event, mapping] of Object.entries(LAMB_EVENT_TABLE)) {
    assert.ok(["server", "alarm", "clock", "device", "ui"].includes(mapping.driver), event);
    if (mapping.fire !== null) assert.ok(LAMB_INPUT_TRIGGERS.includes(mapping.fire), event);
    for (const [property, value] of Object.entries(mapping.set)) {
      const spec = LAMB_VALUE_PROPERTIES[property];
      assert.ok(spec, `${event} writes unknown property ${property}`);
      if (value === "$payload") continue;
      if (spec.type === "enum") assert.ok(spec.values.includes(value), `${event}: ${value}`);
      if (spec.type === "boolean") assert.equal(typeof value, "boolean", event);
      if (spec.type === "number") assert.ok(value >= spec.min && value <= spec.max, event);
    }
  }
});

test("every input trigger is fired by at least one app event", () => {
  const fired = new Set(Object.values(LAMB_EVENT_TABLE).map((mapping) => mapping.fire).filter(Boolean));
  assert.deepEqual([...fired].sort(), [...LAMB_INPUT_TRIGGERS].sort());
});

test("rewards come from the server: no reward reaction before settlement", () => {
  assert.equal(LAMB_EVENT_TABLE.activity_settlement_pending.fire, null);
  for (const event of ["activity_settled", "activity_settled_milestone", "growth_stage_changed", "adventure_started", "adventure_returned"]) {
    assert.equal(LAMB_EVENT_TABLE[event].driver, "server", event);
  }
  // Growth, celebration and adventures are only ever caused by server events.
  for (const [event, mapping] of Object.entries(LAMB_EVENT_TABLE)) {
    if (["celebrate", "grow", "returnHome"].includes(mapping.fire)) assert.equal(mapping.driver, "server", event);
    if ("growthStage" in mapping.set) assert.equal(mapping.driver, "server", event);
  }
});

test("stopping the alarm, with or without a recital, wakes the lamb and never shames", () => {
  const ringing = applyAppEvent(initialMachine(), "alarm_ringing_shown", { activity: "asleep" });
  assert.equal(visibleState(ringing), "sleeping");
  const stopped = applyAppEvent(ringing, "alarm_stopped", { activity: "resting" });
  assert.equal(visibleState(stopped), "waking");
  assert.notEqual(LAMB_EVENT_TABLE.alarm_stopped.fire, "encourage");
});

// ── Names, text and assets ───────────────────────────────────────────────────

test("names follow the Rive naming convention and enums match their values", () => {
  assert.match(LAMB_RIVE.artboard, /^[A-Z][A-Za-z]+$/);
  assert.match(LAMB_RIVE.stateMachine, /^[A-Z][A-Za-z]+$/);
  assert.match(LAMB_RIVE.viewModel, /^[A-Z][A-Za-z]+$/);
  assert.match(LAMB_RIVE.file, /^assets\/rive\/[a-z-]+\.riv$/);
  const names = [...Object.keys(LAMB_VALUE_PROPERTIES), ...LAMB_INPUT_TRIGGERS, ...LAMB_OUTPUT_TRIGGERS];
  assert.equal(new Set(names).size, names.length, "view model property names are unique");
  for (const name of names) assert.match(name, /^[a-z][A-Za-z]+$/);
  assert.equal(LAMB_VALUE_PROPERTIES.activity.enum, LAMB_RIVE_ENUMS.activity);
  assert.equal(LAMB_VALUE_PROPERTIES.timeOfDay.enum, LAMB_RIVE_ENUMS.timeOfDay);
  for (const [property, spec] of Object.entries(LAMB_VALUE_PROPERTIES)) {
    assert.deepEqual(LAMB_DEFAULT_VALUES[property], spec.default, property);
  }
});

test("no text goes into Rive: the view model has no string properties (D-009)", () => {
  for (const [property, spec] of Object.entries(LAMB_VALUE_PROPERTIES)) {
    assert.notEqual(spec.type, "string", property);
  }
});

test("time-of-day bands start in order and growth thresholds rise", () => {
  const hours = LAMB_TIMES_OF_DAY.map((band) => LAMB_TIME_OF_DAY_START_HOUR[band]);
  assert.deepEqual(hours, [...hours].sort((a, b) => a - b));
  for (const hour of hours) assert.ok(Number.isInteger(hour) && hour >= 0 && hour <= 23);
  const days = LAMB_GROWTH_STAGES.map((stage) => LAMB_GROWTH_STAGE_MIN_ACTIVE_DAYS[stage]);
  assert.equal(days[0], 0);
  assert.deepEqual(days, [...days].sort((a, b) => a - b));
});

test("every persistent state except away has a fallback image", () => {
  for (const state of LAMB_PERSISTENT_STATES) {
    const image = LAMB_ASSET.fallbackImages[state];
    if (state === "away") assert.equal(image, null);
    else assert.match(image, /^assets\/rive\/fallback\/lamb-[a-z]+\.png$/);
  }
});

test("lamb names: accepted", () => {
  const accepted = [
    ["Pip", "Pip"],
    ["  Pip  ", "Pip"],
    ["Little   Pip", "Little Pip"],
    ["Mary-Lou", "Mary-Lou"],
    ["O'Neil", "O'Neil"],
    ["O’Neil", "O’Neil"],
    ["St. Clover", "St. Clover"],
    ["Lamb 7", "Lamb 7"],
    ["Zoë", "Zoë"],
    ["Zoë", "Zoë"], // combining diaeresis, normalized to NFC
    ["Ягнёнок", "Ягнёнок"],
    ["小羊", "小羊"],
    ["خروف", "خروف"],
    ["می‌خواهم", "می‌خواهم"], // ZWNJ, needed in Persian
    ["Pip 🐑", "Pip 🐑"],
    ["👨‍👩‍👧", "👨‍👩‍👧"], // ZWJ family
    ["👍🏽", "👍🏽"], // skin tone
    ["🇰🇪", "🇰🇪"], // flag
    ["❤️", "❤️"], // variation selector
    ["A".repeat(24), "A".repeat(24)],
  ];
  for (const [input, expected] of accepted) {
    assert.deepEqual(checkLambName(input), { ok: true, name: expected }, JSON.stringify(input));
  }
});

test("lamb names: refused", () => {
  const refused = [
    ["", "empty"],
    ["   ", "empty"],
    ["\n\t", "empty"],
    ["A".repeat(25), "too_long"],
    ["🐑".repeat(25), "too_long"],
    ["Pip<script>", "invalid_character"],
    ["Pip‮gnp", "invalid_character"], // right-to-left override
    ["Pip\u0000", "invalid_character"],
    ["Pip​", "invalid_character"], // zero-width space
    ["https://x.example", "invalid_character"],
    ["@pip", "invalid_character"],
    ["-'.", "invalid_character"], // punctuation only
  ];
  for (const [input, error] of refused) {
    assert.deepEqual(checkLambName(input), { ok: false, error }, JSON.stringify(input));
  }
});

test("lamb names: the code-point cap holds even for short-looking names", () => {
  const family = "👨‍👩‍👧‍👦"; // 1 grapheme, 7 code points
  assert.equal(checkLambName(family.repeat(9)).ok, true); // 63 code points
  assert.deepEqual(checkLambName(family.repeat(10)), { ok: false, error: "too_long" }); // 70
});

test("every name error has an i18n key", () => {
  assert.deepEqual(Object.keys(LAMB_NAME_ERROR_KEYS).sort(), [...LAMB_NAME_ERRORS].sort());
  for (const key of Object.values(LAMB_NAME_ERROR_KEYS)) assert.match(key, /^lamb\.name\.error\.[a-zA-Z]+$/);
});
