/**
 * Development-only: practice results and reviews, for review against Figma Memorize C and D.
 * /dev/results?state=lesson|lesson-weak|review|mastery|retention|pathway|almost|relearn|guided|pending
 *   |due|backlog|caught-up
 * Release builds redirect to Home. Numbers are samples; nothing settles or is remembered as seen.
 */
import { Redirect, useLocalSearchParams } from "expo-router";
import React from "react";

import { currentBundle, RELEASE_EDITION } from "@/features/learn/content";
import { ResultsBody, type ResultPassage } from "@/features/learn/ResultsBody";
import { ReviewOverview } from "@/features/learn/review/ReviewOverview";
import type { ContentBundle } from "@/lib/contracts/content-schema";
import type { LearningHistoryEntry } from "@/lib/contracts/reward-settlement";
import type { PracticeResultView } from "@/lib/learn/practiceResult";
import { buildProgressView } from "@/lib/learn/progressView";
import { localDateOf, reviewSchedule } from "@/lib/learn/reviewQueue";
import { addDays } from "@/lib/learn/scheduler";

const noop = () => {};
const today = localDateOf(new Date());

export default function ResultsGallery() {
  const { state = "lesson" } = useLocalSearchParams<{ state?: string }>();
  if (!__DEV__) return <Redirect href="/" />;
  const bundle = currentBundle();

  if (state === "due" || state === "backlog" || state === "caught-up") {
    const second = { ...bundle, unit: { ...bundle.unit, path: "rooted-in-the-word/unit-02" }, passages: bundle.passages.map((p) => ({ ...p, path: p.path.replace("unit-01", "unit-02") })) } as ContentBundle;
    const bundles = state === "backlog" ? [bundle, second] : [bundle];
    const passages = bundles.flatMap((b) => b.passages).slice(0, state === "due" ? 3 : 9);
    const history = passages.map((p, i) => ({ activitySessionId: `s${i}`, localDate: addDays(today, state === "caught-up" ? 0 : -1 - (i % 3)), activityType: "lesson", passagePath: p.path, edition: RELEASE_EDITION, completed: true, unaidedRecallScore: i % 2 ? 0.5 : 1 })) as unknown as LearningHistoryEntry[];
    const progress = buildProgressView(history, [], RELEASE_EDITION);
    return (
      <ReviewOverview bundles={bundles} progress={progress} today={today} schedule={reviewSchedule(progress.byPath.values(), bundles, RELEASE_EDITION, today)}
        stale={false} retry={noop} close={noop} start={noop} memorize={noop} library={noop} />
    );
  }

  const count = state === "review" || state === "relearn" ? 3 : 1;
  const passages: ResultPassage[] = bundle.passages.slice(0, count).map((p, i) => ({
    passagePath: p.path, ref: p.ref, score: state === "lesson-weak" || state === "almost" ? 0.82 : state === "relearn" ? 0.64 : 0.96,
    progress: { days: state === "lesson" ? 1 : state === "lesson-weak" ? 0 : 2, nextOn: addDays(today, 1 + i * 2) },
  }));
  const first = passages[0].passagePath;
  const celebrate = (lead: Extract<PracticeResultView, { kind: "celebrate" }>["plan"]["lead"], percent = 96): PracticeResultView =>
    ({ kind: "celebrate", plan: { lead, alongside: state === "pathway" ? [{ eventId: "m", milestone: "mastery" }] : [] }, xp: 30, streak: 4, percent });
  const views: Record<string, PracticeResultView> = {
    lesson: celebrate({ eventId: "dev", milestone: "lesson" }),
    "lesson-weak": celebrate({ eventId: "dev", milestone: "lesson" }, 82),
    review: celebrate({ eventId: "dev", milestone: "review", value: "3" }),
    mastery: celebrate({ eventId: `verse_mastered:${first}`, milestone: "mastery" }),
    retention: celebrate({ eventId: `retention_confirmed:${first}`, milestone: "retention" }),
    pathway: celebrate({ eventId: "pathway_completed:rooted-in-the-word", milestone: "pathway" }),
    almost: { kind: "strengthen", passagePath: first, score: 0.82, relearn: false, mastered: false, todayCounts: true },
    relearn: { kind: "strengthen", passagePath: first, score: 0.64, relearn: true, mastered: true, todayCounts: true },
    guided: { kind: "done", reason: "guided" },
    pending: { kind: "pending" },
  };
  return (
    <ResultsBody key={state} kind={state.startsWith("lesson") ? "lesson" : "review"} view={views[state] ?? views.lesson} passages={passages}
      pathwayTitle={bundle.pathway.title.en} signedOut={false} moreDue={state === "review"} onDone={noop} onPractice={noop} onMoreReviews={noop} />
  );
}
