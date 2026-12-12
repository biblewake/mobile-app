import test from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createHash, randomUUID } from "node:crypto";
import {
  COMMON_PROPERTIES,
  EVENTS,
  EVENT_ID_NAMESPACE,
  EVENT_ID_TEST_VECTORS,
  EVENT_SCHEMA_VERSION,
  FORBIDDEN_PROPERTY_NAMES,
  LEGACY_EVENT_MAP,
  MIXPANEL_RESERVED,
  SERVER_COMMON_PROPERTIES,
} from "./events.ts";
import {
  ACTIVITY_TYPES,
  ALARM_OUTCOMES,
  MILESTONE_KINDS,
  NOT_REWARDED_REASONS,
  SETTLEMENT_ERROR_CODES,
} from "./reward-settlement.ts";
import { ALARM_OCCURRENCE_KINDS, UUID_V5_PATTERN } from "./ids.ts";
import { FLIGHT_CLASSES, REGION_KEYS, STORY_MILESTONES, STORY_TEMPLATE_ID_PATTERN } from "./flight.ts";

const SNAKE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
const names = Object.keys(EVENTS);
const bySource = (s) => names.filter((n) => EVENTS[n].source === s);

function uuidV5(namespace, name) {
  const ns = Buffer.from(namespace.replace(/-/g, ""), "hex");
  const b = createHash("sha1").update(Buffer.concat([ns, Buffer.from(name, "utf8")])).digest().subarray(0, 16);
  b[6] = (b[6] & 0x0f) | 0x50;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * Reference sender: validates against the dictionary and builds the Mixpanel
 * payload. The real senders (client wrapper and server outbox, A7) must
 * reject the same inputs.
 */
function toMixpanel(name, props, ctx) {
  const def = EVENTS[name];
  if (!def) throw new Error(`unknown event ${name}`);
  const schema = {
    ...COMMON_PROPERTIES,
    ...(def.source === "server" ? SERVER_COMMON_PROPERTIES : {}),
    ...def.properties,
  };
  const all = {
    ...props,
    event_id: ctx.eventId,
    schema_version: EVENT_SCHEMA_VERSION,
    occurred_at_utc: ctx.occurredAtUtc,
    app_version: ctx.appVersion,
    platform: ctx.platform,
  };
  for (const [key, value] of Object.entries(all)) {
    if (FORBIDDEN_PROPERTY_NAMES.includes(key)) throw new Error(`forbidden property ${key}`);
    const type = schema[key];
    if (!type) throw new Error(`property ${key} is not in the dictionary for ${name}`);
    if (value === null) continue;
    if (Array.isArray(type)) {
      if (!type.includes(value)) throw new Error(`${key}: ${value} is not one of ${type.join(", ")}`);
    } else if (type === "number") {
      if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`${key}: not a number`);
    } else if (type === "boolean") {
      if (typeof value !== "boolean") throw new Error(`${key}: not a boolean`);
    } else if (type === "date") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`${key}: not a date`);
    } else if (typeof value !== "string") {
      throw new Error(`${key}: not a string`);
    }
  }
  return {
    event: name,
    properties: {
      ...all,
      [MIXPANEL_RESERVED.distinctId]: ctx.analyticsId ?? `$device:${ctx.installationId}`,
      [MIXPANEL_RESERVED.insertId]: ctx.eventId,
      [MIXPANEL_RESERVED.time]: Date.parse(ctx.occurredAtUtc),
    },
  };
}

const CTX = {
  eventId: randomUUID(),
  occurredAtUtc: "2026-12-08T12:34:00.000Z",
  appVersion: "2.0.0",
  platform: "android",
  analyticsId: "5d1f0a8e-3c2b-4f6d-9e8a-7b6c5d4e3f2a",
};

test("event and property names are snake_case and never forbidden", () => {
  for (const n of names) {
    assert.match(n, SNAKE, n);
    assert.ok(n.length <= 40, `${n} is short`);
    for (const p of Object.keys(EVENTS[n].properties)) {
      assert.match(p, SNAKE, `${n}.${p}`);
      assert.ok(!FORBIDDEN_PROPERTY_NAMES.includes(p), `${n}.${p} is forbidden (rule 7)`);
      assert.ok(!(p in COMMON_PROPERTIES), `${n}.${p} shadows a common property`);
      assert.ok(EVENTS[n].source === "client" || !(p in SERVER_COMMON_PROPERTIES), `${n}.${p} shadows a server common property`);
    }
  }
});

test("no event carries free text: every string property is an identifier, version or enum", () => {
  const allowedFreeStrings = new Set(["passage_path", "unit_path", "pathway", "edition", "time_zone", "step", "placement", "template_id"]);
  for (const n of names) {
    for (const [p, type] of Object.entries(EVENTS[n].properties)) {
      if (type === "string") assert.ok(allowedFreeStrings.has(p), `${n}.${p} is an unexpected free string`);
    }
  }
});

test("every settlement activity type has its server event, and every milestone kind has one", () => {
  for (const t of ACTIVITY_TYPES.filter((a) => a !== "adventure_step")) {
    const n = `${t}_settled`;
    assert.ok(EVENTS[n], n);
    assert.equal(EVENTS[n].source, "server");
  }
  assert.ok(EVENTS.adventure_started && EVENTS.adventure_claimed);
  const milestoneEvent = {
    streak_milestone: "streak_milestone_reached",
    level_up: "level_reached",
    growth_stage_up: "growth_stage_reached",
    verse_mastered: "verse_mastered",
    retention_confirmed: "verse_retention_confirmed",
    unit_completed: "unit_completed",
    pathway_completed: "pathway_completed",
    story_milestone: "story_milestone_reached",
    journey_milestone: "journey_milestone_reached",
  };
  assert.deepEqual(Object.keys(milestoneEvent).sort(), [...MILESTONE_KINDS].sort());
  for (const n of Object.values(milestoneEvent)) assert.equal(EVENTS[n]?.source, "server", n);
});

test("server events are A1's; settlement is where they are recorded", () => {
  for (const n of bySource("server")) assert.equal(EVENTS[n].owner, "A1", n);
});

test("client UI events are a small, closed list", () => {
  assert.deepEqual(bySource("client"), [
    "app_opened",
    "onboarding_step_completed",
    "onboarding_completed",
    "sign_up_completed",
    "alarm_saved",
    "alarm_ring_shown",
    "alarm_stopped",
    "permission_result",
    "paywall_viewed",
    "content_bundle_rejected",
  ]);
  // No client event reports XP, energy, streak or completion: those come from settlement.
  for (const n of bySource("client")) {
    for (const p of Object.keys(EVENTS[n].properties)) {
      assert.doesNotMatch(p, /xp|energy|streak|rewarded|settled|completed_count/, `${n}.${p}`);
    }
  }
});

test("enum values match the settlement and IDs contracts", () => {
  assert.deepEqual([...SERVER_COMMON_PROPERTIES.activity_type], [...ACTIVITY_TYPES]);
  assert.deepEqual([...EVENTS.alarm_recital_settled.properties.outcome], [...ALARM_OUTCOMES]);
  assert.deepEqual([...EVENTS.alarm_recital_settled.properties.not_rewarded_reason], ["none", ...NOT_REWARDED_REASONS]);
  assert.deepEqual([...EVENTS.settlement_rejected.properties.error], [...SETTLEMENT_ERROR_CODES]);
  assert.deepEqual([...EVENTS.alarm_ring_shown.properties.occurrence_kind], [...ALARM_OCCURRENCE_KINDS]);
});

test("server event ids are deterministic UUIDv5s, so outbox retries dedupe in Mixpanel", () => {
  for (const v of EVENT_ID_TEST_VECTORS) {
    assert.equal(uuidV5(EVENT_ID_NAMESPACE, v.name), v.eventId);
    assert.match(v.eventId, UUID_V5_PATTERN);
  }
  const session = randomUUID();
  assert.equal(uuidV5(EVENT_ID_NAMESPACE, `${session}|lesson_settled`), uuidV5(EVENT_ID_NAMESPACE, `${session}|lesson_settled`));
  assert.notEqual(uuidV5(EVENT_ID_NAMESPACE, `${session}|lesson_settled`), uuidV5(EVENT_ID_NAMESPACE, `${session}|scripture_day_active`));
});

test("Mixpanel mapping: flat properties, analytics id, insert id and time", () => {
  const payload = toMixpanel(
    "alarm_recital_settled",
    {
      local_date: "2026-12-08",
      time_zone: "America/Chicago",
      activity_type: "alarm_recital",
      settle_delay_minutes: 0,
      rewarded: true,
      not_rewarded_reason: "none",
      xp_awarded: 20,
      energy_awarded: 20,
      streak_current: 1,
      mode: "memory",
      outcome: "recited_passed",
      snooze_count: 0,
      evidence_method: "speech",
      score: 0.93,
      scored_offline: false,
      attempts: 1,
      hints_used: 0,
      minutes_after_scheduled: 4,
      passage_path: "rooted-in-the-word/unit-01/jhn-3-16",
      content_version: 1,
      edition: "engwebp",
    },
    CTX,
  );
  assert.equal(payload.event, "alarm_recital_settled");
  assert.equal(payload.properties.distinct_id, CTX.analyticsId);
  assert.equal(payload.properties.$insert_id, CTX.eventId);
  assert.equal(payload.properties.time, Date.parse(CTX.occurredAtUtc));
  assert.ok(Object.values(payload.properties).every((v) => v === null || typeof v !== "object"), "flat");
  // Before sign-in the device id is the distinct id.
  const anon = toMixpanel("app_opened", { launch: "cold", signed_in: false }, { ...CTX, analyticsId: null, installationId: "c41e0000-2222-4a5b-8c6d-000000000002" });
  assert.equal(anon.properties.distinct_id, "$device:c41e0000-2222-4a5b-8c6d-000000000002");
});

test("rule 7: the sender rejects personal content, voice data and anything off-dictionary", () => {
  const base = { launch: "cold", signed_in: true };
  assert.throws(() => toMixpanel("app_opened", { ...base, email: "a@example.com" }, CTX), /forbidden property email/);
  assert.throws(() => toMixpanel("app_opened", { ...base, transcript: "for god so loved" }, CTX), /forbidden property transcript/);
  assert.throws(() => toMixpanel("app_opened", { ...base, companion_name: "Snow" }, CTX), /forbidden property companion_name/);
  assert.throws(() => toMixpanel("app_opened", { ...base, device_model: "Pixel" }, CTX), /not in the dictionary/);
  assert.throws(() => toMixpanel("app_opened", { ...base, launch: "hot" }, CTX), /not one of/);
  assert.throws(() => toMixpanel("app_opened", { ...base, signed_in: { nested: true } }, CTX), /not a boolean/);
  assert.throws(() => toMixpanel("made_up_event", {}, CTX), /unknown event/);
});

test("legacy events are mapped or dropped; none survive under their old names", () => {
  for (const [legacy, next] of Object.entries(LEGACY_EVENT_MAP)) {
    assert.ok(!(legacy in EVENTS), legacy);
    if (next !== null) assert.ok(EVENTS[next], `${legacy} -> ${next}`);
  }
});

test("companion events never carry the companion's name", () => {
  assert.deepEqual(Object.keys(EVENTS.companion_named.properties), ["is_rename"]);
  for (const n of names) assert.ok(!Object.keys(EVENTS[n].properties).some((p) => /(^|_)name($|_)/.test(p)), n);
});

test("flight events carry the story dimensions, matching the flight contract", () => {
  for (const n of ["adventure_started", "adventure_claimed"]) {
    assert.deepEqual([...EVENTS[n].properties.region], [...REGION_KEYS], n);
    assert.equal(EVENTS[n].properties.narrative_version, "number", n);
    assert.equal(EVENTS[n].properties.template_id, "string", n);
  }
  assert.deepEqual([...EVENTS.adventure_started.properties.flight_class], [...FLIGHT_CLASSES]);
  assert.deepEqual([...EVENTS.story_milestone_reached.properties.milestone], [...STORY_MILESTONES]);
  assert.deepEqual([...EVENTS.story_milestone_reached.properties.region], [...REGION_KEYS]);
  // template_id is an identifier, never story text.
  assert.match("ark.intro", STORY_TEMPLATE_ID_PATTERN);
});

test("the milestone funnel event dedupes per session and milestone", () => {
  const session = randomUUID();
  const a = uuidV5(EVENT_ID_NAMESPACE, `${session}|story_milestone_reached|intro_claimed`);
  assert.equal(a, uuidV5(EVENT_ID_NAMESPACE, `${session}|story_milestone_reached|intro_claimed`));
  assert.notEqual(a, uuidV5(EVENT_ID_NAMESPACE, `${session}|story_milestone_reached|olive_leaf_found`));
  const payload = toMixpanel(
    "story_milestone_reached",
    {
      local_date: "2026-12-08",
      time_zone: "America/Chicago",
      activity_type: "adventure_step",
      settle_delay_minutes: 0,
      milestone: "intro_claimed",
      region: "ark",
      narrative_version: 1,
    },
    CTX,
  );
  assert.equal(payload.properties.milestone, "intro_claimed");
  assert.equal(payload.properties.schema_version, EVENT_SCHEMA_VERSION);
});
