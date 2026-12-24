/**
 * Development-only: My Scriptures with sample history, for review against Figma Memorize E01 to E03.
 * /dev/library?state=library|empty|guest|unavailable|mastered|due|learning
 * Release builds redirect to Home. The text is the shipped Unit 1.
 */
import { Redirect, useLocalSearchParams } from "expo-router";
import React from "react";

import { currentBundle, RELEASE_EDITION } from "@/features/learn/content";
import { LibraryView } from "@/features/memorize/LibraryView";
import { PassageDetailView } from "@/features/memorize/PassageDetailView";
import type { LearningHistoryEntry } from "@/lib/contracts/reward-settlement";
import { buildProgressView } from "@/lib/learn/progressView";
import { localDateOf } from "@/lib/learn/reviewQueue";
import { addDays } from "@/lib/learn/scheduler";
import { libraryEntries, recallHistory } from "@/lib/learn/scriptureLibrary";

const noop = () => {};
const today = localDateOf(new Date());

export default function LibraryGallery() {
  const { state = "library" } = useLocalSearchParams<{ state?: string }>();
  if (!__DEV__) return <Redirect href="/" />;
  const bundle = currentBundle();
  let n = 0;
  const entry = (i: number, ago: number, rest: object) => ({ activitySessionId: `s${++n}`, localDate: addDays(today, -ago), passagePath: bundle.passages[i].path, edition: RELEASE_EDITION, completed: true, ...rest });
  const lesson = (i: number, ago: number, score: number | null = 1) => entry(i, ago, { activityType: "lesson", unaidedRecallScore: score });
  const review = (i: number, ago: number, score = 1) => entry(i, ago, { activityType: "review", recallScore: score, passed: score >= 0.9 });
  const history = [
    lesson(0, 40), review(0, 39), review(0, 35), review(0, 27), review(0, 13),
    lesson(1, 3), review(1, 2),
    lesson(2, 9), review(2, 8), review(2, 3, 0.64),
    lesson(3, 0, 0.94),
  ] as unknown as LearningHistoryEntry[];
  const view = buildProgressView(state === "empty" ? [] : history, [], RELEASE_EDITION);
  const entries = libraryEntries([bundle], view, today);
  const detail = { mastered: 1, due: 2, learning: 3 }[state];
  if (detail !== undefined) {
    const row = entries.find((e) => e.passage.path === bundle.passages[detail].path);
    if (row) {
      return (
        <PassageDetailView source="ready" known row={row} progress={row.progress} history={recallHistory(history, row.passage.path, RELEASE_EDITION)} pause={null}
          onBack={noop} onRetry={noop} onLearn={noop} onReview={noop} onAlarm={noop} onConfess={noop} />
      );
    }
  }
  return (
    <LibraryView key={state} source={state === "guest" || state === "unavailable" ? state : "ready"} entries={entries} due={entries.filter((e) => e.due).length}
      onBack={noop} onRetry={noop} onOpen={noop} onReview={noop} onMemorize={noop} />
  );
}
