/**
 * Development-only gallery of the Memorize screens (V3), for review against Figma Memorize A01 to A08:
 * /dev/memorize?state=review|caught-up|backlog|practice|all-learned|new|guest|unavailable|stale|loading
 *   |tree|tree-today|list|branch|branch-paused
 * Release builds redirect to Home. The verses are the shipped Unit 1; branch names and history are samples.
 */
import { Redirect, useLocalSearchParams } from "expo-router";
import React from "react";

import { currentBundle, RELEASE_EDITION } from "@/features/learn/content";
import { BranchView } from "@/features/memorize/BranchView";
import { ExploreView } from "@/features/memorize/ExploreView";
import { MemorizeHomeView } from "@/features/memorize/MemorizeHomeView";
import type { MemorizeSource } from "@/features/memorize/useMemorize";
import type { ContentBundle } from "@/lib/contracts/content-schema";
import type { LearningHistoryEntry } from "@/lib/contracts/reward-settlement";
import { branchRows, memorizePlan } from "@/lib/learn/branches";
import { buildProgressView } from "@/lib/learn/progressView";
import { localDateOf } from "@/lib/learn/reviewQueue";
import { addDays } from "@/lib/learn/scheduler";

const today = localDateOf(new Date());
let n = 0;

function sampleBranch(slug: string, title: string, position: number): ContentBundle {
  const base = currentBundle();
  const path = `${slug}/unit-01`;
  return {
    ...base,
    pathway: { ...base.pathway, slug, position, title: { en: title } },
    unit: { ...base.unit, path, pathway: slug },
    passages: base.passages.map((p) => ({ ...p, path: `${path}/${p.slug}` })),
  } as unknown as ContentBundle;
}

/** A lesson `ago` days back, then perfect reviews on the given days back. */
function learned(bundle: ContentBundle, index: number, ago: number, reviews: number[] = []): LearningHistoryEntry[] {
  const passagePath = `${bundle.unit.path}/${bundle.unit.passages[index]}`;
  const entry = (daysAgo: number, rest: object) => ({ activitySessionId: `sample-${++n}`, localDate: addDays(today, -daysAgo), passagePath, edition: RELEASE_EDITION, completed: true, ...rest });
  return [
    entry(ago, { activityType: "lesson", unaidedRecallScore: 1 }),
    ...reviews.map((d) => entry(d, { activityType: "review", recallScore: 1, passed: true })),
  ] as unknown as LearningHistoryEntry[];
}

const noop = () => {};

export default function MemorizeGallery() {
  const { state = "review" } = useLocalSearchParams<{ state?: string }>();
  if (!__DEV__) return <Redirect href="/" />;

  const shipped = currentBundle();
  const peace = sampleBranch("sample-peace", "Peace & trust", 2);
  const faith = sampleBranch("sample-faith", "Faith & courage", 3);
  const bundles = state === "tree-today" ? [shipped] : [shipped, peace, faith, sampleBranch("sample-prayer", "Prayer & hope", 4), sampleBranch("sample-identity", "Identity in Christ", 5)];
  const kept = [...learned(shipped, 0, 40, [39, 35, 27, 13]), ...learned(shipped, 1, 3, [2])];
  const history: Record<string, LearningHistoryEntry[]> = {
    review: [...kept, ...learned(shipped, 2, 3), ...learned(shipped, 3, 2), ...learned(faith, 0, 9)],
    backlog: [...[0, 1, 2, 3, 4].flatMap((i) => learned(shipped, i, 9 - i)), ...[0, 1, 2, 3].flatMap((i) => learned(peace, i, 6))],
    "branch-paused": [...[0, 1, 2, 3, 4].flatMap((i) => learned(shipped, i, 9 - i)), ...[0, 1, 2, 3].flatMap((i) => learned(peace, i, 6))],
    practice: [...kept, ...learned(shipped, 2, 0)],
    "all-learned": bundles.flatMap((b) => b.unit.passages.flatMap((_, i) => learned(b, i, 0))),
    new: [],
    guest: [],
    unavailable: [],
    "tree-today": [],
  };
  const view = buildProgressView(history[state] ?? kept, [], RELEASE_EDITION);
  const plan = memorizePlan({ bundles, view, edition: RELEASE_EDITION, today });
  const sources: Record<string, MemorizeSource> = { guest: "guest", unavailable: "unavailable", stale: "stale", loading: "loading" };
  const source = sources[state] ?? "ready";
  const known = source === "ready" || source === "stale";

  if (state.startsWith("tree") || state === "list") {
    return <ExploreView key={state} loading={false} known plan={plan} listFirst={state === "list"} onBack={noop} onBranch={noop} />;
  }
  if (state.startsWith("branch")) {
    const summary = plan.branches[0];
    return (
      <BranchView source="ready" known syncing={false} summary={summary} rows={branchRows(summary.branch, view, today)} pause={plan.pause}
        onBack={noop} onRetry={noop} onLearn={noop} onReview={noop} onConfess={noop} />
    );
  }
  return (
    <MemorizeHomeView source={source} known={known} syncing={state === "stale"} plan={plan}
      onRetry={noop} onReview={noop} onLearn={noop} onBranch={noop} onExplore={noop} onLibrary={noop} />
  );
}
