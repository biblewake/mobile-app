/**
 * Today's due reviews for a unit (BW-G2-08), from the server-built progress (features/learn/
 * progress.ts) and the scheduler's daily plan. `loaded` is false until the history has been read
 * once, so nobody shows "nothing due" before knowing.
 */
import { useMemo } from "react";

import type { ContentBundle } from "@/lib/contracts/content-schema";
import { dueReviews, localDateOf } from "@/lib/learn/reviewQueue";
import type { Assignment } from "@/lib/learn/scheduler";

import { RELEASE_EDITION } from "../content";
import { useLearnProgressLoaded, useLearnProgressView } from "../progress";

export function useDueReviews(bundle: ContentBundle): { loaded: boolean; due: Assignment[] } {
  const view = useLearnProgressView();
  const loaded = useLearnProgressLoaded();
  const today = localDateOf(new Date());
  const due = useMemo(() => dueReviews(view.byPath.values(), [bundle], RELEASE_EDITION, today), [view, bundle, today]);
  return { loaded, due };
}
