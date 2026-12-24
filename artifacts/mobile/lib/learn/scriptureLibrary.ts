/**
 * My Scriptures (V3, Figma Memorize E01 to E03): the passages the user has started, with what the
 * server's history says about each. Pure, so the tests run it in Node.
 *
 * Filters overlap on purpose: a retained passage is also mastered, and either can need a review.
 */
import type { ContentBundle, Passage } from "../contracts/content-schema.ts";
import { USFM_BOOKS } from "../contracts/ids.ts";
import type { LearningHistoryEntry } from "../contracts/reward-settlement.ts";
import { branchesOf, branchRows, type BranchRow } from "./branches.ts";
import type { LearnProgressView } from "./progressView.ts";
import { isUnaided, recallAttemptFromRequest, type LocalDate, type PassageProgress } from "./scheduler.ts";

export const FILTERS = ["all", "learning", "mastered", "retained", "due"] as const;
export type Filter = (typeof FILTERS)[number];
export const SORTS = ["recent", "reference"] as const;
export type Sort = (typeof SORTS)[number];

export interface LibraryEntry extends BranchRow {
  branchTitle: Readonly<Record<string, string>>;
  progress: PassageProgress;
  /** The last day it was learned or recalled. */
  practicedOn: LocalDate;
}

/** Started passages on every branch. A lesson still syncing joins once the server has it. */
export function libraryEntries(bundles: readonly ContentBundle[], view: LearnProgressView, today: LocalDate): LibraryEntry[] {
  return branchesOf(bundles).flatMap((branch) =>
    branchRows(branch, view, today).flatMap((row): LibraryEntry[] => {
      const progress = view.byPath.get(row.passage.path);
      if (row.place !== "learned" || !progress?.learnedOn) return [];
      const practicedOn = [progress.lastScheduledOn, ...progress.successDays].reduce<string>((a, b) => (b && b > a ? b : a), progress.learnedOn);
      return [{ ...row, branchTitle: branch.title, progress, practicedOn }];
    }),
  );
}

export function matchesFilter(entry: Pick<LibraryEntry, "mastered" | "retained" | "due">, filter: Filter): boolean {
  return filter === "all" || (filter === "learning" ? !entry.mastered : entry[filter]);
}

export interface LibraryQuery {
  filter: Filter;
  sort: Sort;
  query: string;
  /** What the search looks in: the reference in the user's language and the seeded text. */
  textOf: (entry: LibraryEntry) => string;
}

export function searchLibrary(entries: readonly LibraryEntry[], { filter, sort, query, textOf }: LibraryQuery): LibraryEntry[] {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return entries
    .filter((entry) => {
      if (!matchesFilter(entry, filter)) return false;
      const text = words.length ? textOf(entry).toLocaleLowerCase() : "";
      return words.every((word) => text.includes(word));
    })
    .sort((a, b) => (sort === "recent" && b.practicedOn.localeCompare(a.practicedOn)) || byReference(a.passage, b.passage));
}

function byReference(a: Passage, b: Passage): number {
  const x = a.ref;
  const y = b.ref;
  return USFM_BOOKS.indexOf(x.book) - USFM_BOOKS.indexOf(y.book) || x.chapter - y.chapter || x.verse - y.verse;
}

/** Newest first, from the same unaided evidence used by the scheduler. */
export function recallHistory(history: readonly LearningHistoryEntry[], path: string, edition: string) {
  return history
    .flatMap((entry) => {
      const item = recallAttemptFromRequest(entry, entry.localDate);
      if (!item || item.passagePath !== path || item.attempt.edition !== edition || !isUnaided(item.attempt) || item.attempt.score === null) return [];
      // Rounded down, so a near miss never reads as the 90% that counts.
      return [{ id: item.attempt.activitySessionId, day: item.attempt.localDate, score: Math.floor(item.attempt.score * 100 + 1e-6) }];
    })
    .reverse();
}

/** The prefill is only an identifier. The editor resolves the text from its own bundle. */
export function newAlarmLink(alarmsTab: string, passage: Passage) {
  return alarmsTab + "?open=new&passagePath=" + encodeURIComponent(passage.path);
}
