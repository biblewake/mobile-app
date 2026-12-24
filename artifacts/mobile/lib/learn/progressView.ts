/**
 * What the Learn screens show about the user's progress (BW-G2-08), from the server's learning
 * history (settlement 1.6.0) plus the device's own queue of activities not yet settled.
 *
 * Progress comes from the server (rule 6): `rebuildProgress` replays settled activities with the
 * same rules settlement uses. The one thing taken from the queue is that a lesson was finished,
 * so a lesson done offline still unlocks the next passage on the path. It never adds XP, mastery
 * or a review date: those wait for settlement.
 */
import type { LearningHistoryEntry, SettlementRequest } from "../contracts/reward-settlement.ts";
import { localDateOf } from "./reviewQueue.ts";
import { passageStatus, progressKey, rebuildProgress, type LocalDate, type PassageProgress, type PassageStatus } from "./scheduler.ts";

export interface LearnProgressView {
  /** Per-passage progress for the edition, keyed by passage path. */
  byPath: ReadonlyMap<string, PassageProgress>;
  /** Passage paths with a completed lesson, settled or waiting in the queue. */
  finished: ReadonlySet<string>;
  /** Lessons waiting in the queue: passage path to the device's local day they were finished. */
  pendingLessons: ReadonlyMap<string, LocalDate>;
}

export function buildProgressView(
  history: readonly LearningHistoryEntry[],
  pending: readonly SettlementRequest[],
  edition: string,
): LearnProgressView {
  const rebuilt = rebuildProgress(history);
  const byPath = new Map<string, PassageProgress>();
  for (const p of rebuilt.values()) if (p.edition === edition) byPath.set(p.passagePath, p);
  const finished = new Set<string>();
  for (const p of byPath.values()) if (p.learnedOn) finished.add(p.passagePath);
  const pendingLessons = new Map<string, LocalDate>();
  for (const r of pending) {
    if (r.activityType !== "lesson" || !r.completed || r.edition !== edition) continue;
    finished.add(r.passagePath);
    pendingLessons.set(r.passagePath, localDateOf(new Date(r.completedAtUtc)));
  }
  return { byPath, finished, pendingLessons };
}

/** Slugs of the finished passages in one unit (`<pathway>/<unit>`), for the Learn path. */
export function finishedSlugs(view: LearnProgressView, unitPath: string): Set<string> {
  const prefix = `${unitPath}/`;
  const out = new Set<string>();
  for (const path of view.finished) if (path.startsWith(prefix)) out.add(path.slice(prefix.length));
  return out;
}

/** The status of one passage; `new` when the server has nothing for it. */
export function statusOf(view: LearnProgressView, passagePath: string): PassageStatus {
  const p = view.byPath.get(passagePath);
  return p ? passageStatus(p) : "new";
}

/** The i18n key of a status label (decision Q1): practicing reads "Familiar". */
export function statusLabelKey(status: PassageStatus): `memorize.status.${PassageStatus}` {
  return `memorize.status.${status}`;
}

export { progressKey };
