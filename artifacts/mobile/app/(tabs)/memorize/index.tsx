/** Memorize (`tabs.memorize`): the suggested next step, the current branch and the user's Scriptures. */
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback } from "react";

import { refreshLearnProgress } from "@/features/learn/progress";
import { MemorizeHomeView } from "@/features/memorize/MemorizeHomeView";
import { useMemorize } from "@/features/memorize/useMemorize";
import { useMemorizeNav } from "@/features/memorize/useMemorizeNav";

export default function MemorizeScreen() {
  const { source, known, syncing, plan } = useMemorize();
  const nav = useMemorizeNav();
  const router = useRouter();
  // `?library=1` opened the library before it had its own route; it still does.
  const { library } = useLocalSearchParams<{ library?: string }>();
  useFocusEffect(useCallback(() => {
    if (library !== "1") return;
    router.setParams({ library: undefined });
    nav.library();
  }, [library, router, nav]));
  return (
    <MemorizeHomeView
      source={source}
      known={known}
      syncing={syncing}
      plan={plan}
      onRetry={() => void refreshLearnProgress()}
      onReview={nav.review}
      onLearn={nav.learn}
      onBranch={(slug) => {
        const found = plan.branches.find((b) => b.branch.slug === slug);
        if (found) nav.branch(found.branch);
      }}
      onExplore={nav.explore}
      onLibrary={nav.library}
    />
  );
}
