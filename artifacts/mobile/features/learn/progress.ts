/**
 * The user's learning progress for the Learn screens (BW-G2-08).
 *
 * Read from the server's learning history (`get_learning_history`, settlement 1.6.0) and rebuilt
 * with the same rules settlement uses (lib/learn/progressView.ts), plus lessons finished offline
 * that wait in the settlement queue, which only unlock the next passage. Refreshed when a
 * settlement lands. Signed out or offline, the last known view stays (empty on a first launch),
 * never a made-up number (design principle 5).
 */
import { useEffect, useMemo, useSyncExternalStore } from "react";

import { LEARNING_FUNCTIONS, LEARNING_HISTORY_PAGE_MAX } from "@/lib/contracts/reward-settlement";
import type { LearningHistoryEntry, LearningHistoryPage } from "@/lib/contracts/reward-settlement";
import { buildProgressView, finishedSlugs, type LearnProgressView } from "@/lib/learn/progressView";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { pendingRequests, subscribeSettlement } from "@/features/settlement";

import { RELEASE_EDITION } from "./content";

/** A safety stop for paging: 40 pages of 500 is 20,000 activities. */
const MAX_PAGES = 40;

let history: LearningHistoryEntry[] = [];
/** Whose history `history` is; a different (or no) user starts from empty. */
let historyUser: string | null = null;
/** True once the first refresh finished (history read, or known to be unreadable now). */
let loaded = false;
let view: LearnProgressView = buildProgressView([], [], RELEASE_EDITION);
let version = 0;
let refreshing: Promise<void> | null = null;
let started = false;
const listeners = new Set<() => void>();

function publish(next: LearnProgressView) {
  view = next;
  version += 1;
  for (const l of listeners) l();
}

/**
 * All pages of the signed-in user's history, or null when it can't be read now. Signed out, the
 * history is empty: the last user's progress never shows for someone else.
 */
async function fetchHistory(): Promise<LearningHistoryEntry[] | null> {
  if (!isSupabaseConfigured) return null;
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id ?? null;
  if (userId !== historyUser) {
    historyUser = userId;
    history = [];
  }
  if (!data.session) return null;
  const entries: LearningHistoryEntry[] = [];
  let after: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data: result, error } = await supabase.rpc(LEARNING_FUNCTIONS.getLearningHistory, {
      request: { limit: LEARNING_HISTORY_PAGE_MAX, after },
    });
    if (error || !result) return null;
    const { entries: got, nextCursor } = result as unknown as LearningHistoryPage;
    entries.push(...got);
    if (!nextCursor) return entries;
    after = nextCursor;
  }
  return entries;
}

/** Reads the history and the queue again. Concurrent calls share one refresh. */
export function refreshLearnProgress(): Promise<void> {
  refreshing ??= (async () => {
    try {
      const [fetched, pending] = await Promise.all([fetchHistory().catch(() => null), pendingRequests().catch(() => [])]);
      if (fetched) history = fetched;
      loaded = true;
      publish(buildProgressView(history, pending, RELEASE_EDITION));
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

function ensureStarted() {
  if (started) return;
  started = true;
  void refreshLearnProgress();
  subscribeSettlement((event) => {
    // A settled lesson, review or recital changes the history; a queue change changes `finished`.
    if (event.type === "settled" || event.type === "pending") void refreshLearnProgress();
  });
  // Sign-in, sign-out or another account: read that user's history.
  supabase.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") void refreshLearnProgress();
  });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The current progress view, kept current as history loads and settlements land. */
export function useLearnProgressView(): LearnProgressView {
  useEffect(ensureStarted, []);
  useSyncExternalStore(subscribe, () => version, () => version);
  return view;
}

/** False until the first history read finished; screens that decide from progress wait for it. */
export function useLearnProgressLoaded(): boolean {
  useLearnProgressView();
  return loaded;
}

/** Slugs of the finished passages in the unit at `unitPath` ("rooted-in-the-word/unit-01"). */
export function useLearnProgress(unitPath: string): ReadonlySet<string> {
  const current = useLearnProgressView();
  return useMemo(() => finishedSlugs(current, unitPath), [current, unitPath]);
}
