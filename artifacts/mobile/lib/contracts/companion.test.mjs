// Companion / Rive state contract tests (BW-G1-06; were the lamb tests, BW-G1-04).
//
// The contract (lib/contracts/companion.ts) is data only. This file holds a small
// reference model of how CompanionMachine must behave, built from that data, and
// checks that:
//   - every state is reachable from the inputs,
//   - every state is reachable from app events, starting from the defaults,
//   - the event table only writes properties and values that exist,
//   - every state is built from named motions, and every motion is used,
//   - no text goes into Rive, and the naming rules accept and refuse what the
//     contract says.
// G2 can reuse the model to test the real view model bridge.
import test from "node:test";
import assert from "node:assert/strict";
import {
  COMPANION_ACTIVITIES,
  COMPANION_APP_EVENTS,
  COMPANION_ASSET,
  COMPANION_DEFAULT_VALUES,
  COMPANION_EVENT_TABLE,
  COMPANION_GROWTH_STAGES,
  COMPANION_GROWTH_STAGE_MIN_ACTIVE_DAYS,
  COMPANION_INPUT_TRIGGERS,
  COMPANION_MOTIONS,
  COMPANION_NAME,
  COMPANION_NAME_ERRORS,
  COMPANION_NAME_ERROR_KEYS,
  COMPANION_ONE_SHOT_STATES,
  COMPANION_OUTPUT_TRIGGERS,
  COMPANION_PERSISTENT_STATES,
  COMPANION_PERSISTENT_STATE_RULES,
  COMPANION_RIVE,
  COMPANION_RIVE_ENUMS,
  COMPANION_RIVE_STATE_NAMES,
  COMPANION_SPECIES,
  COMPANION_SPECIES_LIST,
  COMPANION_STATES,
  COMPANION_STATE_MOTIONS,
  COMPANION_TIMES_OF_DAY,
  COMPANION_TIME_OF_DAY_START_HOUR,
  COMPANION_TRIGGERS_ALLOWED_WHILE_AWAY,
  COMPANION_TRIGGERS_IGNORED_WHEN,
  COMPANION_TRIGGER_EFFECTS,
  COMPANION_VALUE_PROPERTIES,
} from "./companion.ts";

// ── Reference model ──────────────────────────────────────────────────────────

function persistentState(values) {
  for (const rule of COMPANION_PERSISTENT_STATE_RULES) {
    const matches = Object.entries(rule.when).every(([key, value]) => values[key] === value);
    if (matches) return rule.state;
  }
  throw new Error(`no persistent rule matched ${JSON.stringify(values)}`);
}

/** Machine snapshot: the values plus the one-shot playing, if any. */
function initialMachine(values = COMPANION_DEFAULT_VALUES) {
  return { values: { ...values }, oneShot: null };
}

function visibleState(machine) {
  return machine.oneShot ? machine.oneShot.state : persistentState(machine.values);
}

function setValues(machine, writes) {
  return { ...machine, values: { ...machine.values, ...writes } };
}

function fireTrigger(machine, trigger) {
  if (
    COMPANION_TRIGGERS_IGNORED_WHEN.includes(machine.values.activity) &&
    !COMPANION_TRIGGERS_ALLOWED_WHILE_AWAY.includes(trigger)
  )
    return machine;
  const effect = COMPANION_TRIGGER_EFFECTS[trigger];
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
  const spec = COMPANION_VALUE_PROPERTIES[property];
  if (spec.type === "enum") return [...spec.values];
  if (spec.type === "boolean") return [false, true];
  return [...COMPANION_GROWTH_STAGES];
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
  const mapping = COMPANION_EVENT_TABLE[event];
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
  for (const event of COMPANION_APP_EVENTS) {
    for (const writes of concreteWrites(COMPANION_EVENT_TABLE[event])) {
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
  for (const activity of COMPANION_ACTIVITIES)
    for (const timeOfDay of COMPANION_TIMES_OF_DAY)
      for (const growthStage of COMPANION_GROWTH_STAGES)
        for (const reducedMotion of [false, true])
          combos.push({ activity, timeOfDay, growthStage, reducedMotion });
  return combos;
}

/** Reference implementation of the naming steps in COMPANION_NAME. */
function checkCompanionName(raw) {
  const name = raw.normalize("NFC").replace(COMPANION_NAME.whitespaceRun, " ").trim();
  if (name.length === 0) return { ok: false, error: "empty" };
  const codePoints = Array.from(name);
  if (!codePoints.every((ch) => COMPANION_NAME.allowedCodePoint.test(ch)))
    return { ok: false, error: "invalid_character" };
  if (!COMPANION_NAME.requiredCodePoint.test(name)) return { ok: false, error: "invalid_character" };
  const graphemes =
    typeof Intl.Segmenter === "function"
      ? Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(name)).length
      : codePoints.length;
  if (graphemes > COMPANION_NAME.maxGraphemes || codePoints.length > COMPANION_NAME.maxCodePoints)
    return { ok: false, error: "too_long" };
  if (graphemes < COMPANION_NAME.minGraphemes) return { ok: false, error: "empty" };
  return { ok: true, name };
}

// ── Reachability ─────────────────────────────────────────────────────────────

test("every state is reachable from the inputs (values and triggers)", () => {
  const reached = new Set();
  for (const values of allValueCombinations()) {
    reached.add(visibleState(initialMachine(values)));
    for (const trigger of COMPANION_INPUT_TRIGGERS) {
      reached.add(visibleState(fireTrigger(initialMachine(values), trigger)));
    }
  }
  assert.deepEqual([...reached].sort(), [...COMPANION_STATES].sort());
});

test("every state is reachable from app events, starting from the default values", () => {
  const { reachedStates, reachedBy } = exploreFromAppEvents();
  const missing = COMPANION_STATES.filter((state) => !reachedStates.has(state));
  assert.deepEqual(missing, [], `unreachable: ${missing.join(", ")}`);
  for (const state of COMPANION_STATES) assert.ok(reachedBy.get(state), `${state} has a path`);
});

test("every state is reachable at every growth stage and with reduced motion on", () => {
  for (const growthStage of COMPANION_GROWTH_STAGES) {
    for (const reducedMotion of [false, true]) {
      const start = initialMachine({ ...COMPANION_DEFAULT_VALUES, growthStage, reducedMotion });
      // growth_stage_changed may move the stage; the point is the start does not lock any state out.
      const { reachedStates } = exploreFromAppEvents(start);
      assert.deepEqual([...reachedStates].sort(), [...COMPANION_STATES].sort(), `stage ${growthStage}, reducedMotion ${reducedMotion}`);
    }
  }
});

test("from every reachable machine the companion can always get back to idle", () => {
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
  assert.equal(new Set(COMPANION_STATES).size, COMPANION_STATES.length);
  assert.equal(COMPANION_STATES.length, COMPANION_PERSISTENT_STATES.length + COMPANION_ONE_SHOT_STATES.length);
  for (const state of COMPANION_STATES) {
    const riveName = COMPANION_RIVE_STATE_NAMES[state];
    assert.equal(riveName, state[0].toUpperCase() + state.slice(1));
  }
  assert.equal(Object.keys(COMPANION_RIVE_STATE_NAMES).length, COMPANION_STATES.length);
});

test("each one-shot state is played by exactly one trigger, with distinct priorities", () => {
  assert.deepEqual(Object.keys(COMPANION_TRIGGER_EFFECTS).sort(), [...COMPANION_INPUT_TRIGGERS].sort());
  const played = Object.values(COMPANION_TRIGGER_EFFECTS).map((effect) => effect.state);
  assert.deepEqual([...played].sort(), [...COMPANION_ONE_SHOT_STATES].sort());
  const priorities = Object.values(COMPANION_TRIGGER_EFFECTS).map((effect) => effect.priority);
  assert.equal(new Set(priorities).size, priorities.length);
});

test("persistent rules cover every combination of values and end in a catch-all", () => {
  for (const values of allValueCombinations()) assert.ok(COMPANION_PERSISTENT_STATES.includes(persistentState(values)));
  const last = COMPANION_PERSISTENT_STATE_RULES.at(-1);
  assert.equal(last.state, "idle");
  assert.deepEqual(last.when, {});
});

test("persistent state never depends on growth stage or reduced motion", () => {
  for (const values of allValueCombinations()) {
    assert.equal(persistentState(values), persistentState({ ...values, growthStage: 0, reducedMotion: false }));
  }
});

test("triggers are ignored while the companion is away (except takeOff); returnHome works once activity is set", () => {
  const away = initialMachine({ ...COMPANION_DEFAULT_VALUES, activity: "away" });
  assert.deepEqual([...COMPANION_TRIGGERS_ALLOWED_WHILE_AWAY], ["takeOff"]);
  for (const trigger of COMPANION_INPUT_TRIGGERS) {
    if (trigger === "takeOff") continue;
    assert.equal(visibleState(fireTrigger(away, trigger)), "away", trigger);
  }
  const back = applyAppEvent(away, "adventure_returned", { activity: "resting" });
  assert.equal(visibleState(back), "returning");
  assert.equal(visibleState(finishOneShot(back).machine), "idle");
});

test("a flight: the dove takes off, is away (flying), then glides back and lands", () => {
  const ready = initialMachine({ ...COMPANION_DEFAULT_VALUES, activity: "ready" });
  assert.equal(visibleState(ready), "ready");
  const started = applyAppEvent(ready, "adventure_started", COMPANION_EVENT_TABLE.adventure_started.set);
  assert.equal(visibleState(started), "takingOff");
  assert.equal(started.values.activity, "away");
  const flying = finishOneShot(started).machine;
  assert.equal(visibleState(flying), "away");
  // Nothing else plays while it is away, not even a celebration from another settlement.
  assert.equal(visibleState(applyAppEvent(flying, "activity_settled_milestone", {})), "away");
  const landing = applyAppEvent(flying, "adventure_returned", { activity: "resting" });
  assert.equal(visibleState(landing), "returning");
  assert.equal(visibleState(finishOneShot(landing).machine), "idle");
});

test("arrival aboard the Ark: meeting the companion plays arriving, then arrivalDone", () => {
  const met = applyAppEvent(initialMachine(), "companion_meet_shown", { activity: "resting" });
  assert.equal(visibleState(met), "arriving");
  assert.deepEqual(finishOneShot(met).outputs, ["arrivalDone", "reactionDone"]);
});

test("a tap makes the companion curious, never a reward reaction", () => {
  assert.equal(COMPANION_EVENT_TABLE.companion_tapped.fire, "lookAround");
  assert.equal(visibleState(applyAppEvent(initialMachine(), "companion_tapped", {})), "curious");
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
  for (const output of ["arrivalDone", "reactionDone"]) assert.ok(COMPANION_OUTPUT_TRIGGERS.includes(output));
});

// ── Event table ──────────────────────────────────────────────────────────────

test("the event table maps every app event and only writes defined properties and values", () => {
  assert.deepEqual(Object.keys(COMPANION_EVENT_TABLE).sort(), [...COMPANION_APP_EVENTS].sort());
  for (const [event, mapping] of Object.entries(COMPANION_EVENT_TABLE)) {
    assert.ok(["server", "alarm", "clock", "device", "ui"].includes(mapping.driver), event);
    if (mapping.fire !== null) assert.ok(COMPANION_INPUT_TRIGGERS.includes(mapping.fire), event);
    for (const [property, value] of Object.entries(mapping.set)) {
      const spec = COMPANION_VALUE_PROPERTIES[property];
      assert.ok(spec, `${event} writes unknown property ${property}`);
      if (value === "$payload") continue;
      if (spec.type === "enum") assert.ok(spec.values.includes(value), `${event}: ${value}`);
      if (spec.type === "boolean") assert.equal(typeof value, "boolean", event);
      if (spec.type === "number") assert.ok(value >= spec.min && value <= spec.max, event);
    }
  }
});

test("every input trigger is fired by at least one app event", () => {
  const fired = new Set(Object.values(COMPANION_EVENT_TABLE).map((mapping) => mapping.fire).filter(Boolean));
  assert.deepEqual([...fired].sort(), [...COMPANION_INPUT_TRIGGERS].sort());
});

test("rewards come from the server: no reward reaction before settlement", () => {
  assert.equal(COMPANION_EVENT_TABLE.activity_settlement_pending.fire, null);
  for (const event of ["activity_settled", "activity_settled_milestone", "growth_stage_changed", "adventure_started", "adventure_returned"]) {
    assert.equal(COMPANION_EVENT_TABLE[event].driver, "server", event);
  }
  // Growth, celebration and flights are only ever caused by server events.
  for (const [event, mapping] of Object.entries(COMPANION_EVENT_TABLE)) {
    if (["celebrate", "grow", "returnHome", "takeOff"].includes(mapping.fire)) assert.equal(mapping.driver, "server", event);
    if ("growthStage" in mapping.set) assert.equal(mapping.driver, "server", event);
    // Away (flying) and ready (a flight can start) come from the server's flight state.
    if (["away", "ready", "$payload"].includes(mapping.set.activity)) assert.equal(mapping.driver, "server", event);
  }
});

test("stopping the alarm, with or without a recital, wakes the companion and never shames", () => {
  const ringing = applyAppEvent(initialMachine(), "alarm_ringing_shown", { activity: "asleep" });
  assert.equal(visibleState(ringing), "sleeping");
  const stopped = applyAppEvent(ringing, "alarm_stopped", { activity: "resting" });
  assert.equal(visibleState(stopped), "waking");
  assert.notEqual(COMPANION_EVENT_TABLE.alarm_stopped.fire, "encourage");
});

// ── Names, text and assets ───────────────────────────────────────────────────

test("names follow the Rive naming convention and enums match their values", () => {
  assert.match(COMPANION_RIVE.artboard, /^[A-Z][A-Za-z]+$/);
  assert.match(COMPANION_RIVE.stateMachine, /^[A-Z][A-Za-z]+$/);
  assert.match(COMPANION_RIVE.viewModel, /^[A-Z][A-Za-z]+$/);
  assert.match(COMPANION_RIVE.file, /^assets\/rive\/[a-z-]+\.riv$/);
  const names = [...Object.keys(COMPANION_VALUE_PROPERTIES), ...COMPANION_INPUT_TRIGGERS, ...COMPANION_OUTPUT_TRIGGERS];
  assert.equal(new Set(names).size, names.length, "view model property names are unique");
  for (const name of names) assert.match(name, /^[a-z][A-Za-z]+$/);
  assert.equal(COMPANION_VALUE_PROPERTIES.activity.enum, COMPANION_RIVE_ENUMS.activity);
  assert.equal(COMPANION_VALUE_PROPERTIES.timeOfDay.enum, COMPANION_RIVE_ENUMS.timeOfDay);
  for (const [property, spec] of Object.entries(COMPANION_VALUE_PROPERTIES)) {
    assert.deepEqual(COMPANION_DEFAULT_VALUES[property], spec.default, property);
  }
});

test("no text goes into Rive: the view model has no string properties (D-009)", () => {
  for (const [property, spec] of Object.entries(COMPANION_VALUE_PROPERTIES)) {
    assert.notEqual(spec.type, "string", property);
  }
});

test("time-of-day bands start in order and growth thresholds rise", () => {
  const hours = COMPANION_TIMES_OF_DAY.map((band) => COMPANION_TIME_OF_DAY_START_HOUR[band]);
  assert.deepEqual(hours, [...hours].sort((a, b) => a - b));
  for (const hour of hours) assert.ok(Number.isInteger(hour) && hour >= 0 && hour <= 23);
  const days = COMPANION_GROWTH_STAGES.map((stage) => COMPANION_GROWTH_STAGE_MIN_ACTIVE_DAYS[stage]);
  assert.equal(days[0], 0);
  assert.deepEqual(days, [...days].sort((a, b) => a - b));
});

test("every persistent state except away has a fallback image", () => {
  for (const state of COMPANION_PERSISTENT_STATES) {
    const image = COMPANION_ASSET.fallbackImages[state];
    if (state === "away") assert.equal(image, null);
    else assert.equal(image, `assets/rive/fallback/${COMPANION_SPECIES}-${state}.png`);
  }
});

test("the species is configuration: only the .riv and fallback file names carry it", () => {
  assert.ok(COMPANION_SPECIES_LIST.includes(COMPANION_SPECIES));
  assert.equal(COMPANION_SPECIES, "dove");
  assert.equal(COMPANION_RIVE.file, `assets/rive/${COMPANION_SPECIES}.riv`);
  const inside = [
    COMPANION_RIVE.artboard,
    COMPANION_RIVE.stateMachine,
    COMPANION_RIVE.viewModel,
    ...Object.values(COMPANION_RIVE_ENUMS),
    ...Object.keys(COMPANION_VALUE_PROPERTIES),
    ...COMPANION_INPUT_TRIGGERS,
    ...COMPANION_OUTPUT_TRIGGERS,
    ...Object.values(COMPANION_RIVE_STATE_NAMES),
  ];
  for (const name of inside) {
    for (const species of [...COMPANION_SPECIES_LIST, "lamb"]) {
      assert.ok(!name.toLowerCase().includes(species), `${name} names a species`);
    }
  }
});

// ── Motions ──────────────────────────────────────────────────────────────────

test("every state is built from named motions, and every motion is used", () => {
  assert.deepEqual(Object.keys(COMPANION_STATE_MOTIONS).sort(), [...COMPANION_STATES].sort());
  const used = new Set();
  for (const [state, motions] of Object.entries(COMPANION_STATE_MOTIONS)) {
    if (state === "away") assert.deepEqual(motions, [], "away shows no companion");
    else assert.ok(motions.length > 0, state);
    for (const motion of motions) {
      assert.ok(COMPANION_MOTIONS.includes(motion), `${state}: ${motion}`);
      used.add(motion);
    }
  }
  assert.deepEqual([...used].sort(), [...COMPANION_MOTIONS].sort());
  assert.equal(new Set(COMPANION_MOTIONS).size, COMPANION_MOTIONS.length);
  for (const motion of COMPANION_MOTIONS) assert.match(motion, /^[a-z]+$/);
});

test("the dove motions the addendum names are in the contract", () => {
  for (const motion of ["perch", "takeoff", "glide", "flap", "land", "preen", "curious"]) {
    assert.ok(COMPANION_MOTIONS.includes(motion), motion);
  }
  // Flying and landing: away is the dove out flying; returning and arriving end with a landing.
  assert.ok(COMPANION_STATE_MOTIONS.takingOff.includes("takeoff"));
  assert.ok(COMPANION_STATE_MOTIONS.returning.includes("land"));
  assert.ok(COMPANION_STATE_MOTIONS.arriving.includes("land"));
  assert.ok(COMPANION_STATE_MOTIONS.ready.includes("perch"));
});

test("companion names: accepted", () => {
  const accepted = [
    ["Pip", "Pip"],
    ["  Pip  ", "Pip"],
    ["Little   Pip", "Little Pip"],
    ["Mary-Lou", "Mary-Lou"],
    ["O'Neil", "O'Neil"],
    ["O’Neil", "O’Neil"],
    ["St. Clover", "St. Clover"],
    ["Dove 7", "Dove 7"],
    ["Zoë", "Zoë"],
    ["Zoë", "Zoë"], // combining diaeresis, normalized to NFC
    ["Ягнёнок", "Ягнёнок"],
    ["小羊", "小羊"],
    ["خروف", "خروف"],
    ["می‌خواهم", "می‌خواهم"], // ZWNJ, needed in Persian
    ["Pip 🕊️", "Pip 🕊️"],
    ["👨‍👩‍👧", "👨‍👩‍👧"], // ZWJ family
    ["👍🏽", "👍🏽"], // skin tone
    ["🇰🇪", "🇰🇪"], // flag
    ["❤️", "❤️"], // variation selector
    ["A".repeat(24), "A".repeat(24)],
  ];
  for (const [input, expected] of accepted) {
    assert.deepEqual(checkCompanionName(input), { ok: true, name: expected }, JSON.stringify(input));
  }
});

test("companion names: refused", () => {
  const refused = [
    ["", "empty"],
    ["   ", "empty"],
    ["\n\t", "empty"],
    ["A".repeat(25), "too_long"],
    ["🕊️".repeat(25), "too_long"],
    ["Pip<script>", "invalid_character"],
    ["Pip‮gnp", "invalid_character"], // right-to-left override
    ["Pip\u0000", "invalid_character"],
    ["Pip​", "invalid_character"], // zero-width space
    ["https://x.example", "invalid_character"],
    ["@pip", "invalid_character"],
    ["-'.", "invalid_character"], // punctuation only
  ];
  for (const [input, error] of refused) {
    assert.deepEqual(checkCompanionName(input), { ok: false, error }, JSON.stringify(input));
  }
});

test("companion names: the code-point cap holds even for short-looking names", () => {
  const family = "👨‍👩‍👧‍👦"; // 1 grapheme, 7 code points
  assert.equal(checkCompanionName(family.repeat(9)).ok, true); // 63 code points
  assert.deepEqual(checkCompanionName(family.repeat(10)), { ok: false, error: "too_long" }); // 70
});

test("every name error has an i18n key", () => {
  assert.deepEqual(Object.keys(COMPANION_NAME_ERROR_KEYS).sort(), [...COMPANION_NAME_ERRORS].sort());
  for (const key of Object.values(COMPANION_NAME_ERROR_KEYS)) assert.match(key, /^companion\.name\.error\.[a-zA-Z]+$/);
});
