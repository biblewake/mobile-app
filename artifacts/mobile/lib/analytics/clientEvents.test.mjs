// The client analytics pipeline (BW-G2-09): dictionary checks, identity, the device queue,
// and alarm_stopped from native alarm events. Pure; no network.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  CLIENT_EVENT_NAMES,
  MAX_QUEUED_EVENTS,
  buildTrackEvent,
  createClientEventQueue,
  prepareClientEvent,
  trackResult,
  validateClientEvent,
} from "./clientEvents.ts";
import { createAlarmStopTracker } from "./alarmEvents.ts";
import { EVENTS, EVENT_SCHEMA_VERSION } from "../contracts/events.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CONTEXT = {
  eventId: "6f1c2b9e-3d4a-4e5f-8a7b-9c0d1e2f3a4b",
  occurredAtMs: Date.parse("2026-12-09T07:00:00.000Z"),
  analyticsId: null,
  appVersion: "2.0.0",
  platform: "android",
};

test("exactly the dictionary's ten client events are allowed", () => {
  const expected = Object.entries(EVENTS).filter(([, d]) => d.source === "client").map(([n]) => n);
  assert.deepEqual([...CLIENT_EVENT_NAMES].sort(), expected.sort());
  assert.equal(CLIENT_EVENT_NAMES.length, 10);
});

test("server events, legacy names and unknown events are dropped", () => {
  for (const name of ["lesson_settled", "scripture_day_active", "Sign Up Completed", "Paywall Viewed", "made_up"]) {
    assert.equal(validateClientEvent(name, {}).ok, false, name);
  }
});

test("every property is checked against events.ts", () => {
  assert.deepEqual(validateClientEvent("app_opened", { launch: "cold", signed_in: true }),
    { ok: true, properties: { launch: "cold", signed_in: true } });
  assert.match(validateClientEvent("app_opened", { launch: "hot" }).reason, /wrong_type:launch/);
  assert.match(validateClientEvent("app_opened", { signed_in: "yes" }).reason, /wrong_type:signed_in/);
  assert.match(validateClientEvent("app_opened", { extra: 1 }).reason, /unknown_property:extra/);
  assert.match(validateClientEvent("alarm_stopped", { seconds_ringing: Number.NaN }).reason, /wrong_type/);
  assert.match(validateClientEvent("sign_up_completed", { email: "a@b.c" }).reason, /forbidden_property:email/);
  assert.match(validateClientEvent("sign_up_completed", { $name: "x" }).reason, /forbidden_property/);
  assert.equal(validateClientEvent("app_opened", null).ok, false);
  assert.equal(validateClientEvent("app_opened", ["cold"]).ok, false);
});

test("missing properties are sent as null; undefined is treated as missing", () => {
  const r = validateClientEvent("permission_result", { permission: "microphone", result: undefined });
  assert.deepEqual(r, { ok: true, properties: { permission: "microphone", result: null, context: null } });
});

test("prepared events carry the common properties", () => {
  const r = prepareClientEvent("onboarding_completed", { skipped_steps: 2 }, CONTEXT);
  assert.equal(r.ok, true);
  assert.deepEqual(r.event.properties, {
    skipped_steps: 2,
    event_id: CONTEXT.eventId,
    schema_version: EVENT_SCHEMA_VERSION,
    occurred_at_utc: "2026-12-09T07:00:00.000Z",
    app_version: "2.0.0",
    platform: "android",
  });
});

test("identity: device id signed out, analytics_id signed in; never an email, name or auth id", () => {
  const out = prepareClientEvent("app_opened", { launch: "cold", signed_in: false }, CONTEXT).event;
  const anon = buildTrackEvent(out, "tok", "11111111-2222-4333-8444-555555555555");
  assert.equal(anon.event, "app_opened");
  assert.equal(anon.properties.$device_id, "11111111-2222-4333-8444-555555555555");
  assert.equal("distinct_id" in anon.properties, false);
  assert.equal("$user_id" in anon.properties, false);
  assert.equal(anon.properties.$insert_id, CONTEXT.eventId);
  assert.equal(anon.properties.time, CONTEXT.occurredAtMs);
  assert.equal(anon.properties.token, "tok");

  const signedIn = prepareClientEvent("app_opened", { launch: "warm", signed_in: true },
    { ...CONTEXT, analyticsId: "0b5c1d0e-9a43-4f7f-8f7e-1d2c3b4a5f60" }).event;
  const known = buildTrackEvent(signedIn, "tok", "11111111-2222-4333-8444-555555555555");
  assert.equal(known.properties.distinct_id, "0b5c1d0e-9a43-4f7f-8f7e-1d2c3b4a5f60");
  assert.equal(known.properties.$user_id, "0b5c1d0e-9a43-4f7f-8f7e-1d2c3b4a5f60");
  for (const key of Object.keys(known.properties)) {
    assert.ok(!["$email", "$name", "email", "name", "user_id"].includes(key), key);
  }
});

function memoryStorage(initial = null) {
  let value = initial;
  return { load: async () => value, save: async (v) => { value = v; }, get: () => value };
}
const ev = (i) => ({ ...prepareClientEvent("onboarding_step_completed", { step: "welcome", step_index: i },
  { ...CONTEXT, eventId: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}` }).event });

test("the queue is bounded at 500, oldest dropped first", async () => {
  const q = createClientEventQueue({ storage: memoryStorage(), send: async () => "retry" });
  for (let i = 0; i < MAX_QUEUED_EVENTS + 20; i++) q.enqueue(ev(i));
  assert.equal(q.size(), 500);
  assert.equal(q.peek()[0].properties.step_index, 20);
});

test("flush sends in order, in batches, and keeps events when offline", async () => {
  const batches = [];
  let online = false;
  const storage = memoryStorage();
  const q = createClientEventQueue({ storage, batchSize: 2, send: async (b) => {
    if (!online) throw new TypeError("offline");
    batches.push(b.map((e) => e.properties.step_index));
    return "done";
  } });
  for (let i = 0; i < 5; i++) q.enqueue(ev(i));
  assert.equal(await q.flush(), false);
  assert.equal(q.size(), 5);
  online = true;
  assert.equal(await q.flush(), true);
  assert.deepEqual(batches, [[0, 1], [2, 3], [4]]);
  assert.equal(JSON.parse(storage.get()).events.length, 0);
});

test("queued events survive a restart with their original event_id and time", async () => {
  const storage = memoryStorage();
  const first = createClientEventQueue({ storage, send: async () => "retry" });
  first.enqueue(ev(7));
  await first.flush();
  const sent = [];
  const second = createClientEventQueue({ storage, send: async (b) => { sent.push(...b); return "done"; } });
  second.enqueue(ev(8));
  await second.flush();
  assert.deepEqual(sent.map((e) => e.properties.step_index), [7, 8]);
  assert.equal(sent[0].eventId, ev(7).eventId);
  assert.equal(sent[0].occurredAtMs, CONTEXT.occurredAtMs);
});

test("a corrupt stored queue is ignored", async () => {
  const q = createClientEventQueue({ storage: memoryStorage("{not json"), send: async () => "done" });
  q.enqueue(ev(1));
  assert.equal(await q.flush(), true);
});

test("Mixpanel statuses: validation errors are dropped, outages retried", () => {
  assert.equal(trackResult(200), "done");
  assert.equal(trackResult(400), "done");
  assert.equal(trackResult(413), "done");
  for (const s of [401, 403, 429, 500, 503]) assert.equal(trackResult(s), "retry", String(s));
});

test("alarm_stopped: seconds ringing, snoozes and kind from native events", () => {
  const tracker = createAlarmStopTracker({ isOffline: () => false });
  const occurrenceId = "5b6f2f6e-1c1e-5d4f-9a3b-0c1d2e3f4a5b";
  assert.equal(tracker.onEvent({ type: "ringing", ringing: { occurrenceId, alarmId: null,
    startedAtUtc: "2026-12-09T06:00:00.000Z", snoozeCount: 0, source: "android-alarm-service", cached: null,
    kind: "scheduled" } }), null);
  tracker.onEvent({ type: "snoozed", occurrenceId, reringAtUtc: "2026-12-09T06:09:00.000Z", snoozeCount: 1 });
  const props = tracker.onEvent({ type: "stopped", occurrenceId, reason: "slide", atUtc: "2026-12-09T06:00:42.400Z" });
  assert.deepEqual(props, { occurrence_kind: "scheduled", stop_reason: "slide", snooze_count: 1, seconds_ringing: 42, offline: false });
  assert.equal(validateClientEvent("alarm_stopped", props).ok, true);
});

test("alarm_stopped for a ring the app never saw has nulls, and is still valid", () => {
  const tracker = createAlarmStopTracker({ isOffline: () => null });
  const props = tracker.onEvent({ type: "stopped", occurrenceId: "x", reason: "notification-action", atUtc: "2026-12-09T06:00:00Z" });
  assert.deepEqual(props, { occurrence_kind: null, stop_reason: "notification-action", snooze_count: null, seconds_ringing: null, offline: null });
  assert.equal(validateClientEvent("alarm_stopped", props).ok, true);
  assert.equal(tracker.onEvent({ type: "missed", occurrenceId: "x", scheduledForUtc: "2026-12-09T06:00:00Z" }), null);
});

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "node_modules") return [];
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

test("the app no longer uses the legacy Mixpanel module or SDK, or sends $email or $name", () => {
  for (const dir of ["app", "components", "context", "features", "hooks", "lib", "services"]) {
    for (const file of sourceFiles(join(ROOT, dir))) {
      const text = readFileSync(file, "utf8");
      assert.doesNotMatch(text, /from ["']@\/lib\/mixpanel["']|mixpanel-react-native|mpTrack|mpIdentify/, file);
      if (!file.includes(join("lib", "contracts"))) assert.doesNotMatch(text, /["']\$(email|name)["']/, file);
    }
  }
});
