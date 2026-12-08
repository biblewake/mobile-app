// Lamb / Rive state contract, version 1.0.0 (draft). Ticket BW-G1-04, owner A4.
// Human-readable contract: docs/contracts/lamb-rive.md. Keep the two in step.
//
// Plain types and constants only: no runtime imports (one type-only import from
// the IDs contract, erased at load), no runtime dependencies, and only erasable
// TypeScript syntax (no enums), so Node can load this file directly in
// lib/contracts/lamb.test.mjs.
//
// Target runtime: @rive-app/react-native 0.5.x (not installed until G2). In 0.5
// the legacy state-machine inputs, Rive events and text runs throw, so every
// "input" here is a view model property and every "event back" is a view model
// trigger that the .riv file fires and the app observes (data binding).

import type { ActivitySessionId, UserId } from "./ids";

export const LAMB_CONTRACT_VERSION = "1.0.0";
export const LAMB_CONTRACT_STATUS = "draft";

// ── File, artboard, state machine and view model names ──────────────────────

export const LAMB_RIVE = {
  /** Bundled with the app (never downloaded), relative to artifacts/mobile. */
  file: "assets/rive/lamb.riv",
  artboard: "Lamb",
  stateMachine: "LambMachine",
  viewModel: "LambVM",
  /** The view model instance the app binds; the default instance in the file. */
  viewModelInstance: "Default",
} as const;

/** Rive file-level enum names, as defined in the .riv file. */
export const LAMB_RIVE_ENUMS = {
  activity: "LambActivity",
  timeOfDay: "LambTimeOfDay",
} as const;

// ── Inputs: view model properties the app writes ─────────────────────────────

/** What the lamb is doing in the long run. Selects the persistent state. */
export const LAMB_ACTIVITIES = ["resting", "listening", "asleep", "away"] as const;
export type LambActivity = (typeof LAMB_ACTIVITIES)[number];

/** Local time-of-day band, from the device clock (display only). */
export const LAMB_TIMES_OF_DAY = ["morning", "day", "evening", "night"] as const;
export type LambTimeOfDay = (typeof LAMB_TIMES_OF_DAY)[number];

/**
 * Local start hour (0-23) of each band; a band runs until the next one starts.
 * Provisional (open question 3 in the contract).
 */
export const LAMB_TIME_OF_DAY_START_HOUR: Readonly<Record<LambTimeOfDay, number>> = {
  morning: 5,
  day: 11,
  evening: 17,
  night: 21,
};

/** Growth stages 0-3: newborn, young, growing, mature. Provisional thresholds. */
export const LAMB_GROWTH_STAGES = [0, 1, 2, 3] as const;
export type LambGrowthStage = (typeof LAMB_GROWTH_STAGES)[number];

/**
 * Cumulative distinct Scripture-active local days needed for each stage.
 * Computed and stored by the server only; the client never derives the stage.
 * Provisional (playbook proposal, open question 4).
 */
export const LAMB_GROWTH_STAGE_MIN_ACTIVE_DAYS: Readonly<Record<LambGrowthStage, number>> = {
  0: 0,
  1: 7,
  2: 30,
  3: 90,
};

/** Value properties on LambVM. No string properties: no text goes into Rive (D-009). */
export const LAMB_VALUE_PROPERTIES = {
  activity: { type: "enum", enum: "LambActivity", values: LAMB_ACTIVITIES, default: "resting" },
  timeOfDay: { type: "enum", enum: "LambTimeOfDay", values: LAMB_TIMES_OF_DAY, default: "day" },
  growthStage: { type: "number", min: 0, max: 3, default: 0 },
  reducedMotion: { type: "boolean", default: false },
} as const;
export type LambValueProperty = keyof typeof LAMB_VALUE_PROPERTIES;

export type LambValues = {
  activity: LambActivity;
  timeOfDay: LambTimeOfDay;
  growthStage: LambGrowthStage;
  reducedMotion: boolean;
};

export const LAMB_DEFAULT_VALUES: Readonly<LambValues> = {
  activity: "resting",
  timeOfDay: "day",
  growthStage: 0,
  reducedMotion: false,
};

/** Trigger properties the app fires (app → Rive). Each plays one one-shot state. */
export const LAMB_INPUT_TRIGGERS = [
  "arrive",
  "wake",
  "greet",
  "cheer",
  "encourage",
  "celebrate",
  "returnHome",
  "grow",
] as const;
export type LambInputTrigger = (typeof LAMB_INPUT_TRIGGERS)[number];

// ── Events back: trigger properties the .riv fires (Rive → app) ──────────────

export const LAMB_OUTPUT_TRIGGERS = [
  /** The arriving one-shot finished (onboarding can move to the naming step). */
  "arrivalDone",
  /** Any one-shot finished and the lamb is back in its persistent state. */
  "reactionDone",
] as const;
export type LambOutputTrigger = (typeof LAMB_OUTPUT_TRIGGERS)[number];

/**
 * The app never waits on an output trigger without this timeout. If Rive is
 * missing, slow or broken, the flow continues as if the trigger had fired.
 */
export const LAMB_OUTPUT_TIMEOUT_MS = 4000;

/** With reducedMotion on, a one-shot holds a still pose this long, then returns. */
export const LAMB_REDUCED_MOTION_HOLD_MS = 800;

// ── States ───────────────────────────────────────────────────────────────────

/** Looping states, chosen from the value properties alone. */
export const LAMB_PERSISTENT_STATES = ["idle", "sleepy", "sleeping", "listening", "away"] as const;
export type LambPersistentState = (typeof LAMB_PERSISTENT_STATES)[number];

/** Play once, then return to the persistent state and fire reactionDone. */
export const LAMB_ONE_SHOT_STATES = [
  "arriving",
  "waking",
  "greeting",
  "happy",
  "encouraging",
  "celebrating",
  "returning",
  "growing",
] as const;
export type LambOneShotState = (typeof LAMB_ONE_SHOT_STATES)[number];

export const LAMB_STATES = [...LAMB_PERSISTENT_STATES, ...LAMB_ONE_SHOT_STATES] as const;
export type LambState = LambPersistentState | LambOneShotState;

/** Rive state names inside LambMachine: the state id with a capital first letter. */
export const LAMB_RIVE_STATE_NAMES: Readonly<Record<LambState, string>> = {
  idle: "Idle",
  sleepy: "Sleepy",
  sleeping: "Sleeping",
  listening: "Listening",
  away: "Away",
  arriving: "Arriving",
  waking: "Waking",
  greeting: "Greeting",
  happy: "Happy",
  encouraging: "Encouraging",
  celebrating: "Celebrating",
  returning: "Returning",
  growing: "Growing",
};

/**
 * Persistent state selection. Evaluated top to bottom; the first rule whose
 * conditions all match wins. A rule with no conditions always matches.
 * In the .riv file these are transitions from Any State, in this order.
 */
export const LAMB_PERSISTENT_STATE_RULES: readonly {
  state: LambPersistentState;
  when: Partial<Pick<LambValues, "activity" | "timeOfDay">>;
}[] = [
  { state: "sleeping", when: { activity: "asleep" } },
  { state: "listening", when: { activity: "listening" } },
  { state: "away", when: { activity: "away" } },
  { state: "sleepy", when: { activity: "resting", timeOfDay: "night" } },
  { state: "idle", when: {} },
];

/**
 * What each input trigger plays. Higher priority interrupts a lower or equal
 * one-shot that is playing; a lower-priority trigger fired during a one-shot is
 * dropped (never queued). Every trigger is ignored while activity is "away":
 * to bring the lamb home, set activity first, then fire returnHome.
 */
export const LAMB_TRIGGER_EFFECTS: Readonly<
  Record<LambInputTrigger, { state: LambOneShotState; priority: number }>
> = {
  celebrate: { state: "celebrating", priority: 90 },
  grow: { state: "growing", priority: 80 },
  returnHome: { state: "returning", priority: 70 },
  arrive: { state: "arriving", priority: 60 },
  wake: { state: "waking", priority: 50 },
  cheer: { state: "happy", priority: 40 },
  greet: { state: "greeting", priority: 30 },
  encourage: { state: "encouraging", priority: 20 },
};

/** Activities in which input triggers are ignored. */
export const LAMB_TRIGGERS_IGNORED_WHEN: readonly LambActivity[] = ["away"];

// ── App events → inputs (the state table) ────────────────────────────────────

/**
 * In-app signals the lamb reacts to. These are not analytics events: analytics
 * names belong to the event dictionary (docs/contracts/events.md, A1).
 * Events marked "settled" come only from a server settlement response.
 */
export const LAMB_APP_EVENTS = [
  "home_shown",
  "first_home_today",
  "time_of_day_changed",
  "reduced_motion_changed",
  "lamb_meet_shown",
  "lamb_named",
  "lamb_tapped",
  "alarm_ringing_shown",
  "alarm_snoozed",
  "alarm_stopped",
  "recital_listening_started",
  "recital_listening_stopped",
  "exercise_chunk_correct",
  "exercise_chunk_missed",
  "activity_settlement_pending",
  "activity_settled",
  "activity_settled_milestone",
  "growth_stage_changed",
  "adventure_started",
  "adventure_returned",
] as const;
export type LambAppEvent = (typeof LAMB_APP_EVENTS)[number];

/** Where an event's facts come from. */
export type LambDriver = "server" | "alarm" | "clock" | "device" | "ui";

/**
 * A value written from the event payload rather than a fixed value.
 * "$payload" means: the value the event carries for that property.
 */
export type LambWrite = { [K in LambValueProperty]?: LambValues[K] | "$payload" };

export type LambEventMapping = {
  driver: LambDriver;
  /** Property writes, applied before the trigger fires. */
  set: LambWrite;
  /** Trigger fired after the writes, if any. */
  fire: LambInputTrigger | null;
};

/**
 * Payload of activity_settled / activity_settled_milestone. The app reacts to
 * each activity session at most once, so a retry or re-render never replays a
 * celebration.
 */
export type LambSettlementReaction = {
  activitySessionId: ActivitySessionId;
  milestone: boolean;
};

export const LAMB_EVENT_TABLE: Readonly<Record<LambAppEvent, LambEventMapping>> = {
  // Home and clock
  home_shown: { driver: "server", set: { activity: "$payload", timeOfDay: "$payload" }, fire: null },
  first_home_today: { driver: "clock", set: {}, fire: "greet" },
  time_of_day_changed: { driver: "clock", set: { timeOfDay: "$payload" }, fire: null },
  reduced_motion_changed: { driver: "device", set: { reducedMotion: "$payload" }, fire: null },
  // Adoption and naming (onboarding)
  lamb_meet_shown: { driver: "ui", set: { activity: "resting" }, fire: "arrive" },
  lamb_named: { driver: "server", set: {}, fire: "cheer" },
  lamb_tapped: { driver: "ui", set: {}, fire: "cheer" },
  // Alarm (decorative only: the alarm never waits for the lamb)
  alarm_ringing_shown: { driver: "alarm", set: { activity: "asleep" }, fire: null },
  alarm_snoozed: { driver: "alarm", set: { activity: "asleep" }, fire: null },
  alarm_stopped: { driver: "alarm", set: { activity: "resting" }, fire: "wake" },
  // Recital and exercises (local feedback, never a reward)
  recital_listening_started: { driver: "ui", set: { activity: "listening" }, fire: null },
  recital_listening_stopped: { driver: "ui", set: { activity: "resting" }, fire: null },
  exercise_chunk_correct: { driver: "ui", set: {}, fire: "cheer" },
  exercise_chunk_missed: { driver: "ui", set: {}, fire: "encourage" },
  // Server-settled progress
  activity_settlement_pending: { driver: "server", set: {}, fire: null },
  activity_settled: { driver: "server", set: {}, fire: "cheer" },
  activity_settled_milestone: { driver: "server", set: {}, fire: "celebrate" },
  growth_stage_changed: { driver: "server", set: { growthStage: "$payload" }, fire: "grow" },
  adventure_started: { driver: "server", set: { activity: "away" }, fire: null },
  adventure_returned: { driver: "server", set: { activity: "resting" }, fire: "returnHome" },
};

// ── Placeholder and fallback assets (D-004) ──────────────────────────────────

export const LAMB_ASSET = {
  /** True until the founder-approved .riv replaces the placeholder at the same path. */
  isPlaceholder: true,
  /**
   * Static images shown when Rive cannot render (load error, Expo Go, web
   * before the canvas runtime is set up). One per persistent state, except
   * "away", which shows no lamb. One-shots fall back to the persistent image.
   */
  fallbackImages: {
    idle: "assets/rive/fallback/lamb-idle.png",
    sleepy: "assets/rive/fallback/lamb-sleepy.png",
    sleeping: "assets/rive/fallback/lamb-sleeping.png",
    listening: "assets/rive/fallback/lamb-listening.png",
    away: null,
  } satisfies Record<LambPersistentState, string | null>,
} as const;

// ── Lamb naming (D-012) ──────────────────────────────────────────────────────

/**
 * Rules for the name the user gives their lamb. The server stores the name and
 * enforces the same rules; the client checks first for instant feedback.
 *
 * Steps, in order: Unicode NFC normalize → replace every run of whitespace
 * with one U+0020 space → trim → check. Store the result of these steps.
 */
export const LAMB_NAME = {
  /** Minimum length in user-perceived characters (grapheme clusters). */
  minGraphemes: 1,
  /** Maximum length in grapheme clusters. Provisional. */
  maxGraphemes: 24,
  /**
   * Hard cap in Unicode code points, the unit the server's CHECK can count.
   * Where Intl.Segmenter is unavailable, the client counts code points against
   * maxGraphemes instead (stricter, never looser than the server).
   */
  maxCodePoints: 64,
  /**
   * Every code point must match. Letters, combining marks and numbers in any
   * script; the ASCII space; apostrophes, hyphen and full stop; emoji and the
   * joiners, variation selector, keycap, skin-tone, flag and tag characters
   * emoji sequences need; ZWNJ for scripts such as Persian. Control, format
   * and bidi-override characters are therefore refused.
   */
  allowedCodePoint:
    /^[\p{L}\p{M}\p{N} '’\-.\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}‌‍️⃣\u{E0020}-\u{E007F}]$/u,
  /** A name must contain at least one letter, number, emoji or flag. */
  requiredCodePoint: /[\p{L}\p{N}\p{Extended_Pictographic}\p{Regional_Indicator}]/u,
  /** Run on the raw input before trimming. */
  whitespaceRun: /\s+/gu,
} as const;

export const LAMB_NAME_ERRORS = ["empty", "too_long", "invalid_character"] as const;
export type LambNameError = (typeof LAMB_NAME_ERRORS)[number];

/** i18n keys for name errors (strings live in the locale files, D-009). */
export const LAMB_NAME_ERROR_KEYS: Readonly<Record<LambNameError, string>> = {
  empty: "lamb.name.error.empty",
  too_long: "lamb.name.error.tooLong",
  invalid_character: "lamb.name.error.invalidCharacter",
};

export type LambNameCheck = { ok: true; name: string } | { ok: false; error: LambNameError };

/** The companion row the server returns. Draft: A1 owns the table and its SQL. */
export type LambCompanionRecord = {
  /**
   * Supabase Auth user id (docs/contracts/ids.md). One lamb per user. Never
   * in URLs, deep links, logs or analytics.
   */
  userId: UserId;
  /** Already normalized by the rules above. Personal content: never logged or sent to analytics. */
  name: string;
  growthStage: LambGrowthStage;
  /** ISO 8601 UTC timestamps. */
  adoptedAt: string;
  nameUpdatedAt: string;
};

/**
 * Where the name stands. "pending": kept on the device until a user session
 * exists and the write succeeds (before sign-in or offline, as ids.md queues
 * pre-sign-in work). "rejected": the server refused it; the user picks again.
 */
export type LambNameSyncState = "synced" | "pending" | "rejected";
