import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

import { dayOrder, DEFAULT_ALARM, onboardingAlarmSettings, testAvailable, testPhase, validAlarm } from "./onboarding.ts";
import { nextLocalRingMs } from "./alarmsHome.ts";
import { legacyAlarmToSpec } from "../../features/alarm/legacyAlarm.ts";

test("missing or broken drafts never opt anyone into an alarm", () => {
  for (const value of [null, undefined, {}, { ...DEFAULT_ALARM, hour: 13 },
    { ...DEFAULT_ALARM, minute: 60 }, { ...DEFAULT_ALARM, days: Array(7).fill("false") }]) {
    assert.equal(validAlarm(value), null);
  }
  const legacy = validAlarm({ hour: 12, minute: 0, isPM: true, days: DEFAULT_ALARM.days });
  assert.equal(legacy.verseMode, "declare");
  assert.deepEqual(legacy.wakeUpCheckTypes, []);
});

test("resumed choices map to a one-time verse alarm without test metadata", () => {
  const saved = validAlarm({ ...DEFAULT_ALARM, days: Array(7).fill(false), verseMode: "memory",
    wakeUpCheckTypes: ["devotional", "typing", "bad", "typing", "math"], testAt: 123 });
  assert.deepEqual(onboardingAlarmSettings(saved), {
    hour: 6, minute: 30, isPM: false, days: Array(7).fill(false), scheduleType: "one-time",
    alarmType: "verse", verseMode: "memory", wakeUpCheckTypes: ["devotional", "typing", "math"],
    wakeUpChecksConfigured: true,
  });
  assert.deepEqual(dayOrder(2), [1,2,3,4,5,6,0]);
  assert.deepEqual(dayOrder(1), [0,1,2,3,4,5,6]);
  const weekdays = onboardingAlarmSettings(DEFAULT_ALARM);
  assert.equal(weekdays.scheduleType, "scheduled");
  const friday = new Date(2026, 0, 9, 20).getTime();
  assert.equal(nextLocalRingMs({ ...weekdays, enabled: true }, friday), new Date(2026, 0, 12, 6, 30).getTime());
});

test("native confirmation resumes only briefly after acceptance, never auto-replays", () => {
  assert.equal(testPhase(1000, 2000, "android-contract"), "waiting");
  assert.equal(testPhase(1000, 8000, "ios-alarmkit"), "waiting");
  assert.equal(testPhase(1000, 12000, "ios-alarmkit"), "confirm");
  for (const now of [999, 182000]) assert.equal(testPhase(1000, now, "android-contract"), "idle");
  for (const engine of ["unavailable", "android-legacy", "web", ""]) {
    assert.equal(testAvailable(engine), false);
    assert.equal(testPhase(1000, 12000, engine), "idle");
  }
});

const source = readFileSync(new URL("../../features/onboarding/useAlarmSetup.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

// Drive only the setup controller with doubles. No actual alarm engine or UI.
async function harness({ bridge = "android-contract", platform = "android", canRing = true, current = null, flow = "none", response = "test" } = {}) {
  const draft = { alarm: { ...DEFAULT_ALARM } };
  const calls = [];
  const slots = [];
  let index = 0;
  let effect;
  let active;
  const mocks = {
    react: {
      useState: value => {
        const i = index++;
        if (!(i in slots)) slots[i] = typeof value === "function" ? value() : value;
        return [slots[i], v => { slots[i] = v; }];
      },
      useCallback: fn => fn,
      useRef: value => slots[index++] ??= { current: value },
      useEffect: fn => { effect = fn; },
    },
    "expo-crypto": { randomUUID: () => "fresh" },
    "react-native": {
      Platform: { OS: platform },
      AppState: { currentState: "active", addEventListener: (_, fn) => { active = fn; return { remove() {} }; } },
    },
    "@/features/alarm": {
      alarmBridgeKind: async () => bridge,
      legacyAlarmToSpec,
      nativeAlarm: {
        getPermissionStatus: async () => ({ canRing }),
        getRinging: async () => current,
        ringTest: async spec => {
          calls.push(spec);
          if (response === "error") throw Error();
          return { kind: response, alarmId: spec.alarmId };
        },
      },
    },
    "@/features/shell/alarmSession": { getAlarmSession: () => ({ flow }) },
    "@/lib/alarm/onboarding": { testAvailable, testPhase },
    "./draft": { getOnboardingDraft: () => draft, updateOnboardingDraft: p => Object.assign(draft, p) },
    "./permissions": { requestAlarmPermission: async () => { calls.push("permission"); } },
  };
  const exports = {};
  runInNewContext(compiled, { exports, require: name => mocks[name], setInterval: () => 1, clearInterval() {} });
  function render() {
    index = 0;
    return exports.useAlarmSetup(24, draft.alarm);
  }
  render();
  const close = effect();
  active("active");
  await new Promise(resolve => setImmediate(resolve));
  return { render, draft, calls, close };
}

test("no permission prompt or test on mount, web, unavailable, legacy, denied or busy engines", async () => {
  for (const options of [{ platform: "web" }, { bridge: "unavailable" }, { bridge: "android-legacy" },
    { canRing: false }, { current: { kind: "scheduled" } }, { flow: "ringing" }]) {
    const h = await harness(options);
    await h.render().test();
    assert.deepEqual(h.calls, []);
    h.close();
  }
});

test("an explicit native test has a new ID, no snooze or stored passage, and blocks duplicate taps", async () => {
  const h = await harness();
  assert.deepEqual(h.calls, []);
  const { test: run } = h.render();
  await Promise.all([run(), run()]);
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].alarmId, "fresh");
  assert.equal(h.calls[0].snooze.allowed, false);
  assert.equal(h.calls[0].passage, null);
  assert.equal(h.render().phase, "waiting");
  h.close();
});

test("a late real ring, a failed test or leaving before native dispatch cannot appear successful", async () => {
  for (const response of ["scheduled", "error"]) {
    const h = await harness({ response });
    await h.render().test();
    assert.equal(h.draft.alarm.testAt, undefined);
    if (response === "error") assert.equal(h.render().trouble, true);
    h.close();
  }
  const h = await harness();
  const pending = h.render().test();
  h.close();
  await pending;
  assert.equal(h.calls.length, 0);
});
