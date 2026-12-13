/**
 * The Scripture path rows for a unit (G3.5 Memorize), from the server-built learning progress
 * (features/learn/progress.ts), the scheduler's due reviews and the content's teaching order.
 * `loaded` is false until the history was read once, so nobody sees a made-up state.
 */
import { useMemo } from "react";

import type { ContentBundle, Passage } from "@/lib/contracts/content-schema";
import { pathRows, type PathRow } from "@/lib/learn/memorizePath";
import { statusOf } from "@/lib/learn/progressView";
import type { PassageStatus } from "@/lib/learn/scheduler";
import { orderedPassages } from "@/features/learn/content";
import { useLearnProgressLoaded, useLearnProgressView } from "@/features/learn/progress";
import { useDueReviews } from "@/features/learn/review/useDueReviews";

export interface PathData {
  loaded: boolean;
  passages: Passage[];
  rows: PathRow[];
  /** Reviews due today in this unit, capped as the review screen caps them. */
  dueCount: number;
}

export function usePathRows(bundle: ContentBundle): PathData {
  const view = useLearnProgressView();
  const loaded = useLearnProgressLoaded();
  const reviews = useDueReviews(bundle);
  const passages = useMemo(() => orderedPassages(bundle), [bundle]);
  const rows = useMemo(() => {
    const prefix = `${bundle.unit.path}/`;
    const status = new Map<string, PassageStatus>(passages.map((p) => [p.slug, statusOf(view, `${prefix}${p.slug}`)]));
    const due = new Set(reviews.due.map((a) => a.passagePath.slice(prefix.length)));
    const introduced = new Set(passages.filter(p => view.byPath.get(prefix + p.slug)?.learnedOn).map(p => p.slug));
    return pathRows({ slugs: passages.map((p) => p.slug), introduced, status, due });
  }, [bundle, passages, view, reviews.due]);
  return { loaded: loaded && reviews.loaded, passages, rows, dueCount: reviews.due.length };
}
