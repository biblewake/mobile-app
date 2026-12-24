/** My Scriptures (`memorize.library`): every passage the user has started, on every branch. */
import { useRouter, type Href } from "expo-router";
import React, { useMemo } from "react";

import { useBundles } from "@/features/learn/content";
import { refreshLearnProgress } from "@/features/learn/progress";
import { LibraryView } from "@/features/memorize/LibraryView";
import { useMemorize } from "@/features/memorize/useMemorize";
import { useMemorizeNav } from "@/features/memorize/useMemorizeNav";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { DEFAULT_MAX_REVIEWS } from "@/lib/learn/scheduler";
import { libraryEntries } from "@/lib/learn/scriptureLibrary";

export default function LibraryScreen() {
  const { source, plan, view, today, userId } = useMemorize();
  const bundles = useBundles();
  const nav = useMemorizeNav();
  const router = useRouter();
  const entries = useMemo(() => libraryEntries(bundles, view, today), [bundles, view, today]);
  return (
    <LibraryView
      // Another account starts with its own search and filter.
      key={userId ?? "guest"}
      source={source}
      entries={entries}
      due={Math.min(plan.due, DEFAULT_MAX_REVIEWS)}
      onBack={nav.back}
      onRetry={() => void refreshLearnProgress()}
      onOpen={nav.passage}
      onReview={nav.review}
      onMemorize={() => router.replace(hrefForScreen("tabs.memorize", {}) as Href)}
    />
  );
}
