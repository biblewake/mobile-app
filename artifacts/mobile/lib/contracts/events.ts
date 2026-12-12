/**
 * Event dictionary contract, v1.2.0 (draft). Human-readable version: docs/contracts/events.md.
 *
 * Every analytics event the rebuild may send, with its source, owner and
 * properties. Plain constants and types only. Enum values that also exist in
 * the settlement contract are repeated here (no value imports across contract
 * files); events.test.mjs checks they stay identical.
 */

import type { StopReason } from "./alarm";

export const EVENTS_CONTRACT_VERSION = "1.4.0";
/** Sent as `schema_version` on every event. */
export const EVENT_SCHEMA_VERSION = "1.1.0";

/** Server event ids: uuidv5(EVENT_ID_NAMESPACE, `<activitySessionId>|<eventName>[|<qualifier>]`). Fixed forever. */
export const EVENT_ID_NAMESPACE = "e8ccba61-6aa2-4466-a5f4-4f35d0be139d";

/** Reference vectors for server implementations of the event id. */
export const EVENT_ID_TEST_VECTORS = [
  { name: "7c9e6679-7425-40de-944b-e07fc1f90ae7|alarm_recital_settled", eventId: "a8b2aa96-f2ef-5f41-9c59-7a487f6006b0" },
  { name: "7c9e6679-7425-40de-944b-e07fc1f90ae7|streak_milestone_reached|7", eventId: "f94b7c7d-f923-57d3-b5ef-dcd143781ec6" },
] as const;

/** `string`, `number` (finite), `boolean`, `date` (`YYYY-MM-DD`), or a closed list of string values. */
export type PropertyType = "string" | "number" | "boolean" | "date" | readonly string[];

export type EventSource = "server" | "client";
export type EventOwner = "A1" | "A2" | "A3" | "A4" | "A5" | "A7";

export interface EventDefinition {
  source: EventSource;
  owner: EventOwner;
  properties: Readonly<Record<string, PropertyType>>;
}

const ACTIVITY_TYPE = ["alarm_recital", "lesson", "review", "confession", "adventure_step"] as const;
const ALARM_OUTCOME = [
  "recited_passed",
  "recited_failed",
  "declared",
  "stopped_without_recital",
  "missed",
  "normal_dismissed",
  "technical_failure",
] as const;
const NOT_REWARDED_REASON = [
  "none",
  "test_alarm",
  "normal_alarm",
  "outcome_not_qualifying",
  "daily_cap_reached",
  "already_rewarded_occurrence",
  "outside_alarm_window",
  "outside_offline_window",
  "not_completed",
  "not_scheduled_review",
] as const;
const SETTLEMENT_ERROR = [
  "not_authenticated",
  "schema_unsupported",
  "invalid_request",
  "invalid_id",
  "unknown_content",
  "session_conflict",
  "occurrence_mismatch",
  "future_timestamp",
  "not_eligible",
  "server_error",
] as const;
const PLATFORM = ["ios", "android"] as const;
// Repeated from the flight contract (lib/contracts/flight.ts); the test checks they match.
const REGION = ["ark", "first_shore", "olive_grove"] as const;
const STORY_MILESTONE = ["intro_claimed", "olive_leaf_found", "land_discovered", "nest_established"] as const;
/** Journey milestones (migration 026's `journey_milestones`, D-033). A new one is added here too. */
const JOURNEY_MILESTONE = ["signs_of_hope", "land_in_sight", "place_to_rest"] as const;
const FLIGHT_CLASS = ["intro", "early", "standard", "extended", "expedition"] as const;

/** Story dimensions on every flight event (added in 1.2.0). */
const STORY_DIMENSIONS = {
  region: REGION,
  narrative_version: "number",
  template_id: "string",
} as const;

/** Properties every event carries. */
export const COMMON_PROPERTIES = {
  event_id: "string",
  schema_version: "string",
  occurred_at_utc: "string",
  app_version: "string",
  platform: PLATFORM,
} as const satisfies Record<string, PropertyType>;

/** Extra properties on every server event: where the activity was attributed. */
export const SERVER_COMMON_PROPERTIES = {
  local_date: "date",
  time_zone: "string",
  activity_type: ACTIVITY_TYPE,
  /** Minutes between completion on the device and settlement: shows offline syncs. */
  settle_delay_minutes: "number",
} as const satisfies Record<string, PropertyType>;

const SETTLED_COMMON = {
  rewarded: "boolean",
  not_rewarded_reason: NOT_REWARDED_REASON,
  xp_awarded: "number",
  energy_awarded: "number",
  streak_current: "number",
} as const;

export const EVENTS = {
  // ── Server: one per settlement (never on a replay) ───────────────────────
  alarm_recital_settled: {
    source: "server",
    owner: "A1",
    properties: {
      ...SETTLED_COMMON,
      mode: ["memory", "declare", "normal"],
      outcome: ALARM_OUTCOME,
      snooze_count: "number",
      evidence_method: ["speech", "typed", "none"],
      /** Rounded to 2 decimals. */
      score: "number",
      scored_offline: "boolean",
      attempts: "number",
      hints_used: "number",
      minutes_after_scheduled: "number",
      passage_path: "string",
      content_version: "number",
      edition: "string",
    },
  },
  lesson_settled: {
    source: "server",
    owner: "A1",
    properties: {
      ...SETTLED_COMMON,
      passage_path: "string",
      content_version: "number",
      completed: "boolean",
      exercises_completed: "number",
      exercises_total: "number",
      hints_used: "number",
      unaided_recall_score: "number",
    },
  },
  review_settled: {
    source: "server",
    owner: "A1",
    properties: {
      ...SETTLED_COMMON,
      passage_path: "string",
      content_version: "number",
      was_scheduled: "boolean",
      completed: "boolean",
      passed: "boolean",
      recall_score: "number",
      hints_used: "number",
    },
  },
  confession_settled: {
    source: "server",
    owner: "A1",
    properties: {
      ...SETTLED_COMMON,
      passage_path: "string",
      content_version: "number",
      mode: ["spoken", "silent", "read"],
      completed: "boolean",
    },
  },
  /** A flight started ("flight" is the display term). */
  adventure_started: {
    source: "server",
    owner: "A1",
    properties: { adventure_kind: ["intro", "standard"], energy_spent: "number", flight_class: FLIGHT_CLASS, ...STORY_DIMENSIONS },
  },
  /** A flight's discovery was claimed. */
  adventure_claimed: {
    source: "server",
    owner: "A1",
    properties: { adventure_kind: ["intro", "standard"], ...STORY_DIMENSIONS, minutes_after_return: "number" },
  },
  // ── Server: derived, at most once per subject ─────────────────────────────
  /** The first qualifying settlement of a local day. Basis for WSEU and Scripture-engagement retention. */
  scripture_day_active: {
    source: "server",
    owner: "A1",
    properties: { streak_current: "number", active_days_total: "number" },
  },
  streak_grace_applied: {
    source: "server",
    owner: "A1",
    properties: { grace_date: "date", streak_current: "number" },
  },
  streak_milestone_reached: { source: "server", owner: "A1", properties: { streak_length: "number" } },
  level_reached: { source: "server", owner: "A1", properties: { level: "number" } },
  growth_stage_reached: { source: "server", owner: "A1", properties: { growth_stage: "number" } },
  verse_mastered: { source: "server", owner: "A1", properties: { passage_path: "string" } },
  verse_retention_confirmed: { source: "server", owner: "A1", properties: { passage_path: "string" } },
  unit_completed: { source: "server", owner: "A1", properties: { unit_path: "string", content_version: "number" } },
  pathway_completed: { source: "server", owner: "A1", properties: { pathway: "string" } },
  /** The milestone funnel: a story milestone claimed, once per user and milestone (flight contract). */
  story_milestone_reached: {
    source: "server",
    owner: "A1",
    properties: { milestone: STORY_MILESTONE, region: REGION, narrative_version: "number" },
  },
  /**
   * Added in 1.4.0 (D-031): a Journey milestone reached by Scripture-active days, once per user and
   * milestone (reward settlement 1.8.0). `active_days`: the user's Scripture-active days when reached.
   */
  journey_milestone_reached: {
    source: "server",
    owner: "A1",
    properties: { milestone: JOURNEY_MILESTONE, region: REGION, active_days: "number" },
  },
  /** set_companion_name saved a name. Never carries the name (rule 7, companion contract §6.2). */
  companion_named: { source: "server", owner: "A1", properties: { is_rename: "boolean" } },
  /** Diagnostics: a non-retryable rejection. No request content. */
  settlement_rejected: {
    source: "server",
    owner: "A1",
    properties: { error: SETTLEMENT_ERROR },
  },

  // ── Client: the complete list of UI events ────────────────────────────────
  app_opened: { source: "client", owner: "A5", properties: { launch: ["cold", "warm"], signed_in: "boolean" } },
  onboarding_step_completed: { source: "client", owner: "A5", properties: { step: "string", step_index: "number" } },
  onboarding_completed: { source: "client", owner: "A5", properties: { skipped_steps: "number" } },
  sign_up_completed: { source: "client", owner: "A5", properties: { method: ["apple", "google", "email", "anonymous"] } },
  alarm_saved: {
    source: "client",
    owner: "A3",
    properties: {
      change: ["created", "updated", "deleted"],
      alarm_type: ["verse", "normal"],
      schedule_type: ["scheduled", "one-time"],
      mode: ["memory", "declare", "normal"],
      days_per_week: "number",
    },
  },
  /** Reliability: the ringing screen appeared. Not an activity; settlement records the outcome. */
  alarm_ring_shown: {
    source: "client",
    owner: "A3",
    properties: { occurrence_kind: ["scheduled", "test"], cold_start: "boolean", offline: "boolean", signed_in: "boolean" },
  },
  /** Reliability: the alarm sound stopped. */
  alarm_stopped: {
    source: "client",
    owner: "A3",
    properties: {
      occurrence_kind: ["scheduled", "test"],
      /** The native alarm contract's StopReason (lib/contracts/alarm.ts), unchanged. */
      stop_reason: ["slide", "recital-complete", "native-ui", "notification-action", "timeout", "alarm-cancelled", "signed-out"],
      snooze_count: "number",
      seconds_ringing: "number",
      offline: "boolean",
    },
  },
  permission_result: {
    source: "client",
    owner: "A3",
    properties: {
      permission: ["notifications", "microphone", "exact_alarm", "alarmkit", "full_screen_intent", "battery_optimization"],
      result: ["granted", "denied", "limited", "not_asked"],
      context: ["onboarding", "alarm_setup", "recital", "settings"],
    },
  },
  /** Dormant while everything is free (D-011); kept so A7 can turn premium on later. */
  paywall_viewed: { source: "client", owner: "A7", properties: { placement: "string" } },
  /**
   * The content schema contract's `content_invalid` diagnostic: a downloaded or cached bundle the
   * device refused. Ids and a reason only, never content text. 1.3.0 adds `edition`, `passage_path`
   * (the first failing passage, null when the problem isn't in one) and the `unit_mismatch` reason.
   */
  content_bundle_rejected: {
    source: "client",
    owner: "A2",
    properties: {
      unit_path: "string",
      content_version: "number",
      edition: "string",
      passage_path: "string",
      reason: ["schema", "validation", "unit_mismatch", "download"],
    },
  },
} as const satisfies Record<string, EventDefinition>;

export type EventName = keyof typeof EVENTS;

type ValueOf<T extends PropertyType> = T extends "number"
  ? number
  : T extends "boolean"
    ? boolean
    : T extends "string" | "date"
      ? string
      : T extends readonly (infer U)[]
        ? U
        : never;

type Props<P> = { [K in keyof P]: P[K] extends PropertyType ? ValueOf<P[K]> | null : never };

/** Typed properties for one event (common properties are added by the sender). */
export type EventProperties<N extends EventName> = Props<(typeof EVENTS)[N]["properties"]>;

/**
 * Property names that must never appear in any event (rule 7). Checked by
 * the test against the dictionary, and by the sender at runtime.
 */
export const FORBIDDEN_PROPERTY_NAMES = [
  "email",
  "name",
  "display_name",
  "full_name",
  "companion_name",
  "user_id",
  "phone",
  "transcript",
  "audio",
  "recording",
  "text",
  "verse_text",
  "confession_text",
  "note",
  "location",
  "ip",
  "$email",
  "$name",
  "$phone",
] as const;

/**
 * Mixpanel mapping. Event names are sent as-is; properties are flat.
 * - distinct_id: the user's `analytics_id` (random UUID on `users`, never the auth id), or
 *   `$device:<installationId>` before sign-in.
 * - $insert_id: event_id, so Mixpanel drops duplicates of retried deliveries.
 * - time: occurred_at_utc as epoch milliseconds.
 */
export const MIXPANEL_RESERVED = {
  distinctId: "distinct_id",
  insertId: "$insert_id",
  time: "time",
} as const;

/** Legacy event names in the current app, and what replaces them. `null` = dropped. */
export const LEGACY_EVENT_MAP: Readonly<Record<string, EventName | null>> = {
  "Onboarding Started": "onboarding_step_completed",
  "Onboarding Step Completed": "onboarding_step_completed",
  "Sign Up Completed": "sign_up_completed",
  "Paywall Viewed": "paywall_viewed",
  "Account Screen Viewed": null,
  "Subscription Started": null,
  "Subscription Completed": null,
};

// Compile-time check: `alarm_stopped.stop_reason` stays identical to the native alarm contract's StopReason.
type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
export const STOP_REASON_MATCHES_NATIVE_CONTRACT: Equal<
  (typeof EVENTS)["alarm_stopped"]["properties"]["stop_reason"][number],
  StopReason
> = true;
