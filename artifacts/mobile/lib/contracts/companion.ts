// Companion / Rive state contract, version 2.0.2 (draft). Ticket BW-G1-06, owner A4.
// Human-readable contract: docs/contracts/companion-rive.md. Keep the two in step.
// Version 1.0.0 was the lamb contract (BW-G1-04, lamb.ts); D-017 replaced the
// lamb with a dove and made the contract species-neutral.
//
// Plain types and constants only: no runtime imports (one type-only import from
// the IDs contract, erased at load), no runtime dependencies, and only erasable
// TypeScript syntax (no enums), so Node can load this file directly in
// lib/contracts/companion.test.mjs.
//
// Target runtime: @rive-app/react-native 0.5.x (not installed until G2). In 0.5
// the legacy state-machine inputs, Rive events and text runs throw, so every
// "input" here is a view model property and every "event back" is a view model
// trigger that the .riv file fires and the app observes (data binding).
//
// Species-neutral: every identifier says "companion". The species is
// configuration (COMPANION_SPECIES); only the .riv file name and the fallback
// image names carry it.

import type { ActivitySessionId, UserId } from "./ids";

export const COMPANION_CONTRACT_VERSION = "2.0.3";
export const COMPANION_CONTRACT_STATUS = "draft";

// ── Species (configuration) ──────────────────────────────────────────────────

/** Species the contract supports. Release 1 has one (D-017). */
export const COMPANION_SPECIES_LIST = ["dove"] as const;
export type CompanionSpecies = (typeof COMPANION_SPECIES_LIST)[number];

/** The species this build ships. Changing it swaps the .riv and fallbacks only. */
export const COMPANION_SPECIES: CompanionSpecies = "dove";

// ── File, artboard, state machine and view model names ──────────────────────

export const COMPANION_RIVE = {
  /** Bundled with the app (never downloaded), relative to artifacts/mobile. Named after the species. */
  file: "assets/rive/dove.riv",
  /** Species-neutral: a new species is a new file with the same inside names. */
  artboard: "Companion",
  stateMachine: "CompanionMachine",
  viewModel: "CompanionVM",
  /** The view model instance the app binds; the default instance in the file. */
  viewModelInstance: "Default",
} as const;

/** Rive file-level enum names, as defined in the .riv file. */
export const COMPANION_RIVE_ENUMS = {
  activity: "CompanionActivity",
  timeOfDay: "CompanionTimeOfDay",
} as const;

// ── Inputs: view model properties the app writes ─────────────────────────────

/**
 * What the companion is doing in the long run. Selects the persistent state.
 * For the dove: resting = perched on the Ark rail or its nest; ready = perched
 * with wings ready, a flight can start; listening = head tilted, attentive;
 * asleep = tucked in to sleep; away = out on a flight.
 */
export const COMPANION_ACTIVITIES = ["resting", "ready", "listening", "asleep", "away"] as const;
export type CompanionActivity = (typeof COMPANION_ACTIVITIES)[number];

/** Local time-of-day band, from the device clock (display only). */
export const COMPANION_TIMES_OF_DAY = ["morning", "day", "evening", "night"] as const;
export type CompanionTimeOfDay = (typeof COMPANION_TIMES_OF_DAY)[number];

/**
 * Local start hour (0-23) of each band; a band runs until the next one starts.
 * Provisional (open question 3 in the contract).
 */
export const COMPANION_TIME_OF_DAY_START_HOUR: Readonly<Record<CompanionTimeOfDay, number>> = {
  morning: 5,
  day: 11,
  evening: 17,
  night: 21,
};

/** Growth stages 0-3. For the dove: fledgling, young, growing, mature. Provisional thresholds. */
export const COMPANION_GROWTH_STAGES = [0, 1, 2, 3] as const;
export type CompanionGrowthStage = (typeof COMPANION_GROWTH_STAGES)[number];

/**
 * Cumulative distinct Scripture-active local days needed for each stage.
 * Computed and stored by the server only; the client never derives the stage.
 * Provisional (playbook proposal, kept by the dove addendum; open question 4).
 */
export const COMPANION_GROWTH_STAGE_MIN_ACTIVE_DAYS: Readonly<Record<CompanionGrowthStage, number>> = {
  0: 0,
  1: 7,
  2: 30,
  3: 90,
};

/** Value properties on CompanionVM. No string properties: no text goes into Rive (D-009). */
export const COMPANION_VALUE_PROPERTIES = {
  activity: { type: "enum", enum: "CompanionActivity", values: COMPANION_ACTIVITIES, default: "resting" },
  timeOfDay: { type: "enum", enum: "CompanionTimeOfDay", values: COMPANION_TIMES_OF_DAY, default: "day" },
  growthStage: { type: "number", min: 0, max: 3, default: 0 },
  reducedMotion: { type: "boolean", default: false },
} as const;
export type CompanionValueProperty = keyof typeof COMPANION_VALUE_PROPERTIES;

export type CompanionValues = {
  activity: CompanionActivity;
  timeOfDay: CompanionTimeOfDay;
  growthStage: CompanionGrowthStage;
  reducedMotion: boolean;
};

export const COMPANION_DEFAULT_VALUES: Readonly<CompanionValues> = {
  activity: "resting",
  timeOfDay: "day",
  growthStage: 0,
  reducedMotion: false,
};

/** Trigger properties the app fires (app → Rive). Each plays one one-shot state. */
export const COMPANION_INPUT_TRIGGERS = [
  "arrive",
  "wake",
  "greet",
  "cheer",
  "encourage",
  "celebrate",
  "returnHome",
  "grow",
  "takeOff",
  "lookAround",
] as const;
export type CompanionInputTrigger = (typeof COMPANION_INPUT_TRIGGERS)[number];

// ── Events back: trigger properties the .riv fires (Rive → app) ──────────────

export const COMPANION_OUTPUT_TRIGGERS = [
  /** The arriving one-shot finished (onboarding can move to the naming step). */
  "arrivalDone",
  /** Any one-shot finished and the companion is back in its persistent state. */
  "reactionDone",
] as const;
export type CompanionOutputTrigger = (typeof COMPANION_OUTPUT_TRIGGERS)[number];

/**
 * The app never waits on an output trigger without this timeout. If Rive is
 * missing, slow or broken, the flow continues as if the trigger had fired.
 */
export const COMPANION_OUTPUT_TIMEOUT_MS = 4000;

/** With reducedMotion on, a one-shot holds a still pose this long, then returns. */
export const COMPANION_REDUCED_MOTION_HOLD_MS = 800;

// ── States ───────────────────────────────────────────────────────────────────

/** Looping states, chosen from the value properties alone. */
export const COMPANION_PERSISTENT_STATES = ["idle", "sleepy", "sleeping", "listening", "away", "ready"] as const;
export type CompanionPersistentState = (typeof COMPANION_PERSISTENT_STATES)[number];

/** Play once, then return to the persistent state and fire reactionDone. */
export const COMPANION_ONE_SHOT_STATES = [
  "arriving",
  "waking",
  "greeting",
  "happy",
  "encouraging",
  "celebrating",
  "returning",
  "growing",
  "takingOff",
  "curious",
] as const;
export type CompanionOneShotState = (typeof COMPANION_ONE_SHOT_STATES)[number];

export const COMPANION_STATES = [...COMPANION_PERSISTENT_STATES, ...COMPANION_ONE_SHOT_STATES] as const;
export type CompanionState = CompanionPersistentState | CompanionOneShotState;

/** Rive state names inside CompanionMachine: the state id with a capital first letter. */
export const COMPANION_RIVE_STATE_NAMES: Readonly<Record<CompanionState, string>> = {
  idle: "Idle",
  sleepy: "Sleepy",
  sleeping: "Sleeping",
  listening: "Listening",
  away: "Away",
  ready: "Ready",
  arriving: "Arriving",
  waking: "Waking",
  greeting: "Greeting",
  happy: "Happy",
  encouraging: "Encouraging",
  celebrating: "Celebrating",
  returning: "Returning",
  growing: "Growing",
  takingOff: "TakingOff",
  curious: "Curious",
};

/**
 * Persistent state selection. Evaluated top to bottom; the first rule whose
 * conditions all match wins. A rule with no conditions always matches.
 * In the .riv file these are transitions from Any State, in this order.
 */
export const COMPANION_PERSISTENT_STATE_RULES: readonly {
  state: CompanionPersistentState;
  when: Partial<Pick<CompanionValues, "activity" | "timeOfDay">>;
}[] = [
  { state: "sleeping", when: { activity: "asleep" } },
  { state: "listening", when: { activity: "listening" } },
  { state: "away", when: { activity: "away" } },
  { state: "ready", when: { activity: "ready" } },
  { state: "sleepy", when: { activity: "resting", timeOfDay: "night" } },
  { state: "idle", when: {} },
];

/**
 * What each input trigger plays. Higher priority interrupts a lower one-shot
 * that is playing; a lower-priority trigger fired during a one-shot is dropped
 * (never queued). Re-firing the trigger of the one-shot already playing is
 * ignored (Rive has no self-transitions), so it does not restart. While activity is "away", every trigger except those
 * in COMPANION_TRIGGERS_ALLOWED_WHILE_AWAY is ignored: to bring the companion
 * home, set activity first, then fire returnHome.
 */
export const COMPANION_TRIGGER_EFFECTS: Readonly<
  Record<CompanionInputTrigger, { state: CompanionOneShotState; priority: number }>
> = {
  celebrate: { state: "celebrating", priority: 90 },
  takeOff: { state: "takingOff", priority: 85 },
  grow: { state: "growing", priority: 80 },
  returnHome: { state: "returning", priority: 70 },
  arrive: { state: "arriving", priority: 60 },
  wake: { state: "waking", priority: 50 },
  cheer: { state: "happy", priority: 40 },
  greet: { state: "greeting", priority: 30 },
  lookAround: { state: "curious", priority: 25 },
  encourage: { state: "encouraging", priority: 20 },
};

/** Activities in which input triggers are ignored. */
export const COMPANION_TRIGGERS_IGNORED_WHEN: readonly CompanionActivity[] = ["away"];

/**
 * The exception: takeOff plays the departure after the app has already set
 * activity = away, then the machine settles in the away state.
 */
export const COMPANION_TRIGGERS_ALLOWED_WHILE_AWAY: readonly CompanionInputTrigger[] = ["takeOff"];

// ── Motions: the animation timelines inside the .riv ─────────────────────────

/**
 * The dove's motions (founder addendum: core motions plus the ones that fit
 * the Release 1 loop). They are timeline names in the .riv, written for the
 * artist, A4 and A5 to agree on. The app never plays a timeline directly: it
 * only writes properties and fires triggers. A placeholder may reuse one
 * timeline for several motions ("the initial set can combine motions").
 */
export const COMPANION_MOTIONS = [
  "breathe",
  "blink",
  "look",
  "perch",
  "preen",
  "curious",
  "flap",
  "takeoff",
  "glide",
  "land",
  "celebrate",
  "sleep",
] as const;
export type CompanionMotion = (typeof COMPANION_MOTIONS)[number];

/**
 * Which motions each state is built from. "away" shows no companion. Reduced
 * motion replaces all of them with a still pose (the first motion's rest frame).
 */
export const COMPANION_STATE_MOTIONS: Readonly<Record<CompanionState, readonly CompanionMotion[]>> = {
  idle: ["perch", "breathe", "blink", "preen"],
  sleepy: ["perch", "breathe", "blink"],
  sleeping: ["sleep"],
  listening: ["perch", "curious"],
  away: [],
  ready: ["perch", "flap", "breathe"],
  arriving: ["flap", "land", "look"],
  waking: ["sleep", "flap", "blink"],
  greeting: ["look"],
  happy: ["perch", "flap"],
  encouraging: ["look"],
  celebrating: ["celebrate", "flap"],
  returning: ["glide", "land"],
  growing: ["celebrate"],
  takingOff: ["takeoff", "flap", "glide"],
  curious: ["curious", "look"],
};

// ── App events → inputs (the state table) ────────────────────────────────────

/**
 * In-app signals the companion reacts to. These are not analytics events:
 * analytics names belong to the event dictionary (docs/contracts/events.md, A1).
 * Events marked "server" come only from a server response.
 * The adventure_* names stay: "flight" is the display term (D-017).
 */
export const COMPANION_APP_EVENTS = [
  "home_shown",
  "first_home_today",
  "time_of_day_changed",
  "reduced_motion_changed",
  "companion_meet_shown",
  "companion_name_saved",
  "companion_tapped",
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
export type CompanionAppEvent = (typeof COMPANION_APP_EVENTS)[number];

/** Where an event's facts come from. */
export type CompanionDriver = "server" | "alarm" | "clock" | "device" | "ui";

/**
 * A value written from the event payload rather than a fixed value.
 * "$payload" means: the value the event carries for that property.
 */
export type CompanionWrite = { [K in CompanionValueProperty]?: CompanionValues[K] | "$payload" };

export type CompanionEventMapping = {
  driver: CompanionDriver;
  /** Property writes, applied before the trigger fires. */
  set: CompanionWrite;
  /** Trigger fired after the writes, if any. */
  fire: CompanionInputTrigger | null;
};

/**
 * Payload of activity_settled / activity_settled_milestone. The app reacts to
 * each activity session at most once, so a retry or re-render never replays a
 * celebration.
 */
export type CompanionSettlementReaction = {
  activitySessionId: ActivitySessionId;
  milestone: boolean;
};

export const COMPANION_EVENT_TABLE: Readonly<Record<CompanionAppEvent, CompanionEventMapping>> = {
  // Home and clock. home_shown's activity comes from the server: away while a
  // flight is in progress, ready when one can start, otherwise resting.
  home_shown: { driver: "server", set: { activity: "$payload", timeOfDay: "$payload" }, fire: null },
  first_home_today: { driver: "clock", set: {}, fire: "greet" },
  time_of_day_changed: { driver: "clock", set: { timeOfDay: "$payload" }, fire: null },
  reduced_motion_changed: { driver: "device", set: { reducedMotion: "$payload" }, fire: null },
  // Adoption and naming (onboarding, aboard the Ark)
  companion_meet_shown: { driver: "ui", set: { activity: "resting" }, fire: "arrive" },
  companion_name_saved: { driver: "server", set: {}, fire: "cheer" },
  companion_tapped: { driver: "ui", set: {}, fire: "lookAround" },
  // Alarm (decorative only: the alarm never waits for the companion)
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
  // Flights (internal name: adventure). Started: the dove takes off and is away.
  // Returned: it glides back and lands.
  adventure_started: { driver: "server", set: { activity: "away" }, fire: "takeOff" },
  adventure_returned: { driver: "server", set: { activity: "resting" }, fire: "returnHome" },
};

// ── Placeholder and fallback assets (D-004) ──────────────────────────────────

export const COMPANION_ASSET = {
  /** False since D-022: the founder approved the rigged dove (dove.riv and its fallbacks). */
  isPlaceholder: false,
  /**
   * Static images shown when Rive cannot render (load error, Expo Go, web
   * before the canvas runtime is set up). One per persistent state, except
   * "away", which shows no companion. One-shots fall back to the persistent image.
   */
  fallbackImages: {
    idle: "assets/rive/fallback/dove-idle.png",
    sleepy: "assets/rive/fallback/dove-sleepy.png",
    sleeping: "assets/rive/fallback/dove-sleeping.png",
    listening: "assets/rive/fallback/dove-listening.png",
    ready: "assets/rive/fallback/dove-ready.png",
    away: null,
  } satisfies Record<CompanionPersistentState, string | null>,
} as const;

// ── Naming (D-012, which D-017 applies to the dove) ──────────────────────────

/**
 * Rules for the name the user gives their companion. The server stores the
 * name and enforces the same rules; the client checks first for instant feedback.
 *
 * Steps, in order: Unicode NFC normalize → replace every run of whitespace
 * with one U+0020 space → trim → check. Store the result of these steps.
 */
export const COMPANION_NAME = {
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
    /^[\p{L}\p{M}\p{N} '’\-.\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200C\u200D\uFE0F\u20E3\u{E0020}-\u{E007F}]$/u,
  /** A name must contain at least one letter, number, emoji or flag. */
  requiredCodePoint: /[\p{L}\p{N}\p{Extended_Pictographic}\p{Regional_Indicator}]/u,
  /** Run on the raw input before trimming. */
  whitespaceRun: /\s+/gu,
} as const;

export const COMPANION_NAME_ERRORS = ["empty", "too_long", "invalid_character"] as const;
export type CompanionNameError = (typeof COMPANION_NAME_ERRORS)[number];

/** i18n keys for name errors (strings live in the locale files, D-009). */
export const COMPANION_NAME_ERROR_KEYS: Readonly<Record<CompanionNameError, string>> = {
  empty: "companion.name.error.empty",
  too_long: "companion.name.error.tooLong",
  invalid_character: "companion.name.error.invalidCharacter",
};

export type CompanionNameCheck = { ok: true; name: string } | { ok: false; error: CompanionNameError };

/** The companion row the server returns. Draft: A1 owns the table and its SQL. */
export type CompanionRecord = {
  /**
   * Supabase Auth user id (docs/contracts/ids.md). One companion per user.
   * Never in URLs, deep links, logs or analytics.
   */
  userId: UserId;
  /** Already normalized by the rules above. Personal content: never logged or sent to analytics. */
  name: string;
  growthStage: CompanionGrowthStage;
  /** ISO 8601 UTC timestamps. */
  adoptedAt: string;
  nameUpdatedAt: string;
};

/**
 * Where the name stands. "pending": kept on the device until a user session
 * exists and the write succeeds (before sign-in or offline, as ids.md queues
 * pre-sign-in work). "rejected": the server refused it; the user picks again.
 */
export type CompanionNameSyncState = "synced" | "pending" | "rejected";
