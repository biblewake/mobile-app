/**
 * A lesson or review in progress (BW-G2-08): which exercise is on screen, the hints used on it,
 * and the results so far. Pure state, so the screens stay thin and this runs under Node.
 *
 * The screens grade each exercise with the engine (exercises.ts) and call `finishExercise` with
 * the outcome. A miss still finishes the exercise: the feedback sheet shows the right answer and
 * the lesson moves on (DESIGN_DIRECTION §4.3: no hearts or lives). Only the unaided recall step
 * decides the lesson's recall score, and only without hints (exercises.ts `summarizeLesson`).
 *
 * The settlement bodies carry scores and counts only, never what the user typed or said (rule 7).
 */
import type { PassagePath } from "../contracts/ids.ts";
import type { LessonRequest, ReviewRequest } from "../contracts/reward-settlement.ts";
import {
  summarizeLesson,
  summarizeReview,
  type Exercise,
  type ExerciseResult,
  type LessonPlan,
  type LessonSummary,
  type ReviewSummary,
} from "./exercises.ts";

export type SessionKind = "lesson" | "review";

export interface LearningSession {
  kind: SessionKind;
  plan: LessonPlan;
  /** Index of the exercise on screen; equals `plan.exercises.length` when finished. */
  index: number;
  /** Hints used on the exercise on screen (a revealed word, a peek at the verse). */
  hints: number;
  results: ExerciseResult[];
}

/** What the screen learned from grading one exercise. */
export interface ExerciseOutcome {
  /** Recital score (chunk, first letters, recall), or null for the unscored kinds. */
  score: number | null;
  passed: boolean;
}

export function startSession(kind: SessionKind, plan: LessonPlan): LearningSession {
  if (plan.exercises.length === 0) throw new Error("a session needs at least one exercise");
  return { kind, plan, index: 0, hints: 0, results: [] };
}

export function currentExercise(s: LearningSession): Exercise | null {
  return s.plan.exercises[s.index] ?? null;
}

export function isFinished(s: LearningSession): boolean {
  return s.index >= s.plan.exercises.length;
}

/** 0..1 for the lesson's progress bar: finished exercises over all of them. */
export function sessionProgress(s: LearningSession): number {
  return Math.min(1, s.results.length / s.plan.exercises.length);
}

/** One more hint on the exercise on screen. Ignored once the session is finished. */
export function addHint(s: LearningSession): LearningSession {
  if (isFinished(s)) return s;
  return { ...s, hints: s.hints + 1 };
}

/**
 * Records the exercise on screen as done with its outcome and moves to the next one. Calling it
 * after the last exercise changes nothing, so a double tap can't record a result twice.
 */
export function finishExercise(s: LearningSession, outcome: ExerciseOutcome): LearningSession {
  const exercise = currentExercise(s);
  if (!exercise) return s;
  const result: ExerciseResult = {
    exerciseId: exercise.id,
    kind: exercise.kind,
    completed: true,
    hintsUsed: s.hints,
    score: outcome.score === null ? null : clamp01(outcome.score),
    passed: outcome.passed,
  };
  return { ...s, index: s.index + 1, hints: 0, results: [...s.results, result] };
}

export function lessonSummary(s: LearningSession): LessonSummary {
  return summarizeLesson(s.plan, s.results);
}

export function reviewSummary(s: LearningSession): ReviewSummary {
  return summarizeReview(s.plan, s.results);
}

/** Device facts for a settlement body: the session id made when the activity started, and its times. */
export interface SessionTimes {
  activitySessionId: string;
  startedAtUtc: string;
  completedAtUtc: string;
}

/** The fields of a `LessonRequest` that the lesson decides (the settlement client adds the rest). */
export type LessonBodyFields = Pick<
  LessonRequest,
  | "activitySessionId"
  | "startedAtUtc"
  | "completedAtUtc"
  | "passagePath"
  | "contentVersionRef"
  | "edition"
  | "completed"
  | "exercisesCompleted"
  | "exercisesTotal"
  | "hintsUsed"
  | "unaidedRecallScore"
>;

export type ReviewBodyFields = Pick<
  ReviewRequest,
  | "activitySessionId"
  | "startedAtUtc"
  | "completedAtUtc"
  | "passagePath"
  | "contentVersionRef"
  | "edition"
  | "wasScheduled"
  | "completed"
  | "recallScore"
  | "passed"
  | "hintsUsed"
>;

export function lessonBody(s: LearningSession, times: SessionTimes): LessonBodyFields {
  const summary = lessonSummary(s);
  return {
    activitySessionId: times.activitySessionId as LessonRequest["activitySessionId"],
    startedAtUtc: times.startedAtUtc as LessonRequest["startedAtUtc"],
    completedAtUtc: times.completedAtUtc as LessonRequest["completedAtUtc"],
    passagePath: s.plan.passagePath as PassagePath,
    contentVersionRef: s.plan.contentVersionRef as LessonRequest["contentVersionRef"],
    edition: s.plan.edition as LessonRequest["edition"],
    completed: summary.completed,
    exercisesCompleted: summary.exercisesCompleted,
    exercisesTotal: summary.exercisesTotal,
    hintsUsed: summary.hintsUsed,
    unaidedRecallScore: summary.unaidedRecallScore,
  };
}

export function reviewBody(s: LearningSession, times: SessionTimes, wasScheduled: boolean): ReviewBodyFields {
  const summary = reviewSummary(s);
  return {
    activitySessionId: times.activitySessionId as ReviewRequest["activitySessionId"],
    startedAtUtc: times.startedAtUtc as ReviewRequest["startedAtUtc"],
    completedAtUtc: times.completedAtUtc as ReviewRequest["completedAtUtc"],
    passagePath: s.plan.passagePath as PassagePath,
    contentVersionRef: s.plan.contentVersionRef as ReviewRequest["contentVersionRef"],
    edition: s.plan.edition as ReviewRequest["edition"],
    wasScheduled,
    completed: summary.completed,
    recallScore: summary.recallScore,
    passed: summary.passed,
    hintsUsed: summary.hintsUsed,
  };
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}
