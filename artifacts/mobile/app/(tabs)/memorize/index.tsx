/** Memorize (`tabs.memorize`): the suggested next step, the current branch and the user's Scriptures. */
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";

import { useCurrentBundle } from "@/features/learn/content";
import { refreshLearnProgress } from "@/features/learn/progress";
import { MemorizeHomeView } from "@/features/memorize/MemorizeHomeView";
import { ScriptureLibrary } from "@/features/memorize/ScriptureLibrary";
import { useMemorize } from "@/features/memorize/useMemorize";
import { useMemorizeNav } from "@/features/memorize/useMemorizeNav";

export default function MemorizeScreen() {
  const data = useMemorize();
  const nav = useMemorizeNav();
  const router = useRouter();
  const bundle = useCurrentBundle();
  const { source, known, plan, userId } = data;
  // Whose library is open: an account change closes it.
  const [libraryOwner, openLibrary] = useState<string | null>(null);
  const { library } = useLocalSearchParams<{ library?: string }>();
  useFocusEffect(useCallback(() => {
    if (library !== "1" || source === "loading") return;
    if (known) openLibrary(userId);
    router.setParams({ library: undefined });
  }, [library, source, known, userId, router]));

  if (libraryOwner && libraryOwner === userId && known) {
    return <ScriptureLibrary key={libraryOwner} bundle={bundle} close={() => openLibrary(null)} stale={source === "stale"} />;
  }
  return (
    <MemorizeHomeView
      source={source}
      known={known}
      syncing={data.syncing}
      plan={plan}
      onRetry={() => void refreshLearnProgress()}
      onReview={nav.review}
      onLearn={nav.learn}
      onBranch={(slug) => {
        const found = plan.branches.find((b) => b.branch.slug === slug);
        if (found) nav.branch(found.branch);
      }}
      onExplore={nav.explore}
      onLibrary={() => openLibrary(userId)}
    />
  );
}
