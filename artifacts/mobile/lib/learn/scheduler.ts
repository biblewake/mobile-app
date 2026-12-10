/**
 * Recall, mastery and review scheduler (BW-G2-05): a simple deterministic adaptive scheduler,
 * from the playbook's "Recall, mastery & review scheduler" (PROPOSED values, tune with use).
 *
 * Progress is per user + passage + edition: a different translation starts its own progress, so a
 * translation change never carries exact-word mastery over. Every change goes through
 * `applyAttempt`, which is idempotent on the activity session id: replaying a completion never
 * advances the schedule twice.
 *
 * Status (playbook):
 * - `new`: no learning evidence
 * - `learning`: the introductory lesson is complete
 * - `practicing`: at least one unaided recall attempt
 * - `memorized`: two successful unaided recalls on distinct local days
 * - `retained`: memorized, then a successful unaided recall 14+ days after the one before it
 * Review due is a separate flag (`isDue`). Milestones, once reached, are never taken away.
 *
 * The client uses this to plan the day, pick the alarm's verse and show the library. Rewards and
 * the `verse_mastered` / `retention_confirmed` bonuses are settled by the server (rule 6), which
 * must apply the same rules (`MASTERY_RULES`).
 */
import type { PassagePath } from "../contracts/ids.ts";
import { bandFor, type ScoreBand } from "./recital.ts";

/** Days between reviews after each successful step: 1, 3, 7, 14, 30, then longer. */
export const REVIEW_INTERVALS_DAYS = [1, 3, 7, 14, 30, 60, 120, 180] as const;

export const MASTERY_RULES = {
  /** Successful unaided recalls on distinct local days for `memorized`. */
  memorizedDistinctDays: 2,
  /** Days from the preceding successful recall to a successful one for `retained`. */
  retentionGapDays: 14,
  /** A recall at or above this is a success that lengthens the interval. */
  successScore: 0.9,
  /** Below this, the interval resets to the first step (guided relearning). */
  relearnBelow: 0.7,
} as const;

/** Session ids remembered for replay protection. Older ones are pruned. */
export const APPLIED_SESSION_MEMORY = 200;

export type PassageStatus = "new" | "learning" | "practicing" | "memorized" | "retained";

/** A local calendar date, `YYYY-MM-DD`, in the user's time zone at the time of the activity. */
export type LocalDate = string;

export interface PassageProgress {
  passagePath: PassagePath;
  edition: string;
  /** The day the first lesson was completed. */
  learnedOn: LocalDate | null;
  /** Distinct local days with a successful unaided recall, ascending. */
  successDays: LocalDate[];
  unaidedAttempts: number;
  /** Day of the most recent attempt that moved the schedule. */
  lastScheduledOn: LocalDate | null;
  lastScore: number | null;
  lastBand: ScoreBand | null;
  /** Index into REVIEW_INTERVALS_DAYS. */
  step: number;
  dueOn: LocalDate | null;
  masteredOn: LocalDate | null;
  retainedOn: LocalDate | null;
  /** Times a recall fell below the relearn line after an earlier success (forgetting). */
  lapses: number;
  appliedSessions: string[];
}

export function progressKey(passagePath: string, edition: string): string {
  return `${passagePath}@${edition}`;
}

export function emptyProgress(passagePath: PassagePath, edition: string): PassageProgress {
  return {
    passagePath,
    edition,
    learnedOn: null,
    successDays: [],
    unaidedAttempts: 0,
    lastScheduledOn: null,
    lastScore: null,
    lastBand: null,
    step: 0,
    dueOn: null,
    masteredOn: null,
    retainedOn: null,
    lapses: 0,
    appliedSessions: [],
  };
}

/**
 * One finished activity on a passage.
 * - `lesson`: a completed lesson; `score` is its unaided recall score (null if none)
 * - `review`: a review; `score` is the recall score
 * - `alarm_memory`: a memory-mode alarm recital (unaided)
 * - `alarm_declare`: a declare-mode alarm (text visible): exposure only, never mastery
 * - `practice`: hinted practice outside a lesson: never mastery
 */
export interface RecallAttempt {
  activitySessionId: string;
  source: "lesson" | "review" | "alarm_memory" | "alarm_declare" | "practice";
  localDate: LocalDate;
  edition: string;
  completed: boolean;
  score: number | null;
  /** The mode's own pass decision (recital.ts). */
  passed: boolean;
  hintsUsed: number;
}

export type Milestone = "verse_mastered" | "retention_confirmed";

export interface ApplyResult {
  progress: PassageProgress;
  /** False for a replay or an attempt that changes nothing. */
  changed: boolean;
  /** Milestones this attempt reached (for the celebration; the server pays the bonus). */
  milestones: Milestone[];
}

// ---------------------------------------------------------------------------
// Dates

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function dayNumber(date: LocalDate): number {
  if (!DATE_RE.test(date)) throw new Error(`not a local date: ${date}`);
  return Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return new Date((dayNumber(date) + days) * 86_400_000).toISOString().slice(0, 10);
}

export function daysBetween(from: LocalDate, to: LocalDate): number {
  return dayNumber(to) - dayNumber(from);
}

// ---------------------------------------------------------------------------
// Status

export function passageStatus(p: PassageProgress): PassageStatus {
  if (p.retainedOn) return "retained";
  if (p.masteredOn) return "memorized";
  if (p.unaidedAttempts > 0) return "practicing";
  if (p.learnedOn) return "learning";
  return "new";
}

export function isDue(p: PassageProgress, today: LocalDate): boolean {
  return p.dueOn !== null && daysBetween(p.dueOn, today) >= 0;
}

/** Days past the due date; 0 on the due day, negative before it, null when nothing is scheduled. */
export function overdueDays(p: PassageProgress, today: LocalDate): number | null {
  return p.dueOn === null ? null : daysBetween(p.dueOn, today);
}

/** True when an attempt is unaided recall evidence. */
export function isUnaided(a: RecallAttempt): boolean {
  if (a.source === "alarm_declare" || a.source === "practice") return false;
  return a.completed && a.score !== null && a.hintsUsed === 0;
}

// ---------------------------------------------------------------------------
// Applying attempts

/**
 * Applies one finished activity. Pure: returns a new progress object.
 *
 * Schedule: a completed lesson schedules the first review for the next day. Each unaided recall on
 * or after the due day then moves the step: a success (score ≥ 0.9 and passed) goes one step up,
 * a partial (0.7–0.9, or below the mode's pass mark) goes one step down, and a failure (< 0.7)
 * goes back to the first step. A success before the due day keeps the schedule (no cramming), and
 * a weaker early recall still shortens it.
 *
 * Late offline attempts: an attempt dated before the last scheduling day still counts toward
 * mastery evidence, but doesn't move the schedule backwards.
 */
export function applyAttempt(progress: PassageProgress, attempt: RecallAttempt): ApplyResult {
  if (attempt.edition !== progress.edition) throw new Error("attempt edition does not match progress edition");
  if (progress.appliedSessions.includes(attempt.activitySessionId)) return { progress, changed: false, milestones: [] };
  dayNumber(attempt.localDate);

  const p: PassageProgress = { ...progress, successDays: [...progress.successDays], appliedSessions: [...progress.appliedSessions] };
  p.appliedSessions.push(attempt.activitySessionId);
  if (p.appliedSessions.length > APPLIED_SESSION_MEMORY) p.appliedSessions.splice(0, p.appliedSessions.length - APPLIED_SESSION_MEMORY);
  const milestones: Milestone[] = [];

  if (attempt.source === "lesson" && attempt.completed && !p.learnedOn) {
    p.learnedOn = attempt.localDate;
    p.step = 0;
    p.dueOn = addDays(attempt.localDate, REVIEW_INTERVALS_DAYS[0]);
    p.lastScheduledOn = attempt.localDate;
  }

  if (!isUnaided(attempt)) return { progress: p, changed: true, milestones };

  const score = attempt.score as number;
  const success = attempt.passed && score >= MASTERY_RULES.successScore;
  const hadSuccess = p.successDays.length > 0;
  p.unaidedAttempts += 1;
  const late = p.lastScheduledOn !== null && daysBetween(p.lastScheduledOn, attempt.localDate) < 0;
  if (!late) {
    p.lastScore = score;
    p.lastBand = bandFor(score);
  }

  if (success) {
    const previous = [...p.successDays].filter((d) => daysBetween(d, attempt.localDate) > 0).pop() ?? null;
    if (!p.successDays.includes(attempt.localDate)) {
      p.successDays.push(attempt.localDate);
      p.successDays.sort();
    }
    if (!p.masteredOn && p.successDays.length >= MASTERY_RULES.memorizedDistinctDays) {
      p.masteredOn = attempt.localDate;
      milestones.push("verse_mastered");
    } else if (
      p.masteredOn &&
      !p.retainedOn &&
      previous !== null &&
      daysBetween(p.masteredOn, attempt.localDate) > 0 &&
      daysBetween(previous, attempt.localDate) >= MASTERY_RULES.retentionGapDays
    ) {
      p.retainedOn = attempt.localDate;
      milestones.push("retention_confirmed");
    }
  }

  if (late) return { progress: p, changed: true, milestones };

  const due = p.dueOn === null || daysBetween(p.dueOn, attempt.localDate) >= 0;
  if (success) {
    if (due) p.step = Math.min(p.step + (p.dueOn === null ? 0 : 1), REVIEW_INTERVALS_DAYS.length - 1);
  } else if (score < MASTERY_RULES.relearnBelow) {
    p.step = 0;
    if (hadSuccess) p.lapses += 1;
  } else {
    p.step = Math.max(0, p.step - 1);
  }
  if (success && !due) {
    // Early success: keep the existing due date.
  } else {
    p.dueOn = addDays(attempt.localDate, REVIEW_INTERVALS_DAYS[p.step]);
    p.lastScheduledOn = attempt.localDate;
  }
  return { progress: p, changed: true, milestones };
}

// ---------------------------------------------------------------------------
// Planning

export interface Assignment {
  /** Stable for the same passage, edition, day and kind: `<kind>:<passagePath>@<edition>:<date>`. */
  id: string;
  kind: "lesson" | "review";
  passagePath: PassagePath;
  edition: string;
  reason: "overdue" | "due" | "new" | "continue";
  /** The due date for reviews; the plan day for lessons. */
  dueOn: LocalDate;
  difficulty: number | null;
}

export interface DayPlanInput {
  /** Progress for the edition being planned. Missing passages count as `new`. */
  progress: readonly PassageProgress[];
  /** The active pathway's passages in teaching order. */
  passageOrder: readonly PassagePath[];
  edition: string;
  today: LocalDate;
  /** Passage difficulty (1–5) by path, from the content bundle. */
  difficulty?: Readonly<Record<string, number>>;
  /** Daily doses (playbook: cap new material and due reviews). */
  maxReviews?: number;
  maxNewLessons?: number;
}

export interface DayPlan {
  reviews: Assignment[];
  /** The next lesson, or null when everything is learned or reviews are piling up. */
  lesson: Assignment | null;
  /** Due reviews left for another day by the cap. */
  deferredReviews: number;
}

export const DEFAULT_MAX_REVIEWS = 5;
/** With this many reviews due, no new lesson is suggested until they're done. */
export const HOLD_NEW_AT_DUE = 8;

function assignmentId(kind: Assignment["kind"], path: string, edition: string, date: LocalDate): string {
  return `${kind}:${path}@${edition}:${date}`;
}

/**
 * Today's plan: due reviews (oldest due first, then easier first, then teaching order), capped,
 * and the next lesson in teaching order. Deterministic for unchanged input.
 */
export function planDay(input: DayPlanInput): DayPlan {
  const maxReviews = input.maxReviews ?? DEFAULT_MAX_REVIEWS;
  const maxNew = input.maxNewLessons ?? 1;
  const byPath = new Map(input.progress.filter((p) => p.edition === input.edition).map((p) => [p.passagePath, p]));
  const order = new Map(input.passageOrder.map((path, i) => [path, i]));
  const difficulty = (path: string) => input.difficulty?.[path] ?? null;

  const due = [...byPath.values()]
    .filter((p) => isDue(p, input.today))
    .sort(
      (a, b) =>
        daysBetween(b.dueOn as string, a.dueOn as string) ||
        (difficulty(a.passagePath) ?? 3) - (difficulty(b.passagePath) ?? 3) ||
        (order.get(a.passagePath) ?? Infinity) - (order.get(b.passagePath) ?? Infinity) ||
        a.passagePath.localeCompare(b.passagePath),
    );
  const reviews = due.slice(0, maxReviews).map<Assignment>((p) => ({
    id: assignmentId("review", p.passagePath, input.edition, input.today),
    kind: "review",
    passagePath: p.passagePath,
    edition: input.edition,
    reason: daysBetween(p.dueOn as string, input.today) > 0 ? "overdue" : "due",
    dueOn: p.dueOn as string,
    difficulty: difficulty(p.passagePath),
  }));

  let lesson: Assignment | null = null;
  if (maxNew > 0 && due.length < HOLD_NEW_AT_DUE) {
    const next = input.passageOrder.find((path) => !byPath.get(path)?.learnedOn);
    if (next) {
      const started = (byPath.get(next)?.appliedSessions.length ?? 0) > 0;
      lesson = {
        id: assignmentId("lesson", next, input.edition, input.today),
        kind: "lesson",
        passagePath: next,
        edition: input.edition,
        reason: started ? "continue" : "new",
        dueOn: input.today,
        difficulty: difficulty(next),
      };
    }
  }
  return { reviews, lesson, deferredReviews: Math.max(0, due.length - reviews.length) };
}

export interface AlarmPick {
  passagePath: PassagePath;
  edition: string;
  /**
   * `memory` only for a passage with unaided practice behind it. A new or only-just-learned verse
   * is never a hidden-text challenge on an alarm (playbook): it is `declare`, read aloud.
   */
  mode: "memory" | "declare";
  reason: "due_review" | "practiced" | "learning" | "first_passage";
}

/**
 * The passage and mode for the next scripture alarm, computed before ring time so the native
 * offline cache can hold it. Prefers a due passage the user has practised, then the practised
 * passage whose review is nearest, then the latest learned passage (declare), then the first
 * passage of the pathway (declare).
 */
export function pickAlarmPassage(input: Pick<DayPlanInput, "progress" | "passageOrder" | "edition" | "today">): AlarmPick | null {
  const byPath = new Map(input.progress.filter((p) => p.edition === input.edition).map((p) => [p.passagePath, p]));
  const inOrder = input.passageOrder.map((path) => byPath.get(path)).filter((p): p is PassageProgress => !!p);
  const practiced = inOrder.filter((p) => p.unaidedAttempts > 0);
  const dueFirst = [...practiced].sort(
    (a, b) =>
      (a.dueOn ? dayNumber(a.dueOn) : Infinity) - (b.dueOn ? dayNumber(b.dueOn) : Infinity) ||
      input.passageOrder.indexOf(a.passagePath) - input.passageOrder.indexOf(b.passagePath),
  );
  const top = dueFirst[0];
  if (top) {
    return { passagePath: top.passagePath, edition: input.edition, mode: "memory", reason: isDue(top, input.today) ? "due_review" : "practiced" };
  }
  const learned = inOrder.filter((p) => p.learnedOn);
  const latest = learned[learned.length - 1];
  if (latest) return { passagePath: latest.passagePath, edition: input.edition, mode: "declare", reason: "learning" };
  const first = input.passageOrder[0];
  return first ? { passagePath: first, edition: input.edition, mode: "declare", reason: "first_passage" } : null;
}
