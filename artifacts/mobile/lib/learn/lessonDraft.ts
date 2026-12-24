/**
 * A lesson the user paused (V3, Figma Recovery B06 and B07): enough to rebuild the same lesson at
 * the same step. Exercises are generated from the session id, so only the finished steps are kept:
 * scores, counts and ids, never what the user typed or said (rule 7).
 *
 * Hints on the open step are kept too. Leaving after a hint and coming back doesn't turn an
 * assisted recall into an unaided one.
 *
 * A draft is not progress. Nothing is settled until the lesson is finished.
 */
import type { ContentBundle } from "../contracts/content-schema.ts";
import { buildLesson, type ExerciseResult } from "./exercises.ts";
import { startSession, type LearningSession } from "./session.ts";

export const LESSON_DRAFT_VERSION = 1;

export interface LessonDraft {
  v: typeof LESSON_DRAFT_VERSION;
  /** The user id, or null when signed out: a draft never opens for someone else. */
  owner: string | null;
  sessionId: string;
  passagePath: string;
  contentVersionRef: string;
  edition: string;
  startedAtMs: number;
  /** Time spent in the lesson before the pause. */
  activeMs: number;
  hints: number;
  results: ExerciseResult[];
}

export interface DraftFacts {
  owner: string | null;
  sessionId: string;
  startedAtMs: number;
  activeMs: number;
}

export function toDraft(session: LearningSession, facts: DraftFacts): LessonDraft {
  const { passagePath, contentVersionRef, edition } = session.plan;
  return { v: LESSON_DRAFT_VERSION, ...facts, passagePath, contentVersionRef, edition, hints: session.hints, results: session.results };
}

const isCount = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;

/** Reads a stored draft; null for anything that isn't one. */
export function parseDraft(raw: string | null): LessonDraft | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as Partial<LessonDraft> | null;
    if (!d || d.v !== LESSON_DRAFT_VERSION || !Array.isArray(d.results)) return null;
    if (d.owner !== null && typeof d.owner !== "string") return null;
    if (![d.sessionId, d.passagePath, d.contentVersionRef, d.edition].every((s) => typeof s === "string" && s !== "")) return null;
    if (!isCount(d.startedAtMs) || !isCount(d.activeMs) || !isCount(d.hints)) return null;
    return d as LessonDraft;
  } catch {
    return null;
  }
}

/**
 * The paused session, or null when it can't be continued: another user or passage, new content or
 * edition since, results that don't match the rebuilt lesson, or nothing done yet.
 */
export function resumeLesson(
  draft: LessonDraft | null,
  { bundle, passageSlug, passagePath, edition, owner }: { bundle: ContentBundle; passageSlug: string; passagePath: string; edition: string; owner: string | null },
): LearningSession | null {
  if (!draft || draft.owner !== owner || draft.passagePath !== passagePath || draft.edition !== edition) return null;
  const session = startSession("lesson", buildLesson(bundle, passageSlug, { edition, seed: draft.sessionId }));
  const { exercises, contentVersionRef } = session.plan;
  const done = draft.results.length;
  if (contentVersionRef !== draft.contentVersionRef || done >= exercises.length || (done === 0 && draft.hints === 0)) return null;
  if (!draft.results.every((r, i) => r?.exerciseId === exercises[i].id && r.kind === exercises[i].kind)) return null;
  return { ...session, index: done, hints: draft.hints, results: draft.results };
}
