import type { LearningHistoryEntry } from "../contracts/reward-settlement.ts";
import type { Passage } from "../contracts/content-schema.ts";
import { USFM_BOOKS } from "../contracts/ids.ts";
import { isUnaided, recallAttemptFromRequest, isDue, passageStatus, type PassageProgress } from "./scheduler.ts";

export const filters = ["all", "due", "retained", "learning"] as const;
export const sorts = ["recent", "next", "bible", "added"] as const;
export type Filter = (typeof filters)[number];
export type Sort = (typeof sorts)[number];

export function collection(
  passages: readonly Passage[],
  progress: ReadonlyMap<string, PassageProgress>,
  today: string,
) {
  return passages.flatMap((passage) => {
    const state = progress.get(passage.path);
    if (!state?.learnedOn) return [];
    const status = passageStatus(state);
    return [
      {
        passage,
        state,
        status,
        added: state.learnedOn,
        recent: state.lastScheduledOn ?? state.learnedOn,
        due: isDue(state, today),
        retained: status === "retained",
      },
    ];
  });
}

type Entry = ReturnType<typeof collection>[number] & { reference: string; text: string };

export function libraryRows(entries: readonly Entry[], filter: Filter, sort: Sort, query: string) {
  const words = query.trim().toLocaleLowerCase().split(/\s+/);
  return entries
    .filter((row) => {
      if (filter === "learning" ? row.retained : filter !== "all" && !row[filter]) return false;
      const body = (row.reference + " " + row.text).toLocaleLowerCase();
      return words.every((word) => body.includes(word));
    })
    .sort((a, b) => {
      if (sort === "next") return (a.state.dueOn ?? "z").localeCompare(b.state.dueOn ?? "z");
      if (sort === "bible") {
        const x = a.passage.ref;
        const y = b.passage.ref;
        return USFM_BOOKS.indexOf(x.book) - USFM_BOOKS.indexOf(y.book) || x.chapter - y.chapter || x.verse - y.verse;
      }
      return b[sort].localeCompare(a[sort]);
    });
}

/** Newest first, from the same unaided evidence used by the scheduler. */
export function recallHistory(history: readonly LearningHistoryEntry[], path: string, edition: string) {
  return history
    .flatMap((entry) => {
      const item = recallAttemptFromRequest(entry, entry.localDate);
      if (
        !item ||
        item.passagePath !== path ||
        item.attempt.edition !== edition ||
        !isUnaided(item.attempt) ||
        item.attempt.score === null
      )
        return [];
      return [
        {
          id: item.attempt.activitySessionId,
          day: item.attempt.localDate,
          score: Math.round(item.attempt.score * 100),
        },
      ];
    })
    .reverse();
}

/** The prefill is only an identifier. The editor resolves the text from its own bundle. */
export function newAlarmLink(alarmsTab: string, passage: Passage) {
  return alarmsTab + "?open=new&passagePath=" + encodeURIComponent(passage.path);
}
