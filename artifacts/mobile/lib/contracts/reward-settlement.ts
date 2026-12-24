/**
 * Reward settlement contract, v1.10.0 (draft). Human-readable version: docs/contracts/reward-settlement.md.
 *
 * Request/response types for the one server function per activity type, the
 * provisional reward table and the rules every implementation must follow.
 * Plain types and constants only.
 */
import type {
  ActivitySessionId,
  AlarmId,
  AlarmOccurrenceId,
  AlarmOccurrenceKind,
  BibleEditionId,
  ContentVersionRef,
  InstallationId,
  PassagePath,
  PassageRef,
  ScheduledForUtc,
} from "./ids";
import type { CompanionNameError, CompanionRecord } from "./companion";
import type { AdventureStepResult, FlightKind, FlightNotEligibleReason, FlightRun, RegionKey, StoryMilestone } from "./flight";
import type { StreakState } from "./streak-rules";

export const REWARD_SETTLEMENT_CONTRACT_VERSION = "1.10.0";
/** Sent in every request; the server rejects unknown major versions. */
export const SETTLEMENT_SCHEMA_VERSION = "1.1.0";

// ---------------------------------------------------------------------------
// Activity types and their server functions
// ---------------------------------------------------------------------------

export const ACTIVITY_TYPES = ["alarm_recital", "lesson", "review", "confession", "adventure_step"] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

/** One Postgres RPC per activity type (`supabase.rpc(name, { request })`). */
export const SETTLEMENT_FUNCTIONS = {
  alarm_recital: "settle_alarm_recital",
  lesson: "settle_lesson",
  review: "settle_review",
  confession: "settle_confession",
  adventure_step: "settle_adventure_step",
} as const satisfies Record<ActivityType, string>;

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

/** ISO 8601 instant in UTC with milliseconds, e.g. `2026-12-08T06:34:12.345Z`. */
export type UtcInstant = string;
/** IANA time zone name, e.g. `America/Chicago`. */
export type IanaTimeZone = string;

/** Fields every settlement request carries. The user comes from the auth token, never from the body. */
export interface SettlementRequestBase {
  schemaVersion: typeof SETTLEMENT_SCHEMA_VERSION;
  /** Idempotency key. Created when the activity starts; identical on every retry. */
  activitySessionId: ActivitySessionId;
  installationId: InstallationId;
  /** Device clock when the activity started and finished. Corrected for skew by the server. */
  startedAtUtc: UtcInstant;
  completedAtUtc: UtcInstant;
  /** The device's time zone when the activity finished. Used for local-day attribution. */
  deviceTimeZone: IanaTimeZone;
  /** Device clock when this request body was first created (not when it was last retried). */
  clientCreatedAtUtc: UtcInstant;
  /** Device clock when this attempt was sent. The server compares it with its own clock to estimate skew. */
  clientSentAtUtc: UtcInstant;
  appVersion: string;
}

/**
 * What happened when an alarm rang. Required, never defaulted: the current
 * app's `success defaults to true` bug is ruled out by making this mandatory.
 */
export const ALARM_OUTCOMES = [
  /** Memory mode: unaided recital scored as a pass. */
  "recited_passed",
  /** Memory mode: recital attempted and scored below the pass mark. */
  "recited_failed",
  /** Declare mode: the user read the verse aloud with the text visible and completed it. */
  "declared",
  /** The user used the safe stop without a Scripture challenge (always available, D-003). */
  "stopped_without_recital",
  /** The alarm rang out or was dismissed by the system with no user action. */
  "missed",
  /** Normal (non-Scripture) alarm dismissed. Never rewarded. */
  "normal_dismissed",
  /** Something failed on the device (audio, scoring crash). Recorded for diagnostics only. */
  "technical_failure",
] as const;
export type AlarmOutcome = (typeof ALARM_OUTCOMES)[number];

/**
 * When one occurrence is settled more than once (another device, a retry after a
 * failed attempt), the occurrence keeps the highest outcome in this order.
 */
export const ALARM_OUTCOME_PRECEDENCE = [
  "recited_passed",
  "declared",
  "recited_failed",
  "stopped_without_recital",
  "normal_dismissed",
  "technical_failure",
  "missed",
] as const satisfies readonly AlarmOutcome[];

/** Outcomes that count as a recital attempt in Insights' success rate. */
export const ALARM_RECITAL_ATTEMPT_OUTCOMES = ["recited_passed", "recited_failed"] as const satisfies readonly AlarmOutcome[];
/** Outcomes that can earn the alarm reward and keep the streak alive (scheduled occurrences only). */
export const ALARM_QUALIFYING_OUTCOMES = ["recited_passed", "declared"] as const satisfies readonly AlarmOutcome[];

/** Recital evidence. Scores only: no audio, no transcript (rule 7). */
export interface RecitalEvidence {
  method: "speech" | "typed" | "none";
  /** Word-order-aware score from the scoring engine, 0..1. Null when nothing was scored. */
  score: number | null;
  /** The pass mark the device applied, 0..1, so the server can audit the decision. */
  passMark: number | null;
  /** True when the device scored offline with its local fallback. */
  scoredOffline: boolean;
  attempts: number;
  hintsUsed: number;
  /**
   * Added in 1.5.0 (optional). The scoring engine version that produced `score`
   * (`SCORING_VERSION` in lib/learn/normalize.ts), so scores from different engines can be told apart.
   */
  scoringVersion?: string;
}

/** The verse an alarm used: a content passage, or a fixed verse the user picked. */
export interface AlarmScripture {
  passagePath: PassagePath | null;
  contentVersionRef: ContentVersionRef | null;
  ref: PassageRef;
  edition: BibleEditionId;
}

export interface AlarmRecitalRequest extends SettlementRequestBase {
  activityType: "alarm_recital";
  occurrence: {
    occurrenceId: AlarmOccurrenceId;
    alarmId: AlarmId;
    /** Required for `scheduled`; the server recomputes the UUIDv5 to check the id. Null for `test`. */
    scheduledForUtc: ScheduledForUtc | null;
    kind: AlarmOccurrenceKind;
    snoozeCount: number;
  };
  mode: "memory" | "declare" | "normal";
  outcome: AlarmOutcome;
  scripture: AlarmScripture | null;
  evidence: RecitalEvidence;
}

export interface LessonRequest extends SettlementRequestBase {
  activityType: "lesson";
  passagePath: PassagePath;
  contentVersionRef: ContentVersionRef;
  edition: BibleEditionId;
  completed: boolean;
  exercisesCompleted: number;
  exercisesTotal: number;
  hintsUsed: number;
  /** Best unaided recall score in this lesson, 0..1, or null if the lesson had no unaided step. */
  unaidedRecallScore: number | null;
}

export interface ReviewRequest extends SettlementRequestBase {
  activityType: "review";
  passagePath: PassagePath;
  contentVersionRef: ContentVersionRef;
  edition: BibleEditionId;
  /** Whether the scheduler had this review due today (only scheduled reviews earn the review reward). */
  wasScheduled: boolean;
  completed: boolean;
  recallScore: number | null;
  passed: boolean;
  hintsUsed: number;
}

export interface ConfessionRequest extends SettlementRequestBase {
  activityType: "confession";
  passagePath: PassagePath;
  contentVersionRef: ContentVersionRef;
  locale: string;
  /** How the user completed it. Never scored (design question 8): spoken, silent and read all count. */
  mode: "spoken" | "silent" | "read";
  completed: boolean;
}

export interface AdventureStepRequest extends SettlementRequestBase {
  activityType: "adventure_step";
  /** One adventure run, UUIDv4 created on the device when the user starts it. Shape owned by A4 (G2). */
  adventureRunId: string;
  step: "start" | "claim";
  /** `intro` is the onboarding adventure: free and once per user. */
  adventureKind: "intro" | "standard";
  /**
   * Added in 1.1.0 (flight contract). `start` only: the destination the user
   * picked. Omitted or null: the server chooses (a due milestone's region,
   * else the most recently unlocked region).
   */
  regionKey?: RegionKey | null;
  /** Added in 1.1.0. `claim` only: the story choice (P1). Omitted or null in Release 1. */
  choiceId?: string | null;
}

export type SettlementRequest =
  | AlarmRecitalRequest
  | LessonRequest
  | ReviewRequest
  | ConfessionRequest
  | AdventureStepRequest;

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

/** Why a settled activity earned nothing. Recorded-only activities still appear in history and stats. */
export const NOT_REWARDED_REASONS = [
  "test_alarm",
  "normal_alarm",
  "outcome_not_qualifying",
  "daily_cap_reached",
  "already_rewarded_occurrence",
  /** Alarm recital completed more than ALARM_COMPLETION_WINDOW_MS after the scheduled time. */
  "outside_alarm_window",
  "outside_offline_window",
  "not_completed",
  "not_scheduled_review",
] as const;
export type NotRewardedReason = (typeof NOT_REWARDED_REASONS)[number];

export const BONUS_KINDS = ["verse_mastered", "retention_confirmed", "pathway_completed"] as const;
export type BonusKind = (typeof BONUS_KINDS)[number];

export interface RewardLine {
  source: ActivityType | BonusKind;
  xp: number;
  /** Positive when earned, negative when spent (adventure start). */
  energy: number;
}

export const MILESTONE_KINDS = [
  "streak_milestone",
  "verse_mastered",
  "retention_confirmed",
  "unit_completed",
  "pathway_completed",
  "level_up",
  "growth_stage_up",
  /** Added in 1.2.0: a story milestone (flight contract); `value` is its key, e.g. `intro_claimed`. */
  "story_milestone",
  /**
   * Added in 1.8.0 (D-031): a Journey milestone reached by Scripture-active days; `value` is its key
   * (`signs_of_hope`…). Awarded once per user and milestone, reward recorded before any screen shows it.
   */
  "journey_milestone",
] as const;
export type MilestoneKind = (typeof MILESTONE_KINDS)[number];

export interface Milestone {
  kind: MilestoneKind;
  /** The streak length, the new level, the passage path, the unit path or the growth stage. */
  value: number | string;
}

export interface Balances {
  /** Lifetime XP, never spent. */
  xpTotal: number;
  level: number;
  /** Capped readiness for adventures. */
  energy: number;
  energyCap: number;
}

export interface SettledResponse {
  status: "settled";
  activitySessionId: ActivitySessionId;
  /** True when this session was already settled and the stored award is returned again. */
  replayed: boolean;
  /** The local date the activity counts for, `YYYY-MM-DD`, fixed at first settlement. */
  localDate: string;
  /** The time zone used to attribute `localDate`. */
  timeZone: IanaTimeZone;
  rewarded: boolean;
  notRewardedReason: NotRewardedReason | null;
  /** What this session earned, as first settled. Empty when not rewarded. */
  award: RewardLine[];
  /** Milestones first reached by this session. Empty on a replay. */
  milestones: Milestone[];
  /** Current values at response time (not as of the first settlement). */
  balances: Balances;
  streak: StreakState;
  companion: {
    /** Cumulative distinct Scripture-active local days. */
    activeDaysTotal: number;
    /** 0..3, from the companion contract's thresholds. */
    growthStage: number;
  };
  /** When this session was first settled (unchanged on a replay). */
  settledAtUtc: UtcInstant;
  /**
   * Added in 1.3.0. The server clock when this response was built (a replay gets the
   * current time). The client compares it with flight `returnsAtUtc` and similar server
   * times instead of trusting the device clock.
   */
  serverNowUtc: UtcInstant;
  /** Added in 1.2.0. Present on `settle_adventure_step` responses only (flight contract). */
  adventure?: AdventureStepResult;
}

export const SETTLEMENT_ERROR_CODES = [
  "not_authenticated",
  "schema_unsupported",
  "invalid_request",
  "invalid_id",
  "unknown_content",
  /** The session id was settled before with a different body, or by a different user. */
  "session_conflict",
  /** A scheduled occurrence id that doesn't match uuidv5(alarmId, scheduledForUtc). */
  "occurrence_mismatch",
  /** Completion time is in the future even after skew correction. */
  "future_timestamp",
  /** Adventure: not enough energy, another adventure running, or claim before it is ready. */
  "not_eligible",
  "server_error",
] as const;
export type SettlementErrorCode = (typeof SETTLEMENT_ERROR_CODES)[number];

/** Errors the client retries later with the same body. Everything else is final for that body. */
export const RETRYABLE_ERROR_CODES = ["not_authenticated", "server_error"] as const satisfies readonly SettlementErrorCode[];

export interface RejectedResponse {
  status: "rejected";
  activitySessionId: ActivitySessionId;
  error: SettlementErrorCode;
  retryable: boolean;
  /** Added in 1.2.0. With `not_eligible` from `settle_adventure_step`: which flight rule refused it. */
  notEligibleReason?: FlightNotEligibleReason;
}

export type SettlementResponse = SettledResponse | RejectedResponse;

/** What the client shows while a request is queued or in flight: never a local guess at XP or streak (rule 6). */
export interface PendingSettlement {
  status: "pending";
  activitySessionId: ActivitySessionId;
  activityType: ActivityType;
  queuedAtUtc: UtcInstant;
  attempts: number;
}

// ---------------------------------------------------------------------------
// Provisional reward rules (server config table `reward_rules`; values from the playbook)
// ---------------------------------------------------------------------------

/** Base reward per qualifying activity. At most one per type per local day (DAILY_REWARD_CAPS). */
export const BASE_REWARDS = {
  alarm_recital: { xp: 20, energy: 20 },
  lesson: { xp: 30, energy: 20 },
  confession: { xp: 25, energy: 20 },
  review: { xp: 15, energy: 15 },
  adventure_step: { xp: 0, energy: 0 },
} as const satisfies Record<ActivityType, { xp: number; energy: number }>;

/** Unique per user and subject (passage path, or pathway). */
export const BONUS_REWARDS = {
  verse_mastered: { xp: 40, energy: 0 },
  retention_confirmed: { xp: 25, energy: 0 },
  pathway_completed: { xp: 150, energy: 0 },
} as const satisfies Record<BonusKind, { xp: number; energy: number }>;

/** Rewarded settlements per activity type per local day. Extra activity is recorded and still counts for learning and the streak. */
export const DAILY_REWARD_CAPS = {
  alarm_recital: 1,
  lesson: 1,
  confession: 1,
  review: 1,
  adventure_step: 1,
} as const satisfies Record<ActivityType, number>;

export const ENERGY_CAP = 60;
/** Energy a standard adventure costs to start. The intro adventure is free. */
export const STANDARD_ADVENTURE_ENERGY_COST = 60;

/**
 * Cumulative XP needed for a level (playbook anchors). Levels between anchors
 * are provisional: linear between the two anchors, rounded down to 50.
 */
export const XP_LEVEL_ANCHORS: readonly (readonly [level: number, xp: number])[] = [
  [1, 0], [2, 100], [3, 250], [4, 450], [5, 700], [6, 1000], [7, 1400], [8, 1900], [9, 2500], [10, 3200],
  [15, 8000], [20, 15000], [30, 35000], [50, 100000],
];

/** Settlements may arrive this late (by corrected completion time) and still earn rewards and streak credit. */
export const OFFLINE_REWARD_WINDOW_DAYS = 14;
/** Device clocks within this of the server clock are trusted as-is. */
export const CLOCK_SKEW_TOLERANCE_MS = 5 * 60 * 1000;
/** An alarm recital must complete within this long after its scheduled time to be rewarded. */
export const ALARM_COMPLETION_WINDOW_MS = 4 * 60 * 60 * 1000;

/** XP needed for `level` (provisional between anchors). */
export function xpForLevel(level: number): number {
  if (level <= 1) return 0;
  for (let i = 1; i < XP_LEVEL_ANCHORS.length; i += 1) {
    const [loLevel, loXp] = XP_LEVEL_ANCHORS[i - 1];
    const [hiLevel, hiXp] = XP_LEVEL_ANCHORS[i];
    if (level <= hiLevel) {
      const exact = loXp + ((hiXp - loXp) * (level - loLevel)) / (hiLevel - loLevel);
      return level === hiLevel ? hiXp : Math.floor(exact / 50) * 50;
    }
  }
  return XP_LEVEL_ANCHORS[XP_LEVEL_ANCHORS.length - 1][1];
}

/** The level for a lifetime XP total. Capped at the last anchor's level. */
export function levelForXp(xpTotal: number): number {
  const maxLevel = XP_LEVEL_ANCHORS[XP_LEVEL_ANCHORS.length - 1][0];
  let level = 1;
  while (level < maxLevel && xpTotal >= xpForLevel(level + 1)) level += 1;
  return level;
}

// ---------------------------------------------------------------------------
// Home state (added in 1.3.0): one read for Home and the flight chip
// ---------------------------------------------------------------------------

export const HOME_FUNCTIONS = {
  /** No arguments -> HomeState. Read-only; signed-in users only. */
  getHomeState: "get_home_state",
  /** Added in 1.9.0. SetWeeklyVerseGoalRequest -> SetWeeklyVerseGoalResponse. The only way to change the goal. */
  setWeeklyVerseGoal: "set_weekly_verse_goal",
} as const;

/** Added in 1.9.0. Passages a person may choose to master in a week. */
export const WEEKLY_VERSE_GOALS = [1, 3, 5, 7] as const;
export type WeeklyVerseGoal = (typeof WEEKLY_VERSE_GOALS)[number];

/** Added in 1.9.0. The weekly goal and this week's progress. Weeks run Monday to Sunday, in local dates. */
export interface WeeklyGoal {
  /** The user's choice, or null when they haven't chosen one. Never assume a default. */
  goal: WeeklyVerseGoal | null;
  /**
   * Passages FIRST mastered this week: the `verse_mastered` bonus, recorded once per user and
   * passage. A passage of several verses counts as one. Weak recalls never lower it, relearning
   * never adds to it, and it may be higher than `goal`.
   */
  masteredThisWeek: number;
  /** The Monday this week starts on, `YYYY-MM-DD`, in the user's time zone. */
  weekStart: string;
}

export interface SetWeeklyVerseGoalRequest {
  goal: WeeklyVerseGoal;
}

export type SetWeeklyVerseGoalResponse =
  | { status: "saved"; weeklyGoal: WeeklyGoal }
  | { status: "rejected"; error: "invalid_goal" | "not_authenticated" };

/**
 * Everything Home needs to render without a local guess (rule 6), with the server clock so
 * the client can tell "in flight" from "back" without trusting the device clock.
 */
export interface HomeState {
  /** The server clock when this state was read. */
  serverNowUtc: UtcInstant;
  balances: Balances;
  streak: StreakState;
  /** The unclaimed flight, if any (at most one: flight contract §5.3). Null when none is active. */
  activeRun: FlightRun | null;
  /** The active run's state by the server clock: `in_progress` until `returnsAtUtc`, then `ready`. */
  activeRunState: "in_progress" | "ready" | null;
  /**
   * Added in 1.4.0. The server's own dry run of the flight start rules (flight contract §5.3)
   * for the next flight: the intro until it is claimed, then a standard flight. `ok: false`
   * carries the first rule that failed, so the client never re-implements them.
   */
  nextStart: { ok: true; kind: FlightKind } | { ok: false; reason: FlightNotEligibleReason };
  story: {
    claimedMilestones: StoryMilestone[];
    /** Released regions open to this user, in region order. */
    unlockedRegions: RegionKey[];
    completedStandardFlights: number;
  };
  /**
   * Added in 1.7.0. Today's Scripture pillars, for Home's goal rings: whether the user has a
   * settled activity on `localDate` (= `streak.asOfLocalDate`) that counted toward the streak
   * (streak contract, "counts"). wake = an alarm recital, memorize = a lesson or review,
   * confess = a confession. Test alarms, failed or missed recitals, safe stops and uncompleted
   * sessions never count; a capped activity still does.
   */
  today: {
    localDate: string;
    wake: boolean;
    memorize: boolean;
    confess: boolean;
  };
  /**
   * Added in 1.8.0 (D-031). The next Journey milestone by Scripture-active days: `daysDone` of
   * `daysRequired` for this step (not the running total). When every released milestone is reached,
   * `milestone` is null and `allReached` true.
   */
  journey: JourneySummary;
  /**
   * Added in 1.9.0 (migration 028). Optional: a server without the migration doesn't send it, and
   * the client then hides the weekly goal instead of guessing.
   */
  weeklyGoal?: WeeklyGoal;
}

// ---------------------------------------------------------------------------
// Journey (added in 1.8.0, D-031): chapters and milestones by Scripture-active days
// ---------------------------------------------------------------------------

export const JOURNEY_FUNCTIONS = {
  /** No arguments -> JourneyState. Read-only; signed-in users only. */
  getJourney: "get_journey",
} as const;

export interface JourneySummary {
  /** The chapter (story region) of the next milestone, or null when all are reached. */
  chapter: RegionKey | null;
  milestone: string | null;
  /** i18n key of the milestone's title. */
  titleKey: string | null;
  daysDone: number;
  daysRequired: number;
  allReached: boolean;
}

/**
 * `locked_release`: the chapter isn't in this release (Journey shows it as coming soon).
 * `current`: holds the next milestone. `completed`: every released milestone in it is reached.
 */
export type JourneyChapterState = "completed" | "current" | "upcoming" | "locked_release";

export interface JourneyMilestone {
  milestone: string;
  position: number;
  titleKey: string;
  /** In this release (story_releases); unreleased milestones never progress. */
  released: boolean;
  /** This step's own days (cumulative thresholds are the sums, in order). */
  daysRequired: number;
  /** Days counted toward this step, 0..daysRequired; daysRequired once reached. */
  daysDone: number;
  reachedAtUtc: UtcInstant | null;
  /** The collectible granted with it (`collectible.leaf`…), or null. */
  rewardItemId: string | null;
  /** A story shown at the celebration, when one is written; null for now. */
  storyTemplateId: string | null;
}

export interface JourneyChapter {
  regionKey: RegionKey;
  position: number;
  release: "R1" | "P1" | "P2";
  titleKey: string;
  sceneAssetId: string;
  state: JourneyChapterState;
  milestones: JourneyMilestone[];
}

/**
 * Chapters in story order. Progress counts Scripture-active days (the streak's own qualifying
 * days), cumulative and all time; missed days never take progress away. No energy, no timers.
 */
export interface JourneyState {
  /** Scripture-active days, all time. */
  activeDaysTotal: number;
  /** The next milestone to reach, or null when all released ones are reached. */
  current: string | null;
  chapters: JourneyChapter[];
  serverNowUtc: UtcInstant;
}

// ---------------------------------------------------------------------------
// Learning history (added in 1.6.0): the settled recall activities progress is rebuilt from
// ---------------------------------------------------------------------------

export const LEARNING_FUNCTIONS = {
  /** LearningHistoryRequest -> LearningHistoryPage. Read-only; signed-in users only. */
  getLearningHistory: "get_learning_history",
} as const;

/** The most entries one page returns. */
export const LEARNING_HISTORY_PAGE_MAX = 500;

export interface LearningHistoryRequest {
  /** 1..500; default 500. */
  limit?: number;
  /** `nextCursor` from the previous page; omit or null for the first page. Opaque. */
  after?: string | null;
}

interface LearningHistoryBase {
  activitySessionId: ActivitySessionId;
  /** The settled local date (`SettledResponse.localDate`). */
  localDate: string;
}

/**
 * One settled lesson, review or alarm recital of a content passage, projected to exactly the
 * fields recallAttemptFromRequest reads (lib/learn/scheduler.ts). Identifiers, flags and scores
 * only: never text (rule 7).
 */
export type LearningHistoryEntry =
  | (LearningHistoryBase & Pick<LessonRequest, "activityType" | "passagePath" | "edition" | "completed" | "unaidedRecallScore">)
  | (LearningHistoryBase & Pick<ReviewRequest, "activityType" | "passagePath" | "edition" | "completed" | "recallScore" | "passed">)
  | (LearningHistoryBase & {
      activityType: "alarm_recital";
      occurrence: Pick<AlarmRecitalRequest["occurrence"], "kind">;
      mode: AlarmRecitalRequest["mode"];
      outcome: AlarmOutcome;
      scripture: Pick<AlarmScripture, "passagePath" | "edition">;
      evidence: Pick<RecitalEvidence, "method" | "score" | "hintsUsed">;
    });

/**
 * Oldest first (by settled completion time, then session id). Page until `nextCursor` is null.
 * A server-side progress table can later serve the same shape without changing the client.
 */
export interface LearningHistoryPage {
  entries: LearningHistoryEntry[];
  nextCursor: string | null;
  serverNowUtc: UtcInstant;
}

// ---------------------------------------------------------------------------
// Companion record: the server side of docs/contracts/companion-rive.md §6
// ---------------------------------------------------------------------------

/** RPCs for the user's one companion. Settlement is still the only writer of growth. */
export const COMPANION_FUNCTIONS = {
  /** SetCompanionNameRequest -> SetCompanionNameResponse. Creates the companion on first call (adoption). */
  setCompanionName: "set_companion_name",
  /** No arguments -> CompanionRecord | null. Read-only. */
  getCompanion: "get_companion",
} as const;

export interface SetCompanionNameRequest {
  /** Already normalized on the device by COMPANION_NAME's steps; the server normalizes and checks again. */
  name: string;
  /** Device clock when the user chose the name (a pending name may be written much later). */
  chosenAtUtc: UtcInstant;
}

export type SetCompanionNameResponse =
  | { status: "saved"; companion: CompanionRecord }
  | { status: "rejected"; error: CompanionNameError | "not_authenticated" };

/** Growth stage from cumulative Scripture-active days (thresholds from the companion contract). Never decreases. */
export const COMPANION_GROWTH_STAGE_MIN_ACTIVE_DAYS = [0, 7, 30, 90] as const;
