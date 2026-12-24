/**
 * What the Memorize screens show: the plan (lib/learn/branches.ts) from the content store and the
 * server's learning history, and how far that history can be trusted right now.
 */
import { useFocusEffect } from "expo-router";
import { useCallback, useMemo } from "react";

import { useAuth } from "@/context/AuthContext";
import { RELEASE_EDITION, useBundles } from "@/features/learn/content";
import { refreshLearnProgress, useLearnProgressLoaded, useLearnProgressView, useProgressSource } from "@/features/learn/progress";
import { memorizePlan, type MemorizePlan } from "@/lib/learn/branches";
import type { LearnProgressView } from "@/lib/learn/progressView";
import { localDateOf } from "@/lib/learn/reviewQueue";
import type { LocalDate } from "@/lib/learn/scheduler";

export type MemorizeSource =
  | "loading"
  /** Signed out: practice works, no numbers. */
  | "guest"
  /** Signed in, but the history was never read: no numbers. */
  | "unavailable"
  /** The last read failed: the last known numbers, said to be so. */
  | "stale"
  | "ready";

export interface MemorizeData {
  source: MemorizeSource;
  /** Numbers may be shown. */
  known: boolean;
  /** A finished lesson is waiting for the server. */
  syncing: boolean;
  plan: MemorizePlan;
  view: LearnProgressView;
  today: LocalDate;
  userId: string | null;
}

export function useMemorize(): MemorizeData {
  const { user, isLoading } = useAuth();
  const userId = user?.id ?? null;
  const bundles = useBundles();
  const view = useLearnProgressView();
  const loaded = useLearnProgressLoaded();
  const progress = useProgressSource();
  const today = localDateOf(new Date());
  useFocusEffect(useCallback(() => {
    if (!isLoading) void refreshLearnProgress();
  }, [isLoading]));
  const plan = useMemo(() => memorizePlan({ bundles, view, edition: RELEASE_EDITION, today }), [bundles, view, today]);

  let source: MemorizeSource;
  if (isLoading || !loaded) source = "loading";
  else if (!userId) source = "guest";
  else if (progress.userId !== userId || !progress.known) source = "unavailable";
  else source = progress.failed ? "stale" : "ready";
  const known = source === "ready" || source === "stale";
  return { source, known, syncing: progress.pending && !!userId, plan, view, today, userId };
}
