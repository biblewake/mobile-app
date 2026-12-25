// The real JS NativeAlarmModule (features/alarm/), BW-G2-02, checked against
// the contract's invariants (docs/contracts/native-alarm.md) wherever they
// can be tested without a device: the core guarantees, the Android bridge
// over a fake BibleWakeAlarm module, and the iOS bridge over a fake AlarmKit.
// Device paths are in docs/dev/ALARM_DEVICE_CHECKLIST.md.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { createNativeAlarmModule, createUnavailableBridge, isValidSpec } from "../../features/alarm/nativeAlarm.ts";
import {
  androidSoundName,
  createAndroidContractBridge,
  createAndroidLegacyBridge,
  hasContractEngine,
} from "../../features/alarm/androidBridge.ts";
import { alarmKitWeekday, createIosBridge, IOS_STORE_KEYS, isPatchedAlarmKit } from "../../features/alarm/iosBridge.ts";
import { legacyAlarmToSpec } from "../../features/alarm/legacyAlarm.ts";
import { occurrenceIdFor } from "../../features/alarm/occurrenceId.ts";
import { MAX_RING_SECONDS } from "../contracts/alarm.ts";
import { UUID_V4_PATTERN } from "../contracts/ids.ts";

const NY = "America/New_York";
const ALARM = "6f1c2a9e-0d3b-4c51-9a77-2b8e4f0c1d10";
const MONDAY_NOON_UTC = Date.UTC(2026, 11, 7, 12, 0);
const TUESDAY_0630 = Date.UTC(2026, 11, 8, 11, 30); // 06:30 EST
const TUESDAY_ID = occurrenceIdFor(ALARM, "2026-12-08T11:30:00Z");

function spec(overrides = {}) {
  return {
    alarmId: ALARM,
    schedule: { kind: "weekly", weekdays: [1, 2, 3, 4, 5], localTime: "06:30" },
    timeZonePolicy: "device",
    enabled: true,
    soundId: "bright_chirps",
    vibrate: true,
    snooze: { allowed: true, minutes: 9, maxCount: 3 },
    passage: {
      passagePath: "rooted-in-the-word/unit-01/jhn-3-16",
      editionId: "engwebp",
      contentVersion: "rooted-in-the-word/unit-01@1",
      reference: { book: "JHN", chapter: 3, verse: 16 },
      text: "<verse text from the seeded engwebp database>",
      locale: "en",
    },
    challengeKey: null,
    ownerUserId: null,
    ...overrides,
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

// ── core guarantees ─────────────────────────────────────────────────────────

function throwingBridge(overrides = {}) {
  const base = createUnavailableBridge("android", "15");
  return {
    ...base,
    getCapabilities: async () => ({ ...(await base.getCapabilities()), engine: "android-alarm-manager" }),
    stop: async () => {
      throw new Error("native exploded");
    },
    ...overrides,
  };
}

test("stop() never rejects: a throwing bridge still resolves and falls back to the emergency silence", async () => {
  let silenced = 0;
  const module = createNativeAlarmModule(throwingBridge({ emergencySilence: async () => void silenced++ }));
  assert.deepEqual(await module.stop({ reason: "slide" }), { wasRinging: false, occurrenceId: null });
  assert.equal(silenced, 1);
  const worse = createNativeAlarmModule(throwingBridge({ emergencySilence: async () => { throw new Error("also broken"); } }));
  assert.deepEqual(await worse.stop(), { wasRinging: false, occurrenceId: null });
});

test("expected failures are results: unavailable engine and malformed specs", async () => {
  const unavailable = createNativeAlarmModule(createUnavailableBridge("ios", "18.6"));
  assert.deepEqual(await unavailable.schedule(spec()), { status: "rejected", reason: "engine-unavailable" });
  assert.equal((await unavailable.getCapabilities()).engine, "unavailable");
  assert.equal((await unavailable.getPermissionStatus()).canRing, false);
  assert.deepEqual(await unavailable.stop({ reason: "slide" }), { wasRinging: false, occurrenceId: null });

  const module = createNativeAlarmModule(throwingBridge({ schedule: async () => assert.fail("must not reach native") }));
  for (const bad of [
    spec({ schedule: { kind: "weekly", weekdays: [], localTime: "06:30" } }),
    spec({ schedule: { kind: "weekly", weekdays: [1, 1], localTime: "06:30" } }),
    spec({ schedule: { kind: "once", localDate: "2026-13-01", localTime: "06:30" } }),
    spec({ schedule: { kind: "weekly", weekdays: [1], localTime: "25:00" } }),
    spec({ alarmId: "" }),
    spec({ snooze: { allowed: true, minutes: 0, maxCount: 3 } }),
  ]) {
    assert.equal(isValidSpec(bad), false);
    assert.deepEqual(await module.schedule(bad), { status: "rejected", reason: "invalid-spec" });
  }
});

test("listeners share one native subscription and see one stopped event per occurrence", async () => {
  let subscriptions = 0;
  let emit;
  const module = createNativeAlarmModule(
    throwingBridge({
      subscribe(onEvent) {
        subscriptions++;
        emit = onEvent;
        return () => void subscriptions--;
      },
    }),
  );
  const seen = [];
  const a = module.addListener((e) => seen.push(["a", e.type]));
  const b = module.addListener((e) => seen.push(["b", e.type]));
  assert.equal(subscriptions, 1);
  const stopped = { type: "stopped", occurrenceId: TUESDAY_ID, reason: "slide", atUtc: "2026-12-08T11:31:00.000Z" };
  emit(stopped);
  emit({ ...stopped, reason: "native-ui" }); // a duplicate report of the same outcome
  assert.deepEqual(seen, [["a", "stopped"], ["b", "stopped"]]);
  a.remove();
  b.remove();
  assert.equal(subscriptions, 0);
});

// ── Android: contract engine ────────────────────────────────────────────────

function fakeAndroidNative({ ringing = null } = {}) {
  const calls = [];
  const state = { ringing, events: [], seq: 0, specs: new Map() };
  const log = (event) => state.events.push({ seq: ++state.seq, event });
  const native = {
    calls,
    state,
    log,
    contractInfo: async () => JSON.stringify({ contractVersion: "1.0.0", maxRingSeconds: 600, missedRingGraceMinutes: 10 }),
    getCapabilities: async () => JSON.stringify({ platform: "android", osVersion: "15", engine: "android-alarm-manager", ringsInSilentMode: true, ringsThroughFocus: true, loopsUntilStopped: true, nativeStopControl: true, snooze: true, maxRingSeconds: null }),
    getPermissionStatus: async () => JSON.stringify({ engine: "android-alarm-manager", scheduleAlarms: "granted", notifications: "granted", fullScreenIntent: "granted", ignoreBatteryOptimizations: "denied", microphone: "granted", canRing: true }),
    requestPermission: async (kind) => (calls.push(["requestPermission", kind]), "{}"),
    scheduleAlarm: async (json) => {
      calls.push(["scheduleAlarm", JSON.parse(json)]);
      return JSON.stringify({ status: "scheduled", occurrences: [] });
    },
    cancelAlarm: async (id) => (calls.push(["cancelAlarm", id]), true),
    cancelAll: async (reason) => (calls.push(["cancelAll", reason]), true),
    listOccurrences: async () => "[]",
    getRinging: async () => (state.ringing ? JSON.stringify(state.ringing) : null),
    snooze: async () => JSON.stringify({ snoozed: false, reason: "nothing-ringing" }),
    stopRinging: async (reason) => {
      calls.push(["stopRinging", reason]);
      const was = state.ringing;
      state.ringing = null;
      if (was) log({ type: "stopped", occurrenceId: was.occurrenceId, reason, atUtc: "2026-12-08T11:31:00.000Z" });
      return JSON.stringify({ wasRinging: !!was, occurrenceId: was?.occurrenceId ?? null });
    },
    reconcile: async (trigger) => JSON.stringify({ trigger, rescheduled: 5, missed: 0, rungLate: 0 }),
    ringTest: async () => JSON.stringify({ occurrenceId: randomUUID(), alarmId: ALARM, startedAtUtc: "x", snoozeCount: 0, source: "android-alarm-service", cached: null, kind: "test" }),
    drainEvents: async () => JSON.stringify(state.events),
    ackEvents: async (seq) => {
      calls.push(["ackEvents", seq]);
      state.events = state.events.filter((e) => e.seq > seq);
      return true;
    },
    capability: async () => true,
    fullScreenCapability: async () => true,
    cancel: async (id) => (calls.push(["cancel", id]), true),
    stop: async () => (calls.push(["legacyStop"]), true),
  };
  return native;
}

function androidDeps(overrides = {}) {
  let signal = () => {};
  return {
    osVersion: "15",
    onNativeSignal(callback) {
      signal = callback;
      return () => (signal = () => {});
    },
    fire: () => signal(),
    notificationPermission: async () => "granted",
    timeZone: () => NY,
    now: () => MONDAY_NOON_UTC,
    ...overrides,
  };
}

test("android: the contract engine is detected from contractInfo, and old builds are not", async () => {
  assert.equal(await hasContractEngine(fakeAndroidNative()), true);
  const old = fakeAndroidNative();
  delete old.contractInfo;
  assert.equal(await hasContractEngine(old), false);
  assert.equal(await hasContractEngine(undefined), false);
});

test("android: specs cross as JSON with a lower-case alarm id; results come back parsed", async () => {
  const native = fakeAndroidNative();
  const module = createNativeAlarmModule(createAndroidContractBridge(native, androidDeps()));
  const result = await module.schedule(spec({ alarmId: ALARM.toUpperCase() }));
  assert.equal(result.status, "scheduled");
  assert.equal(native.calls[0][1].alarmId, ALARM);
  assert.equal(native.calls[0][1].passage.editionId, "engwebp");
  assert.deepEqual(await module.reconcile("app-start"), { trigger: "app-start", rescheduled: 5, missed: 0, rungLate: 0 });
  assert.equal((await module.getPermissionStatus()).canRing, true);
});

test("android: offline cold start: stop silences from native state with no JS alarm list or cache", async () => {
  const native = fakeAndroidNative({
    ringing: { occurrenceId: TUESDAY_ID, alarmId: null, startedAtUtc: "2026-12-08T11:30:00.000Z", snoozeCount: 0, source: "android-alarm-service", cached: null, kind: "scheduled" },
  });
  const module = createNativeAlarmModule(createAndroidContractBridge(native, androidDeps()));
  const ringing = await module.getRinging();
  assert.equal(ringing.cached, null);
  assert.deepEqual(await module.stop({ reason: "slide" }), { wasRinging: true, occurrenceId: TUESDAY_ID });
  assert.equal(await module.getRinging(), null);
  assert.deepEqual(await module.stop({ reason: "slide" }), { wasRinging: false, occurrenceId: null });
});

test("android: native events are delivered once each, in order, including ones logged while JS was dead", async () => {
  const native = fakeAndroidNative();
  native.log({ type: "missed", occurrenceId: "a", scheduledForUtc: "2026-12-08T11:30:00Z" }); // logged before JS started
  const deps = androidDeps();
  const module = createNativeAlarmModule(createAndroidContractBridge(native, deps));
  const seen = [];
  const sub = module.addListener((e) => seen.push(e.type));
  await flush();
  native.log({ type: "ringing", ringing: {} });
  native.log({ type: "snoozed", occurrenceId: "b", reringAtUtc: "x", snoozeCount: 1 });
  deps.fire();
  deps.fire(); // a second signal for the same events delivers nothing new
  await flush();
  await flush();
  assert.deepEqual(seen, ["missed", "ringing", "snoozed"]);
  assert.equal(native.state.events.length, 0, "delivered events are acknowledged");
  sub.remove();
});

test("android: a pre-contract build schedules through the old methods with deterministic occurrence ids", async () => {
  const native = fakeAndroidNative();
  const armed = [];
  native.schedule = async (...args) => (armed.push(args), true);
  for (const name of ["contractInfo", "scheduleAlarm", "getRinging", "drainEvents"]) delete native[name];
  const module = createNativeAlarmModule(createAndroidLegacyBridge(native, androidDeps()), "android-legacy");
  const result = await module.schedule(spec());
  assert.equal(result.status, "scheduled");
  assert.equal(armed.length, 5);
  assert.equal(armed[0][0], TUESDAY_ID);
  assert.equal(armed[0][4], "chirps.mp3");
  assert.deepEqual(native.calls.find((c) => c[0] === "cancel"), ["cancel", ALARM]);
  assert.equal((await module.list()).length, 5);
  assert.deepEqual(await module.snooze({}), { snoozed: false, reason: "unsupported" });
  await module.stop({ reason: "slide" });
  assert.ok(native.calls.some((c) => c[0] === "legacyStop"));
  assert.equal(androidSoundName("calm_morning_chirp"), "morning_chirp.mp3");
});

// ── iOS: AlarmKit ───────────────────────────────────────────────────────────

/** A fake of the patched expo-alarm-kit module, with AlarmKit's states and the system UI. */
function fakeAlarmKit() {
  const alarms = new Map(); // id -> { state, options }
  const store = new Map();
  let actions = [];
  const listeners = new Set();
  let authorization = "authorized";
  const states = () => [...alarms].map(([id, a]) => ({ id, state: a.state }));
  const notify = () => listeners.forEach((l) => l({ alarms: states() }));
  const ak = {
    configure: () => true,
    requestAuthorization: async () => authorization,
    getAuthorizationState: () => authorization,
    scheduleAlarm: async (options) => (alarms.set(options.id, { state: "scheduled", options }), true),
    scheduleRepeatingAlarm: async (options) => (alarms.set(options.id, { state: "scheduled", options }), true),
    cancelAlarm: async (id) => alarms.delete(id),
    getAllAlarms: () => [...alarms.keys()],
    getAlarmStates: states,
    stopAlarm: async (id) => {
      const a = alarms.get(id);
      if (!a) return false;
      if (a.options.weekdays) a.state = "scheduled";
      else alarms.delete(id);
      return true;
    },
    countdownAlarm: async (id) => {
      const a = alarms.get(id);
      if (!a || a.state !== "alerting") return false;
      a.state = "countdown";
      return true;
    },
    setStoreValue: (k, v) => store.set(k, v),
    getStoreValue: (k) => store.get(k) ?? null,
    removeStoreValue: (k) => store.delete(k),
    getStoreKeys: (prefix) => [...store.keys()].filter((k) => k.startsWith(prefix)),
    takeAlarmActions: () => {
      const out = actions;
      actions = [];
      return out;
    },
    addListener: (_event, listener) => (listeners.add(listener), { remove: () => listeners.delete(listener) }),
  };
  const sim = {
    alarms,
    store,
    setAuthorization: (s) => (authorization = s),
    alert(id) {
      alarms.get(id).state = "alerting";
      notify();
    },
    /** The system UI's Stop button (the intent records the action even with the app dead). */
    systemStop(id, at, { appAlive = true } = {}) {
      const a = alarms.get(id);
      if (a.options.weekdays) a.state = "scheduled";
      else alarms.delete(id);
      actions.push({ alarmId: id, action: "dismiss", atEpochSeconds: Math.floor(at / 1000) });
      if (appAlive) notify();
    },
    systemSnooze(id, at, { appAlive = true } = {}) {
      alarms.get(id).state = "countdown";
      actions.push({ alarmId: id, action: "snooze", atEpochSeconds: Math.floor(at / 1000) });
      if (appAlive) notify();
    },
  };
  return { ak, sim };
}

function iosModule({ now = MONDAY_NOON_UTC } = {}) {
  const { ak, sim } = fakeAlarmKit();
  const clock = { now };
  const bridge = createIosBridge(ak, {
    osVersion: "26.1",
    appGroup: "group.test",
    timeZone: () => NY,
    now: () => clock.now,
    randomUuid: () => randomUUID(),
    strings: () => ({ title: "alarm.notification.title", stop: "alarm.notification.action.stop", snooze: "alarm.notification.action.snooze" }),
  });
  const module = createNativeAlarmModule(bridge, "ios-alarmkit");
  const events = [];
  module.addListener((e) => events.push(e));
  return { module, sim, clock, events, ak };
}

async function iosRinging(overrides = {}) {
  const t = iosModule();
  assert.equal((await t.module.schedule(spec(overrides))).status, "scheduled");
  t.clock.now = TUESDAY_0630 + 2_000;
  t.sim.alert(ALARM);
  return t;
}

test("ios: the patched module is detected; weekdays and sounds map to AlarmKit's conventions", () => {
  assert.equal(isPatchedAlarmKit(fakeAlarmKit().ak), true);
  assert.equal(isPatchedAlarmKit({ configure() {}, getAllAlarms() {} }), false);
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map(alarmKitWeekday), [2, 3, 4, 5, 6, 7, 1]);
});

test("ios: schedule writes the offline cache to the App Group and a repeating AlarmKit alarm with snooze", async () => {
  const { module, sim } = iosModule();
  const result = await module.schedule(spec());
  assert.equal(result.status, "scheduled");
  assert.equal(result.occurrences[0].occurrenceId, TUESDAY_ID);
  const entry = JSON.parse(sim.store.get(IOS_STORE_KEYS.cache + ALARM));
  assert.equal(entry.schemaVersion, 1);
  assert.equal(entry.spec.passage.text, spec().passage.text);
  const { options } = sim.alarms.get(ALARM);
  assert.deepEqual(options.weekdays, [2, 3, 4, 5, 6]);
  assert.equal(options.hour, 6);
  assert.equal(options.snoozeEnabled, true);
  assert.equal(options.snoozeDuration, 540);
  assert.equal(options.soundName, "chirps.mp3");
  assert.equal(options.title, "alarm.notification.title");
  assert.equal((await module.list()).length, 5);
});

test("ios: schedule without AlarmKit authorization is a result, not a prompt or an exception", async () => {
  const { module, sim } = iosModule();
  sim.setAuthorization("notDetermined");
  assert.deepEqual(await module.schedule(spec()), { status: "rejected", reason: "permission-denied" });
  assert.equal((await module.getPermissionStatus()).scheduleAlarms, "not-determined");
  assert.equal((await module.getPermissionStatus()).canRing, false);
});

test("ios: an alerting alarm is the occurrence derived from its schedule, with the cached verse", async () => {
  const { module, events } = await iosRinging();
  const ringing = await module.getRinging();
  assert.equal(ringing.occurrenceId, TUESDAY_ID);
  assert.equal(ringing.alarmId, ALARM);
  assert.equal(ringing.source, "ios-alarmkit");
  assert.equal(ringing.cached.spec.passage.editionId, "engwebp");
  assert.equal(events.filter((e) => e.type === "ringing").length, 1);
});

test("ios: offline cold start: stop silences with no cache entry or definition, then getRinging is null", async () => {
  const { module, sim } = await iosRinging();
  sim.store.delete(IOS_STORE_KEYS.cache + ALARM);
  sim.store.delete(IOS_STORE_KEYS.ring);
  const current = await module.getRinging();
  assert.equal(current.cached, null);
  assert.equal(current.alarmId, null);
  const result = await module.stop({ reason: "slide" });
  assert.equal(result.wasRinging, true);
  assert.equal(await module.getRinging(), null);
  assert.equal(sim.alarms.get(ALARM).state, "scheduled", "a repeating alarm stays scheduled for next time");
  assert.deepEqual(await module.stop({ reason: "slide" }), { wasRinging: false, occurrenceId: null });
});

test("ios: stop needs no occurrence id, ignores a stale one, and yields exactly one stopped event", async () => {
  const { module, events } = await iosRinging();
  const result = await module.stop({ occurrenceId: "00000000-0000-5000-8000-000000000000", reason: "recital-complete" });
  assert.deepEqual(result, { wasRinging: true, occurrenceId: TUESDAY_ID });
  await module.getRinging();
  await module.reconcile("app-foreground");
  assert.equal(events.filter((e) => e.type === "stopped").length, 1);
});

test("ios: snooze keeps the occurrence id, re-rings the same occurrence and respects the limit", async () => {
  const { module, sim, clock } = await iosRinging({ snooze: { allowed: true, minutes: 9, maxCount: 1 } });
  const snoozed = await module.snooze({});
  assert.equal(snoozed.snoozed, true);
  assert.equal(snoozed.occurrenceId, TUESDAY_ID);
  assert.equal(snoozed.snoozeCount, 1);
  assert.equal(await module.getRinging(), null);
  clock.now += 9 * 60_000;
  sim.alert(ALARM);
  const again = await module.getRinging();
  assert.equal(again.occurrenceId, TUESDAY_ID);
  assert.equal(again.snoozeCount, 1);
  assert.deepEqual(await module.snooze({}), { snoozed: false, reason: "limit-reached" });
  assert.ok(await module.getRinging(), "a refused snooze leaves it ringing");
  assert.equal((await module.stop({ reason: "slide" })).wasRinging, true);
});

test("ios: re-scheduling an unchanged alarm (app foreground) never cancels a snooze or an alert", async () => {
  const { module, sim } = await iosRinging();
  await module.snooze({});
  let cancels = 0;
  const original = sim.alarms.delete.bind(sim.alarms);
  sim.alarms.delete = (id) => (cancels++, original(id));
  assert.equal((await module.schedule(spec())).status, "scheduled");
  assert.equal(cancels, 0);
  assert.equal(sim.alarms.get(ALARM).state, "countdown", "still snoozed");
  // A changed definition does replace it.
  assert.equal((await module.schedule(spec({ schedule: { kind: "weekly", weekdays: [6], localTime: "08:00" } }))).status, "scheduled");
  assert.equal(cancels, 1);
});

test("ios: snooze can be turned off per alarm", async () => {
  const { module, sim } = await iosRinging({ snooze: { allowed: false, minutes: 9, maxCount: 3 } });
  assert.equal(sim.alarms.get(ALARM).options.snoozeEnabled, false);
  assert.deepEqual(await module.snooze({}), { snoozed: false, reason: "not-allowed" });
});

test("ios: a stop from the system UI while the app runs counts once, as native-ui", async () => {
  const { module, sim, events } = await iosRinging();
  await module.getRinging();
  sim.systemStop(ALARM, TUESDAY_0630 + 60_000);
  await module.reconcile("app-foreground"); // the intent's recorded action arrives too
  const stopped = events.filter((e) => e.type === "stopped");
  assert.equal(stopped.length, 1);
  assert.equal(stopped[0].reason, "native-ui");
  assert.equal(stopped[0].occurrenceId, TUESDAY_ID);
});

test("ios: system-UI snooze and stop while the app was dead are counted on the next start", async () => {
  const t = iosModule();
  await t.module.schedule(spec());
  // The app is not running: no listener sees these.
  t.sim.alarms.get(ALARM).state = "alerting";
  t.sim.systemSnooze(ALARM, TUESDAY_0630 + 30_000, { appAlive: false });
  t.sim.alarms.get(ALARM).state = "alerting";
  t.sim.systemStop(ALARM, TUESDAY_0630 + 10 * 60_000, { appAlive: false });
  t.clock.now = TUESDAY_0630 + 20 * 60_000;
  await t.module.reconcile("app-start");
  const kinds = t.events.filter((e) => e.type !== "reconciled").map((e) => [e.type, e.occurrenceId]);
  assert.deepEqual(kinds, [["snoozed", TUESDAY_ID], ["stopped", TUESDAY_ID]]);
  assert.equal(await t.module.getRinging(), null);
});

test("ios: ringing always ends: past MAX_RING_SECONDS the app stops it as a timeout", async () => {
  const { module, sim, clock, events } = await iosRinging();
  await module.getRinging();
  clock.now += MAX_RING_SECONDS * 1000;
  assert.equal(await module.getRinging(), null);
  assert.equal(events.at(-1).reason, "timeout");
  assert.equal(sim.alarms.get(ALARM).state, "scheduled");
});

test("ios: cancelling a ringing alarm silences it; sign-out clears everything", async () => {
  const first = await iosRinging();
  await first.module.getRinging();
  await first.module.cancel(ALARM);
  assert.equal(await first.module.getRinging(), null);
  assert.equal(first.sim.alarms.size, 0);
  assert.equal(first.sim.store.has(IOS_STORE_KEYS.cache + ALARM), false);

  const second = await iosRinging();
  await second.module.getRinging();
  await second.module.cancelAll("signed-out");
  assert.equal(await second.module.getRinging(), null);
  assert.deepEqual(await second.module.list(), []);
  assert.equal(second.events.filter((e) => e.type === "stopped").at(-1).reason, "signed-out");
});

test("ios: a cancel AlarmKit didn't do is an error, and the alarm stays listed", async () => {
  const t = iosModule();
  await t.module.schedule(spec());
  const remove = t.sim.alarms.delete;
  t.sim.alarms.delete = () => false;
  await assert.rejects(t.module.cancel(ALARM), /did not cancel/);
  assert.ok((await t.module.list()).length > 0, "still in the schedule, so still shown");
  t.sim.alarms.delete = remove;
  await t.module.cancel(ALARM);
  assert.deepEqual(await t.module.list(), []);
  await t.module.cancel(ALARM); // Already gone: false from AlarmKit, but nothing is held.
});

test("ios: sign-out reports alarms AlarmKit didn't cancel, and still cancels the rest", async () => {
  const t = iosModule();
  const other = "00000000-0000-4000-8000-00000000000b";
  await t.module.schedule(spec());
  await t.module.schedule(spec({ alarmId: other }));
  const remove = t.sim.alarms.delete.bind(t.sim.alarms);
  t.sim.alarms.delete = (id) => (id === ALARM ? false : remove(id));
  await assert.rejects(t.module.cancelAll("signed-out"), /did not cancel 1/);
  assert.deepEqual([...t.sim.alarms.keys()], [ALARM]);
});

test("ios: a test ring is a UUIDv4 test occurrence and never interrupts a real alarm", async () => {
  const t = iosModule();
  await t.module.schedule(spec());
  const test = await t.module.ringTest(spec());
  assert.equal(test.kind, "test");
  assert.match(test.occurrenceId, UUID_V4_PATTERN);
  t.sim.alert(test.occurrenceId);
  const ringing = await t.module.getRinging();
  assert.equal(ringing.kind, "test");
  assert.equal(ringing.occurrenceId, test.occurrenceId);
  assert.equal(ringing.cached.spec.passage.text, spec().passage.text);
  await t.module.stop({ reason: "slide" });
  assert.equal(t.sim.alarms.has(test.occurrenceId), false);

  const busy = await iosRinging();
  const real = await busy.module.getRinging();
  const again = await busy.module.ringTest(spec());
  assert.equal(again.occurrenceId, real.occurrenceId);
  assert.equal(again.kind, "scheduled");
});

test("ios: reconcile re-arms an alarm AlarmKit lost and is idempotent", async () => {
  const { module, sim } = iosModule();
  await module.schedule(spec());
  sim.alarms.delete(ALARM);
  const summary = await module.reconcile("app-start");
  assert.equal(summary.trigger, "app-start");
  assert.ok(sim.alarms.has(ALARM));
  assert.deepEqual(await module.reconcile("app-start"), summary);
});

// ── legacy alarms ───────────────────────────────────────────────────────────

test("legacy alarms convert to specs: weekdays to ISO, 12-hour to 24-hour, one-time to the next date", () => {
  const now = new Date(2026, 11, 7, 7, 0); // local Monday 07:00
  const weekly = legacyAlarmToSpec({ id: "1733Abc", hour: 6, minute: 5, isPM: false, days: [true, true, false, false, false, false, true], enabled: true, soundId: "calm_aura" }, now);
  assert.deepEqual(weekly.schedule, { kind: "weekly", weekdays: [1, 6, 7], localTime: "06:05" });
  assert.equal(weekly.alarmId, "1733abc");
  assert.equal(weekly.soundId, "calm_aura");
  assert.equal(weekly.passage, null);
  assert.equal(isValidSpec(weekly), true);
  const once = legacyAlarmToSpec({ id: "x", hour: 12, minute: 30, isPM: false, days: Array(7).fill(false), enabled: true }, now);
  assert.deepEqual(once.schedule, { kind: "once", localDate: "2026-12-08", localTime: "00:30" });
  const later = legacyAlarmToSpec({ id: "x", hour: 9, minute: 0, isPM: true, days: [false, true], enabled: true, scheduleType: "one-time" }, now);
  assert.deepEqual(later.schedule, { kind: "once", localDate: "2026-12-07", localTime: "21:00" });
});

test("ios: a stop AlarmKit refuses is never reported as silence, and the alarm can be stopped again", async (t) => {
  t.mock.method(console, "warn", () => {});
  const { module, ak, events } = await iosRinging();
  const stopAlarm = ak.stopAlarm;
  ak.stopAlarm = async () => false;
  assert.equal((await module.stop({ reason: "slide" })).wasRinging, false);
  assert.ok(await module.getRinging(), "still ringing, so the caller keeps its Stop");
  assert.equal(events.filter((e) => e.type === "stopped").length, 0);
  ak.stopAlarm = stopAlarm;
  assert.equal((await module.stop({ reason: "slide" })).wasRinging, true);
  assert.equal(await module.getRinging(), null);
});
