/**
 * The alarm recital after the alarm has stopped (BW-G2-08): scoring with the word-order-aware
 * scorer (lib/learn/recital.ts) and the settlement body. Replaces utils/verseMatch.ts and its single
 * 0.70 threshold. Pure, so the tests run it in Node.
 *
 * Never on the stop path. The ringing screen silences the alarm before the recital begins (D-003:
 * the recital is rewarded, never enforced; D-024 keeps the sound only through wake-up checks), and
 * nothing in the stop path imports this module (checked in alarmRecital.test.mjs).
 */
import type { ScoringRules } from "./contracts/content-schema.ts";
import { NORMALIZATION_STEPS } from "./contracts/content-schema.ts";
import { SCHEDULED_FOR_UTC_PATTERN, UUID_PATTERN } from "./contracts/ids.ts";
import type { AlarmOutcome, AlarmRecitalRequest } from "./contracts/reward-settlement.ts";
import {
  alarmOutcomeFor,
  recitalEvidence,
  scoreRecital,
  type RecitalMethod,
  type RecitalMode,
  type RecitalScore,
} from "./learn/recital.ts";

export type AlarmVerseMode = "memory" | "declare";

/**
 * Scoring rules for an alarm's verse. Legacy alarms carry their verse as free text in the user's
 * chosen translation, not a content passage, so they get the contract's normalization and the
 * built-in English forms, with no edition-specific equivalences.
 */
export const ALARM_SCORING_RULES: ScoringRules = {
  edition: "engwebp" as ScoringRules["edition"],
  normalization: [...NORMALIZATION_STEPS],
  equivalences: [],
};

/**
 * Memory mode is an unaided recital (`alarm_memory`, pass mark 0.85, one slip allowed on short
 * verses). Declare mode reads the verse aloud with the text on screen, so it uses the practice mark
 * (0.7): it checks the verse was read, not remembered.
 */
export function alarmRecitalMode(verseMode: AlarmVerseMode): RecitalMode {
  return verseMode === "declare" ? "practice" : "alarm_memory";
}

export function scoreAlarmRecital(verseText: string, attempt: string, verseMode: AlarmVerseMode, method: RecitalMethod): RecitalScore {
  return scoreRecital(verseText, attempt, {
    mode: alarmRecitalMode(verseMode),
    method,
    rules: ALARM_SCORING_RULES,
    locale: "en",
  });
}

/**
 * The outcome one scored attempt settles as: memory mode passes or fails; declare mode is
 * `declared` once read through. Null when nothing was heard (not an attempt) or a declare read
 * fell short (the user tries again; nothing to record yet).
 */
export function alarmAttemptOutcome(verseMode: AlarmVerseMode, result: RecitalScore): AlarmOutcome | null {
  if (verseMode === "declare") return result.passed ? "declared" : null;
  return alarmOutcomeFor(result);
}

/** The ring as the ringing screen knows it (route params from the native alarm). */
export interface RingParams {
  alarmId?: string;
  occurrenceId?: string;
  scheduledForUtc?: string;
  isTest?: string;
  snoozeCount?: string;
}

export type AlarmOccurrence = AlarmRecitalRequest["occurrence"];

/**
 * The occurrence to settle against, or null when the ring didn't carry one (a legacy notification
 * with only an alarm id). A scheduled occurrence must have a valid `scheduledForUtc` and the id the
 * IDs contract derives from it (`deriveId`, features/alarm occurrenceIdFor), or the server would
 * reject it; then it's null too, and the recital is simply not settled.
 */
export function occurrenceFromRing(
  params: RingParams,
  deriveId: (alarmId: string, scheduledForUtc: string) => string,
): AlarmOccurrence | null {
  const alarmId = params.alarmId?.toLowerCase();
  const occurrenceId = params.occurrenceId?.toLowerCase();
  if (!alarmId || !occurrenceId || !UUID_PATTERN.test(alarmId) || !UUID_PATTERN.test(occurrenceId)) return null;
  const snooze = Number(params.snoozeCount ?? "0");
  const snoozeCount = Number.isInteger(snooze) && snooze >= 0 ? snooze : 0;
  if (params.isTest === "true") {
    return { occurrenceId, alarmId, scheduledForUtc: null, kind: "test", snoozeCount } as AlarmOccurrence;
  }
  const scheduledForUtc = params.scheduledForUtc;
  if (!scheduledForUtc || !SCHEDULED_FOR_UTC_PATTERN.test(scheduledForUtc)) return null;
  if (deriveId(alarmId, scheduledForUtc).toLowerCase() !== occurrenceId) return null;
  return { occurrenceId, alarmId, scheduledForUtc, kind: "scheduled", snoozeCount } as AlarmOccurrence;
}

export type AlarmRecitalBodyFields = Pick<
  AlarmRecitalRequest,
  "activitySessionId" | "startedAtUtc" | "completedAtUtc" | "occurrence" | "mode" | "outcome" | "scripture" | "evidence"
>;

/**
 * One scored attempt as an alarm recital settlement. Scores only (rule 7): never the transcript or
 * what was typed.
 *
 * `scripture` is the content passage when the alarm's verse is one (D-043), so an unaided recital of
 * 90% or more counts as a mastery day and one due review. A failed try is settled without it: each
 * try settles on its own, and half-awake misses must not set a review back, twice for two misses.
 */
export function alarmRecitalBody(input: {
  occurrence: AlarmOccurrence;
  verseMode: AlarmVerseMode;
  outcome: AlarmOutcome;
  /** The passage recited, or null when the verse isn't in the content. */
  scripture: AlarmRecitalRequest["scripture"];
  result: RecitalScore;
  attempt: number;
  scoredOffline: boolean;
  activitySessionId: string;
  startedAtUtc: string;
  completedAtUtc: string;
}): AlarmRecitalBodyFields {
  return {
    activitySessionId: input.activitySessionId as AlarmRecitalRequest["activitySessionId"],
    startedAtUtc: input.startedAtUtc as AlarmRecitalRequest["startedAtUtc"],
    completedAtUtc: input.completedAtUtc as AlarmRecitalRequest["completedAtUtc"],
    occurrence: input.occurrence,
    mode: input.verseMode,
    outcome: input.outcome,
    scripture: input.outcome === "recited_failed" ? null : input.scripture,
    evidence: recitalEvidence(input.result, { attempts: input.attempt, hintsUsed: 0, scoredOffline: input.scoredOffline }),
  };
}
