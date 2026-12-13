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
let known = false;
let failed = false;
let syncing = false;
let view: LearnProgressView = buildProgressView([], [], RELEASE_EDITION);
let version = 0;
let refreshing: Promise<void> | null = null;
let refreshAgain = false;
let generation = 0;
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
function clearHistory(userId: string | null) {
  historyUser = userId;
  history = [];
  known = loaded = syncing = false;
  publish(buildProgressView([], [], RELEASE_EDITION));
}

async function fetchHistory(request: number): Promise<LearningHistoryEntry[] | null> {
  if (!isSupabaseConfigured) return null;
  const { data } = await supabase.auth.getSession();
  if (request !== generation) return null;
  const userId = data.session?.user.id ?? null;
  if (userId !== historyUser) clearHistory(userId);
  if (!data.session) return null;
  const entries: LearningHistoryEntry[] = [];
  let after: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data: result, error } = await supabase.rpc(LEARNING_FUNCTIONS.getLearningHistory, {
      request: { limit: LEARNING_HISTORY_PAGE_MAX, after },
    });
    if (request !== generation || error || !result) return null;
    const { entries: got, nextCursor } = result as unknown as LearningHistoryPage;
    entries.push(...got);
    if (!nextCursor) return entries;
    after = nextCursor;
  }
  return null; // Do not publish truncated history as the user's complete progress.
}

/** Reads the history and the queue again. Concurrent calls share one refresh. */
export function refreshLearnProgress(): Promise<void> {
  refreshing ??= (async () => {
    const request = generation;
    try {
      const [fetched, pending] = await Promise.all([fetchHistory(request).catch(() => null), pendingRequests().catch(() => [])]);
      if (request !== generation) return;
      if (fetched) {
        history = fetched;
        known = true;
      }
      failed = !fetched;
      syncing = pending.some(r => r.activityType === "lesson" && r.completed && r.edition === RELEASE_EDITION);
      loaded = true;
      publish(buildProgressView(history, pending, RELEASE_EDITION));
    } finally {
      if (request === generation) {
        refreshing = null;
        if (refreshAgain) {
          refreshAgain = false;
          void refreshLearnProgress();
        }
      }
    }
  })();
  return refreshing;
}

// An account change or settlement during paging must not be lost to request coalescing.
function invalidate() {
  if (refreshing) refreshAgain = true;
  else void refreshLearnProgress();
}

function ensureStarted() {
  if (started) return;
  started = true;
  void refreshLearnProgress();
  subscribeSettlement((event) => {
    // A settled lesson, review or recital changes the history; a queue change changes `finished`.
    if (event.type === "settled" || event.type === "pending") invalidate();
  });
  // Sign-in, sign-out or another account: read that user's history.
  supabase.auth.onAuthStateChange((event, session) => {
    if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
    const next = session?.user.id ?? null;
    if (next !== historyUser) {
      generation++;
      refreshing = null;
      refreshAgain = false;
      clearHistory(next);
    }
    // Supabase still owns the auth lock until this callback returns.
    setTimeout(invalidate, 0);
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

/** Distinguish a confirmed empty history from a failed read or a different user's history. */
export function useProgressSource() {
  useLearnProgressView();
  return { userId: historyUser, known, failed, pending: syncing };
}

/** Slugs of the finished passages in the unit at `unitPath` ("rooted-in-the-word/unit-01"). */
export function useLearnProgress(unitPath: string): ReadonlySet<string> {
  const current = useLearnProgressView();
  return useMemo(() => finishedSlugs(current, unitPath), [current, unitPath]);
}

/** Settled records only, reset on account change. */
export function useSettledHistory(): readonly LearningHistoryEntry[] {
  useLearnProgressView();
  return history;
}
