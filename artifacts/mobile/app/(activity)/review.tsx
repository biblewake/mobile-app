/**
 * `activity.review` (navigation contract §3.2): today's due reviews in the current unit
 * (BW-G2-08). The list is frozen when the screen opens, so settling one review mid-session never
 * reorders the rest. When it ends, the results screen replaces it.
 */
import { useRouter, type Href } from "expo-router";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator } from "react-native";

import { EmptyState, Screen, useTheme } from "@/components/ui";
import { useCurrentBundle } from "@/features/learn/content";
import { LessonHeader } from "@/features/learn/lesson/frame";
import { useLearnProgressView } from "@/features/learn/progress";
import { ReviewFlow } from "@/features/learn/review/ReviewFlow";
import { useDueReviews } from "@/features/learn/review/useDueReviews";
import { hrefForScreen } from "@/features/shell/deepLinks";
import type { Assignment } from "@/lib/learn/scheduler";

export default function ReviewScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const bundle = useCurrentBundle();
  const progress = useLearnProgressView();
  const { loaded, due } = useDueReviews(bundle);
  // Frozen at the first render where progress is known.
  const [frozen, setFrozen] = useState<{ assignments: Assignment[]; progress: typeof progress } | null>(null);
  if (loaded && frozen === null) setFrozen({ assignments: due, progress });

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace(hrefForScreen("tabs.memorize", {}) as Href);
  };

  if (!frozen) {
    return (
      <Screen testID="review-screen">
        <LessonHeader progress={0} onClose={close} closeLabel={t("lesson.close")} />
        <ActivityIndicator accessibilityLabel={t("review.loading")} color={theme.colors["fill.brand"]} />
      </Screen>
    );
  }

  if (frozen.assignments.length === 0) {
    return (
      <Screen testID="review-screen">
        <LessonHeader progress={0} onClose={close} closeLabel={t("lesson.close")} />
        <EmptyState icon="leaf-outline" title={t("review.noneTitle")} body={t("review.noneBody")} actionLabel={t("lesson.backToLearn")} onAction={close} />
      </Screen>
    );
  }

  return (
    <ReviewFlow
      bundle={bundle}
      assignments={frozen.assignments}
      progress={frozen.progress}
      onClose={close}
      onFinished={() => router.replace(hrefForScreen("activity.results", {}) as Href)}
    />
  );
}
